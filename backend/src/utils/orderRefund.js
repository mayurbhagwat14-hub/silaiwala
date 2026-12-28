/**
 * Money handling for cancelled orders.
 *
 * - Cancelled before cutting starts: everything the customer paid goes back to their wallet and
 *   the tailor's credit for the order is taken back, automatically.
 * - Cancelled after cutting (or packing for dispatch) has started: nothing moves until an admin
 *   decides how much the customer gets back and how much is taken from the tailor.
 *
 * An order is refunded once. The claim on the order and the wallet entries share one transaction.
 */
const mongoose = require("mongoose");
const Order = require("../models/Order.js");
const Customer = require("../models/Customer.js");
const Tailor = require("../models/Tailor.js");
const PaymentLedger = require("../models/PaymentLedger.js");
const WalletTransaction = require("../models/WalletTransaction.js");
const ErrorResponse = require("./errorResponse.js");
const { sendNotification } = require("./notification.js");

const WORK_STARTED = [
  "cutting", "stitching", "finishing", "quality-check",
  "ready", "ready-for-delivery", "ready-for-pickup", "out-for-delivery",
  "failed-delivery", "delivered", "product-delivered", "order-completed",
];

/** Rupees the customer has actually paid so far (advance and / or balance). */
function amountPaid(order) {
  const r = (v) => Math.round(Number(v) || 0);
  if (["paid", "refunded"].includes(order.paymentStatus) && order.refund?.paidAmount) return r(order.refund.paidAmount);
  if (order.paymentStatus === "paid") return r(order.totalAmount);
  return (
    (order.advancePaymentStatus === "paid" ? r(order.advancePaymentAmount) : 0) +
    (order.remainingPaymentStatus === "paid" ? r(order.remainingPaymentAmount) : 0)
  );
}

const hasWorkStarted = (order, previousStatus) =>
  WORK_STARTED.includes(previousStatus) ||
  (order.trackingHistory || []).some((h) => WORK_STARTED.includes(h.status));

/** What each tailor was credited for this order. A delivery partner's earnings are not included. */
async function tailorCredits(order, session = null) {
  const rows = await WalletTransaction.find({
    order: order._id,
    type: "credit",
    $or: [
      { category: "advance_payment" },
      { category: "order_earnings", user: order.tailor, description: /^Final settlement for order/i },
    ],
  }).session(session).lean();
  const byUser = new Map();
  for (const t of rows) byUser.set(String(t.user), (byUser.get(String(t.user)) || 0) + Math.round(Number(t.amount) || 0));
  return [...byUser].map(([user, amount]) => ({ user, amount }));
}

/** Numbers the admin needs to decide on a refund. */
async function getRefundSummary(order) {
  const paid = amountPaid(order);
  const credited = (await tailorCredits(order)).reduce((s, c) => s + c.amount, 0);
  return {
    status: order.refund?.status || "none",
    cancelled: order.status === "cancelled",
    workStarted: hasWorkStarted(order),
    paid,
    tailorCredited: credited,
    refund: order.refund || null,
  };
}

/**
 * Refund a cancelled order. Amounts default to everything.
 * @param {{ amount?: number, tailorDeduction?: number, reason?: string, by?: string }} opts
 */
