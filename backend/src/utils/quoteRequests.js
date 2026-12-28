/**
 * Shared logic for the two "request → tailor quote → customer pays → order" flows:
 * alterations (Alteration model) and custom designs (CustomDesign model).
 *
 * Once paid, the request becomes a normal Order and goes through the same payment
 * pipeline as any other order (applyVerifiedPayment / afterPaymentCommitted), so the
 * tailor wallet, payment ledger, measurement request and notifications all happen
 * exactly as they do for a regular stitching order.
 */
const crypto = require("crypto");
const Order = require("../models/Order.js");
const ErrorResponse = require("./errorResponse.js");
const { parseEstimatedDays, addDays } = require("./deliveryEstimate.js");

// Extra days on top of the tailor's own estimate: garment / fabric travels to the shop
// and back. Custom designs also wait for the home measurement visit.
const BUFFER_DAYS = { alteration: 2, customDesign: 4 };

/** Customer address (any of the shapes the apps send) → the stored request / order address */
function normalizeAddress(addr) {
  if (!addr || typeof addr !== "object") return undefined;
  const coords = addr.location?.coordinates;
  return {
    receiverName: addr.receiverName || addr.name || undefined,
    phone: addr.phone || addr.phoneNumber || undefined,
    street: addr.street || addr.addressLine1 || addr.address || "",
    city: addr.city || "",
    state: addr.state || "",
    zipCode: addr.zipCode || addr.pincode || "",
    location: Array.isArray(coords) && coords.length === 2 ? { type: "Point", coordinates: coords } : undefined,
  };
}

/**
 * Validate and apply the tailor's quote. Accepts `estimatedDays` (number, preferred) and/or
 * the older free-text `estimatedCompletionTime` ("2-3 Days").
 * @returns {ErrorResponse|null} an error to pass to next(), or null when applied
 */
function applyQuote(doc, { quoteAmount, estimatedDays, estimatedCompletionTime }) {
  const amount = Number(quoteAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return new ErrorResponse("Please enter a valid quote amount", 400);
  }
  const days = parseEstimatedDays(estimatedDays) || parseEstimatedDays(estimatedCompletionTime);
  if (!days) {
    return new ErrorResponse("Please enter how many days you need to complete the work", 400);
  }
  if (days > 90) {
    return new ErrorResponse("Completion time cannot be more than 90 days", 400);
  }
  if (["accepted", "rejected"].includes(doc.quotationStatus) || doc.paymentStatus === "paid") {
    return new ErrorResponse("Cannot modify a quote that has already been decided", 400);
  }
  doc.quoteAmount = Math.round(amount);
  doc.estimatedDays = days;
  doc.estimatedCompletionTime = String(estimatedCompletionTime || "").trim() || `${days} ${days === 1 ? "day" : "days"}`;
  doc.quotationStatus = "quoted";
  doc.rejectionReason = undefined;
  return null;
}

/** Tailor declines the request. @returns {ErrorResponse|null} */
function applyRejection(doc, reason) {
  if (doc.paymentStatus === "paid" || doc.quotationStatus === "accepted") {
    return new ErrorResponse("This request is already paid and cannot be declined", 400);
  }
  if (doc.quotationStatus === "rejected") {
    return new ErrorResponse("This request is already declined", 400);
  }
  doc.quotationStatus = "rejected";
  doc.rejectionReason = String(reason || "").trim().slice(0, 500) || undefined;
  return null;
}

/**
 * Build the (unsaved) Order for a paid request. Starts as an accepted "pending" order so the
 * shared payment pipeline moves it forward exactly like a regular order.
 *
 * @param {"alteration"|"customDesign"} kind
 */
