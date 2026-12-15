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

module.exports = { normalizeAddress, applyQuote, applyRejection, buildOrderFromRequest };
