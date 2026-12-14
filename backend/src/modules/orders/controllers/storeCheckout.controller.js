const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../../../models/Order.js");
const Product = require("../../../models/Product.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const razorpay = require("../../../config/razorpay.js");
const { PUBLIC_PRODUCT_FILTER } = require("../../../utils/catalogVisibility.js");
const { checkStock, cleanVariantValue } = require("../../../utils/readymadeStock.js");
const { invokeController } = require("../../../utils/invokeController.js");
const { WalletShortError, walletShareFor, getWalletBalance, debitWalletForOrder } = require("../../../utils/orderWallet.js");

/**
 * Store (ready-made) checkout.
 *
 * A cart may hold products from several shops. Each shop gets its own order
 * (own tailor, delivery and status), and all of them share a `checkoutGroup`
 * so the customer pays once. Unpaid orders stay hidden from tailors and are
 * auto-cancelled by the cron job after UNPAID_READYMADE_MINUTES.
 */

const UNPAID_READYMADE_MINUTES = 30;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

/** Unpaid, live orders of a checkout group that belong to this customer */
const groupOrdersForPayment = (checkoutGroup, customerId, session = null) =>
  Order.find({
    checkoutGroup: String(checkoutGroup),
    customer: customerId,
    status: { $ne: "cancelled" },
    paymentStatus: { $ne: "paid" },
  }).session(session);

const groupTotal = (orders) => orders.reduce((s, o) => s + Math.round(Number(o.totalAmount) || 0), 0);

/**
 * @desc    Place a store order; split into one order per shop
 * @route   POST /api/v1/orders/store-checkout
 * @access  Customer
 * @body    { items: [{ product, quantity, selectedSize, selectedColor }], deliveryAddress, promoCode, specialInstructions }
 */
exports.createStoreCheckout = asyncHandler(async (req, res, next) => {
  const { items, deliveryAddress, promoCode, specialInstructions } = req.body;
  const { createOrder } = require("./order.controller.js");

  if (!Array.isArray(items) || !items.length) return next(new ErrorResponse("Your cart is empty", 400));
  if (items.length > 50) return next(new ErrorResponse("Too many items in one order", 400));
  if (!deliveryAddress?.street || !deliveryAddress?.city) return next(new ErrorResponse("Select a delivery address", 400));

  const lines = items.map((i) => ({
    product: String(i.product?._id || i.product || ""),
    quantity: Math.min(50, Math.max(1, Math.floor(Number(i.quantity) || 1))),
    selectedSize: cleanVariantValue(i.selectedSize || i.size),
    selectedColor: cleanVariantValue(i.selectedColor || i.color),
  }));
  if (lines.some((l) => !isId(l.product))) return next(new ErrorResponse("Only store products can be checked out here", 400));

  const products = await Product.find({ _id: { $in: lines.map((l) => l.product) }, ...PUBLIC_PRODUCT_FILTER }).select("tailor price").lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  if (lines.some((l) => !byId.has(l.product))) return next(new ErrorResponse("A product in your cart is no longer available. Remove it and try again.", 400));

  const stockProblem = await checkStock(lines);
  if (stockProblem) return next(new ErrorResponse(stockProblem, 400));

  // One group per shop; the biggest one is created first (it carries the promo code)
  const groups = new Map();
  for (const l of lines) {
    const p = byId.get(l.product);
    const key = String(p.tailor);
    const g = groups.get(key) || { items: [], subtotal: 0 };
    g.items.push(l);
    g.subtotal += (Number(p.price) || 0) * l.quantity;
    groups.set(key, g);
  }
  const ordered = [...groups.values()].sort((a, b) => b.subtotal - a.subtotal);

  const checkoutGroup = `CG-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  const created = [];
  try {
    for (const [idx, g] of ordered.entries()) {
      const { payload } = await invokeController(createOrder, {
        user: req.user,
        body: {
          items: g.items,
          deliveryAddress,
          promoCode: idx === 0 ? promoCode : undefined,
          specialInstructions,
          totalAmount: 0, // server-priced
        },
      });
      if (!payload?.data?._id) throw new ErrorResponse("Order could not be placed", 500);
      created.push(payload.data._id);
    }
  } catch (err) {
    if (created.length) {
      await Order.updateMany(
        { _id: { $in: created } },
        { $set: { status: "cancelled" }, $push: { trackingHistory: { status: "cancelled", message: "Checkout could not be completed", timestamp: new Date() } } }
      );
    }
    return next(err);
  }

  await Order.updateMany({ _id: { $in: created } }, { $set: { checkoutGroup } });
  const orders = await Order.find({ _id: { $in: created } }).sort({ totalAmount: -1 }).lean();

  res.status(201).json({
    success: true,
    checkoutGroup,
    totalAmount: groupTotal(orders),
    data: orders[0],
    orders,
  });
});

/** Razorpay order for every unpaid order of a checkout group (called from createRazorpayOrder) */
exports.createGroupRazorpayOrder = async (req, res, next) => {
  const { checkoutGroup } = req.body;
  const orders = await groupOrdersForPayment(checkoutGroup, req.user.id);
  if (!orders.length) return next(new ErrorResponse("Nothing left to pay in this checkout", 400));

  const total = groupTotal(orders);
  let amount = total;

  // Wallet: covers everything (→ pay-group-with-wallet) or part (→ Razorpay for the rest)
  let walletPart = 0;
  if (req.body.useWallet) {
    walletPart = Math.min(await getWalletBalance(req.user.id), total);
    if (walletPart > 0 && walletPart >= total) {
      return res.status(200).json({ success: true, data: { walletCovers: true, walletAmount: walletPart } });
    }
    amount = total - walletPart;
  }
  try {
    const razorpayOrder = await razorpay.orders.create({
      amount: amount * 100,
      currency: "INR",
      receipt: `receipt_${crypto.randomBytes(5).toString("hex")}`,
      notes: { checkoutGroup: String(checkoutGroup), paymentType: "full", orderIds: orders.map((o) => o.orderId).join(",").slice(0, 250) },
    });
    // Spread the wallet part over the group's orders (cleared on orders it doesn't reach)
    let left = walletPart;
    for (const o of orders) {
      const share = Math.min(left, Math.round(Number(o.totalAmount) || 0));
      left -= share;
      await Order.updateOne(
        { _id: o._id },
        share > 0
          ? { $set: { walletShare: { razorpayOrderId: razorpayOrder.id, paymentType: "full", amount: share } } }
          : { $unset: { walletShare: 1 } }
      );
    }
    return res.status(200).json({ success: true, data: { ...razorpayOrder, key: process.env.RAZORPAY_KEY_ID, walletAmount: walletPart } });
  } catch (error) {
    console.error("Razorpay group order error:", error);
    return res.status(500).json({ success: false, message: "Razorpay error", error: error.message || error.description });
  }
};

/**
 * Apply one captured Razorpay payment to every unpaid order of the group.
 * Shared by the client verify call and the webhook; idempotent.
 * @returns {Promise<{ applied: Order[], all: Order[] }>}
 */
exports.applyGroupPayment = async ({ checkoutGroup, customerId, razorpay_order_id, razorpay_payment_id, paidRupees, applyVerifiedPayment, afterPaymentCommitted }) => {
  const pending = await groupOrdersForPayment(checkoutGroup, customerId);
  const due = groupTotal(pending);
  const walletTotal = pending.reduce((sum, o) => sum + walletShareFor(o, razorpay_order_id, "full"), 0);
  if (pending.length && paidRupees != null && paidRupees + walletTotal + 1 < due) {
    throw new ErrorResponse(`Paid amount ₹${paidRupees} is less than the amount due ₹${due}`, 400);
  }

  const session = await mongoose.startSession();
  const applied = [];
  try {
    session.startTransaction();
    const fresh = await groupOrdersForPayment(checkoutGroup, customerId, session);
    for (const order of fresh) {
      const share = walletShareFor(order, razorpay_order_id, "full");
      if (share > 0) {
        await debitWalletForOrder(order, { amount: share, paymentType: "full", paymentRef: `WALLET-${razorpay_payment_id}-${order._id}`, session });
      }
      await applyVerifiedPayment(order, { paymentType: "full", razorpay_payment_id, razorpay_order_id, session });
      applied.push(order);
    }
    await session.commitTransaction();
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  for (const order of applied) await afterPaymentCommitted(order, "full");
  const all = await Order.find({ checkoutGroup: String(checkoutGroup), customer: customerId }).lean();
  return { applied, all };
};

/**
 * Pay every unpaid order of a checkout group from the wallet (wallet covers the whole group).
 * Called from order.controller (which owns applyVerifiedPayment / afterPaymentCommitted).
 */
exports.payGroupWithWallet = async ({ checkoutGroup, customerId, applyVerifiedPayment, afterPaymentCommitted }) => {
  const session = await mongoose.startSession();
  const applied = [];
  try {
    session.startTransaction();
    const fresh = await groupOrdersForPayment(checkoutGroup, customerId, session);
    if (!fresh.length) throw new ErrorResponse("Nothing left to pay in this checkout", 400);
    for (const order of fresh) {
      const ref = `WALLET-${order._id}-full`;
      await debitWalletForOrder(order, { amount: Math.round(Number(order.totalAmount) || 0), paymentType: "full", paymentRef: ref, session });
      order.$locals.paidByWallet = true;
      await applyVerifiedPayment(order, { paymentType: "full", razorpay_payment_id: ref, razorpay_order_id: null, session });
      applied.push(order);
    }
    await session.commitTransaction();
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    if (err instanceof WalletShortError) throw new ErrorResponse("Insufficient wallet balance", 400);
    throw err;
  } finally {
    session.endSession();
  }
  for (const order of applied) await afterPaymentCommitted(order, "full");
  return Order.find({ checkoutGroup: String(checkoutGroup), customer: customerId }).lean();
};

/**
 * Cron: cancel ready-made orders left unpaid for UNPAID_READYMADE_MINUTES.
 * Stock is only deducted on payment, so nothing has to be given back.
 */
exports.cancelStaleUnpaidReadymade = async () => {
  const cutoff = new Date(Date.now() - UNPAID_READYMADE_MINUTES * 60 * 1000);
  const stale = await Order.find({
    status: "pending",
    paymentStatus: { $ne: "paid" },
    createdByAdmin: { $ne: true },
    createdAt: { $lt: cutoff },
    "items.product": { $ne: null },
    "items.service": null,
  }).select("_id orderId customer").limit(200).lean();
  if (!stale.length) return 0;

  const { sendNotification } = require("../../../utils/notification.js");
  let count = 0;
  for (const o of stale) {
    const r = await Order.updateOne(
      { _id: o._id, status: "pending", paymentStatus: { $ne: "paid" } },
      {
        $set: { status: "cancelled" },
        $push: { trackingHistory: { status: "cancelled", message: `Cancelled: payment not completed within ${UNPAID_READYMADE_MINUTES} minutes`, timestamp: new Date() } },
      }
    );
    if (r.modifiedCount) {
      count++;
      sendNotification({
        recipient: o.customer,
        type: "ORDER_CANCELLED",
        title: "Order Cancelled",
        message: `Order #${o.orderId} was cancelled because payment was not completed. Your items are still in the store.`,
        data: { orderId: o._id, targetUrl: "/user/orders" },
      }).catch(() => {});
    }
  }
  return count;
};

exports.UNPAID_READYMADE_MINUTES = UNPAID_READYMADE_MINUTES;
