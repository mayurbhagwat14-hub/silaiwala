const mongoose = require("mongoose");
const crypto = require("crypto");

/**
 * Bridal booking lifecycle
 *
 *  pending_review ──admin──▶ awaiting_payment ──advance paid──▶ confirmed ──team──▶ team_assigned
 *        │                         ▲                                                   │
 *        ├──admin──▶ date_proposed ┘ (customer accepts)                                 ▼
 *        │                 └──customer declines──▶ cancelled          in_progress ▶ fitting ▶ ready
 *        └──admin──▶ rejected                                                          │
 *                                                              out_for_delivery ▶ delivered
 */
const BRIDAL_STATUSES = [
  "pending_review",
  "date_proposed",
  "awaiting_payment",
  "confirmed",
  "team_assigned",
  "in_progress",
  "fitting",
  "ready",
  "out_for_delivery",
  "delivered",
  "rejected",
  "cancelled",
];

const TIME_SLOTS = ["10:00 AM", "12:00 PM", "2:00 PM", "4:00 PM", "6:00 PM"];

// Per-outfit work stages (verified by admin); booking status follows the slowest outfit
const ITEM_STAGES = ["pending", "in_progress", "fitting", "ready"];

const addressSchema = new mongoose.Schema(
  {
    receiverName: String,
    phone: String,
    street: String,
    city: String,
    state: String,
    zipCode: String,
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number] }, // [lng, lat]
    },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema({
  outfit: { type: mongoose.Schema.Types.ObjectId, ref: "BridalOutfit", required: true },
  // Snapshots so later catalog edits don't change a placed booking
  outfitName: { type: String, required: true },
  outfitImage: { type: String, default: "" },
  unitPrice: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1, max: 20 },

  fabricSource: { type: String, enum: ["customer", "tailor"], default: "customer" },
  fabric: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null },
  fabricName: { type: String, default: "" },
  fabricImage: { type: String, default: "" },
  fabricPrice: { type: Number, default: 0, min: 0 },
  // Tailor that owns the chosen fabric — pre-selected as this item's tailor
  fabricTailor: { type: mongoose.Schema.Types.ObjectId, ref: "Tailor", default: null },

  measurementFields: { type: Array, default: [] },
  measurements: { type: mongoose.Schema.Types.Mixed, default: {} },

  // Separate trial schedule (when trialSchedule === "separate")
  trialDate: { type: String, default: null },
  trialTimeSlot: { type: String, default: null },

  // Assigned by admin (User id of the tailor account)
  tailor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  notes: { type: String, trim: true, maxlength: 500 },

  // Work progress — tailor requests the next stage, admin verifies it
  progress: { type: String, enum: ITEM_STAGES, default: "pending" },
  pendingProgress: {
    status: { type: String, enum: [...ITEM_STAGES, null], default: null },
    note: { type: String, default: "" },
    requestedAt: { type: Date, default: null },
  },
  progressHistory: [
    {
      status: String,
      note: String,
      result: { type: String, enum: ["approved", "rejected"] },
      adminNote: String,
      at: { type: Date, default: Date.now },
    },
  ],
});

