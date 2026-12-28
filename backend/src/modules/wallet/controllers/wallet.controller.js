const mongoose = require("mongoose");
const WalletTransaction = require("../../../models/WalletTransaction.js");
const WithdrawalRequest = require("../../../models/WithdrawalRequest.js");
const Tailor = require("../../../models/Tailor.js");
const Delivery = require("../../../models/Delivery.js");
const Customer = require("../../../models/Customer.js");
const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
const Settings = require("../../../models/Settings.js");
const User = require("../../../models/User.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");

/**
 * @desc    Get current user's wallet dashboard
 * @route   GET /api/v1/wallet/dashboard
 * @access  Private (Tailor/Delivery)
 */
exports.getWalletDashboard = asyncHandler(async (req, res, next) => {
  const { role, id } = req.user;
  
  let profile;
  if (role === "tailor") {
    profile = await Tailor.findOne({ user: id });
  } else if (role === "delivery") {
    profile = await Delivery.findOne({ user: id });
  } else if (role === "user" || role === "customer") {
    profile = await Customer.findOne({ user: id });
  } else if (role === "measurement_executive") {
    profile = await MeasurementExecutive.findOne({ user: id });
  }

  if (!profile) {
    return next(new ErrorResponse("Profile not found", 404));
  }

  // Get recent transactions
  const transactions = await WalletTransaction.find({ user: id })
    .sort("-createdAt")
    .limit(10)
    .populate("order", "orderId totalAmount")
    .populate("withdrawalRequest", "status transactionReference proofOfPayment");

  // Get pending withdrawals
  const withdrawals = await WithdrawalRequest.find({ user: id, status: "pending" });

  res.status(200).json({
    success: true,
    data: {
      balance: profile.walletBalance || 0,
      totalEarned: profile.totalEarned || 0, // Tailor might use different field, handled below if needed
      totalWithdrawn: profile.totalWithdrawn || 0,
      pendingWithdrawals: withdrawals.reduce((sum, w) => sum + w.amount, 0),
      codWalletBalance: profile.codWalletBalance || 0,
      cashBlocked: profile.cashBlocked || false,
      recentTransactions: transactions
    }
  });
});

/**
 * @desc    Get all transactions for the current user
 * @route   GET /api/v1/wallet/transactions
 * @access  Private (Tailor/Delivery/MeasurementExecutive)
 */
exports.getUserTransactions = asyncHandler(async (req, res, next) => {
  const { id } = req.user;

  const transactions = await WalletTransaction.find({ user: id })
    .sort("-createdAt")
    .populate("order", "orderId totalAmount")
    .populate("withdrawalRequest", "status transactionReference proofOfPayment");

  res.status(200).json({
    success: true,
    data: transactions
  });
});

/**
 * @desc    Request a withdrawal
 * @route   POST /api/v1/wallet/withdraw
 * @access  Private (Tailor/Delivery)
 */
exports.requestWithdrawal = asyncHandler(async (req, res, next) => {
  const amount = parseFloat(req.body.amount);
  const { method, bankDetails } = req.body;
  const { role, id } = req.user;

  if (!amount || amount < 50) {
    return next(new ErrorResponse("Minimum withdrawal amount is ₹50", 400));
  }

  let profile;
  if (role === "tailor") {
    profile = await Tailor.findOne({ user: id });
  } else if (role === "delivery") {
    profile = await Delivery.findOne({ user: id });
  } else if (role === "user" || role === "customer") {
    profile = await Customer.findOne({ user: id });
  } else if (role === "measurement_executive") {
    profile = await MeasurementExecutive.findOne({ user: id });
  }

  if (!profile) {
    return next(new ErrorResponse("Profile not found", 404));
  }

  if (profile.walletBalance < amount) {
    return next(new ErrorResponse("Insufficient wallet balance", 400));
  }

  // Create Request first to validate schema constraints before deducting
  const withdrawal = await WithdrawalRequest.create({
    user: id,
    role: role,
    amount: amount,
    method: method || "upi",
    status: "pending",
    bankDetails: bankDetails || profile.bankDetails
  });

  // Deduct in one step, so two requests at the same moment cannot both spend the same balance
  const deducted = await profile.constructor.updateOne(
    { _id: profile._id, walletBalance: { $gte: withdrawal.amount } },
    { $inc: { walletBalance: -withdrawal.amount } }
  );
  if (!deducted.modifiedCount) {
    await WithdrawalRequest.deleteOne({ _id: withdrawal._id });
    return next(new ErrorResponse("Insufficient wallet balance", 400));
  }

  // Log transaction
  await WalletTransaction.create({
    user: id,
    amount: amount,
    type: "debit",
    category: "withdrawal",
    withdrawalRequest: withdrawal._id,
    description: "Withdrawal request initiated"
  });

  // Notify Admins
  const adminUsers = await User.find({ role: 'admin' });
  for (const adminUser of adminUsers) {
    await sendNotification({
      recipient: adminUser._id,
      type: "WITHDRAWAL_REQUESTED",
      title: "New Withdrawal Request",
      message: `A new withdrawal of ₹${amount} was requested by a ${role}.`,
      data: { targetUrl: '/admin/finance' }
    });
  }

  res.status(200).json({
    success: true,
    message: "Withdrawal requested successfully",
    data: withdrawal
  });
});

