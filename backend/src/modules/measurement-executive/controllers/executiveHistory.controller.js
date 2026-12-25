const mongoose = require("mongoose");
const MeasurementRequest = require("../../../models/MeasurementRequest.js");
const MeasurementReport = require("../../../models/MeasurementReport.js");
const ExecutiveVisit = require("../../../models/ExecutiveVisit.js");
const BridalBooking = require("../../../models/BridalBooking.js");
const WalletTransaction = require("../../../models/WalletTransaction.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");

/**
 * One history for the three kinds of job an executive does. Every entry has the same
 * shape, so the app shows them with the same card and only the type name differs:
 *   tailor_at_home — home measurement booked with a stitching order (MeasurementRequest)
 *   home_visit     — customer called an executive home (ExecutiveVisit)
 *   bridal_visit   — home visit of a bridal booking (BridalBooking)
 */
const JOB_TYPES = ["tailor_at_home", "home_visit", "bridal_visit"];

const compact = (list) => list.filter(Boolean);
const customerView = (user, fallbackName) => ({
  name: fallbackName || user?.name || "Customer",
  profileImage: user?.profileImage,
});

const orderItemTitle = (it, i = 0) => it?.service?.title || it?.product?.name || `Item ${i + 1}`;

// ─── Mappers ─────────────────────────────────────────────────────────────────

const fromRequest = (r, earning) => {
  const completed = r.status === "completed";
  return {
    _id: r._id,
    jobType: "tailor_at_home",
    reference: r.order?.orderId || r.requestId,
    status: completed ? "completed" : "cancelled",
    customer: customerView(r.customer),
    customerAddress: r.customerAddress,
    scheduledDate: r.scheduledDate,
    scheduledTimeSlot: r.scheduledTimeSlot,
    services: (r.order?.items || []).map(orderItemTitle),
    // Requests finished before completedAt existed only have updatedAt
    closedAt: (completed && r.completedAt) || r.updatedAt,
    earning: earning || 0,
  };
};

const fromVisit = (v, earning) => ({
  _id: v._id,
  jobType: "home_visit",
  reference: v.requestId,
  status: v.status === "completed" ? "completed" : "cancelled",
  customer: customerView(v.customer, v.contactName),
  customerAddress: v.address,
  scheduledDate: v.preferredDate,
  scheduledTimeSlot: v.preferredTimeSlot,
  services: v.placedOrders?.length ? compact(v.placedOrders.map((o) => o.title)) : v.interests || [],
  closedAt: (v.status === "completed" && v.completedAt) || v.updatedAt,
  earning: earning || 0,
});

const fromBridal = (b) => {
  const completed = b.homeVisit?.status === "completed";
  return {
    _id: b._id,
    jobType: "bridal_visit",
    reference: b.bookingId,
    status: completed ? "completed" : "cancelled",
    customer: customerView(b.customer, b.address?.receiverName),
    customerAddress: b.address,
    scheduledDate: b.homeVisit?.date,
    scheduledTimeSlot: b.homeVisit?.timeSlot,
    services: (b.items || []).map((i) => i.outfitName),
    closedAt: (completed && b.homeVisit?.completedAt) || b.updatedAt,
    earning: 0,
  };
};

// ─── Queries ─────────────────────────────────────────────────────────────────

const loadEarnings = async (userId) => {
  const txs = await WalletTransaction.find({ user: userId, type: "credit", category: "executive_earnings" })
    .select("amount order paymentId")
    .lean();
  const byOrder = new Map();
  const byVisit = new Map();
  for (const t of txs) {
    if (t.order) byOrder.set(String(t.order), t.amount);
    else if (t.paymentId?.startsWith("MEV-EARN-")) byVisit.set(t.paymentId.slice("MEV-EARN-".length), t.amount);
  }
  return { byOrder, byVisit };
};

const orderWithTitles = {
  path: "order",
  select: "orderId status items",
  populate: [
    { path: "items.service", select: "title" },
    { path: "items.product", select: "name" },
  ],
};

/**
 * @desc    Every finished / cancelled job of the executive, newest first
 * @route   GET /api/v1/measurement-executive/history
 * @access  Private (measurement_executive)
 */
exports.getHistory = asyncHandler(async (req, res) => {
  const me = req.user.id;
  const [requests, visits, bridals, { byOrder, byVisit }] = await Promise.all([
    MeasurementRequest.find({ executive: me })
      .populate("customer", "name profileImage")
      .populate(orderWithTitles)
      .lean(),
    ExecutiveVisit.find({ executive: me, status: { $in: ["completed", "cancelled", "rejected"] } })
      .populate("customer", "name profileImage")
      .lean(),
    BridalBooking.find({
      executive: me,
      measurementMode: "home_visit",
      $or: [{ "homeVisit.status": "completed" }, { status: { $in: ["cancelled", "rejected"] } }],
    })
      .select("bookingId status homeVisit address items.outfitName updatedAt customer")
      .populate("customer", "name profileImage")
      .lean(),
    loadEarnings(me),
  ]);

  const data = [
    ...requests
      // An open request whose order was cancelled is closed too
      .filter((r) => ["completed", "cancelled"].includes(r.status) || r.order?.status === "cancelled")
      .map((r) => fromRequest(r, r.order && byOrder.get(String(r.order._id)))),
    ...visits.map((v) => fromVisit(v, byVisit.get(String(v._id)))),
    ...bridals.map(fromBridal),
  ].sort((a, b) => new Date(b.closedAt) - new Date(a.closedAt));

  res.status(200).json({ success: true, count: data.length, data });
});

