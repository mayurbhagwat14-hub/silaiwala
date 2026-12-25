const mongoose = require("mongoose");
const crypto = require("crypto");

const measurementRequestSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      unique: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tailor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    executive: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    customerAddress: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
    },
    customerLocation: {
      type: {
        type: String,
        enum: ["Point"]
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
      },
    },
    scheduledTime: {
      type: Date,
      default: null,
    },
    scheduledDate: {
      type: String,
      default: null,
    },
    scheduledTimeSlot: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "assigned",
        "accepted",
        "rejected",
        "otp_sent",
        "otp_verified",
        "measurements_uploaded",
        "completed",
        "cancelled",
      ],
      default: "pending",
    },
    otp: {
      type: String,
      select: false, // Only selected explicitly for verification
    },
    otpExpiresAt: {
      type: Date,
    },
    otpVerified: {
      type: Boolean,
      default: false,
    },
    // Broadcast to nearby executives (first to accept claims it)
    broadcastAt: { type: Date, default: null },
    broadcastCandidates: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Admin was alerted to assign manually (cleared on re-broadcast)
    adminEscalatedAt: { type: Date, default: null },
    rejectedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    distance: {
      type: Number, // km between customer and executive
    },
    notes: {
      type: String,
      trim: true,
    },
    // Executive tapped "Mark Arrival" at the customer's address
    arrivedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    // Every time the executive moved the visit to another date / slot
    rescheduleHistory: [
      {
        fromDate: String,
        fromSlot: String,
        toDate: String,
        toSlot: String,
        reason: String,
        at: { type: Date, default: Date.now },
      },
    ],
    // Confirmed by the executive with the customer on the verification screen
    consents: {
      measurement: { type: Boolean, default: false },
      privacy: { type: Boolean, default: false },
      confirmation: { type: Boolean, default: false },
      acceptedAt: { type: Date },
    },
  },
  {
    timestamps: true,
  }
);

// Auto-generate requestId before saving
measurementRequestSchema.pre("save", async function () {
  if (!this.requestId) {
    this.requestId = `MR-${crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;
  }
});

measurementRequestSchema.index({ customerLocation: "2dsphere" });
measurementRequestSchema.index({ status: 1, executive: 1 });
measurementRequestSchema.index({ order: 1 });

const MeasurementRequest = mongoose.model(
  "MeasurementRequest",
  measurementRequestSchema
);

module.exports = MeasurementRequest;
