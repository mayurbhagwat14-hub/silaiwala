const mongoose = require("mongoose");
const BridalBooking = require("../../../models/BridalBooking.js");
const BridalOutfit = require("../../../models/BridalOutfit.js");
const Product = require("../../../models/Product.js");
const Customer = require("../../../models/Customer.js");
const Measurement = require("../../../models/Measurement.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const { PUBLIC_PRODUCT_FILTER } = require("../../../utils/catalogVisibility.js");
const { getBridalConfig } = require("./bridalOutfit.controller.js");
const { computeBridalPricing, todayIST, isDateStr } = require("../utils/bridalPricing.js");

const { TIME_SLOTS } = BridalBooking;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

const requiredKeys = (fields = []) =>
  fields.filter((f) => f.type !== "heading" && f.isRequired !== false).map((f) => f.key);

const cleanMeasurements = (fields = [], raw = {}) => {
  const out = {};
  for (const f of fields) {
    if (f.type === "heading") continue;
    const v = raw?.[f.key];
    if (v !== undefined && v !== null && String(v).trim() !== "") out[f.key] = String(v).trim().slice(0, 30);
  }
  return out;
};

const populateBooking = (q) =>
  q
    .populate("customer", "name email phoneNumber profileImage")
    .populate("items.tailor", "name phoneNumber profileImage")
    .populate("items.fabricTailor", "shopName")
    .populate("executive", "name phoneNumber profileImage")
    .populate("deliveryPartner", "name phoneNumber profileImage");

/**
 * @desc    Approved tailor fabrics a customer can choose for bridal outfits
 * @route   GET /api/v1/bridal/fabrics
 * @access  Public
 */
exports.getBridalFabrics = asyncHandler(async (req, res) => {
  const fabrics = await Product.find({ ...PUBLIC_PRODUCT_FILTER, productType: "fabric", inStock: { $ne: false } })
    .select("name title price discountPrice images image fabric colors tailor")
    .populate("tailor", "shopName rating")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  const data = fabrics
    .filter((p) => p.tailor)
    .map((p) => ({
      _id: p._id,
      name: p.title || p.name,
      price: Number.isFinite(p.discountPrice) && p.discountPrice > 0 ? p.discountPrice : p.price,
      image: p.images?.[0] || p.image || "",
      material: p.fabric || "",
      tailor: { _id: p.tailor._id, shopName: p.tailor.shopName, rating: p.tailor.rating },
    }));
  res.status(200).json({ success: true, count: data.length, data });
});

/**
 * @desc    Customer submits a bridal booking request (no payment yet — admin reviews first)
 * @route   POST /api/v1/bridal/bookings
 * @access  Private (Customer)
 */
exports.createBooking = asyncHandler(async (req, res, next) => {
  const {
    items: rawItems,
    measurementMode,
    homeVisit,
    trialSchedule = "common",
    trialDate,
    trialTimeSlot,
    requestedDeliveryDate,
    addressId,
    notes,
    saveMeasurements,
  } = req.body;

  if (!Array.isArray(rawItems) || rawItems.length === 0) return next(new ErrorResponse("Select at least one outfit", 400));
  if (rawItems.length > 20) return next(new ErrorResponse("Too many outfits in one booking", 400));
  if (!["self", "home_visit"].includes(measurementMode)) return next(new ErrorResponse("Choose how measurements will be taken", 400));
  if (!["common", "separate"].includes(trialSchedule)) return next(new ErrorResponse("Invalid trial schedule", 400));

  const today = todayIST();
  if (!isDateStr(requestedDeliveryDate) || requestedDeliveryDate <= today) {
    return next(new ErrorResponse("Choose a delivery date after today", 400));
  }

  const checkSlot = (date, slot, label) => {
    if (!isDateStr(date) || date <= today) return `${label}: choose a date after today`;
    if (!TIME_SLOTS.includes(slot)) return `${label}: choose a time slot`;
    if (date > requestedDeliveryDate) return `${label} must be on or before the delivery date`;
    return null;
  };

  let visit = { date: null, timeSlot: null };
  if (measurementMode === "home_visit") {
    const err = checkSlot(homeVisit?.date, homeVisit?.timeSlot, "Home visit");
    if (err) return next(new ErrorResponse(err, 400));
    visit = { date: homeVisit.date, timeSlot: homeVisit.timeSlot };
  }
  if (trialSchedule === "common") {
    const err = checkSlot(trialDate, trialTimeSlot, "Trial");
    if (err) return next(new ErrorResponse(err, 400));
  }

  // Address from the customer's saved addresses
  const customerProfile = await Customer.findOne({ user: req.user.id });
  const addr = customerProfile?.addresses?.find((a) => String(a._id) === String(addressId));
  if (!addr) return next(new ErrorResponse("Select a saved address", 400));

  // Resolve outfits & fabrics
  const outfitIds = [...new Set(rawItems.map((i) => String(i.outfitId)).filter(isId))];
  const fabricIds = [...new Set(rawItems.filter((i) => i.fabricSource === "tailor").map((i) => String(i.fabricId)).filter(isId))];
  const [outfits, fabrics] = await Promise.all([
    BridalOutfit.find({ _id: { $in: outfitIds }, isActive: true }).lean(),
    fabricIds.length
      ? Product.find({ _id: { $in: fabricIds }, ...PUBLIC_PRODUCT_FILTER, productType: "fabric" }).lean()
      : [],
  ]);
  const outfitMap = new Map(outfits.map((o) => [String(o._id), o]));
  const fabricMap = new Map(fabrics.map((f) => [String(f._id), f]));

  const items = [];
  for (const [idx, ri] of rawItems.entries()) {
    const outfit = outfitMap.get(String(ri.outfitId));
    if (!outfit) return next(new ErrorResponse(`Outfit #${idx + 1} is no longer available`, 400));
    const quantity = Math.floor(Number(ri.quantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
      return next(new ErrorResponse(`${outfit.name}: quantity must be 1–20`, 400));
    }

    const item = {
      outfit: outfit._id,
      outfitName: outfit.name,
      outfitImage: outfit.images?.[0] || "",
      unitPrice: outfit.price,
      quantity,
      fabricSource: ri.fabricSource === "tailor" ? "tailor" : "customer",
      measurementFields: outfit.measurementFields || [],
      measurements: {},
      notes: typeof ri.notes === "string" ? ri.notes.trim().slice(0, 500) : undefined,
    };

    if (item.fabricSource === "tailor") {
      const fabric = fabricMap.get(String(ri.fabricId));
      if (!fabric) return next(new ErrorResponse(`${outfit.name}: selected fabric is no longer available`, 400));
      item.fabric = fabric._id;
      item.fabricName = fabric.title || fabric.name;
      item.fabricImage = fabric.images?.[0] || fabric.image || "";
      item.fabricPrice = Number.isFinite(fabric.discountPrice) && fabric.discountPrice > 0 ? fabric.discountPrice : fabric.price;
      item.fabricTailor = fabric.tailor;
    }

    if (measurementMode === "self") {
      const m = cleanMeasurements(outfit.measurementFields, ri.measurements);
      const missing = requiredKeys(outfit.measurementFields).filter((k) => !m[k]);
      if (missing.length) {
        const labels = outfit.measurementFields.filter((f) => missing.includes(f.key)).map((f) => f.label);
        return next(new ErrorResponse(`${outfit.name}: fill ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? "…" : ""}`, 400));
      }
      item.measurements = m;
    }

    if (trialSchedule === "separate") {
      const err = checkSlot(ri.trialDate, ri.trialTimeSlot, `${outfit.name} trial`);
      if (err) return next(new ErrorResponse(err, 400));
      item.trialDate = ri.trialDate;
      item.trialTimeSlot = ri.trialTimeSlot;
    }

    items.push(item);
  }

  const config = await getBridalConfig();
  const pricing = computeBridalPricing({
    items,
    platformFee: config.platformFee,
    advancePercentage: config.advancePercentage,
  });

  const booking = await BridalBooking.create({
    customer: req.user.id,
    items,
    measurementMode,
    homeVisit: visit,
    trialSchedule,
    trialDate: trialSchedule === "common" ? trialDate : null,
    trialTimeSlot: trialSchedule === "common" ? trialTimeSlot : null,
    requestedDeliveryDate,
    address: {
      receiverName: addr.receiverName,
      phone: addr.phone,
      street: addr.street,
      city: addr.city,
      state: addr.state,
      zipCode: addr.zipCode,
      location: addr.location?.coordinates?.length === 2 ? addr.location : undefined,
    },
    notes: typeof notes === "string" ? notes.trim().slice(0, 1000) : undefined,
    pricing,
    timeline: [{ status: "pending_review", message: "Booking request submitted", by: "customer" }],
  });

  // Keep entered measurements as profiles for the next booking (best effort)
  if (measurementMode === "self" && saveMeasurements) {
    await Promise.all(
      items.map((it) =>
        Measurement.findOneAndUpdate(
          { user: req.user.id, garmentType: it.outfitName, categoryId: null },
          { $set: { measurements: it.measurements, profileName: `${it.outfitName} (Bridal)` } },
          { upsert: true, setDefaultsOnInsert: true }
        ).catch((e) => console.error("Bridal measurement save failed:", e.message))
      )
    );
  }

  await sendNotification({
    recipient: "admins",
    type: "BRIDAL_BOOKING_REQUEST",
    title: "New Bridal Booking Request",
    message: `${booking.bookingId}: ${items.length} outfit(s), delivery by ${requestedDeliveryDate}. Review and accept.`,
    data: { bookingId: booking._id, targetUrl: "/admin/bridal-bookings" },
  });

  res.status(201).json({ success: true, data: booking });
});

/**
 * @desc    Customer's bridal bookings
 * @route   GET /api/v1/bridal/bookings/me
 * @access  Private (Customer)
 */
exports.getMyBookings = asyncHandler(async (req, res) => {
  const bookings = await BridalBooking.find({ customer: req.user.id })
    .select("bookingId items.outfitName items.outfitImage items.quantity status pricing requestedDeliveryDate confirmedDeliveryDate adminProposal advancePayment createdAt")
    .sort({ createdAt: -1 })
    .lean();
  res.status(200).json({ success: true, count: bookings.length, data: bookings });
});

/**
 * @desc    Single booking (owner customer or admin)
 * @route   GET /api/v1/bridal/bookings/:id
 * @access  Private
 */
exports.getBooking = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await populateBooking(BridalBooking.findById(req.params.id));
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  const isAdmin = ["admin", "super_admin", "support_agent", "finance_manager"].includes(req.user.role);
  if (!isAdmin && String(booking.customer?._id || booking.customer) !== String(req.user.id)) {
    return next(new ErrorResponse("Not authorized to view this booking", 403));
  }

  // Shop name + rating of each assigned tailor (items.tailor is the tailor's User)
  const data = booking.toObject();
  const tailorUserIds = data.items.map((i) => i.tailor?._id).filter(Boolean);
  if (tailorUserIds.length) {
    const Tailor = require("../../../models/Tailor.js");
    const shops = await Tailor.find({ user: { $in: tailorUserIds } }).select("user shopName rating").lean();
    const byUser = new Map(shops.map((s) => [String(s.user), s]));
    for (const it of data.items) {
      const shop = it.tailor ? byUser.get(String(it.tailor._id)) : null;
      if (shop) it.tailor = { ...it.tailor, shopName: shop.shopName, rating: shop.rating };
      // Customers see the shop, never the tailor's personal name (same rule as tailorPrivacy)
      if (it.tailor && !isAdmin) delete it.tailor.name;
    }
  }

  // User model stores `phoneNumber`; the UI reads `phone`
  const withPhone = (u) => (u && typeof u === "object" && u.phoneNumber ? { ...u, phone: u.phoneNumber } : u);
  data.customer = withPhone(data.customer);
  data.executive = withPhone(data.executive);
  data.deliveryPartner = withPhone(data.deliveryPartner);
  for (const it of data.items) it.tailor = withPhone(it.tailor);

  res.status(200).json({ success: true, data });
});

