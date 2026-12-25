const crypto = require("crypto");
const mongoose = require("mongoose");

/**
 * Customer asks for a measurement executive to visit their home.
 * Admin assigns an executive manually; the executive travels (live location
 * shared with customer + admin), verifies the customer's visit OTP on arrival,
 * then places stitching / bridal orders on the customer's behalf.
 *
 * awaiting_payment → pending → assigned → on_the_way → arrived → completed
 *  (visit charge,     ↘ rejected (admin)   ↘ cancelled (customer, before arrival)
 *   paid online)       an online-paid charge is refunded to the wallet on reject / cancel
 *
 * awaiting_payment is skipped when the visit charge is 0. Admins and executives never
 * see a request until it leaves awaiting_payment.
 */
const STATUSES = ["awaiting_payment", "pending", "assigned", "on_the_way", "arrived", "completed", "rejected", "cancelled"];
const OPEN_STATUSES = ["pending", "assigned", "on_the_way", "arrived"];
const TIME_SLOTS = ["10:00 AM", "12:00 PM", "2:00 PM", "4:00 PM", "6:00 PM"];

const executiveVisitSchema = new mongoose.Schema(
  {
    requestId: { type: String, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

    contactName: { type: String, required: true, trim: true, maxlength: 80 },
    contactPhone: { type: String, required: true, trim: true, maxlength: 15 },
    // Customer's saved address the visit is for (bridal bookings reference it by id)
    addressId: { type: mongoose.Schema.Types.ObjectId },
    address: {
      receiverName: String,
      phone: String,
      street: String,
      landmark: String,
      city: String,
      state: String,
      zipCode: String,
      location: {
        type: { type: String, enum: ["Point"], default: "Point" },
        coordinates: { type: [Number] }, // [lng, lat]
      },
    },
    preferredDate: { type: String, required: true }, // YYYY-MM-DD
    preferredTimeSlot: { type: String, enum: TIME_SLOTS, required: true },
    interests: [{ type: String, trim: true, maxlength: 60 }],
    notes: { type: String, trim: true, maxlength: 1000 },

    visitCharge: { type: Number, default: 0, min: 0 }, // locked when requested
    visitChargePayment: {
      // online = paid in the app at booking; cash / upi = collected by the executive (older visits)
      method: { type: String, enum: ["online", "cash", "upi", "waived", null], default: null },
      status: { type: String, enum: ["unpaid", "paid", "refunded"], default: "unpaid" },
      razorpayOrderId: String,
      paymentId: String,
      paidAt: Date,
      refundedAt: Date,
      confirmedAt: Date,
    },
    executiveEarningCredited: { type: Boolean, default: false },

    status: { type: String, enum: STATUSES, default: "pending", index: true },
    executive: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    adminNote: { type: String, trim: true, maxlength: 500 },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    cancellationReason: { type: String, trim: true, maxlength: 500 },

    visitOtp: { type: String, select: false },
    assignedAt: Date,
    startedAt: Date,
    arrivedAt: Date,
    completedAt: Date,

    executiveLocation: {
      latitude: Number,
      longitude: Number,
      updatedAt: Date,
    },

    placedOrders: [
      {
        kind: { type: String, enum: ["service", "bridal"], required: true },
        order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
        bridalBooking: { type: mongoose.Schema.Types.ObjectId, ref: "BridalBooking" },
        reference: String, // ORD-xxxx / SZW-REQ-xxxx
        title: String,
        amount: Number,
        // What was measured for each garment, kept on the visit as the executive's own record
        items: [
          {
            _id: false,
            title: String,
            quantity: Number,
            measurements: { type: mongoose.Schema.Types.Mixed, default: {} },
            measurementLayout: { type: Array, default: [] }, // field labels + headings
            notes: String,
          },
        ],
        placedAt: { type: Date, default: Date.now },
      },
    ],

    timeline: [
      {
        status: String,
        message: String,
        by: { type: String, enum: ["customer", "admin", "executive", "system"], default: "system" },
        at: { type: Date, default: Date.now },
      },
    ],
    executiveNote: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

executiveVisitSchema.pre("save", function () {
  if (!this.requestId) {
    this.requestId = `SZW-MEV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  }
});

executiveVisitSchema.statics.STATUSES = STATUSES;
executiveVisitSchema.statics.OPEN_STATUSES = OPEN_STATUSES;
executiveVisitSchema.statics.TIME_SLOTS = TIME_SLOTS;

module.exports = mongoose.model("ExecutiveVisit", executiveVisitSchema);
