const crypto = require("crypto");
const mongoose = require("mongoose");
const ExecutiveVisit = require("../../../models/ExecutiveVisit.js");
const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
const Customer = require("../../../models/Customer.js");
const Settings = require("../../../models/Settings.js");
const User = require("../../../models/User.js");
const Order = require("../../../models/Order.js");
const BridalBooking = require("../../../models/BridalBooking.js");
const WalletTransaction = require("../../../models/WalletTransaction.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const { tryGetIO } = require("../../../config/socket.js");
const { todayIST, isDateStr } = require("../../bridal/utils/bridalPricing.js");
const { invokeAsCustomer } = require("../../../utils/invokeController.js");

const { TIME_SLOTS, OPEN_STATUSES } = ExecutiveVisit;
const ADMIN_ROLES = ["admin", "super_admin", "support_agent"];
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const isAdmin = (user) => ADMIN_ROLES.includes(user?.role);
const clean = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const newOtp = () => String(crypto.randomInt(1000, 10000));

const UNPAID_EXPIRY_MS = 30 * 60 * 1000; // unpaid requests are dropped after 30 minutes

const getVisitCharge = async () => {
  const settings = await Settings.getSettings();
  return Math.max(0, Math.round(Number(settings?.executiveVisitConfig?.visitCharge) || 0));
};

const withPhone = (u) => {
  if (!u || typeof u !== "object") return u;
  const { phoneNumber, ...rest } = u;
  return { ...rest, phone: phoneNumber || "" };
};

const populateVisit = (q) =>
  q.populate("customer", "name email phoneNumber profileImage").populate("executive", "name phoneNumber profileImage");

const emitVisit = (visit, event, payload = {}) => {
  try {
    const io = tryGetIO();
    if (!io) return;
    io.to(`visit_${visit._id}`).emit(event, { visitId: String(visit._id), status: visit.status, ...payload });
    io.to("admin_room").emit("executive_visit_updated", { visitId: String(visit._id), status: visit.status });
  } catch (e) {
    console.error("ExecutiveVisit socket emit failed:", e.message);
  }
};

const pushTimeline = (visit, status, message, by) => {
  visit.timeline.push({ status, message, by });
};

const toRad = (d) => (d * Math.PI) / 180;
const distanceKm = (a, b) => {
  if (!a || !b) return null;
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  if (![lng1, lat1, lng2, lat2].every(Number.isFinite)) return null;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)) * 10) / 10;
};

/** Shape a visit for the viewer; the OTP is only ever shown to the customer. */
const present = (visitDoc, viewer, otp) => {
  const v = visitDoc.toObject ? visitDoc.toObject() : { ...visitDoc };
  delete v.visitOtp;
  v.customer = withPhone(v.customer);
  v.executive = withPhone(v.executive);
  if (viewer === "customer" && otp && ["assigned", "on_the_way"].includes(v.status)) v.visitOtp = otp;
  return v;
};

// ─── Visit charge money ──────────────────────────────────────────────────────

const isPaidOnline = (visit) =>
  visit?.visitChargePayment?.method === "online" && visit?.visitChargePayment?.status === "paid";

/**
 * Return an online-paid visit charge to the customer's wallet (once per visit).
 * Returns the amount credited, 0 when nothing was due.
 */
const refundVisitChargeToWallet = async (visit, reason) => {
  const amount = Math.round(Number(visit?.visitCharge) || 0);
  if (amount <= 0 || !isPaidOnline(visit)) return 0;

  // Claim the refund so two parallel calls can't both credit
  const claimed = await ExecutiveVisit.findOneAndUpdate(
    { _id: visit._id, "visitChargePayment.method": "online", "visitChargePayment.status": "paid" },
    {
      $set: { "visitChargePayment.status": "refunded", "visitChargePayment.refundedAt": new Date() },
      $push: { timeline: { status: visit.status, message: `₹${amount} visit charge refunded to wallet`, by: "system" } },
    },
    { returnDocument: "after" }
  );
  if (!claimed) return 0;

  try {
    await WalletTransaction.create({
      user: visit.customer?._id || visit.customer,
      amount,
      type: "credit",
      category: "refund",
      paymentId: `MEV-REFUND-${visit._id}`,
      description: `Visit charge for ${visit.requestId} refunded (${reason})`,
    });
  } catch (e) {
    if (e?.code === 11000) return 0; // already credited
    throw e;
  }
  await Customer.updateOne({ user: visit.customer?._id || visit.customer }, { $inc: { walletBalance: amount } });
  visit.visitChargePayment.status = "refunded";
  visit.visitChargePayment.refundedAt = claimed.visitChargePayment.refundedAt;

  await sendNotification({
    recipient: visit.customer?._id || visit.customer,
    type: "WALLET_CREDIT",
    title: "Visit charge refunded",
    message: `₹${amount} for ${visit.requestId} has been added to your wallet.`,
    data: { visitId: visit._id, targetUrl: `/user/executive-visit/${visit._id}` },
  }).catch(() => {});
  return amount;
};

