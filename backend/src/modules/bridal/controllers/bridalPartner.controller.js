const mongoose = require("mongoose");
const BridalBooking = require("../../../models/BridalBooking.js");
const Tailor = require("../../../models/Tailor.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");

const { ITEM_STAGES, WORK_STATUSES, deriveWorkStatus, needsFabricPickup } = BridalBooking;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const STAGE_LABEL = { pending: "Not started", in_progress: "In Progress", fitting: "Fitting", ready: "Ready" };
const VISIBLE_TO_PARTNERS = [...WORK_STATUSES, "out_for_delivery", "delivered"];
const customerUrl = (b) => `/user/bridal/bookings/${b._id}`;

const notifyAdmins = (booking, type, title, message) =>
  sendNotification({ recipient: "admins", type, title, message, data: { bookingId: booking._id, targetUrl: "/admin/bridal-bookings" } });

// Shop name + address for each tailor user id
const tailorShops = async (userIds) => {
  const shops = await Tailor.find({ user: { $in: userIds } }).select("user shopName location").lean();
  return new Map(
    shops.map((s) => [
      String(s.user),
      {
        shopName: s.shopName,
        address: [s.location?.address, s.location?.city, s.location?.state, s.location?.pincode].filter(Boolean).join(", "),
        coordinates: s.location?.coordinates || null,
      },
    ])
  );
};

const itemView = (it, { withMeasurements = true } = {}) => ({
  _id: it._id,
  outfitName: it.outfitName,
  outfitImage: it.outfitImage,
  quantity: it.quantity,
  fabricSource: it.fabricSource,
  fabricName: it.fabricName,
  fabricImage: it.fabricImage,
  trialDate: it.trialDate,
  trialTimeSlot: it.trialTimeSlot,
  notes: it.notes,
  progress: it.progress || "pending",
  pendingProgress: it.pendingProgress?.status ? it.pendingProgress : null,
  lastRejection: [...(it.progressHistory || [])].reverse().find((h) => h.result === "rejected") || null,
  ...(withMeasurements ? { measurementFields: it.measurementFields, measurements: it.measurements } : {}),
});

/* ═════════════════════════════ TAILOR ═════════════════════════════ */

/**
 * @desc    Bridal outfits assigned to the logged-in tailor
 * @route   GET /api/v1/bridal/partner/tailor/jobs
 * @access  Private (Tailor)
 */
exports.tailorGetJobs = asyncHandler(async (req, res) => {
  const me = String(req.user.id);
  const bookings = await BridalBooking.find({ "items.tailor": req.user.id, status: { $in: VISIBLE_TO_PARTNERS } })
    .populate("customer", "name")
    .sort({ confirmedDeliveryDate: 1 })
    .lean();

  const data = bookings.map((b) => ({
    _id: b._id,
    bookingId: b.bookingId,
    status: b.status,
    customerName: b.customer?.name || b.address?.receiverName,
    city: b.address?.city,
    deliveryDate: b.confirmedDeliveryDate,
    trialSchedule: b.trialSchedule,
    trialDate: b.trialDate,
    trialTimeSlot: b.trialTimeSlot,
    measurementMode: b.measurementMode,
    measurementsReady: b.measurementMode === "self" || b.homeVisit?.status === "completed",
    fabricPickupStatus: needsFabricPickup(b) ? b.fabricPickup?.status || "pending" : null,
    notes: b.notes,
    items: b.items.filter((i) => String(i.tailor) === me).map((i) => itemView(i)),
  }));

  res.status(200).json({ success: true, count: data.length, data });
});

/**
 * @desc    Tailor marks an outfit's next stage — waits for admin verification
 * @route   POST /api/v1/bridal/partner/tailor/jobs/:id/items/:itemId/progress  { status, note }
 * @access  Private (Tailor)
 */
