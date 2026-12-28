const mongoose = require("mongoose");

const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      default: 0,
    },
    billingCycle: {
      type: String,
      enum: ["Monthly", "Quarterly", "Yearly"],
      default: "Monthly",
    },
    commissionRange: {
      type: String,
      default: "N/A",
    },
    /** Rate actually charged per order while a tailor is on this plan (unset = tailor's own rate) */
    commissionPercentage: {
      type: Number,
      min: 0,
      max: 100,
    },
    features: [
      {
        type: String,
        required: true,
      },
    ],
    isPopular: {
      type: Boolean,
      default: false,
    },
    theme: {
      type: String,
      enum: ["basic", "premium", "elite"],
      default: "basic",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    maxOrdersPerMonth: {
      type: Number,
      default: -1, // -1 means unlimited
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    description: {
      type: String,
      trim: true,
    },
    /** tailor = Razorpay tailor plans; customer = loyalty points or cash membership */
    audience: {
      type: String,
      enum: ["tailor", "customer"],
      default: "tailor",
    },
    pointsPrice: {
      type: Number,
      default: 0,
    },
    durationDays: {
      type: Number,
      default: 30,
    },
    /** Customer Membership Perks */
    freeDelivery: {
      type: Boolean,
      default: false,
    },
    discountPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    prioritySupport: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("SubscriptionPlan", subscriptionPlanSchema);