async function refundOrder(orderId, { amount, tailorDeduction, reason, by } = {}) {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new ErrorResponse("Order not found", 404);
      if (order.status !== "cancelled") throw new ErrorResponse("Only a cancelled order can be refunded", 400);
      if (order.refund?.status === "done") throw new ErrorResponse("This order has already been refunded", 400);

      const paid = amountPaid(order);
      if (paid <= 0) throw new ErrorResponse("The customer has not paid anything for this order", 400);
      const credits = await tailorCredits(order, session);
      const credited = credits.reduce((s, c) => s + c.amount, 0);

      const give = amount == null ? paid : Number(amount);
      const take = tailorDeduction == null ? credited : Number(tailorDeduction);
      if (!Number.isInteger(give) || give < 0 || give > paid) {
        throw new ErrorResponse(`Refund must be a whole amount between ₹0 and ₹${paid}`, 400);
      }
      if (!Number.isInteger(take) || take < 0 || take > credited) {
        throw new ErrorResponse(`Tailor deduction must be a whole amount between ₹0 and ₹${credited}`, 400);
      }

      if (give > 0) {
        const c = await Customer.updateOne({ user: order.customer }, { $inc: { walletBalance: give } }, { session });
        if (!c.matchedCount) throw new ErrorResponse("Customer wallet not found", 409);
        await WalletTransaction.create([{
          user: order.customer,
          amount: give,
          type: "credit",
          category: "refund",
          order: order._id,
          paymentId: `REFUND-${order._id}`,
          description: `Refund for cancelled order #${order.orderId}`,
        }], { session });
      }

      // May go below zero if the tailor already withdrew it; later earnings make up for it
      let left = take;
      for (const c of credits) {
        const cut = Math.min(left, c.amount);
        if (cut <= 0) continue;
        left -= cut;
        const t = await Tailor.updateOne({ user: c.user }, { $inc: { walletBalance: -cut } }, { session });
        if (!t.matchedCount) throw new ErrorResponse("Tailor wallet not found", 409);
        await WalletTransaction.create([{
          user: c.user,
          amount: cut,
          type: "debit",
          category: "refund",
          order: order._id,
          description: `Order #${order.orderId} cancelled: amount taken back`,
        }], { session });
      }

      order.refund = {
        status: "done",
        paidAmount: paid,
        amount: give,
        tailorDeducted: take,
        reason: String(reason || "").trim().slice(0, 300) || undefined,
        by: by || undefined,
        at: new Date(),
      };
      if (give > 0) order.paymentStatus = "refunded";
      order.trackingHistory.push({
        status: "cancelled",
        timestamp: new Date(),
        message: give > 0 ? `₹${give} refunded to the customer's wallet.` : "Order closed without a refund.",
      });
      await order.save({ session });
      if (give > 0) {
        await PaymentLedger.updateMany(
          { order: order._id },
          { $set: { paymentStatus: "refunded", notes: `₹${give} of ₹${paid} refunded to wallet` } },
          { session }
        );
      }
      result = { order, amount: give, tailorDeducted: take, credits };
    });
  } finally {
    await session.endSession();
  }

  const { order } = result;
  if (result.amount > 0) {
    await sendNotification({
      recipient: order.customer,
      type: "WALLET_CREDIT",
      title: "Refund added to your wallet",
      message: `₹${result.amount} for cancelled order #${order.orderId} is in your Sewzella wallet.`,
      data: { orderId: order._id, targetUrl: "/user/wallet" },
    }).catch(() => {});
  }
  if (result.tailorDeducted > 0) {
    for (const c of result.credits) {
      await sendNotification({
        recipient: c.user,
        type: "WALLET_DEBIT",
        title: "Order cancelled",
        message: `Order #${order.orderId} was cancelled, so ₹${result.tailorDeducted} was taken back from your wallet.`,
        data: { orderId: order._id, targetUrl: "/partner/wallet" },
      }).catch(() => {});
    }
  }
  return result;
}

/**
 * Call after an order was saved as cancelled (safe to call again).
 * Never throws: a refund that cannot be made automatically is left for the admin.
 */
async function handleCancelledOrder(orderId, previousStatus) {
  try {
    const order = await Order.findById(orderId);
    if (!order || order.status !== "cancelled" || order.refund?.status === "done") return;
    const paid = amountPaid(order);
    if (paid <= 0) return;

    let why = "Work had already started";
    if (!hasWorkStarted(order, previousStatus)) {
      try {
        await refundOrder(orderId, { reason: "Cancelled before work started" });
        return;
      } catch (err) {
        console.error(`[refund] Automatic refund failed for ${order.orderId}:`, err);
        why = "The automatic refund failed";
      }
    }
    await Order.updateOne(
      { _id: orderId, "refund.status": { $ne: "done" } },
      { $set: { "refund.status": "awaiting_admin" } }
    );
    await sendNotification({
      recipient: "admins",
      type: "REFUND_NEEDED",
      title: "Refund decision needed",
      message: `Order #${order.orderId} was cancelled after the customer paid ₹${paid}. ${why}. Open the order to decide the refund.`,
      data: { orderId: order._id, targetUrl: "/admin/orders" },
    }).catch(() => {});
  } catch (err) {
    console.error(`[refund] Could not handle cancelled order ${orderId}:`, err);
  }
}

module.exports = { amountPaid, hasWorkStarted, getRefundSummary, refundOrder, handleCancelledOrder };
