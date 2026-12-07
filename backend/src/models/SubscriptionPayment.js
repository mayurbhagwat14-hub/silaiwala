const mongoose = require("mongoose");

/**
 * One Razorpay order for a tailor subscription or customer membership.
 * The plan is fixed when the order is created, so the payment can only
 * activate that plan, and only once.
 */
const subscriptionPaymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    audience: { type: String, enum: ["tailor", "customer"], required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    planName: String,
    amount: { type: Number, required: true }, // rupees
    durationDays: Number,
    razorpayOrderId: { type: String, required: true, unique: true },
    razorpayPaymentId: String,
    status: { type: String, enum: ["created", "processing", "paid"], default: "created" },
    paidAt: Date,
    validTill: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("SubscriptionPayment", subscriptionPaymentSchema);
