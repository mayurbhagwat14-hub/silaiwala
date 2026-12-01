const mongoose = require("mongoose");

const measurementExecutiveSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    address: {
      type: String,
      trim: true,
    },
    currentLocation: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
      },
    },
    serviceRadius: {
      type: Number,
      default: 10, // km
      min: 1,
      max: 50,
    },
    profilePhoto: {
      type: String,
      default: "default_profile.png",
    },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
    },
    availabilityStatus: {
      type: String,
      enum: ["online", "offline"],
      default: "offline",
    },
    // Weekly schedule shown on the "Working Availability" screen
    workingDays: {
      type: [{ type: String, enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }],
      default: ["mon", "tue", "wed", "thu", "fri", "sat"],
    },
    workingHours: {
      from: { type: String, default: "09:00" }, // HH:mm, 24h
      to: { type: String, default: "18:00" },
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalMeasurements: {
      type: Number,
      default: 0,
    },
    aadharNumber: {
      type: String,
      trim: true,
    },
    documents: [
      {
        name: String,
        url: String,
        status: {
          type: String,
          enum: ["pending", "verified", "rejected"],
          default: "pending",
        },
        remarks: String,
      },
    ],
    bankDetails: {
      accountName: String,
      bankName: String,
      accountNumber: String,
      ifscCode: String,
      upiId: String,
    },
    walletBalance: {
      type: Number,
      default: 0,
    },
    totalEarned: {
      type: Number,
      default: 0,
    },
    totalWithdrawn: {
      type: Number,
      default: 0,
    },
    emergencyContact: {
      name: {
        type: String,
        trim: true,
      },
      phone: {
        type: String,
        trim: true,
      }
    },
  },
  {
    timestamps: true,
  }
);

measurementExecutiveSchema.index({ currentLocation: "2dsphere" });

const MeasurementExecutive = mongoose.model(
  "MeasurementExecutive",
  measurementExecutiveSchema
);

module.exports = MeasurementExecutive;