/** Pay the executive the online-collected visit charge (once per visit). */
const creditExecutiveForVisit = async (visit) => {
  const amount = Math.round(Number(visit.visitCharge) || 0);
  if (amount <= 0 || !visit.executive || !isPaidOnline(visit)) return 0;
  const claimed = await ExecutiveVisit.findOneAndUpdate(
    { _id: visit._id, executiveEarningCredited: { $ne: true } },
    { $set: { executiveEarningCredited: true } }
  );
  if (!claimed) return 0;
  try {
    await WalletTransaction.create({
      user: visit.executive,
      amount,
      type: "credit",
      category: "executive_earnings",
      paymentId: `MEV-EARN-${visit._id}`,
      description: `Home visit payout for ${visit.requestId}`,
    });
  } catch (e) {
    if (e?.code === 11000) return 0;
    throw e;
  }
  await MeasurementExecutive.updateOne({ user: visit.executive }, { $inc: { walletBalance: amount, totalEarned: amount } });
  visit.executiveEarningCredited = true;
  return amount;
};

const notifyAdminsOfNewVisit = async (visit) => {
  await sendNotification({
    recipient: "admins",
    type: "EXECUTIVE_VISIT_REQUEST",
    title: "New Measurement Executive Request",
    message: `${visit.requestId}: ${visit.contactName}, ${visit.address?.city || ""} — ${visit.preferredDate} ${visit.preferredTimeSlot}. Assign an executive.`,
    data: { visitId: visit._id, targetUrl: "/admin/executive-visits" },
  });
  emitVisit(visit, "visit_updated");
};

/**
 * Mark a Razorpay payment for a visit charge as received (client verify and webhook).
 * Payment for a request that was closed meanwhile goes straight back to the wallet.
 * Returns the visit, or null when no visit uses this Razorpay order.
 */
const applyVisitPayment = async ({ razorpayOrderId, razorpayPaymentId, customerId }) => {
  const match = { "visitChargePayment.razorpayOrderId": razorpayOrderId };
  if (customerId) match.customer = customerId;

  const visit = await ExecutiveVisit.findOneAndUpdate(
    { ...match, status: "awaiting_payment", "visitChargePayment.status": "unpaid" },
    {
      $set: {
        status: "pending",
        "visitChargePayment.method": "online",
        "visitChargePayment.status": "paid",
        "visitChargePayment.paymentId": razorpayPaymentId,
        "visitChargePayment.paidAt": new Date(),
      },
      $push: { timeline: { status: "pending", message: "Visit charge paid online. Waiting for an executive to be assigned.", by: "customer" } },
    },
    { returnDocument: "after" }
  );
  if (visit) {
    await notifyAdminsOfNewVisit(visit);
    return visit;
  }

  const existing = await ExecutiveVisit.findOne(match);
  if (!existing) return null;
  if (existing.visitChargePayment?.paymentId === razorpayPaymentId) return existing; // retried verify / webhook

  // Paid after the request was closed (expired / cancelled): record it, then refund
  if (existing.visitChargePayment?.status === "unpaid") {
    const recorded = await ExecutiveVisit.findOneAndUpdate(
      { _id: existing._id, "visitChargePayment.status": "unpaid" },
      {
        $set: {
          "visitChargePayment.method": "online",
          "visitChargePayment.status": "paid",
          "visitChargePayment.paymentId": razorpayPaymentId,
          "visitChargePayment.paidAt": new Date(),
        },
      },
      { returnDocument: "after" }
    );
    if (recorded) await refundVisitChargeToWallet(recorded, "request was already closed");
    return recorded || existing;
  }

  // A second, different payment on an already-paid visit: flag it for a manual refund
  await sendNotification({
    recipient: "admins",
    type: "EXECUTIVE_VISIT_PAYMENT_MISMATCH",
    title: "Visit payment needs attention",
    message: `Extra payment ${razorpayPaymentId} received for ${existing.requestId}. Check and refund if needed.`,
    data: { visitId: existing._id, targetUrl: "/admin/executive-visits" },
  }).catch(() => {});
  return existing;
};

// ─── Customer ────────────────────────────────────────────────────────────────

/**
 * @desc    Visit charge and time slots shown on the request form
 * @route   GET /api/v1/executive-visits/config
 * @access  Public
 */
exports.getConfig = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: { visitCharge: await getVisitCharge(), timeSlots: TIME_SLOTS } });
});

/**
 * @desc    Request a measurement executive home visit
 * @route   POST /api/v1/executive-visits
 * @access  Customer
 */
