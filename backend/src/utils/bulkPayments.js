/**
 * Money for bulk orders: what is paid, what is due, applying payments and refunds.
 *
 * Every rupee received is one entry in bulkOrder.payments. paymentStatus is derived from those
 * entries and the quote; nothing sets it by hand.
 */
const mongoose = require("mongoose");
const BulkOrder = require("../models/BulkOrder.js");
const Customer = require("../models/Customer.js");
const WalletTransaction = require("../models/WalletTransaction.js");
const ErrorResponse = require("./errorResponse.js");
const { sendNotification } = require("./notification.js");

const { PRE_ACCEPT, CLOSED, round2, moneySummary } = BulkOrder;

/** Builds a valid quote from admin input. The total is always price x quantity. */
function buildQuote(input, quantity) {
  const price = round2(input?.pricePerUnit);
  const qty = Number(quantity);
  if (!(price > 0)) throw new ErrorResponse("Enter a price per unit above ₹0", 400);
  if (!Number.isInteger(qty) || qty < 1) throw new ErrorResponse("The order quantity is not valid", 400);
  const total = Math.round(price * qty);
  const sent = input.totalAmount;
  if (sent != null && sent !== "" && !(Math.abs(Number(sent) - total) <= 1)) {
    throw new ErrorResponse(`Total must be ₹${price} x ${qty} = ₹${total}`, 400);
  }
  const deposit = input.depositRequired == null || input.depositRequired === "" ? NaN : Number(input.depositRequired);
  if (!Number.isInteger(deposit) || deposit < 0 || deposit > total) {
    throw new ErrorResponse(`Deposit must be a whole amount between ₹0 and ₹${total}`, 400);
  }
  return {
    pricePerUnit: price,
    totalAmount: total,
    depositRequired: deposit,
    validUntil: input.validUntil || undefined,
    adminNotes: input.adminNotes ? String(input.adminNotes) : undefined,
  };
}

/** Orders paid before payments[] existed: turn the old single-payment fields into an entry. */
function normalizeLegacy(order) {
  if (order.payments.length || order.paymentStatus === "pending") return;
  const m = moneySummary(order);
  if (m.paid > 0) {
    order.payments.push({
      kind: m.paid >= m.total ? "balance" : "deposit",
      method: order.razorpayPaymentId ? "razorpay" : "offline",
      amount: m.paid,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: order.razorpayPaymentId,
      at: order.updatedAt,
    });
  }
  if (!PRE_ACCEPT.includes(order.status) && !order.quoteAcceptedAt) order.quoteAcceptedAt = order.updatedAt || new Date();
}

function syncPaymentStatus(order) {
  const m = moneySummary(order);
  if (order.refund?.at) order.paymentStatus = order.refund.amount > 0 ? "refunded" : order.paymentStatus;
  else if (m.total > 0 && m.paid >= m.total) order.paymentStatus = "fully-paid";
  else if (m.paid > 0) order.paymentStatus = m.deposit > 0 && m.paid >= m.deposit ? "deposit-paid" : "partially-paid";
  else order.paymentStatus = "pending";
}

const isQuoteLocked = (order) =>
  !!order.quoteAcceptedAt || (!PRE_ACCEPT.includes(order.status) && moneySummary(order).paid > 0);

/**
 * Records money received. Safe to call twice with the same Razorpay payment.
 * Money above what the order costs (or for an already refunded order) goes to the customer's wallet.
 */