/**
 * @desc    Customer cancels before paying the advance
 * @route   PATCH /api/v1/bridal/bookings/:id/cancel
 * @access  Private (Customer)
 */
exports.cancelBooking = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await BridalBooking.findOne({ _id: req.params.id, customer: req.user.id });
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  if (!["pending_review", "date_proposed", "awaiting_payment"].includes(booking.status)) {
    return next(new ErrorResponse("This booking can no longer be cancelled from the app. Please contact support.", 400));
  }
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 300) : "";
  booking.status = "cancelled";
  booking.cancellationReason = reason;
  booking.timeline.push({ status: "cancelled", message: reason ? `Cancelled by customer: ${reason}` : "Cancelled by customer", by: "customer" });
  await booking.save();

  await sendNotification({
    recipient: "admins",
    type: "BRIDAL_BOOKING_CANCELLED",
    title: "Bridal Booking Cancelled",
    message: `${booking.bookingId} was cancelled by the customer.`,
    data: { bookingId: booking._id, targetUrl: "/admin/bridal-bookings" },
  });

  res.status(200).json({ success: true, data: booking });
});

/**
 * @desc    Customer accepts / declines the admin's proposed delivery date
 * @route   PATCH /api/v1/bridal/bookings/:id/respond-proposal   { accept: boolean }
 * @access  Private (Customer)
 */
