const mongoose = require("mongoose");
const BridalBooking = require("../../../models/BridalBooking.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const { getBridalConfig } = require("./bridalOutfit.controller.js");
const { computeBridalPricing, todayIST, isDateStr } = require("../utils/bridalPricing.js");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const CUSTOMER_URL = (b) => `/user/bridal/bookings/${b._id}`;

const loadForReview = async (id, next) => {
  if (!isId(id)) {
    next(new ErrorResponse("Booking not found", 404));
    return null;
  }
  const booking = await BridalBooking.findById(id);
  if (!booking) {
    next(new ErrorResponse("Booking not found", 404));
    return null;
  }
  return booking;
};

// Visit charge / adjustment / note from the admin review form; reprices the booking
const applyReviewPricing = async (booking, body) => {
  const visitCharge = booking.measurementMode === "home_visit" ? Math.max(0, Number(body.visitCharge) || 0) : 0;
  const adjustment = Number(body.adjustment) || 0;
  const config = await getBridalConfig();
  booking.pricing = computeBridalPricing({
    items: booking.items,
    platformFee: booking.pricing?.platformFee ?? config.platformFee,
    visitCharge,
    adjustment,
    advancePercentage: config.advancePercentage,
  });
  if (typeof body.adminNote === "string") booking.adminNote = body.adminNote.trim().slice(0, 500);
};

const validateReviewBody = (booking, body) => {
  if (booking.measurementMode === "home_visit") {
    const vc = Number(body.visitCharge);
    if (body.visitCharge === undefined || body.visitCharge === "" || !Number.isFinite(vc) || vc < 0) {
      return "Enter the home visit charge (0 if free)";
    }
  }
  if (body.adjustment !== undefined && body.adjustment !== "" && !Number.isFinite(Number(body.adjustment))) {
    return "Adjustment must be a number";
  }
  return null;
};

const TEAM_EDITABLE = ["confirmed", "team_assigned", "in_progress", "fitting", "ready"];

/**
 * @desc    Approved tailors / measurement executives / delivery partners for assignment
 * @route   GET /api/v1/bridal/admin/team-options
 * @access  Admin
 */
exports.adminGetTeamOptions = asyncHandler(async (req, res) => {
  const Tailor = require("../../../models/Tailor.js");
  const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
  const Delivery = require("../../../models/Delivery.js");
  const User = require("../../../models/User.js");

  const [tailors, executives, deliveryUsers] = await Promise.all([
    Tailor.find({ registrationStatus: "verified" }).select("user shopName rating address").populate("user", "name phoneNumber isActive").lean(),
    MeasurementExecutive.find({ verificationStatus: "verified" }).select("user rating availabilityStatus address").populate("user", "name phoneNumber isActive").lean(),
    User.find({ role: "delivery", isVerified: true, isActive: { $ne: false } }).select("name phoneNumber").lean(),
  ]);
  const deliveryProfiles = await Delivery.find({ user: { $in: deliveryUsers.map((u) => u._id) } })
    .select("user vehicleType status isAvailable rating")
    .lean();
  const profileByUser = new Map(deliveryProfiles.map((p) => [String(p.user), p]));

  res.status(200).json({
    success: true,
    data: {
      tailors: tailors
        .filter((t) => t.user && t.user.isActive !== false)
        .map((t) => ({ userId: t.user._id, tailorId: t._id, name: t.shopName || t.user.name, ownerName: t.user.name, phone: t.user.phoneNumber, rating: t.rating })),
      executives: executives
        .filter((e) => e.user && e.user.isActive !== false)
        .map((e) => ({ userId: e.user._id, name: e.user.name, phone: e.user.phoneNumber, rating: e.rating, online: e.availabilityStatus === "online" })),
      deliveryPartners: deliveryUsers.map((u) => {
        const p = profileByUser.get(String(u._id));
        return { userId: u._id, name: u.name, phone: u.phoneNumber, rating: p?.rating, vehicleType: p?.vehicleType, available: p ? p.isAvailable !== false && p.status !== "inactive" : true };
      }),
    },
  });
});

/**
 * @desc    Assign tailor per outfit + measurement executive + delivery partner
 * @route   PATCH /api/v1/bridal/admin/bookings/:id/assign
 *          { items: [{ itemId, tailorUserId }], executiveId?, deliveryPartnerId }
 * @access  Admin
 */
exports.adminAssignTeam = asyncHandler(async (req, res, next) => {
  const booking = await loadForReview(req.params.id, next);
  if (!booking) return;
  if (!TEAM_EDITABLE.includes(booking.status)) {
    return next(new ErrorResponse("Team can be assigned only after the advance is paid", 400));
  }

  const Tailor = require("../../../models/Tailor.js");
  const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
  const User = require("../../../models/User.js");
  const { items = [], executiveId, deliveryPartnerId } = req.body || {};

  // Tailor for every outfit
  const tailorByItem = new Map((Array.isArray(items) ? items : []).map((i) => [String(i.itemId), String(i.tailorUserId || "")]));
  const tailorIds = [...new Set([...tailorByItem.values()].filter(isId))];
  const validTailors = await Tailor.find({ user: { $in: tailorIds }, registrationStatus: "verified" }).select("user shopName").lean();
  const tailorMap = new Map(validTailors.map((t) => [String(t.user), t]));
  for (const it of booking.items) {
    const tid = tailorByItem.get(String(it._id));
    if (!tid || !tailorMap.has(tid)) return next(new ErrorResponse(`Select a verified tailor for ${it.outfitName}`, 400));
  }

  // Executive only when the customer booked a home visit
  let executive = null;
  if (booking.measurementMode === "home_visit") {
    if (!isId(executiveId)) return next(new ErrorResponse("Select a measurement executive for the home visit", 400));
    executive = await MeasurementExecutive.findOne({ user: executiveId, verificationStatus: "verified" }).lean();
    if (!executive) return next(new ErrorResponse("Selected executive is not verified", 400));
  }

  if (!isId(deliveryPartnerId)) return next(new ErrorResponse("Select a delivery partner", 400));
  const deliveryUser = await User.findOne({ _id: deliveryPartnerId, role: "delivery", isVerified: true }).select("_id name").lean();
  if (!deliveryUser) return next(new ErrorResponse("Selected delivery partner is not approved", 400));

  // Who changed — so only newly assigned people get notified on reassignment
  const prevTailors = new Set(booking.items.map((i) => String(i.tailor || "")));
  const prevExec = String(booking.executive || "");
  const prevDelivery = String(booking.deliveryPartner || "");
  const firstAssignment = booking.status === "confirmed";

  for (const it of booking.items) it.tailor = tailorByItem.get(String(it._id));
  booking.executive = executive ? executive.user : null;
  booking.deliveryPartner = deliveryUser._id;
  if (firstAssignment) booking.status = "team_assigned";
  const teamText = [
    [...new Set(booking.items.map((i) => tailorMap.get(String(i.tailor))?.shopName).filter(Boolean))].join(", "),
    executive ? "measurement executive" : null,
    "delivery partner",
  ].filter(Boolean).join(" · ");
  booking.timeline.push({
    status: booking.status,
    message: firstAssignment ? `Team assigned: ${teamText}` : `Team updated: ${teamText}`,
    by: "admin",
  });
  await booking.save();

  const notify = (recipient, title, message, targetUrl) =>
    sendNotification({ recipient, type: "BRIDAL_TEAM_ASSIGNED", title, message, data: { bookingId: booking._id, targetUrl } });
  const jobs = [];
  for (const tid of new Set(booking.items.map((i) => String(i.tailor)))) {
    if (prevTailors.has(tid)) continue;
    const outfits = booking.items.filter((i) => String(i.tailor) === tid).map((i) => `${i.outfitName} ×${i.quantity}`).join(", ");
    jobs.push(notify(tid, "New bridal order assigned", `${booking.bookingId}: ${outfits}. Deliver by ${booking.confirmedDeliveryDate}.`, "/partner/bridal-orders"));
  }
  if (executive && String(executive.user) !== prevExec) {
    jobs.push(notify(executive.user, "Bridal home visit assigned", `${booking.bookingId}: visit on ${booking.homeVisit.date}, ${booking.homeVisit.timeSlot} in ${booking.address.city}.`, "/executive/bridal-visits"));
  }
  if (String(deliveryUser._id) !== prevDelivery) {
    jobs.push(notify(deliveryUser._id, "Bridal booking assigned", `${booking.bookingId}: you'll handle pickup & delivery in ${booking.address.city}.`, "/delivery/bridal"));
  }
  jobs.push(
    notify(
      booking.customer,
      firstAssignment ? "Your bridal team is assigned!" : "Your bridal team was updated",
      `${booking.bookingId}: tap to see your tailor${executive ? ", measurement executive" : ""} and delivery partner.`,
      `/user/bridal/bookings/${booking._id}`
    )
  );
  await Promise.all(jobs);

  res.status(200).json({ success: true, data: booking });
});

/**
 * @desc    All bridal bookings with per-status counts
 * @route   GET /api/v1/bridal/admin/bookings?status=&search=
 * @access  Admin
 */
exports.adminGetBookings = asyncHandler(async (req, res) => {
  const { status, search } = req.query;
  const query = {};
  if (status) query.status = { $in: String(status).split(",") };
  if (search && String(search).trim()) {
    const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ bookingId: rx }, { "address.receiverName": rx }, { "address.phone": rx }, { "address.city": rx }];
  }

  const [bookings, counts] = await Promise.all([
    BridalBooking.find(query)
      .populate("customer", "name phoneNumber email")
      .select("-items.measurementFields -items.measurements -timeline")
      .sort({ createdAt: -1 })
      .limit(300)
      .lean(),
    BridalBooking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
  ]);

  res.status(200).json({
    success: true,
    count: bookings.length,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    data: bookings.map((b) => (b.customer ? { ...b, customer: { ...b.customer, phone: b.customer.phoneNumber } } : b)),
  });
});