async function applyBulkPayment(bulkOrderId, { amount, kind, quoteTotal, razorpayOrderId, razorpayPaymentId, method = "razorpay", note, by, paidBefore }) {
  const received = round2(amount);
  if (!(received > 0)) throw new ErrorResponse("Payment amount is not valid", 400);

  const session = await mongoose.startSession();
  let order;
  let returned = 0;
  let already = false;
  try {
    await session.withTransaction(async () => {
      returned = 0;
      already = false;
      order = await BulkOrder.findById(bulkOrderId).session(session);
      if (!order) throw new ErrorResponse("Order not found", 404);
      normalizeLegacy(order);

      if (razorpayPaymentId && order.payments.some((p) => p.razorpayPaymentId === razorpayPaymentId)) {
        already = true;
        return;
      }
      const before = moneySummary(order);
      if (paidBefore != null && round2(paidBefore) !== before.paid) {
        throw new ErrorResponse("The paid amount has changed. Refresh and try again.", 409);
      }
      const room = order.refund?.at ? 0 : round2(Math.max(0, before.total - before.paid));
      if (method === "offline" && received > room) {
        throw new ErrorResponse(`Only ₹${room} is left to pay on this order`, 400);
      }
      const used = Math.min(received, room);
      returned = round2(received - used);

      order.payments.push({
        kind: kind === "balance" ? "balance" : "deposit",
        method, amount: used, returnedToWallet: returned || undefined,
        razorpayOrderId, razorpayPaymentId, note, by, at: new Date(),
      });
      if (razorpayPaymentId) {
        order.razorpayOrderId = razorpayOrderId;
        order.razorpayPaymentId = razorpayPaymentId;
      }

      const after = moneySummary(order);
      // A payment accepts the quote only if it is the quote the customer was shown
      const sameQuote = quoteTotal == null || round2(quoteTotal) === after.total;
      if (order.status === "quoted" && sameQuote && after.paid >= after.deposit) {
        order.status = "accepted";
        order.quoteAcceptedAt = new Date();
      } else if (!PRE_ACCEPT.includes(order.status) && !CLOSED.includes(order.status) && !order.quoteAcceptedAt) {
        order.quoteAcceptedAt = new Date();
      }
      syncPaymentStatus(order);
      order.history.push({
        status: order.status,
        message:
          `₹${used} ${method === "offline" ? "recorded by admin" : "paid online"}. Paid ₹${after.paid} of ₹${after.total}.` +
          (returned ? ` ₹${returned} was extra and went to the customer's wallet.` : ""),
        updatedBy: by || order.user,
      });

      if (returned > 0) {
        const c = await Customer.updateOne({ user: order.user }, { $inc: { walletBalance: returned } }, { session });
        if (!c.matchedCount) throw new ErrorResponse("Customer wallet not found", 409);
        await WalletTransaction.create([{
          user: order.user, amount: returned, type: "credit", category: "refund",
          paymentId: `BULK-EXTRA-${razorpayPaymentId}`,
          description: `Extra payment for bulk order #${order.orderId} returned`,
        }], { session });
      }
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }

  if (!already && returned > 0) {
    await sendNotification({
      recipient: order.user,
      type: "WALLET_CREDIT",
      title: "Payment added to your wallet",
      message: `₹${returned} paid for bulk order #${order.orderId} was not due, so it was added to your wallet.`,
      data: { targetUrl: "/user/wallet" },
    }).catch(() => {});
  }
  return order;
}

/** Refund a cancelled bulk order to the customer's wallet. The admin decides the amount; once only. */
async function refundBulkOrder(bulkOrderId, { amount, reason, by }) {
  const session = await mongoose.startSession();
  const give = Number(amount);
  let order;
  try {
    await session.withTransaction(async () => {
      order = await BulkOrder.findById(bulkOrderId).session(session);
      if (!order) throw new ErrorResponse("Order not found", 404);
      if (!CLOSED.includes(order.status)) throw new ErrorResponse("Only a cancelled order can be refunded", 400);
      if (order.refund?.at) throw new ErrorResponse("This order has already been refunded", 400);
      normalizeLegacy(order);
      const { paid } = moneySummary(order);
      if (paid <= 0) throw new ErrorResponse("The customer has not paid anything for this order", 400);
      if (amount == null || amount === "" || !(give >= 0 && give <= paid) || round2(give) !== give) {
        throw new ErrorResponse(`Refund must be between ₹0 and ₹${paid}`, 400);
      }
      if (give > 0) {
        const c = await Customer.updateOne({ user: order.user }, { $inc: { walletBalance: give } }, { session });
        if (!c.matchedCount) throw new ErrorResponse("Customer wallet not found", 409);
        await WalletTransaction.create([{
          user: order.user, amount: give, type: "credit", category: "refund",
          paymentId: `BULK-REFUND-${order._id}`,
          description: `Refund for cancelled bulk order #${order.orderId}`,
        }], { session });
      }
      order.refund = { amount: give, paidAmount: paid, reason: String(reason || "").trim().slice(0, 300) || undefined, by, at: new Date() };
      syncPaymentStatus(order);
      order.history.push({
        status: order.status,
        message: give > 0 ? `₹${give} of ₹${paid} refunded to the customer's wallet.` : "Closed without a refund.",
        updatedBy: by,
      });
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }
  if (give > 0) {
    await sendNotification({
      recipient: order.user,
      type: "WALLET_CREDIT",
      title: "Refund added to your wallet",
      message: `₹${give} for cancelled bulk order #${order.orderId} is in your Sewzella wallet.`,
      data: { targetUrl: "/user/wallet" },
    }).catch(() => {});
  }
  return order;
}

module.exports = { buildQuote, normalizeLegacy, syncPaymentStatus, isQuoteLocked, applyBulkPayment, refundBulkOrder };