exports.tailorRequestProgress = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await BridalBooking.findOne({ _id: req.params.id, "items.tailor": req.user.id });
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  if (!WORK_STATUSES.includes(booking.status)) return next(new ErrorResponse("This booking is not in the stitching stage", 400));

  const item = booking.items.id(req.params.itemId);
  if (!item || String(item.tailor) !== String(req.user.id)) return next(new ErrorResponse("Outfit not found", 404));
  if (item.pendingProgress?.status) return next(new ErrorResponse("Your last update is still waiting for admin approval", 400));

  const current = ITEM_STAGES.indexOf(item.progress || "pending");
  const expected = ITEM_STAGES[current + 1];
  const { status } = req.body || {};
  if (!expected) return next(new ErrorResponse("This outfit is already marked ready", 400));
  if (status !== expected) return next(new ErrorResponse(`Next step is "${STAGE_LABEL[expected]}"`, 400));

  if (status === "in_progress") {
    if (booking.measurementMode === "home_visit" && booking.homeVisit?.status !== "completed") {
      return next(new ErrorResponse("Measurements from the home visit are not in yet", 400));
    }
    if (item.fabricSource === "customer" && booking.fabricPickup?.status !== "delivered_to_tailor") {
      return next(new ErrorResponse("The customer's fabric hasn't been delivered to you yet", 400));
    }
  }

  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : "";
  item.pendingProgress = { status, note, requestedAt: new Date() };
  await booking.save();

  await notifyAdmins(
    booking,
    "BRIDAL_PROGRESS_REQUEST",
    "Bridal progress needs verification",
    `${booking.bookingId}: ${item.outfitName} marked "${STAGE_LABEL[status]}" by the tailor.${note ? ` Note: ${note}` : ""}`
  );

  res.status(200).json({ success: true, data: itemView(item) });
});

/* ═════════════════════════════ ADMIN VERIFY ═════════════════════════════ */

/**
 * @desc    Admin approves / rejects the tailor's progress update
 * @route   PATCH /api/v1/bridal/admin/bookings/:id/items/:itemId/verify  { approve, note }
 * @access  Admin
 */
exports.adminVerifyProgress = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Booking not found", 404));
  const booking = await BridalBooking.findById(req.params.id);
  if (!booking) return next(new ErrorResponse("Booking not found", 404));
  const item = booking.items.id(req.params.itemId);
  if (!item?.pendingProgress?.status) return next(new ErrorResponse("No update waiting for verification", 400));

  const approve = req.body?.approve === true;
  const adminNote = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : "";
  if (!approve && !adminNote) return next(new ErrorResponse("Tell the tailor why the update was rejected", 400));

  const requested = item.pendingProgress.status;
  item.progressHistory.push({ status: requested, note: item.pendingProgress.note, result: approve ? "approved" : "rejected", adminNote });
  item.pendingProgress = { status: null, note: "", requestedAt: null };

  const prevStatus = booking.status;
  if (approve) {
    item.progress = requested;
    if (WORK_STATUSES.includes(booking.status)) booking.status = deriveWorkStatus(booking.items);
    booking.timeline.push({ status: booking.status, message: `${item.outfitName}: ${STAGE_LABEL[requested]}`, by: "admin" });
  }
  await booking.save();

  const jobs = [
    sendNotification({
      recipient: item.tailor,
      type: "BRIDAL_PROGRESS_VERIFIED",
      title: approve ? "Bridal update approved" : "Bridal update not approved",
      message: approve
        ? `${booking.bookingId}: ${item.outfitName} is now "${STAGE_LABEL[requested]}".`
        : `${booking.bookingId}: ${item.outfitName} "${STAGE_LABEL[requested]}" was not approved. ${adminNote}`,
      data: { bookingId: booking._id, targetUrl: "/partner/bridal-orders" },
    }),
  ];
  if (approve) {
    jobs.push(
      sendNotification({
        recipient: booking.customer,
        type: "BRIDAL_PROGRESS",
        title: booking.status !== prevStatus ? `Your bridal order: ${STAGE_LABEL[booking.status] || "update"}` : "Bridal order update",
        message: `${booking.bookingId}: ${item.outfitName} is ${STAGE_LABEL[requested].toLowerCase()}.`,
        data: { bookingId: booking._id, targetUrl: customerUrl(booking) },
      })
    );
    if (booking.status === "ready" && prevStatus !== "ready" && booking.deliveryPartner) {
      jobs.push(
        sendNotification({
          recipient: booking.deliveryPartner,
          type: "BRIDAL_READY_FOR_DELIVERY",
          title: "Bridal outfits ready for delivery",
          message: `${booking.bookingId}: collect from the tailor and deliver to ${booking.address.city}.`,
          data: { bookingId: booking._id, targetUrl: "/delivery/bridal" },
        })
      );
    }
  }
  await Promise.all(jobs);

  res.status(200).json({ success: true, data: booking });
});