exports.respondToProposal = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await BridalBooking.findOne({ _id: req.params.id, customer: req.user.id });
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  if (booking.status !== "date_proposed") return next(new ErrorResponse("There is no pending date proposal", 400));

  const accept = req.body?.accept === true;
  booking.adminProposal.customerResponse = accept ? "accepted" : "declined";
  booking.adminProposal.respondedAt = new Date();

  if (accept) {
    booking.confirmedDeliveryDate = booking.adminProposal.deliveryDate;
    booking.status = "awaiting_payment";
    booking.timeline.push({
      status: "awaiting_payment",
      message: `You accepted delivery by ${booking.confirmedDeliveryDate}. Pay ₹${booking.pricing.advanceAmount} advance to confirm.`,
      by: "customer",
    });
  } else {
    booking.status = "cancelled";
    booking.cancellationReason = "Customer declined the proposed date";
    booking.timeline.push({ status: "cancelled", message: "You declined the proposed date", by: "customer" });
  }
  await booking.save();

  await sendNotification({
    recipient: "admins",
    type: accept ? "BRIDAL_DATE_ACCEPTED" : "BRIDAL_DATE_DECLINED",
    title: accept ? "Bridal date accepted" : "Bridal date declined",
    message: accept
      ? `${booking.bookingId}: customer accepted ${booking.confirmedDeliveryDate}. Waiting for advance payment.`
      : `${booking.bookingId}: customer declined the proposed date. Booking cancelled.`,
    data: { bookingId: booking._id, targetUrl: "/admin/bridal-bookings" },
  });

  res.status(200).json({ success: true, data: booking });
});

