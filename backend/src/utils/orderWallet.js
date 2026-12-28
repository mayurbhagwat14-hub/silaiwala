/**
 * Customer wallet as a payment source for orders (single orders and store checkout groups).
 *
 * Split payment (wallet + Razorpay): when the Razorpay order is created, each order stores
 * `walletShare = { razorpayOrderId, paymentType, amount }`. When that Razorpay payment is verified
 * (client verify or webhook), the share is deducted inside the same transaction that marks the
 * order paid. Wallet-only payments deduct the full amount the same way.
 */
const Customer = require("../models/Customer.js");
const WalletTransaction = require("../models/WalletTransaction.js");
const { sendNotification } = require("./notification.js");

class WalletShortError extends Error {}

/** Wallet share of an open split payment, if it belongs to this Razorpay order + stage */
const walletShareFor = (order, razorpay_order_id, paymentType) => {
  const ws = order?.walletShare;
  if (!ws || !ws.amount || ws.razorpayOrderId !== razorpay_order_id) return 0;
  if (ws.paymentType && paymentType && ws.paymentType !== paymentType) return 0;
  return Math.round(Number(ws.amount) || 0);
};

/** Customer's spendable wallet balance (whole rupees) */
const getWalletBalance = async (userId) => {
  const cust = await Customer.findOne({ user: userId }).select("walletBalance").lean();
  return Math.max(0, Math.floor(Number(cust?.walletBalance) || 0));
};

/**
 * Deducts wallet money for an order stage inside the payment transaction.
 * paymentRef makes it idempotent (unique WalletTransaction.paymentId).
 * Throws WalletShortError when the balance is no longer there.
 */
async function debitWalletForOrder(order, { amount, paymentType, paymentRef, session }) {
  const amt = Math.round(Number(amount) || 0);
  if (amt <= 0) return 0;
  const updated = await Customer.findOneAndUpdate(
    { user: order.customer, walletBalance: { $gte: amt } },
    { $inc: { walletBalance: -amt } },
    { new: true, session }
  );
  if (!updated) throw new WalletShortError("Insufficient wallet balance");
  await WalletTransaction.create([{
    user: order.customer,
    amount: amt,
    type: "debit",
    category: "order_payment",
    order: order._id,
    paymentId: paymentRef,
    description: `${paymentType === "advance" ? "Advance" : paymentType === "remaining" ? "Balance" : "Payment"} for order #${order.orderId}`,
  }], { session });
  order.walletAmountUsed = (Number(order.walletAmountUsed) || 0) + amt;
  order.walletShare = undefined;
  return amt;
}

/**
 * A split payment's Razorpay part arrived but the wallet part could not be taken:
 * credit the Razorpay part to the wallet (once per payment) so the customer loses nothing.
 */
async function creditShortPaymentToWallet(order, { rupees, razorpay_payment_id, extra = false }) {
  const amt = Math.round(Number(rupees) || 0);
  if (amt <= 0 || !order) return;
  try {
    await WalletTransaction.create({
      user: order.customer,
      amount: amt,
      type: "credit",
      category: "refund",
      order: order._id,
      paymentId: `SHORT-${razorpay_payment_id}`,
      description: `Payment for order #${order.orderId} returned to wallet (${extra ? "nothing was due" : "wallet balance changed"})`,
    });
  } catch (e) {
    if (e?.code === 11000) return; // already credited
    throw e;
  }
  await Customer.updateOne({ user: order.customer }, { $inc: { walletBalance: amt } });
  await sendNotification({
    recipient: order.customer,
    type: "WALLET_CREDIT",
    title: "Payment added to your wallet",
    message: extra
      ? `₹${amt} paid for order #${order.orderId} was not due, so it was added to your wallet.`
      : `Your wallet balance changed during payment for order #${order.orderId}, so ₹${amt} was added to your wallet. Please pay again.`,
    data: { orderId: order._id, targetUrl: `/user/orders/${order._id}/track` },
  }).catch(() => {});
}

module.exports = { WalletShortError, walletShareFor, getWalletBalance, debitWalletForOrder, creditShortPaymentToWallet };