/* ═════════════════════════════ MEASUREMENT EXECUTIVE ═════════════════════════════ */

/**
 * @desc    Bridal home visits assigned to the executive
 * @route   GET /api/v1/bridal/partner/executive/visits
 * @access  Private (Measurement executive)
 */
exports.executiveGetVisits = asyncHandler(async (req, res) => {
  const bookings = await BridalBooking.find({ executive: req.user.id, measurementMode: "home_visit", status: { $in: VISIBLE_TO_PARTNERS } })
    .populate("customer", "name phoneNumber")
    .sort({ "homeVisit.date": 1 })
    .lean();

  const data = bookings.map((b) => ({
    _id: b._id,
    bookingId: b.bookingId,
    status: b.status,
    visit: b.homeVisit,
    customer: { name: b.customer?.name || b.address?.receiverName, phone: b.address?.phone || b.customer?.phoneNumber },
    address: b.address,
    notes: b.notes,
    // Measurements stay editable until a tailor starts stitching
    editable: b.items.every((i) => (i.progress || "pending") === "pending" && !i.pendingProgress?.status),
    items: b.items.map((i) => itemView(i)),
  }));

  res.status(200).json({ success: true, count: data.length, data });
});

/**
 * @desc    Executive submits measurements taken at the home visit
 * @route   POST /api/v1/bridal/partner/executive/visits/:id/measurements  { items: [{ itemId, measurements }] }
 * @access  Private (Measurement executive)
 */
exports.executiveSubmitMeasurements = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next(new ErrorResponse("Visit not found", 404));
  const booking = await BridalBooking.findOne({ _id: req.params.id, executive: req.user.id, measurementMode: "home_visit" });
  if (!booking) return next(new ErrorResponse("Visit not found", 404));
  if (!WORK_STATUSES.includes(booking.status)) return next(new ErrorResponse("This booking is not open for measurements", 400));
  if (booking.items.some((i) => (i.progress || "pending") !== "pending" || i.pendingProgress?.status)) {
    return next(new ErrorResponse("Stitching has started — measurements can't be changed now", 400));
  }

  const byItem = new Map((Array.isArray(req.body?.items) ? req.body.items : []).map((x) => [String(x.itemId), x.measurements || {}]));
  for (const it of booking.items) {
    const raw = byItem.get(String(it._id)) || {};
    const clean = {};
    for (const f of it.measurementFields || []) {
      if (f.type === "heading") continue;
      const v = raw[f.key];
      if (v !== undefined && v !== null && String(v).trim() !== "") clean[f.key] = String(v).trim().slice(0, 30);
      else if (f.isRequired !== false) return next(new ErrorResponse(`${it.outfitName}: enter ${f.label}`, 400));
    }
    it.measurements = clean;
    it.markModified("measurements");
  }

  const firstTime = booking.homeVisit.status !== "completed";
  booking.homeVisit.status = "completed";
  booking.homeVisit.completedAt = new Date();
  booking.timeline.push({ status: booking.status, message: firstTime ? "Measurements taken at home visit" : "Measurements updated by executive", by: "executive" });
  await booking.save();

  const tailorIds = [...new Set(booking.items.map((i) => String(i.tailor || "")).filter(Boolean))];
  await Promise.all([
    notifyAdmins(booking, "BRIDAL_MEASUREMENTS_DONE", "Bridal measurements submitted", `${booking.bookingId}: home visit measurements are in.`),
    sendNotification({
      recipient: booking.customer,
      type: "BRIDAL_MEASUREMENTS_DONE",
      title: "Measurements recorded",
      message: `${booking.bookingId}: your measurements are saved and shared with your tailor.`,
      data: { bookingId: booking._id, targetUrl: customerUrl(booking) },
    }),
    ...tailorIds.map((t) =>
      sendNotification({
        recipient: t,
        type: "BRIDAL_MEASUREMENTS_DONE",
        title: "Bridal measurements ready",
        message: `${booking.bookingId}: measurements are in — you can start once fabric is with you.`,
        data: { bookingId: booking._id, targetUrl: "/partner/bridal-orders" },
      })
    ),
  ]);

  res.status(200).json({ success: true, data: booking });
});