/**
 * @desc    Get all withdrawal requests (Admin)
 * @route   GET /api/v1/wallet/admin/withdrawals
 * @access  Private (Admin)
 */
exports.getAllWithdrawals = asyncHandler(async (req, res, next) => {
  const { status, role } = req.query;
  const query = {};

  if (status) query.status = status;
  if (role) query.role = role;

  const withdrawals = await WithdrawalRequest.find(query)
    .populate("user", "name email phoneNumber")
    .sort("-createdAt");

  res.status(200).json({
    success: true,
    count: withdrawals.length,
    data: withdrawals
  });
});

/**
 * @desc    Update withdrawal status (Admin)
 * @route   PATCH /api/v1/wallet/admin/withdrawals/:id
 * @access  Private (Admin)
 */
exports.updateWithdrawalStatus = asyncHandler(async (req, res, next) => {
  const { status, transactionReference, adminNotes, proofOfPayment } = req.body;
  
  const withdrawal = await WithdrawalRequest.findById(req.params.id);
  if (!withdrawal) {
    return next(new ErrorResponse("Withdrawal request not found", 404));
  }

  if (withdrawal.status === "paid" || withdrawal.status === "rejected") {
    return next(new ErrorResponse(`Cannot update a ${withdrawal.status} request`, 400));
  }

  withdrawal.status = status;
  if (adminNotes) withdrawal.adminNotes = adminNotes;
  if (transactionReference) withdrawal.transactionReference = transactionReference;
  if (proofOfPayment) withdrawal.proofOfPayment = proofOfPayment;

  if (status === "paid") {
    withdrawal.paidAt = new Date();
    // Update total withdrawn in profile
    let Model;
    if (withdrawal.role === "tailor") Model = Tailor;
    else if (withdrawal.role === "delivery") Model = Delivery;
    else if (withdrawal.role === "user" || withdrawal.role === "customer") Model = Customer;
    else if (withdrawal.role === "measurement_executive") Model = MeasurementExecutive;

    if (Model) {
      await Model.updateOne({ user: withdrawal.user }, { $inc: { totalWithdrawn: withdrawal.amount } });
    }
  } else if (status === "rejected") {
    // Refund to wallet
    let Model;
    if (withdrawal.role === "tailor") Model = Tailor;
    else if (withdrawal.role === "delivery") Model = Delivery;
    else if (withdrawal.role === "user" || withdrawal.role === "customer") Model = Customer;
    else if (withdrawal.role === "measurement_executive") Model = MeasurementExecutive;

    if (Model) {
      await Model.updateOne({ user: withdrawal.user }, { $inc: { walletBalance: withdrawal.amount } });
      // Log refund
      await WalletTransaction.create({
        user: withdrawal.user,
        amount: withdrawal.amount,
        type: "credit",
        category: "withdrawal",
        withdrawalRequest: withdrawal._id,
        description: "Withdrawal request rejected - Refunded to wallet"
      });
    }

    await sendNotification({
      recipient: withdrawal.user,
      type: "WITHDRAWAL_REJECTED",
      title: "Withdrawal Rejected",
      message: `Your withdrawal request of ₹${withdrawal.amount} has been rejected. The amount has been refunded to your wallet.`,
    });
  } else if (status === "approved") {
    withdrawal.approvedAt = new Date();

    await sendNotification({
      recipient: withdrawal.user,
      type: "WITHDRAWAL_APPROVED",
      title: "Withdrawal Approved",
      message: `Your withdrawal request of ₹${withdrawal.amount} has been approved and is being processed.`,
    });
  }

  await withdrawal.save();

  if (status === "paid") {
    await sendNotification({
      recipient: withdrawal.user,
      type: "WITHDRAWAL_PAID",
      title: "Payout Completed",
      message: `Your withdrawal of ₹${withdrawal.amount} has been successfully transferred to your account.`,
    });
  }

  res.status(200).json({
    success: true,
    data: withdrawal
  });
});

