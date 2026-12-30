const mongoose = require("mongoose");

const bulkOrderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      unique: true,
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    organizationName: {
      type: String,
      trim: true,
    },
    contactPerson: {
      type: String,
      required: true,
    },
    phoneNumber: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
    },
    orderType: {
      type: String,
      enum: ["school", "corporate", "event", "wholesale", "other"],
      default: "other",
    },
    serviceType: {
      type: String, // e.g., "Men's Formal Shirts", "Women's Blazers"
      required: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
    },
    estimatedQuantity: {
      type: Number,
      required: true,
      min: 10, // Minimum for bulk
    },
    fabricPreference: {
      type: String,
      enum: ["customer-provided", "platform-provided", "open-to-suggestions"],
      default: "platform-provided",
    },
    expectedDeliveryDate: {
      type: Date,
    },
    location: {
      address: { type: String, required: true },
      city: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    measurementMethod: {
      type: String,
      enum: ["standard-sizes", "custom-sheet", "custom-measurements", "on-site-service"],
      default: "standard-sizes",
    },
    customMeasurements: {
      type: mongoose.Schema.Types.Mixed,
    },
    sizeDistribution: {
      S: { type: Number, default: 0 },
      M: { type: Number, default: 0 },
      L: { type: Number, default: 0 },
      XL: { type: Number, default: 0 },
      XXL: { type: Number, default: 0 },
    },
    notes: {
      type: String,
    },
    measurementSheet: {
      type: String, // URL to uploaded Excel/PDF
    },
    referenceImages: [String], // URLs to Cloudinary
    tailor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    deliveryPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    createdByAdmin: {
      type: Boolean,
      default: false,
    },
    adminCreator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    status: {
      type: String,
      enum: [
        "pending", 
        "reviewing", 
        "quoted", 
        "accepted", 
        "rejected", 
        "in-production", 
        "completed", 
        "cancelled",
        "ready-for-pickup",
        "shipped",
        "delivered",
        "accepted-by-tailor",
        "fabric-ready-for-pickup"
      ],
      default: "pending",
    },
    quote: {
      pricePerUnit: { type: Number },
      totalAmount: { type: Number },
      depositRequired: { type: Number },
      validUntil: { type: Date },
      adminNotes: { type: String },
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "deposit-paid", "partially-paid", "fully-paid", "refunded"],
      default: "pending",
    },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    quoteAcceptedAt: { type: Date }, // the quote can't change after this
    // Every payment received. amount = what counts towards this order
    payments: [
      {
        kind: { type: String, enum: ["deposit", "balance"] },
        method: { type: String, enum: ["razorpay", "offline"], default: "razorpay" },
        amount: { type: Number, min: 0 },
        returnedToWallet: { type: Number },
        razorpayOrderId: String,
        razorpayPaymentId: String,
        note: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        at: { type: Date, default: Date.now },
      },
    ],
    // Set once an admin has settled a cancelled order (amount may be 0)
    refund: {
      amount: Number,
      paidAmount: Number,
      reason: String,
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: Date,
    },
    history: [
      {
        status: String,
        message: String,
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
    id: false,
    toJSON: { virtuals: true },
  }
);

const PRE_ACCEPT = ["pending", "reviewing", "quoted"];
const CLOSED = ["cancelled", "rejected"];
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** What the order costs, what is paid and what the customer has to pay next. */
function moneySummary(order) {
  const total = Math.max(0, round2(order.quote?.totalAmount));
  const deposit = Math.min(total, Math.max(0, round2(order.quote?.depositRequired)));
  let paid = round2((order.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0));
  if (!order.payments?.length) {
    // orders paid before payments[] existed
    if (order.paymentStatus === "deposit-paid") paid = deposit;
    if (order.paymentStatus === "fully-paid") paid = total;
  }
  const balance = round2(Math.max(0, total - paid));
  const depositDue = round2(Math.max(0, deposit - paid));
  const closed = CLOSED.includes(order.status);
  let due = 0;
  let dueKind = null;
  if (!closed && total > 0 && !["pending", "reviewing"].includes(order.status)) {
    if (depositDue > 0) [due, dueKind] = [depositDue, "deposit"];
    else if (order.status !== "quoted" && balance > 0) [due, dueKind] = [balance, "balance"];
  }
  return {
    total, deposit, paid, balance, due, dueKind,
    refundPending: closed && paid > 0 && !order.refund?.at,
  };
}

bulkOrderSchema.virtual("money").get(function () {
  return moneySummary(this);
});

// Pre-save hook to generate orderId if not present
bulkOrderSchema.pre("validate", async function () {
  if (!this.orderId) {
    const count = await mongoose.model("BulkOrder").countDocuments();
    this.orderId = `BULK-${1000 + count + 1}`;
  }
});

module.exports = mongoose.model("BulkOrder", bulkOrderSchema);
Object.assign(module.exports, { PRE_ACCEPT, CLOSED, round2, moneySummary });
