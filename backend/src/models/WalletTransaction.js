const mongoose = require("mongoose");

const walletTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    type: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },
    category: {
      type: String,
      enum: ["order_earnings", "advance_payment", "delivery_earnings", "executive_earnings", "withdrawal", "commission_deduction", "referral_bonus", "refund", "wallet_topup", "order_payment"],
      required: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
    },
    withdrawalRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WithdrawalRequest",
    },
    status: {
      type: String,
      enum: ["pending", "completed", "failed"],
      default: "completed",
    },
    description: String,
    // Razorpay payment id for customer top-ups (unique, so one payment is credited once)
    paymentId: String,
  },
  {
    timestamps: true,
  }
);

walletTransactionSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: "string" } } });

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