/**
 * @desc    Create Razorpay order for the advance
 * @route   POST /api/v1/bridal/bookings/:id/advance/razorpay
 * @access  Private (Customer)
 */
exports.createAdvanceOrder = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await BridalBooking.findOne({ _id: req.params.id, customer: req.user.id });
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  if (booking.status !== "awaiting_payment" || booking.advancePayment?.status === "paid") {
    return next(new ErrorResponse("This booking is not waiting for an advance payment", 400));
  }
  const amount = booking.pricing?.advanceAmount || 0;
  if (amount < 1) return next(new ErrorResponse("Advance amount is not set. Please contact support.", 400));

  const razorpay = require("../../../config/razorpay.js");
  const paise = Math.round(amount * 100);

  // Reuse the open order so a second tap doesn't orphan a payment made on the first one
  const existingId = booking.advancePayment?.razorpayOrderId;
  if (existingId) {
    try {
      const prev = await razorpay.orders.fetch(existingId);
      if (prev && prev.amount === paise && ["created", "attempted"].includes(prev.status)) {
        return res.status(200).json({ success: true, data: { ...prev, key: process.env.RAZORPAY_KEY_ID } });
      }
    } catch (e) {
      console.warn("Bridal: could not fetch previous Razorpay order, creating a new one:", e?.error?.description || e?.message);
    }
  }

  let order;
  try {
    order = await razorpay.orders.create({
      amount: paise,
      currency: "INR",
      receipt: `bridal_${booking.bookingId}`.slice(0, 40),
      notes: { bridalBookingId: String(booking._id), bookingId: booking.bookingId },
    });
  } catch (e) {
    console.error("Bridal Razorpay order failed:", e?.error || e?.message);
    return next(new ErrorResponse("Could not start payment. Please try again.", 502));
  }

  booking.advancePayment.razorpayOrderId = order.id;
  await booking.save();

  res.status(200).json({ success: true, data: { ...order, key: process.env.RAZORPAY_KEY_ID } });
});