exports.createVisit = asyncHandler(async (req, res, next) => {
  const { addressId, contactName, contactPhone, preferredDate, preferredTimeSlot, interests, notes, landmark } = req.body;

  const name = clean(contactName, 80);
  const phone = String(contactPhone || "").replace(/\D/g, "").slice(-10);
  if (name.length < 2) return next(new ErrorResponse("Enter your name", 400));
  if (!/^[6-9]\d{9}$/.test(phone)) return next(new ErrorResponse("Enter a valid 10-digit mobile number", 400));
  if (!isDateStr(preferredDate) || preferredDate < todayIST()) return next(new ErrorResponse("Choose today or a later date", 400));
  if (!TIME_SLOTS.includes(preferredTimeSlot)) return next(new ErrorResponse("Choose a time slot", 400));

  const profile = await Customer.findOne({ user: req.user.id });
  const addr = profile?.addresses?.find((a) => String(a._id) === String(addressId));
  if (!addr) return next(new ErrorResponse("Select a saved address", 400));
  if (!addr.street || !addr.city || !addr.zipCode) return next(new ErrorResponse("This address is incomplete — add street, city and pincode", 400));
  if (addr.location?.coordinates?.length !== 2) {
    return next(new ErrorResponse("Pin this address on the map so the executive can find you", 400));
  }

  // Drop this customer's requests that were never paid
  await ExecutiveVisit.updateMany(
    { customer: req.user.id, status: "awaiting_payment", createdAt: { $lt: new Date(Date.now() - UNPAID_EXPIRY_MS) } },
    {
      $set: { status: "cancelled", cancellationReason: "Visit charge not paid within 30 minutes" },
      $push: { timeline: { status: "cancelled", message: "Visit charge not paid within 30 minutes", by: "system" } },
    }
  );

  const open = await ExecutiveVisit.countDocuments({ customer: req.user.id, status: { $in: [...OPEN_STATUSES, "awaiting_payment"] } });
  if (open >= 2) return next(new ErrorResponse("You already have open visit requests. Wait for them to finish.", 400));

  const visitCharge = await getVisitCharge();
  const needsPayment = visitCharge > 0;

  const visit = await ExecutiveVisit.create({
    customer: req.user.id,
    contactName: name,
    contactPhone: phone,
    addressId: addr._id,
    address: {
      receiverName: addr.receiverName,
      phone: addr.phone,
      street: addr.street,
      landmark: clean(landmark, 120) || undefined,
      city: addr.city,
      state: addr.state,
      zipCode: addr.zipCode,
      location: addr.location,
    },
    preferredDate,
    preferredTimeSlot,
    interests: (Array.isArray(interests) ? interests : []).map((i) => clean(i, 60)).filter(Boolean).slice(0, 10),
    notes: clean(notes, 1000) || undefined,
    visitCharge,
    status: needsPayment ? "awaiting_payment" : "pending",
    visitChargePayment: needsPayment ? { status: "unpaid" } : { method: "waived", status: "unpaid" },
    timeline: [{
      status: needsPayment ? "awaiting_payment" : "pending",
      message: needsPayment ? `Visit requested — pay ₹${visitCharge} to confirm` : "Visit requested",
      by: "customer",
    }],
  });

  // Admins only hear about it once it is paid (or free)
  if (!needsPayment) await notifyAdminsOfNewVisit(visit);

  res.status(201).json({ success: true, data: present(visit, "customer"), paymentRequired: needsPayment });
});

/**
 * @desc    Razorpay order for the visit charge
 * @route   POST /api/v1/executive-visits/:id/pay/razorpay
 * @access  Customer
 */
exports.createVisitPaymentOrder = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const visit = await ExecutiveVisit.findOne({ _id: req.params.id, customer: req.user.id });
  if (!visit) return next(new ErrorResponse("Visit not found", 404));
  if (visit.status !== "awaiting_payment" || visit.visitChargePayment?.status !== "unpaid") {
    return next(new ErrorResponse("This visit is not waiting for payment", 400));
  }
  if (Date.now() - new Date(visit.createdAt).getTime() > UNPAID_EXPIRY_MS) {
    visit.status = "cancelled";
    visit.cancellationReason = "Visit charge not paid within 30 minutes";
    pushTimeline(visit, "cancelled", visit.cancellationReason, "system");
    await visit.save();
    return next(new ErrorResponse("This request expired. Please book the visit again.", 400));
  }
  const amount = Math.round(Number(visit.visitCharge) || 0);
  if (amount < 1) return next(new ErrorResponse("No visit charge is due", 400));

  const razorpay = require("../../../config/razorpay.js");
  const paise = amount * 100;

  // Reuse the open order so a second tap doesn't orphan a payment made on the first one
  const existingId = visit.visitChargePayment?.razorpayOrderId;
  if (existingId) {
    try {
      const prev = await razorpay.orders.fetch(existingId);
      if (prev && prev.amount === paise && ["created", "attempted"].includes(prev.status)) {
        return res.status(200).json({ success: true, data: { ...prev, key: process.env.RAZORPAY_KEY_ID } });
      }
    } catch (e) {
      console.warn("ExecutiveVisit: could not fetch previous Razorpay order:", e?.error?.description || e?.message);
    }
  }

  let order;
  try {
    order = await razorpay.orders.create({
      amount: paise,
      currency: "INR",
      receipt: `visit_${visit.requestId}`.slice(0, 40),
      notes: { executiveVisitPayment: "1", visitId: String(visit._id), requestId: visit.requestId },
    });
  } catch (e) {
    console.error("ExecutiveVisit Razorpay order failed:", e?.error || e?.message);
    return next(new ErrorResponse("Could not start payment. Please try again.", 502));
  }

  visit.visitChargePayment.razorpayOrderId = order.id;
  await visit.save();
  res.status(200).json({ success: true, data: { ...order, key: process.env.RAZORPAY_KEY_ID } });
});

/**
 * @desc    Verify the visit charge payment → request goes to admin
 * @route   POST /api/v1/executive-visits/:id/pay/verify
 * @access  Customer
 */