function buildOrderFromRequest(kind, doc, { finalTotal, deliveryFee, platformFee, taxes, advancePct }) {
  const now = new Date();
  const total = Math.round(Number(finalTotal) || Number(doc.quoteAmount) || 0);
  const days = doc.estimatedDays || parseEstimatedDays(doc.estimatedCompletionTime);
  const isAlteration = kind === "alteration";

  const order = new Order({
    orderId: `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    customer: doc.customer,
    tailor: doc.tailor,
    totalAmount: total,
    deliveryFee: Number(deliveryFee) || 0,
    platformFee: Number(platformFee) || 0,
    gstAmount: Number(taxes) || 0,
    status: "pending",
    // The tailor accepted the work by quoting it
    acceptedAt: now,
    paymentStatus: "pending",
    deliveryAddress: doc.pickupAddress,
    fabricPickupRequired: true,
    // Order caps this note at 300 chars; the full text stays on the request (items[].alterationRef / customDesignRef)
    specialInstructions: String(doc.description || "").slice(0, 300),
    expectedDeliveryDate: days ? addDays(now, days + BUFFER_DAYS[kind]) : null,
    items: [
      {
        ...(isAlteration
          ? { isAlteration: true, alterationRef: doc._id }
          : { isCustomDesign: true, customDesignRef: doc._id }),
        quantity: 1,
        price: Math.round(Number(doc.quoteAmount) || 0),
        fabricSource: "customer",
      },
    ],
    trackingHistory: [
      {
        status: "pending",
        timestamp: now,
        message: `${isAlteration ? "Alteration" : "Custom design"} quote of ₹${doc.quoteAmount} accepted by the customer.`,
      },
    ],
  });

  if (isAlteration) {
    // Paid in full up front; the existing garment is picked up, no measurement visit
    order.advancePaymentAmount = total;
    order.remainingPaymentAmount = 0;
  } else {
    // Advance now, rest on delivery; a measurement executive visits the customer first
    const advance = Math.round(total * ((Number(advancePct) || 30) / 100));
    order.advancePaymentAmount = advance;
    order.remainingPaymentAmount = total - advance;
    order.isMeasurementHome = true;
    order.measurementMethod = "home";
  }
  return order;
}

const quoteModel = (kind) =>
  kind === "alteration" ? require("../models/Alteration.js") : require("../models/CustomDesign.js");

/**
 * The bill for a quote, always computed on the server. Same formula the request cards show:
 * quote + delivery (base + km) + platform fee + GST on (quote + platform fee).
 */
async function computeQuoteBill(kind, doc) {
  const Tailor = require("../models/Tailor.js");
  const Settings = require("../models/Settings.js");
  const { getRoadDistanceKm } = require("./checkoutPricing.js");
  const settings = await Settings.getSettings();
  const tailor = await Tailor.findOne({ user: doc.tailor }).select("location").lean();

  const [uLng, uLat] = doc.pickupAddress?.location?.coordinates || [];
  const [tLng, tLat] = tailor?.location?.coordinates || [];
  const distanceKm = await getRoadDistanceKm(tLat, tLng, uLat, uLng);
  const baseFee = Number(settings.deliveryRates?.baseFee) || 0;
  const perKm = Number(settings.deliveryRates?.perKmRate) || 0;

  const quoteAmount = Math.round(Number(doc.quoteAmount) || 0);
  const deliveryFee = distanceKm > 0 ? Math.round(baseFee + distanceKm * perKm) : Math.round(baseFee || 49);
  const platformFee = Math.round(quoteAmount * ((settings.walletConfig?.platformFeePercentage ?? 5) / 100));
  const gstPercentage = settings.pricing?.gstPercentage ?? 5;
  const taxes = Math.round((quoteAmount + platformFee) * (gstPercentage / 100));
  const total = quoteAmount + deliveryFee + platformFee + taxes;
  // Alterations are paid in full, custom designs pay the admin's advance %
  const advancePct = kind === "alteration" ? 100 : Number(settings.walletConfig?.advancePercentage) || 30;
  return {
    quoteAmount,
    deliveryFee,
    distanceKm,
    platformFee,
    taxes,
    gstPercentage,
    total,
    advancePct,
    dueNow: Math.round(total * (advancePct / 100)),
  };
}

/** Open a Razorpay order for a quoted request and remember its bill. */
async function createQuotePayment(kind, doc) {
  const razorpay = require("../config/razorpay.js");
  const bill = await computeQuoteBill(kind, doc);
  if (bill.quoteAmount <= 0) throw new ErrorResponse("This request has no quote to pay", 400);
  const rzpOrder = await razorpay.orders.create({
    amount: bill.dueNow * 100, // paise
    currency: "INR",
    receipt: `${kind === "alteration" ? "alt" : "cdr"}_receipt_${crypto.randomBytes(5).toString("hex")}`,
    notes: { quoteKind: kind, quoteId: String(doc._id) },
  });
  await quoteModel(kind).updateOne(
    { _id: doc._id },
    { $push: { paymentBills: { ...bill, razorpayOrderId: rzpOrder.id } } }
  );
  return { ...rzpOrder, key: process.env.RAZORPAY_KEY_ID, bill };
}

/** Bill of a Razorpay order opened before bills were stored: accept it only if it covers the amount due. */
async function legacyQuoteBill(kind, doc, razorpay_order_id) {
  const rzpOrder = await require("../config/razorpay.js").orders.fetch(razorpay_order_id);
  const prefix = kind === "alteration" ? "alt_receipt_" : "cdr_receipt_";
  const bill = await computeQuoteBill(kind, doc);
  const paid = Number(rzpOrder?.amount || 0) / 100;
  if (rzpOrder?.notes?.quoteId || !String(rzpOrder?.receipt || "").startsWith(prefix) || paid + 2 < bill.dueNow) {
    return null;
  }
  return bill;
}

/**
 * Turn a paid quote into an Order. Used by the app's verify call and by the Razorpay webhook,
 * whichever comes first; the second one gets the same order back.
 * The caller must already have checked the payment signature.
 */
async function applyQuotePayment(kind, docId, { razorpay_order_id, razorpay_payment_id }) {
  const mongoose = require("mongoose");
  const Model = quoteModel(kind);
  const paymentType = kind === "alteration" ? "full" : "advance";
  // Lazy: the order controller is large and loads many modules
  const { applyVerifiedPayment, afterPaymentCommitted } = require("../modules/orders/controllers/order.controller.js");

  for (let attempt = 1; ; attempt++) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const doc = await Model.findById(docId).session(session);
      if (!doc) throw new ErrorResponse("Request not found", 404);

      const used = await Order.findOne({ razorpayOrderId: razorpay_order_id }).session(session);
      if (used) {
        await session.abortTransaction();
        if (String(used._id) === String(doc.linkedOrderId)) return used;
        throw new ErrorResponse("This payment has already been used", 400);
      }

      const bill =
        (doc.paymentBills || []).find((b) => b.razorpayOrderId === razorpay_order_id) ||
        (doc.paymentStatus === "paid" ? null : await legacyQuoteBill(kind, doc, razorpay_order_id));
      if (!bill) throw new ErrorResponse("Payment does not match this request", 400);

      if (doc.paymentStatus === "paid" || doc.quotationStatus === "rejected") {
        await session.abortTransaction();
        await require("./notification.js").sendNotification({
          recipient: "admins",
          type: "WALLET_PAYMENT_MISMATCH",
          title: "Refund needed: extra payment",
          message: `Payment ${razorpay_payment_id} (₹${bill.dueNow}) came for a request that is already ${doc.paymentStatus === "paid" ? "paid" : "declined"}. Refund it to the customer.`,
          data: { targetUrl: "/admin/orders" },
        }).catch(() => {});
        throw new ErrorResponse("This request is no longer open for payment. Your money will be refunded.", 400);
      }

      doc.paymentStatus = "paid";
      doc.quotationStatus = "accepted";
      doc.quoteAmount = bill.quoteAmount; // the price the customer actually agreed to
      const order = buildOrderFromRequest(kind, doc, {
        finalTotal: bill.total,
        deliveryFee: bill.deliveryFee,
        platformFee: bill.platformFee,
        taxes: bill.taxes,
        advancePct: bill.advancePct,
      });
      order.gstPercentage = bill.gstPercentage;
      order.deliveryDistance = bill.distanceKm || 0;
      await applyVerifiedPayment(order, { paymentType, razorpay_payment_id, razorpay_order_id, session });
      doc.linkedOrderId = order._id;
      await doc.save({ session });
      await session.commitTransaction();

      await afterPaymentCommitted(order, paymentType);
      return order;
    } catch (err) {
      if (session.inTransaction()) await session.abortTransaction();
      // Verify call and webhook arrived together: look again, the other one has usually finished
      if (attempt < 4 && err?.errorLabels?.includes?.("TransientTransactionError")) {
        await new Promise((r) => setTimeout(r, 150 * attempt));
        continue;
      }
      throw err;
    } finally {
      session.endSession();
    }
  }
}

module.exports = {
  normalizeAddress,
  applyQuote,
  applyRejection,
  buildOrderFromRequest,
  computeQuoteBill,
  createQuotePayment,
  applyQuotePayment,
};
