const mongoose = require("mongoose");

const customDesignSchema = new mongoose.Schema(
  {
    customDesignId: {
      type: String,
      unique: true,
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
    description: {
      type: String,
      required: true,
    },
    images: [
      {
        type: String,
        required: true,
      },
    ],
    quoteAmount: {
      type: Number,
    },
    estimatedCompletionTime: {
      type: String,
    },
    // Days the tailor needs to finish once work can start (from the quote form)
    estimatedDays: {
      type: Number,
      min: 1,
    },
    // Tailor declined the request (quotationStatus "rejected")
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    quotationStatus: {
      type: String,
      enum: ["pending", "quoted", "accepted", "rejected"],
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "refunded", "failed"],
      default: "pending",
    },
    // Server-computed bill for each Razorpay order opened for this quote
    paymentBills: [
      {
        _id: false,
        razorpayOrderId: String,
        quoteAmount: Number,
        deliveryFee: Number,
        distanceKm: Number,
        platformFee: Number,
        taxes: Number,
        gstPercentage: Number,
        total: Number,
        advancePct: Number,
        dueNow: Number,
      },
    ],
    pickupAddress: {
      receiverName: String,
      phone: String,
      street: String,
      city: String,
      state: String,
      zipCode: String,
      location: {
        type: {
          type: String,
          enum: ["Point"],
          default: "Point",
        },
        coordinates: {
          type: [Number], // [longitude, latitude]
        },
      },
    },
    linkedOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
    },
  },
  {
    timestamps: true,
  }
);

const CustomDesign = mongoose.model("CustomDesign", customDesignSchema);

module.exports = CustomDesign;