exports.verifyVisitPayment = asyncHandler(async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return next(new ErrorResponse("Payment details missing", 400));
  }
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));

  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  const sigOk =
    typeof razorpay_signature === "string" &&
    razorpay_signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(razorpay_signature), Buffer.from(expected));
  if (!sigOk) return next(new ErrorResponse("Invalid payment signature", 400));

  const owned = await ExecutiveVisit.exists({ _id: req.params.id, customer: req.user.id, "visitChargePayment.razorpayOrderId": razorpay_order_id });
  if (!owned) return next(new ErrorResponse("Payment does not belong to this visit", 400));

  const visit = await applyVisitPayment({ razorpayOrderId: razorpay_order_id, razorpayPaymentId: razorpay_payment_id, customerId: req.user.id });
  if (!visit) return next(new ErrorResponse("Visit not found", 404));
  if (visit.visitChargePayment?.status === "refunded") {
    return next(new ErrorResponse("This request had already closed, so the payment was added to your wallet.", 409));
  }
  res.status(200).json({ success: true, data: present(visit, "customer") });
});

/**
 * @desc    Customer's visit requests
 * @route   GET /api/v1/executive-visits/me
 * @access  Customer
 */
exports.getMyVisits = asyncHandler(async (req, res) => {
  const visits = await ExecutiveVisit.find({ customer: req.user.id })
    .select("requestId status preferredDate preferredTimeSlot address.city interests placedOrders visitCharge visitChargePayment.status visitChargePayment.method createdAt")
    .sort({ createdAt: -1 })
    .lean();
  res.status(200).json({ success: true, count: visits.length, data: visits });
});

/**
 * @desc    One visit (owner customer, assigned executive, or admin)
 * @route   GET /api/v1/executive-visits/:id
 * @access  Private
 */
exports.getVisit = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const visit = await populateVisit(ExecutiveVisit.findById(req.params.id).select("+visitOtp"));
  if (!visit) return next(new ErrorResponse("Visit not found", 404));

  const isOwner = String(visit.customer?._id) === String(req.user.id);
  const isExec = req.user.role === "measurement_executive" && String(visit.executive?._id) === String(req.user.id);
  if (!isOwner && !isExec && !isAdmin(req.user)) return next(new ErrorResponse("Not authorized to view this visit", 403));

  const otp = visit.visitOtp;
  res.status(200).json({ success: true, data: present(visit, isOwner ? "customer" : "other", otp) });
});

/**
 * @desc    Customer cancels before the executive arrives
 * @route   PATCH /api/v1/executive-visits/:id/cancel
 * @access  Customer
 */
exports.cancelVisit = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const reason = clean(req.body?.reason, 500) || "Cancelled by customer";
  const visit = await ExecutiveVisit.findOneAndUpdate(
    { _id: req.params.id, customer: req.user.id, status: { $in: ["awaiting_payment", "pending", "assigned", "on_the_way"] } },
    {
      $set: { status: "cancelled", cancellationReason: reason },
      $push: { timeline: { status: "cancelled", message: reason, by: "customer" } },
    },
    { returnDocument: "after" }
  );
  if (!visit) return next(new ErrorResponse("This visit can no longer be cancelled", 400));

  const refunded = await refundVisitChargeToWallet(visit, "cancelled by customer");

  if (visit.executive) {
    await sendNotification({
      recipient: visit.executive,
      type: "EXECUTIVE_VISIT_CANCELLED",
      title: "Visit Cancelled",
      message: `${visit.requestId} was cancelled by the customer.`,
      data: { visitId: visit._id, targetUrl: "/executive/visits" },
    });
  }
  await sendNotification({
    recipient: "admins",
    type: "EXECUTIVE_VISIT_CANCELLED",
    title: "Executive Visit Cancelled",
    message: `${visit.requestId} was cancelled by the customer.${refunded ? ` ₹${refunded} refunded to wallet.` : ""}`,
    data: { visitId: visit._id, targetUrl: "/admin/executive-visits" },
  });
  emitVisit(visit, "visit_updated");
  res.status(200).json({ success: true, data: present(visit, "customer"), refunded });
});

// ─── Admin ───────────────────────────────────────────────────────────────────

/**
 * @desc    All visit requests with per-status counts
 * @route   GET /api/v1/executive-visits/admin/list?status=&search=
 * @access  Admin
 */