/* ═════════════════════════════ DELIVERY PARTNER ═════════════════════════════ */

const deliveryView = async (b) => {
  const tailorIds = [...new Set(b.items.map((i) => String(i.tailor || "")).filter(Boolean))];
  const shops = await tailorShops(tailorIds);
  return {
    _id: b._id,
    bookingId: b.bookingId,
    status: b.status,
    customer: { name: b.customer?.name || b.address?.receiverName, phone: b.address?.phone || b.customer?.phoneNumber },
    address: b.address,
    deliveryDate: b.confirmedDeliveryDate,
    needsFabricPickup: needsFabricPickup(b),
    fabricPickup: b.fabricPickup,
    remainingAmount: b.remainingPayment?.status === "paid" ? 0 : b.pricing?.remainingAmount || 0,
    remainingPayment: b.remainingPayment,
    tailors: tailorIds.map((id) => ({
      ...(shops.get(id) || { shopName: "Tailor" }),
      outfits: b.items
        .filter((i) => String(i.tailor) === id)
        .map((i) => ({ name: i.outfitName, quantity: i.quantity, fabricSource: i.fabricSource, progress: i.progress || "pending" })),
    })),
  };
};

/**
 * @desc    Bridal pickups / deliveries assigned to the delivery partner
 * @route   GET /api/v1/bridal/partner/delivery/jobs
 * @access  Private (Delivery)
 */
exports.deliveryGetJobs = asyncHandler(async (req, res) => {
  const bookings = await BridalBooking.find({ deliveryPartner: req.user.id, status: { $in: VISIBLE_TO_PARTNERS } })
    .populate("customer", "name phoneNumber")
    .sort({ confirmedDeliveryDate: 1 })
    .lean();
  const data = await Promise.all(bookings.map(deliveryView));
  res.status(200).json({ success: true, count: data.length, data });
});

const loadDeliveryJob = async (req, next) => {
  if (!isId(req.params.id)) {
    next(new ErrorResponse("Job not found", 404));
    return null;
  }
  const booking = await BridalBooking.findOne({ _id: req.params.id, deliveryPartner: req.user.id });
  if (!booking) next(new ErrorResponse("Job not found", 404));
  return booking;
};

/**
 * @desc    Customer fabric: picked up from customer → delivered to tailor(s)
 * @route   PATCH /api/v1/bridal/partner/delivery/jobs/:id/fabric  { action: "picked_up" | "delivered_to_tailor" }
 * @access  Private (Delivery)
 */
exports.deliveryUpdateFabric = asyncHandler(async (req, res, next) => {
  const booking = await loadDeliveryJob(req, next);
  if (!booking) return;
  if (!needsFabricPickup(booking)) return next(new ErrorResponse("No fabric pickup for this booking", 400));
  if (!WORK_STATUSES.includes(booking.status)) return next(new ErrorResponse("Fabric can't be updated at this stage", 400));

  const { action } = req.body || {};
  const cur = booking.fabricPickup?.status || "pending";
  if (action === "picked_up" && cur === "pending") {
    booking.fabricPickup.status = "picked_up";
    booking.fabricPickup.pickedUpAt = new Date();
    booking.timeline.push({ status: booking.status, message: "Fabric picked up from customer", by: "delivery" });
  } else if (action === "delivered_to_tailor" && cur === "picked_up") {
    booking.fabricPickup.status = "delivered_to_tailor";
    booking.fabricPickup.deliveredAt = new Date();
    booking.timeline.push({ status: booking.status, message: "Fabric delivered to the tailor", by: "delivery" });
  } else {
    return next(new ErrorResponse("Invalid fabric step", 400));
  }
  await booking.save();

  const msg = action === "picked_up" ? "Your fabric was picked up." : "Your fabric reached the tailor.";
  const jobs = [
    sendNotification({ recipient: booking.customer, type: "BRIDAL_FABRIC", title: "Fabric update", message: `${booking.bookingId}: ${msg}`, data: { bookingId: booking._id, targetUrl: customerUrl(booking) } }),
  ];
  if (action === "delivered_to_tailor") {
    const tailorIds = [...new Set(booking.items.filter((i) => i.fabricSource === "customer").map((i) => String(i.tailor || "")).filter(Boolean))];
    tailorIds.forEach((t) =>
      jobs.push(sendNotification({ recipient: t, type: "BRIDAL_FABRIC", title: "Fabric delivered", message: `${booking.bookingId}: customer fabric delivered to you.`, data: { bookingId: booking._id, targetUrl: "/partner/bridal-orders" } }))
    );
  }
  await Promise.all(jobs);

  const populated = await BridalBooking.findById(booking._id).populate("customer", "name phoneNumber").lean();
  res.status(200).json({ success: true, data: await deliveryView(populated) });
});