const bridalBookingSchema = new mongoose.Schema(
  {
    bookingId: { type: String, unique: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: {
      type: [itemSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, "At least one outfit is required"],
    },

    measurementMode: { type: String, enum: ["self", "home_visit"], required: true },
    homeVisit: {
      date: { type: String, default: null },
      timeSlot: { type: String, default: null },
      status: { type: String, enum: ["scheduled", "completed"], default: "scheduled" },
      completedAt: { type: Date, default: null },
    },

    // Customer's own fabric: delivery partner collects it and hands it to the tailor(s)
    fabricPickup: {
      status: { type: String, enum: ["pending", "picked_up", "delivered_to_tailor"], default: "pending" },
      pickedUpAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
    },
    outForDeliveryAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },

    trialSchedule: { type: String, enum: ["common", "separate"], default: "common" },
    trialDate: { type: String, default: null },
    trialTimeSlot: { type: String, default: null },

    // Customer's requested delivery date ("kab chahiye")
    requestedDeliveryDate: { type: String, required: true },
    // Date admin committed to (equals requested date, or admin's proposal once customer agrees)
    confirmedDeliveryDate: { type: String, default: null },

    address: { type: addressSchema, required: true },
    notes: { type: String, trim: true, maxlength: 1000 },

    pricing: {
      stitchingTotal: { type: Number, default: 0 },
      fabricTotal: { type: Number, default: 0 },
      platformFee: { type: Number, default: 0 },
      visitCharge: { type: Number, default: 0 }, // set by admin on accept
      adjustment: { type: Number, default: 0 }, // admin +/- correction
      totalAmount: { type: Number, default: 0 },
      advancePercentage: { type: Number, default: 30 },
      advanceAmount: { type: Number, default: 0 },
      remainingAmount: { type: Number, default: 0 },
    },

    status: { type: String, enum: BRIDAL_STATUSES, default: "pending_review", index: true },

    // Admin can't meet the requested date → proposes another, customer must agree
    adminProposal: {
      deliveryDate: { type: String, default: null },
      message: { type: String, default: "" },
      proposedAt: { type: Date, default: null },
      customerResponse: { type: String, enum: ["pending", "accepted", "declined", null], default: null },
      respondedAt: { type: Date, default: null },
    },
    adminNote: { type: String, default: "" },
    rejectionReason: { type: String, default: "" },
    cancellationReason: { type: String, default: "" },

    advancePayment: {
      status: { type: String, enum: ["pending", "paid"], default: "pending" },
      razorpayOrderId: { type: String, default: null },
      paymentId: { type: String, default: null },
      paidAt: { type: Date, default: null },
    },
    remainingPayment: {
      status: { type: String, enum: ["pending", "paid"], default: "pending" },
      method: { type: String, enum: ["cash", "qr", null], default: null },
      collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      paidAt: { type: Date, default: null },
    },

    // Team (admin assigns manually)
    executive: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deliveryPartner: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    executiveVisit: { type: mongoose.Schema.Types.ObjectId, ref: "ExecutiveVisit", default: null },

    timeline: [
      {
        status: String,
        message: String,
        by: { type: String, enum: ["customer", "admin", "tailor", "executive", "delivery", "system"], default: "system" },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

bridalBookingSchema.pre("save", function () {
  if (!this.bookingId) {
    this.bookingId = `SZW-REQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  }
});

bridalBookingSchema.index({ customer: 1, createdAt: -1 });
bridalBookingSchema.index({ "items.tailor": 1 });

const BridalBooking = mongoose.model("BridalBooking", bridalBookingSchema);
BridalBooking.STATUSES = BRIDAL_STATUSES;
BridalBooking.TIME_SLOTS = TIME_SLOTS;
BridalBooking.ITEM_STAGES = ITEM_STAGES;

/** Work statuses in which tailors are stitching (booking status is derived from items) */
const WORK_STATUSES = ["team_assigned", "in_progress", "fitting", "ready"];
BridalBooking.WORK_STATUSES = WORK_STATUSES;

/**
 * Booking status from verified item progress: the slowest outfit decides,
 * but the booking is "in_progress" as soon as any outfit has started.
 */
BridalBooking.deriveWorkStatus = (items) => {
  const idx = items.map((i) => ITEM_STAGES.indexOf(i.progress || "pending"));
  const min = Math.min(...idx);
  if (min <= 0) return idx.some((x) => x > 0) ? "in_progress" : "team_assigned";
  return ITEM_STAGES[min];
};

/** Does any outfit use the customer's own fabric (needs pickup)? */
BridalBooking.needsFabricPickup = (booking) => booking.items.some((i) => i.fabricSource === "customer");

module.exports = BridalBooking;