exports.adminGetVisits = asyncHandler(async (req, res) => {
  const { status, search } = req.query;
  // Unpaid requests stay hidden from admins until the customer pays
  const filter = { status: { $ne: "awaiting_payment" } };
  if (status === "open") filter.status = { $in: OPEN_STATUSES };
  else if (ExecutiveVisit.STATUSES.includes(status) && status !== "awaiting_payment") filter.status = status;
  const q = clean(search, 60);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ requestId: rx }, { contactName: rx }, { contactPhone: rx }, { "address.city": rx }];
  }

  const [visits, countsAgg] = await Promise.all([
    populateVisit(ExecutiveVisit.find(filter).sort({ createdAt: -1 }).limit(200)).lean(),
    ExecutiveVisit.aggregate([{ $match: { status: { $ne: "awaiting_payment" } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(countsAgg.map((c) => [c._id, c.n]));
  res.status(200).json({ success: true, counts, data: visits.map((v) => present(v, "admin")) });
});

/**
 * @desc    Verified executives with distance to the visit and current load
 * @route   GET /api/v1/executive-visits/admin/:id/executives
 * @access  Admin
 */
exports.adminGetExecutives = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const visit = await ExecutiveVisit.findById(req.params.id).lean();
  if (!visit) return next(new ErrorResponse("Visit not found", 404));

  const [profiles, loads] = await Promise.all([
    MeasurementExecutive.find({ verificationStatus: "verified" })
      .select("user rating availabilityStatus address currentLocation")
      .populate("user", "name phoneNumber isActive")
      .lean(),
    ExecutiveVisit.aggregate([
      { $match: { status: { $in: ["assigned", "on_the_way", "arrived"] }, executive: { $ne: null } } },
      { $group: { _id: "$executive", n: { $sum: 1 } } },
    ]),
  ]);
  const loadMap = new Map(loads.map((l) => [String(l._id), l.n]));
  const target = visit.address?.location?.coordinates;

  const data = profiles
    .filter((p) => p.user && p.user.isActive !== false)
    .map((p) => ({
      userId: p.user._id,
      name: p.user.name,
      phone: p.user.phoneNumber || "",
      rating: p.rating,
      availabilityStatus: p.availabilityStatus,
      city: p.address?.city || "",
      activeVisits: loadMap.get(String(p.user._id)) || 0,
      distanceKm: distanceKm(p.currentLocation?.coordinates, target),
    }))
    .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));

  res.status(200).json({ success: true, data });
});

/**
 * @desc    Assign (or reassign, before arrival) an executive
 * @route   PATCH /api/v1/executive-visits/admin/:id/assign
 * @access  Admin
 */
exports.adminAssign = asyncHandler(async (req, res, next) => {
  const { executiveId, note } = req.body;
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  if (!isId(executiveId)) return next(new ErrorResponse("Choose an executive", 400));

  const [visit, profile] = await Promise.all([
    ExecutiveVisit.findById(req.params.id),
    MeasurementExecutive.findOne({ user: executiveId, verificationStatus: "verified" }).populate("user", "name isActive"),
  ]);
  if (!visit) return next(new ErrorResponse("Visit not found", 404));
  if (!["pending", "assigned", "on_the_way"].includes(visit.status)) {
    return next(new ErrorResponse("An executive can only be (re)assigned before arrival", 400));
  }
  if (!profile?.user || profile.user.isActive === false) return next(new ErrorResponse("Executive is not verified or inactive", 400));

  const previous = visit.executive ? String(visit.executive) : null;
  if (previous === String(executiveId)) return next(new ErrorResponse("This executive is already assigned", 400));

  visit.executive = executiveId;
  visit.status = "assigned";
  visit.assignedAt = new Date();
  visit.startedAt = undefined;
  visit.executiveLocation = undefined;
  visit.visitOtp = newOtp();
  visit.adminNote = clean(note, 500) || visit.adminNote;
  pushTimeline(visit, "assigned", `Executive ${profile.user.name} assigned${previous ? " (reassigned)" : ""}`, "admin");
  await visit.save();

  const when = `${visit.preferredDate} ${visit.preferredTimeSlot}`;
  // Same type + socket event as normal measurement requests so the executive app rings.
  // kind: "home_visit" tells the alert to open the visit instead of calling accept/reject.
  const alertData = {
    kind: "home_visit",
    visitId: visit._id,
    requestId: visit._id,
    requestIdStr: visit.requestId,
    orderIdStr: visit.requestId,
    customerName: visit.contactName,
    customerPhone: visit.contactPhone,
    address: [visit.address?.street, visit.address?.landmark, visit.address?.city, visit.address?.zipCode].filter(Boolean).join(", "),
    scheduledDate: visit.preferredDate,
    scheduledTimeSlot: visit.preferredTimeSlot,
    earnings: visit.visitCharge,
    targetUrl: `/executive/visits/${visit._id}`,
  };
  const io = tryGetIO();
  if (io) io.to(`user_${executiveId}`).emit("new_measurement_request", alertData);

  await Promise.all([
    sendNotification({
      recipient: executiveId,
      type: "NEW_MEASUREMENT_REQUEST",
      title: "New Home Visit Assigned! 📐",
      message: `${visit.requestId}: ${visit.contactName}, ${visit.address?.city || ""} — ${when}.`,
      data: alertData,
    }),
    sendNotification({
      recipient: visit.customer,
      type: "EXECUTIVE_VISIT_ASSIGNED",
      title: "Executive Assigned",
      message: `${profile.user.name} will visit you on ${when}. Share your visit OTP when they arrive.`,
      data: { visitId: visit._id, targetUrl: `/user/executive-visit/${visit._id}` },
    }),
    previous &&
      sendNotification({
        recipient: previous,
        type: "EXECUTIVE_VISIT_UNASSIGNED",
        title: "Visit Reassigned",
        message: `${visit.requestId} has been reassigned to another executive.`,
        data: { visitId: visit._id, targetUrl: "/executive/visits" },
      }),
  ]);
  emitVisit(visit, "visit_updated");

  const populated = await populateVisit(ExecutiveVisit.findById(visit._id)).lean();
  res.status(200).json({ success: true, data: present(populated, "admin") });
});