/* ───────────── Customer wallet top-up (Razorpay) ───────────── */

const TOPUP_MIN = 10;
const TOPUP_MAX = 50000;

/**
 * @desc    Create a Razorpay order to add money to the customer's wallet
 * @route   POST /api/v1/wallet/topup/order
 * @access  Private (Customer)
 */
exports.createTopupOrder = asyncHandler(async (req, res, next) => {
  const amount = Math.round(Number(req.body?.amount));
  if (!Number.isFinite(amount) || amount < TOPUP_MIN) {
    return next(new ErrorResponse(`Minimum amount is ₹${TOPUP_MIN}`, 400));
  }
  if (amount > TOPUP_MAX) {
    return next(new ErrorResponse(`You can add up to ₹${TOPUP_MAX.toLocaleString("en-IN")} at a time`, 400));
  }

  const customer = await Customer.findOne({ user: req.user.id }).select("_id");
  if (!customer) return next(new ErrorResponse("Profile not found", 404));

  const razorpay = require("../../../config/razorpay.js");
  let order;
  try {
    order = await razorpay.orders.create({
      amount: amount * 100,
      currency: "INR",
      receipt: `wallet_${String(req.user.id).slice(-8)}_${Date.now()}`.slice(0, 40),
      notes: { purpose: "wallet_topup", userId: String(req.user.id) },
    });
  } catch (e) {
    console.error("Wallet top-up Razorpay order failed:", e?.error || e?.message);
    return next(new ErrorResponse("Could not start payment. Please try again.", 502));
  }

  res.status(200).json({ success: true, data: { ...order, key: process.env.RAZORPAY_KEY_ID } });
});

/**
 * @desc    Verify a top-up payment and credit the wallet (safe to retry)
 * @route   POST /api/v1/wallet/topup/verify
 * @access  Private (Customer)
 */
exports.verifyTopup = asyncHandler(async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return next(new ErrorResponse("Payment details missing", 400));
  }

  const crypto = require("crypto");
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  const sigOk =
    typeof razorpay_signature === "string" &&
    razorpay_signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(razorpay_signature), Buffer.from(expected));
  if (!sigOk) return next(new ErrorResponse("Invalid payment signature", 400));

  const userId = String(req.user.id);
  const balanceNow = async () => (await Customer.findOne({ user: userId }).select("walletBalance"))?.walletBalance || 0;

  // Already credited (retried verify) → just report the balance
  const done = await WalletTransaction.findOne({ paymentId: razorpay_payment_id });
  if (done) {
    if (String(done.user) !== userId) return next(new ErrorResponse("Invalid payment", 400));
    return res.status(200).json({ success: true, data: { amount: done.amount, balance: await balanceNow() } });
  }

  // Amount and owner come from Razorpay, never from the client
  const razorpay = require("../../../config/razorpay.js");
  let order;
  try {
    order = await razorpay.orders.fetch(razorpay_order_id);
  } catch (e) {
    console.error("Wallet top-up: order fetch failed:", e?.error || e?.message);
    return next(new ErrorResponse("Could not confirm payment. If money was deducted it will be added shortly.", 502));
  }
  if (order?.notes?.purpose !== "wallet_topup" || String(order?.notes?.userId) !== userId) {
    return next(new ErrorResponse("Invalid payment", 400));
  }
  const amount = Number(order.amount) / 100;

  let txn;
  try {
    txn = await WalletTransaction.create({
      user: userId,
      amount,
      type: "credit",
      category: "wallet_topup",
      paymentId: razorpay_payment_id,
      description: "Money added to wallet",
    });
  } catch (e) {
    if (e?.code === 11000) {
      return res.status(200).json({ success: true, data: { amount, balance: await balanceNow() } });
    }
    throw e;
  }

  const customer = await Customer.findOneAndUpdate(
    { user: userId },
    { $inc: { walletBalance: amount } },
    { new: true }
  );
  if (!customer) {
    txn.status = "failed";
    await txn.save();
    await sendNotification({
      recipient: "admins",
      type: "WALLET_TOPUP_FAILED",
      title: "Wallet top-up needs attention",
      message: `Payment ${razorpay_payment_id} (₹${amount}) could not be credited: customer profile missing. Check and refund.`,
      data: { targetUrl: "/admin/finance" },
    });
    return next(new ErrorResponse("Could not add money. Our team will contact you about a refund.", 409));
  }

  res.status(200).json({ success: true, data: { amount, balance: customer.walletBalance } });
});