/**
 * @desc    Collected finished outfits from tailor(s) → out for delivery
 * @route   PATCH /api/v1/bridal/partner/delivery/jobs/:id/out-for-delivery
 * @access  Private (Delivery)
 */
exports.deliveryOutForDelivery = asyncHandler(async (req, res, next) => {
  const booking = await loadDeliveryJob(req, next);
  if (!booking) return;
  if (booking.status !== "ready") return next(new ErrorResponse("Outfits are not verified ready yet", 400));

  booking.status = "out_for_delivery";
  booking.outForDeliveryAt = new Date();
  booking.timeline.push({ status: "out_for_delivery", message: "Outfits picked up from the tailor — out for delivery", by: "delivery" });
  await booking.save();

  await Promise.all([
    sendNotification({
      recipient: booking.customer,
      type: "BRIDAL_OUT_FOR_DELIVERY",
      title: "Your bridal outfits are on the way!",
      message: `${booking.bookingId}: out for delivery.${booking.pricing.remainingAmount > 0 ? ` Keep ₹${booking.pricing.remainingAmount} ready (cash or UPI).` : ""}`,
      data: { bookingId: booking._id, targetUrl: customerUrl(booking) },
    }),
    notifyAdmins(booking, "BRIDAL_OUT_FOR_DELIVERY", "Bridal out for delivery", `${booking.bookingId} is out for delivery.`),
  ]);

  const populated = await BridalBooking.findById(booking._id).populate("customer", "name phoneNumber").lean();
  res.status(200).json({ success: true, data: await deliveryView(populated) });
});

/**
 * @desc    Delivered — remaining amount collected (cash / UPI) and confirmed
 * @route   PATCH /api/v1/bridal/partner/delivery/jobs/:id/delivered  { paymentMethod: "cash"|"qr", paymentConfirmed: true }
 * @access  Private (Delivery)
 */
exports.deliveryMarkDelivered = asyncHandler(async (req, res, next) => {
  const booking = await loadDeliveryJob(req, next);
  if (!booking) return;
  if (booking.status !== "out_for_delivery") return next(new ErrorResponse("Mark the outfits out for delivery first", 400));

  const due = booking.remainingPayment?.status === "paid" ? 0 : booking.pricing?.remainingAmount || 0;
  const { paymentMethod, paymentConfirmed } = req.body || {};
  if (due > 0) {
    if (!["cash", "qr"].includes(paymentMethod)) return next(new ErrorResponse("Select how the customer paid", 400));
    if (paymentConfirmed !== true) return next(new ErrorResponse("Confirm the full payment was received", 400));
    booking.remainingPayment = { status: "paid", method: paymentMethod, collectedBy: req.user.id, paidAt: new Date() };
  }

  booking.status = "delivered";
  booking.deliveredAt = new Date();
  booking.timeline.push({
    status: "delivered",
    message: due > 0 ? `Delivered. ₹${due} collected via ${paymentMethod === "qr" ? "UPI" : "cash"}.` : "Delivered.",
    by: "delivery",
  });
  await booking.save();

  await Promise.all([
    sendNotification({
      recipient: booking.customer,
      type: "BRIDAL_DELIVERED",
      title: "Delivered — congratulations!",
      message: `${booking.bookingId}: your bridal outfits are delivered.`,
      data: { bookingId: booking._id, targetUrl: customerUrl(booking) },
    }),
    notifyAdmins(
      booking,
      "BRIDAL_DELIVERED",
      "Bridal booking delivered",
      `${booking.bookingId} delivered${due > 0 ? `; ₹${due} collected via ${paymentMethod === "qr" ? "UPI" : "cash"}` : ""}.`
    ),
  ]);

  const populated = await BridalBooking.findById(booking._id).populate("customer", "name phoneNumber").lean();
  res.status(200).json({ success: true, data: await deliveryView(populated) });
});