/**
 * @desc    Reject a request that cannot be served
 * @route   PATCH /api/v1/executive-visits/admin/:id/reject
 * @access  Admin
 */
exports.adminReject = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const reason = clean(req.body?.reason, 500);
  if (reason.length < 3) return next(new ErrorResponse("Give the customer a reason", 400));

  const before = await ExecutiveVisit.findOne({ _id: req.params.id, status: { $in: ["pending", "assigned", "on_the_way"] } }).lean();
  if (!before) return next(new ErrorResponse("Only visits before arrival can be rejected", 400));
  const visit = await ExecutiveVisit.findOneAndUpdate(
    { _id: before._id, status: before.status },
    { $set: { status: "rejected", rejectionReason: reason }, $push: { timeline: { status: "rejected", message: reason, by: "admin" } } },
    { returnDocument: "after" }
  );
  if (!visit) return next(new ErrorResponse("Visit changed meanwhile — refresh and try again", 409));

  const refunded = await refundVisitChargeToWallet(visit, "request declined");

  await Promise.all([
    sendNotification({
      recipient: visit.customer,
      type: "EXECUTIVE_VISIT_REJECTED",
      title: "Visit Request Declined",
      message: `${visit.requestId}: ${reason}${refunded ? ` ₹${refunded} has been refunded to your wallet.` : ""}`,
      data: { visitId: visit._id, targetUrl: `/user/executive-visit/${visit._id}` },
    }),
    before.executive &&
      sendNotification({
        recipient: before.executive,
        type: "EXECUTIVE_VISIT_CANCELLED",
        title: "Visit Cancelled",
        message: `${visit.requestId} was cancelled by admin.`,
        data: { visitId: visit._id, targetUrl: "/executive/visits" },
      }),
  ]);
  emitVisit(visit, "visit_updated");
  res.status(200).json({ success: true, data: present(visit, "admin") });
});

// ─── Executive ───────────────────────────────────────────────────────────────

const loadOwnVisit = async (req, next, statuses) => {
  if (!isId(req.params.id)) {
    next(new ErrorResponse("Visit not found", 404));
    return null;
  }
  const visit = await ExecutiveVisit.findOne({ _id: req.params.id, executive: req.user.id }).select("+visitOtp");
  if (!visit) {
    next(new ErrorResponse("Visit not found", 404));
    return null;
  }
  if (statuses && !statuses.includes(visit.status)) {
    next(new ErrorResponse("This action is not available at the current visit stage", 400));
    return null;
  }
  return visit;
};

/**
 * @desc    Visits assigned to the logged-in executive
 * @route   GET /api/v1/executive-visits/partner/list
 * @access  Measurement executive
 */
exports.executiveGetVisits = asyncHandler(async (req, res) => {
  const visits = await populateVisit(ExecutiveVisit.find({ executive: req.user.id }).sort({ preferredDate: 1, createdAt: -1 }).limit(200)).lean();
  res.status(200).json({ success: true, data: visits.map((v) => present(v, "executive")) });
});

/**
 * @desc    Executive starts travelling — live location sharing begins
 * @route   PATCH /api/v1/executive-visits/partner/:id/start
 */
exports.executiveStart = asyncHandler(async (req, res, next) => {
  const visit = await loadOwnVisit(req, next, ["assigned"]);
  if (!visit) return;
  visit.status = "on_the_way";
  visit.startedAt = new Date();
  pushTimeline(visit, "on_the_way", "Executive is on the way", "executive");
  await visit.save();

  await sendNotification({
    recipient: visit.customer,
    type: "EXECUTIVE_VISIT_ON_THE_WAY",
    title: "Executive On The Way",
    message: "Your measurement executive has started. Track them live in the app.",
    data: { visitId: visit._id, targetUrl: `/user/executive-visit/${visit._id}` },
  });
  emitVisit(visit, "visit_updated");
  res.status(200).json({ success: true, data: present(visit, "executive") });
});

/**
 * @desc    Live location ping from the executive (every few seconds while travelling)
 * @route   POST /api/v1/executive-visits/partner/:id/location
 */
exports.executiveLocation = asyncHandler(async (req, res, next) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return next(new ErrorResponse("Invalid location", 400));
  }
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));

  const now = new Date();
  const visit = await ExecutiveVisit.findOneAndUpdate(
    { _id: req.params.id, executive: req.user.id, status: { $in: ["on_the_way", "arrived"] } },
    { $set: { executiveLocation: { latitude: lat, longitude: lng, updatedAt: now } } },
    { returnDocument: "after" }
  ).select("_id status");
  if (!visit) return next(new ErrorResponse("Location sharing is only active during a visit", 400));

  MeasurementExecutive.updateOne({ user: req.user.id }, { currentLocation: { type: "Point", coordinates: [lng, lat] } }).catch(() => {});
  emitVisit(visit, "visit_location", { latitude: lat, longitude: lng, updatedAt: now });
  res.status(200).json({ success: true });
});

/**
 * @desc    Executive reached — verified with the customer's visit OTP
 * @route   PATCH /api/v1/executive-visits/partner/:id/arrive
 */