/**
 * @desc    Verify the advance payment → booking confirmed
 * @route   POST /api/v1/bridal/bookings/:id/advance/verify
 * @access  Private (Customer)
 */
exports.verifyAdvancePayment = asyncHandler(async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return next(new ErrorResponse("Payment details missing", 400));
  }
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));

  const crypto = require("crypto");
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  const sigOk =
    typeof razorpay_signature === "string" &&
    razorpay_signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(razorpay_signature), Buffer.from(expected));
  if (!sigOk) return next(new ErrorResponse("Invalid payment signature", 400));

  // Atomic: only the order we created for this booking, only while awaiting payment
  const booking = await BridalBooking.findOneAndUpdate(
    {
      _id: req.params.id,
      customer: req.user.id,
      status: "awaiting_payment",
      "advancePayment.status": { $ne: "paid" },
      "advancePayment.razorpayOrderId": razorpay_order_id,
    },
    {
      $set: {
        status: "confirmed",
        "advancePayment.status": "paid",
        "advancePayment.paymentId": razorpay_payment_id,
        "advancePayment.paidAt": new Date(),
      },
      $push: { timeline: { status: "confirmed", message: "Advance paid. Admin will assign your team shortly.", by: "customer", at: new Date() } },
    },
    { new: true }
  );

  if (!booking) {
    const existing = await BridalBooking.findOne({ _id: req.params.id, customer: req.user.id });
    if (existing?.advancePayment?.paymentId === razorpay_payment_id) {
      return res.status(200).json({ success: true, data: existing }); // retried verify
    }
    // Money taken but booking closed / order mismatch → flag for manual refund
    await sendNotification({
      recipient: "admins",
      type: "BRIDAL_PAYMENT_MISMATCH",
      title: "Bridal payment needs attention",
      message: `Payment ${razorpay_payment_id} for ${existing?.bookingId || req.params.id} could not be applied (booking ${existing?.status || "missing"}). Check and refund if needed.`,
      data: { bookingId: req.params.id, targetUrl: "/admin/bridal-bookings" },
    });
    return next(new ErrorResponse("This booking is no longer waiting for payment. Our team will contact you about a refund.", 409));
  }

  await sendNotification({
    recipient: "admins",
    type: "BRIDAL_ADVANCE_PAID",
    title: "Bridal advance paid — assign team",
    message: `${booking.bookingId}: ₹${booking.pricing.advanceAmount} advance received. Assign tailor, executive and delivery partner.`,
    data: { bookingId: booking._id, targetUrl: "/admin/bridal-bookings" },
  });

  res.status(200).json({ success: true, data: booking });
});

exports.TIME_SLOTS = TIME_SLOTS;