// ─── Detail: what was measured, for whom, and when ───────────────────────────

const step = (label, at) => (at ? { label, at } : null);

const requestDetail = async (id, me) => {
  const r = await MeasurementRequest.findOne({ _id: id, executive: me })
    .populate("customer", "name profileImage")
    .populate(orderWithTitles)
    .lean();
  if (!r) return null;
  const [report, { byOrder }] = await Promise.all([
    MeasurementReport.findOne({ measurementRequest: r._id }).sort({ createdAt: -1 }).lean(), // latest (after revisions)
    loadEarnings(me),
  ]);

  const fd = report?.formData || {};
  let records = [];
  if (Array.isArray(fd.items) && fd.items.length) {
    records = fd.items.map((it, i) => ({
      title: it.title || `Item ${i + 1}`,
      measurements: it.values || {},
      measurementLayout: it.measurementLayout || [],
    }));
  } else if (report) {
    records = [{ title: orderItemTitle(r.order?.items?.[0]), measurements: fd, measurementLayout: fd.measurementLayout || [] }];
  }

  return {
    ...fromRequest(r, r.order && byOrder.get(String(r.order._id))),
    records,
    unit: report?.unit || "inches",
    photos: report?.photos || [],
    notes: report?.notes || "",
    timeline: compact([
      step("Request received", r.createdAt),
      ...(r.rescheduleHistory || []).map((h) => step(`Rescheduled to ${h.toDate} ${h.toSlot || ""}`.trim(), h.at)),
      step("Arrived at customer's home", r.arrivedAt),
      step("Measurements saved", report?.createdAt),
      step("Customer verified with OTP", r.consents?.acceptedAt),
      step("Completed", r.status === "completed" ? r.completedAt || r.updatedAt : null),
    ]),
  };
};

/** Records of one placed order; visits made before measurements were kept on the visit read them from the order itself */
const placedOrderRecords = (placed) => {
  const base = { reference: placed.reference };
  if (placed.items?.length) {
    return placed.items.map((it) => ({
      ...base,
      title: it.title,
      quantity: it.quantity,
      measurements: it.measurements || {},
      measurementLayout: it.measurementLayout || [],
      notes: it.notes,
    }));
  }
  if (placed.kind === "bridal") {
    return (placed.bridalBooking?.items || []).map((it) => ({
      ...base,
      title: it.outfitName,
      quantity: it.quantity,
      measurements: it.measurements || {},
      measurementLayout: it.measurementFields || [],
    }));
  }
  return (placed.order?.items || []).map((it) => ({
    ...base,
    title: placed.title,
    quantity: it.quantity,
    measurements: it.measurements || {},
    measurementLayout: it.measurements?.measurementLayout || [],
    notes: it.measurements?.notes,
  }));
};

const visitDetail = async (id, me) => {
  const v = await ExecutiveVisit.findOne({ _id: id, executive: me })
    .populate("customer", "name profileImage")
    .populate("placedOrders.order", "orderId items.quantity items.measurements")
    .populate("placedOrders.bridalBooking", "bookingId items.outfitName items.quantity items.measurements items.measurementFields")
    .lean();
  if (!v) return null;
  const { byVisit } = await loadEarnings(me);
  return {
    ...fromVisit(v, byVisit.get(String(v._id))),
    records: (v.placedOrders || []).flatMap(placedOrderRecords),
    orders: (v.placedOrders || []).map((o) => ({ kind: o.kind, reference: o.reference, title: o.title, amount: o.amount })),
    visitCharge: v.visitCharge,
    visitChargeMethod: v.visitChargePayment?.method,
    unit: "inches",
    photos: [],
    notes: v.executiveNote || "",
    closeReason: v.cancellationReason || v.rejectionReason || "",
    timeline: (v.timeline || []).map((t) => ({ label: t.message, at: t.at })),
  };
};

const bridalDetail = async (id, me) => {
  const b = await BridalBooking.findOne({ _id: id, executive: me, measurementMode: "home_visit" })
    .populate("customer", "name profileImage")
    .lean();
  if (!b) return null;
  const done = b.homeVisit?.status === "completed";
  return {
    ...fromBridal(b),
    records: done
      ? b.items.map((it) => ({
          title: it.outfitName,
          quantity: it.quantity,
          measurements: it.measurements || {},
          measurementLayout: it.measurementFields || [],
        }))
      : [],
    // Same rule as executiveSubmitMeasurements: open until a tailor starts stitching
    editable:
      done &&
      BridalBooking.WORK_STATUSES.includes(b.status) &&
      b.items.every((i) => (i.progress || "pending") === "pending" && !i.pendingProgress?.status),
    unit: "inches",
    photos: [],
    notes: b.notes || "",
    timeline: compact([
      step("Bridal booking placed", b.createdAt),
      step("Measurements saved", done ? b.homeVisit.completedAt : null),
    ]),
  };
};

const DETAIL = { tailor_at_home: requestDetail, home_visit: visitDetail, bridal_visit: bridalDetail };

/**
 * @desc    One finished job with the measurements taken
 * @route   GET /api/v1/measurement-executive/history/:type/:id
 * @access  Private (measurement_executive — own jobs only)
 */
exports.getHistoryDetail = asyncHandler(async (req, res, next) => {
  const { type, id } = req.params;
  if (!JOB_TYPES.includes(type) || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new ErrorResponse("Record not found", 404));
  }
  const data = await DETAIL[type](id, req.user.id);
  if (!data) return next(new ErrorResponse("Record not found", 404));
  res.status(200).json({ success: true, data });
});