exports.executiveArrive = asyncHandler(async (req, res, next) => {
  const visit = await loadOwnVisit(req, next, ["on_the_way"]);
  if (!visit) return;
  const otp = String(req.body?.otp || "").trim();
  const expected = String(visit.visitOtp || "");
  const ok = otp.length === expected.length && expected && crypto.timingSafeEqual(Buffer.from(otp), Buffer.from(expected));
  if (!ok) return next(new ErrorResponse("Wrong OTP — ask the customer for the 4-digit visit OTP", 400));

  visit.status = "arrived";
  visit.arrivedAt = new Date();
  pushTimeline(visit, "arrived", "Executive reached and verified with OTP", "executive");
  await visit.save();
  emitVisit(visit, "visit_updated");
  res.status(200).json({ success: true, data: present(visit, "executive") });
});


const cleanMeasurements = (fields, raw) => {
  const out = {};
  for (const f of Array.isArray(fields) ? fields : []) {
    if (!f || f.type === "heading" || !f.key) continue;
    const v = raw?.[f.key];
    if (v !== undefined && v !== null && String(v).trim() !== "") out[String(f.key).slice(0, 40)] = String(v).trim().slice(0, 30);
  }
  return out;
};

/**
 * @desc    Executive places a stitching-service order or a bridal booking for the customer
 * @route   POST /api/v1/executive-visits/partner/:id/orders
 * @body    { kind: "service", serviceId, quantity, fabricSource, deliveryType, measurementFields, measurements, notes }
 *          { kind: "bridal", items:[{outfitId, quantity, fabricSource, fabricId, measurements, notes}], trialDate, trialTimeSlot, requestedDeliveryDate, notes }
 */
exports.executivePlaceOrder = asyncHandler(async (req, res, next) => {
  const visit = await loadOwnVisit(req, next, ["arrived"]);
  if (!visit) return;
  const { kind } = req.body;
  const executive = await User.findById(req.user.id).select("name").lean();
  const byLine = `Placed by measurement executive ${executive?.name || ""} during visit ${visit.requestId}`.trim();

  let entry;
  if (kind === "service") {
    const { serviceId, quantity, fabricSource, deliveryType, measurementFields, measurements, notes, categoryId, garmentType } = req.body;
    if (!isId(serviceId)) return next(new ErrorResponse("Choose a service", 400));
    const qty = Math.floor(Number(quantity) || 1);
    if (qty < 1 || qty > 20) return next(new ErrorResponse("Quantity must be 1–20", 400));

    const fields = (Array.isArray(measurementFields) ? measurementFields : []).slice(0, 60).map((f) => ({
      type: f?.type === "heading" ? "heading" : "field",
      key: clean(f?.key, 40),
      label: clean(f?.label, 80),
      isRequired: f?.isRequired !== false,
    })).filter((f) => f.key && f.label);
    const m = cleanMeasurements(fields, measurements);
    const missing = fields.filter((f) => f.type !== "heading" && f.isRequired && !m[f.key]).map((f) => f.label);
    if (!Object.keys(m).length) return next(new ErrorResponse("Enter the measurements you took", 400));
    if (missing.length) return next(new ErrorResponse(`Fill ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}`, 400));

    const addr = visit.address || {};
    const { payload } = await invokeAsCustomer(require("../../orders/controllers/order.controller.js").createOrder, visit.customer, {
      items: [
        {
          service: serviceId,
          quantity: qty,
          fabricSource: fabricSource === "platform" ? "platform" : "customer",
          deliveryType: deliveryType === "express" ? "express" : "standard",
          measurements: {
            type: "self",
            ...m,
            measurementLayout: fields,
            garmentType: clean(garmentType, 80) || undefined,
            categoryId: isId(categoryId) ? categoryId : undefined,
            notes: [clean(notes, 300), "Measured at home by Sewzella executive"].filter(Boolean).join(" — "),
            takenByExecutive: String(req.user.id),
          },
        },
      ],
      totalAmount: 0, // server computes the authoritative total
      deliveryAddress: {
        receiverName: addr.receiverName || visit.contactName,
        phone: addr.phone || visit.contactPhone,
        street: addr.street,
        city: addr.city,
        state: addr.state,
        zipCode: addr.zipCode,
        location: addr.location,
      },
      isMeasurementHome: false,
      specialInstructions: byLine,
    });
    const order = payload?.data;
    if (!order?._id) return next(new ErrorResponse("Order could not be placed", 500));
    await Order.updateOne({ _id: order._id }, { $set: { executiveVisit: visit._id, placedByExecutive: req.user.id } });

    const populated = await Order.findById(order._id).populate("items.service", "title").select("orderId totalAmount items").lean();
    entry = {
      kind: "service",
      order: order._id,
      reference: order.orderId,
      title: populated?.items?.[0]?.service?.title || clean(garmentType, 80) || "Stitching order",
      amount: order.totalAmount,
    };
    entry.items = [{ title: entry.title, quantity: qty, measurements: m, measurementLayout: fields, notes: clean(notes, 300) || undefined }];
  } else if (kind === "bridal") {
    const { items, trialDate, trialTimeSlot, requestedDeliveryDate, notes } = req.body;
    if (!visit.addressId) return next(new ErrorResponse("Visit has no saved address to book against", 400));
    const { payload } = await invokeAsCustomer(require("../../bridal/controllers/bridalBooking.controller.js").createBooking, visit.customer, {
      items: (Array.isArray(items) ? items : []).slice(0, 20),
      measurementMode: "self",
      trialSchedule: "common",
      trialDate,
      trialTimeSlot,
      requestedDeliveryDate,
      addressId: String(visit.addressId),
      notes: [clean(notes, 800), byLine].filter(Boolean).join("\n"),
      saveMeasurements: true,
    });
    const booking = payload?.data;
    if (!booking?._id) return next(new ErrorResponse("Bridal booking could not be placed", 500));
    await BridalBooking.updateOne({ _id: booking._id }, { $set: { executiveVisit: visit._id } });
    entry = {
      kind: "bridal",
      bridalBooking: booking._id,
      reference: booking.bookingId,
      title: (booking.items || []).map((i) => i.outfitName).join(", ").slice(0, 120) || "Bridal booking",
      amount: booking.pricing?.totalAmount,
      items: Array.from(booking.items || [], (i) => ({
        title: i.outfitName,
        quantity: i.quantity,
        measurements: i.measurements || {},
        measurementLayout: i.measurementFields || [],
      })),
    };
  } else {
    return next(new ErrorResponse("Choose stitching or bridal", 400));
  }

  visit.placedOrders.push(entry);
  pushTimeline(visit, "arrived", `Order ${entry.reference} placed (${entry.title})`, "executive");
  await visit.save();

  await sendNotification({
    recipient: visit.customer,
    type: "EXECUTIVE_ORDER_PLACED",
    title: entry.kind === "bridal" ? "Bridal Booking Placed For You" : "Order Placed For You",
    message:
      entry.kind === "bridal"
        ? `${entry.reference}: your executive booked ${entry.title}. Admin will review it, then you pay the advance.`
        : `${entry.reference}: your executive placed ${entry.title}. Pay once the tailor accepts.`,
    data: {
      visitId: visit._id,
      targetUrl: entry.kind === "bridal" ? `/user/bridal/bookings/${entry.bridalBooking}` : `/user/orders/${entry.order}/track`,
    },
  });
  emitVisit(visit, "visit_updated");
  res.status(201).json({ success: true, data: present(visit, "executive"), placed: entry });
});