/**
 * @desc    Accept the request as-is (requested delivery date) → customer pays advance
 * @route   PATCH /api/v1/bridal/admin/bookings/:id/accept
 * @access  Admin
 */
exports.adminAcceptBooking = asyncHandler(async (req, res, next) => {
  const booking = await loadForReview(req.params.id, next);
  if (!booking) return;
  if (booking.status !== "pending_review") return next(new ErrorResponse("Only new requests can be accepted", 400));
  const err = validateReviewBody(booking, req.body);
  if (err) return next(new ErrorResponse(err, 400));

  await applyReviewPricing(booking, req.body);
  booking.confirmedDeliveryDate = booking.requestedDeliveryDate;
  booking.status = "awaiting_payment";
  booking.timeline.push({
    status: "awaiting_payment",
    message: `Request accepted. Pay ₹${booking.pricing.advanceAmount} advance to confirm.`,
    by: "admin",
  });
  await booking.save();

  await sendNotification({
    recipient: booking.customer,
    type: "BRIDAL_BOOKING_ACCEPTED",
    title: "Bridal booking accepted!",
    message: `${booking.bookingId} is accepted for ${booking.confirmedDeliveryDate}. Pay ₹${booking.pricing.advanceAmount} advance to confirm.`,
    data: { bookingId: booking._id, targetUrl: CUSTOMER_URL(booking) },
  });

  res.status(200).json({ success: true, data: booking });
});