/**
 * @desc    Close the visit; when a visit charge applies it must be confirmed as received
 * @route   PATCH /api/v1/executive-visits/partner/:id/complete
 * @body    { paymentMethod: "cash" | "upi", paymentConfirmed: true, note }
 */
exports.executiveComplete = asyncHandler(async (req, res, next) => {
  const visit = await loadOwnVisit(req, next, ["arrived"]);
  if (!visit) return;
  const { paymentMethod, paymentConfirmed, note } = req.body;

  const paidOnline = isPaidOnline(visit);
  if (paidOnline) {
    // Customer already paid in the app — nothing to collect; the executive is paid to their wallet below
    visit.visitChargePayment.confirmedAt = new Date();
  } else if (visit.visitCharge > 0) {
    // Older requests booked before online payment: executive collects it
    if (!["cash", "upi"].includes(paymentMethod) || paymentConfirmed !== true) {
      return next(new ErrorResponse(`Collect the visit charge of ₹${visit.visitCharge} and confirm it first`, 400));
    }
    visit.visitChargePayment.method = paymentMethod;
    visit.visitChargePayment.status = "paid";
    visit.visitChargePayment.confirmedAt = new Date();
  } else {
    visit.visitChargePayment.method = "waived";
    visit.visitChargePayment.confirmedAt = new Date();
  }

  visit.status = "completed";
  visit.completedAt = new Date();
  visit.executiveNote = clean(note, 1000) || visit.executiveNote;
  pushTimeline(
    visit,
    "completed",
    `Visit completed — ${visit.placedOrders.length} order(s) placed${
      paidOnline ? `, ₹${visit.visitCharge} paid online` : visit.visitCharge > 0 ? `, ₹${visit.visitCharge} collected by ${paymentMethod}` : ""
    }`,
    "executive"
  );
  await visit.save();

  if (paidOnline) {
    try {
      await creditExecutiveForVisit(visit);
    } catch (e) {
      console.error(`ExecutiveVisit ${visit.requestId}: executive payout failed:`, e.message);
    }
  }

  await Promise.all([
    sendNotification({
      recipient: visit.customer,
      type: "EXECUTIVE_VISIT_COMPLETED",
      title: "Visit Completed",
      message: visit.placedOrders.length
        ? `${visit.placedOrders.length} order(s) were placed for you. Track them in the app.`
        : "Thank you! Your measurement visit is complete.",
      data: { visitId: visit._id, targetUrl: `/user/executive-visit/${visit._id}` },
    }),
    sendNotification({
      recipient: "admins",
      type: "EXECUTIVE_VISIT_COMPLETED",
      title: "Executive Visit Completed",
      message: `${visit.requestId}: ${visit.placedOrders.length} order(s) placed.`,
      data: { visitId: visit._id, targetUrl: "/admin/executive-visits" },
    }),
  ]);
  emitVisit(visit, "visit_updated");
  res.status(200).json({ success: true, data: present(visit, "executive") });
});

exports.getVisitCharge = getVisitCharge;
exports.applyVisitPayment = applyVisitPayment;