/**
 * @desc    Requested date not possible → propose another delivery date for customer approval
 * @route   PATCH /api/v1/bridal/admin/bookings/:id/propose-date
 * @access  Admin
 */
exports.adminProposeDate = asyncHandler(async (req, res, next) => {
  const booking = await loadForReview(req.params.id, next);
  if (!booking) return;
  if (booking.status !== "pending_review") return next(new ErrorResponse("Only new requests can get a new date", 400));

  const { deliveryDate, message } = req.body;
  if (!isDateStr(deliveryDate) || deliveryDate <= todayIST()) return next(new ErrorResponse("Choose a future delivery date", 400));
  if (deliveryDate === booking.requestedDeliveryDate) return next(new ErrorResponse("That is the customer's date — accept the request instead", 400));
  const err = validateReviewBody(booking, req.body);
  if (err) return next(new ErrorResponse(err, 400));

  await applyReviewPricing(booking, req.body);
  booking.adminProposal = {
    deliveryDate,
    message: typeof message === "string" ? message.trim().slice(0, 500) : "",
    proposedAt: new Date(),
    customerResponse: "pending",
    respondedAt: null,
  };
  booking.status = "date_proposed";
  booking.timeline.push({
    status: "date_proposed",
    message: `Requested date not available. Admin proposed delivery by ${deliveryDate}.`,
    by: "admin",
  });
  await booking.save();

  await sendNotification({
    recipient: booking.customer,
    type: "BRIDAL_DATE_PROPOSED",
    title: "New delivery date proposed",
    message: `For ${booking.bookingId} we can deliver by ${deliveryDate}. Please accept or decline.`,
    data: { bookingId: booking._id, targetUrl: CUSTOMER_URL(booking) },
  });

  res.status(200).json({ success: true, data: booking });
});

/**
 * @desc    Reject the request with a reason
 * @route   PATCH /api/v1/bridal/admin/bookings/:id/reject
 * @access  Admin
 */
exports.adminRejectBooking = asyncHandler(async (req, res, next) => {
  const booking = await loadForReview(req.params.id, next);
  if (!booking) return;
  if (!["pending_review", "date_proposed", "awaiting_payment"].includes(booking.status)) {
    return next(new ErrorResponse("This booking can't be rejected now", 400));
  }
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : "";
  if (!reason) return next(new ErrorResponse("Please give a reason", 400));

  booking.status = "rejected";
  booking.rejectionReason = reason;
  booking.timeline.push({ status: "rejected", message: `Request rejected: ${reason}`, by: "admin" });
  await booking.save();

  await sendNotification({
    recipient: booking.customer,
    type: "BRIDAL_BOOKING_REJECTED",
    title: "Bridal booking not accepted",
    message: `${booking.bookingId}: ${reason}`,
    data: { bookingId: booking._id, targetUrl: CUSTOMER_URL(booking) },
  });

  res.status(200).json({ success: true, data: booking });
});
