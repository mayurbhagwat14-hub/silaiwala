const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      unique: true,
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tailor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    deliveryPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    pickupPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    dropoffPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    rejectedBy: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    }],
    pendingPartnerCandidates: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    }],
    // Admin was alerted to assign manually for the current broadcast (cleared on re-broadcast)
    deliveryEscalatedAt: { type: Date, default: null },
    requestSentAt: {
      type: Date
    },
    currentSearchRadius: {
      type: Number,
      default: 15000 // 15km in meters
    },
    // Single source of truth for the "finding a delivery partner" UI.
    //   searching → broadcast is live (radius grows every few minutes via cron)
    //   escalated → max radius reached / nobody accepted; admin has been asked to assign
    //   idle      → no search running (partner accepted / assigned, or search not needed)
    // No defaults on purpose: older orders without this field fall back to legacy rules in the UI.
    deliverySearch: {
      cycle: { type: String, enum: ["pickup", "dropoff"] },
      state: { type: String, enum: ["idle", "searching", "escalated"] },
      startedAt: { type: Date },
      updatedAt: { type: Date },
    },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        service: { type: mongoose.Schema.Types.ObjectId, ref: "Service" },
        fabricSource: {
          type: String,
          enum: ["customer", "platform"],
          default: "customer",
        },
        isAlteration: { type: Boolean, default: false },
        alterationRef: { type: mongoose.Schema.Types.ObjectId, ref: "Alteration" },
        isCustomDesign: { type: Boolean, default: false },
        customDesignRef: { type: mongoose.Schema.Types.ObjectId, ref: "CustomDesign" },
        deliveryType: {
          type: String,
          enum: ["standard", "express", "premium"],
          default: "standard",
        },
        selectedFabric: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        quantity: { type: Number, default: 1 },
        price: Number,
        measurements: { type: mongoose.Schema.Types.Mixed, default: {} },
        selectedStyle: Object,
        styleAddons: { type: Array, default: [] },
        customizations: { type: mongoose.Schema.Types.Mixed, default: {} },
        // Ready-made products: variant the customer picked
        selectedSize: { type: String, trim: true },
        selectedColor: { type: String, trim: true },
      },
    ],
    totalAmount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: [
        "pending", 
        "waiting-for-customer-dropoff",
        "fabric-ready-for-pickup",
        "fabric-picked-up",
        "fabric-delivered",
        "fabric-received",
        "order-received",
        "fabric-selected",
        "accepted", 
        "measurement-verification",
        "pattern-making",
        "in-progress", 
        "cutting",
        "stitching",
        "finishing",
        "quality-check",
        "completed", 
        "ready",
        "ready-for-pickup",
        "ready-for-delivery",
        "out-for-delivery", 
        "delivered", 
        "product-delivered",
        "order-completed",
        "failed-delivery", 
        "cancelled",
        "measurement-requested",
        "measurement-assigned",
        "measurement-accepted",
        "measurement-otp-verified",
        "measurements-uploaded",
        "measurements-approved",
        "measurement-revision-required"
      ],
      default: "pending",
    },
    deliveryStatus: {
      type: String,
      enum: ['pending', 'assigned', 'accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'],
      default: 'pending'
    },
    pickupDeliveryStatus: {
      type: String,
      enum: ['pending', 'assigned', 'accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'],
      default: 'pending'
    },
    dropoffDeliveryStatus: {
      type: String,
      enum: ['pending', 'assigned', 'accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'],
      default: 'pending'
    },
    pickupDeliveryOtp: {
      type: String,
      select: false // Only selected explicitly for verification
    },
    pickupOtpVerified: {
      type: Boolean,
      default: false
    },
    dropoffDeliveryOtp: {
      type: String,
      select: false
    },
    dropoffOtpVerified: {
      type: Boolean,
      default: false
    },
    deliveryMethod: {
      type: String,
      enum: ['auto', 'broadcast', 'manual', 'shiprocket', 'self', 'tailor'],
      default: 'auto'
    },
    otpVerifiedAt: {
      type: Date
    },
    loyaltyPointsAwarded: {
      type: Boolean,
      default: false
    },
    loyaltyPointsDeducted: {
      type: Boolean,
      default: false
    },
    fabricPickupRequired: {
        type: Boolean,
        default: false
    },
    isMeasurementHome: {
        type: Boolean,
        default: false
    },
    isBridalConsultation: {
        type: Boolean,
        default: false
    },
    isRework: {
        type: Boolean,
        default: false
    },
    reworkPickupDeliveryPaid: {
        type: Boolean,
        default: false,
    },
    reworkReturnDeliveryPaid: {
        type: Boolean,
        default: false,
    },
    relatedIssue: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Issue",
    },
    parentOrder: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Order"
    },
    bridalNotes: {
        type: String
    },
    // Customer's note for the tailor, entered on the checkout summary page
    specialInstructions: {
        type: String,
        trim: true,
        maxlength: 300,
    },
    bridalDate: {
        type: String
    },
    bridalTime: {
        type: String
    },
    fabricDeliveryPreference: {
        type: String,
        enum: ['pending', 'self', 'partner'],
        default: 'pending'
    },
    deliveryDistance: {
      type: Number,
    },
    deliveryEarnings: {
      type: Number,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "refunded", "failed"],
      default: "pending",
    },
    advancePaymentAmount: {
      type: Number,
      default: 0,
    },
    // Customer wallet money used to pay this order (all stages). Refund this part to the wallet on cancellation.
    walletAmountUsed: {
      type: Number,
      default: 0,
    },
    // Wallet part of an open split (wallet + Razorpay) payment; deducted when that Razorpay order is paid
    walletShare: {
      razorpayOrderId: String,
      paymentType: String,
      amount: Number,
    },
    remainingPaymentAmount: {
      type: Number,
      default: 0,
    },
    advancePaymentStatus: {
      type: String,
      enum: ["pending", "paid", "refunded", "failed"],
      default: "pending",
    },
    remainingPaymentStatus: {
      type: String,
      enum: ["pending", "paid", "refunded", "failed"],
      default: "pending",
    },
    remainingPaymentMethod: {
      type: String,
      enum: ["online", "cash", "pending"],
      default: "pending",
    },
    advancePaymentId: String,
    remainingPaymentId: String,
    tailorTimeoutNotified: {
      type: Boolean,
      default: false,
    },
    paymentId: String, // Razorpay Payment ID
    razorpayOrderId: String,
    // Promised delivery date when it is fixed up front (alteration / custom design quote).
    // Other orders derive it from acceptedAt + delivery type (utils/deliveryEstimate.js).
    expectedDeliveryDate: { type: Date, default: null },
    deliveryAddress: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      receiverName: String,
      phone: String,
      location: {
        type: {
          type: String,
          enum: ["Point"],
          default: "Point",
        },
        coordinates: {
          type: [Number], // [longitude, latitude]
        },
      },
    },
    trackingHistory: [
      {
        status: String,
        timestamp: { type: Date, default: Date.now },
        message: String,
        proof: String,
      },
    ],
    deliveryProvider: {
      type: String,
      enum: ['internal', 'shiprocket'],
      default: 'internal',
    },
    shiprocketDetails: {
      shipmentId: String,
      orderId: String,
      awbCode: String,
      courierName: String,
      trackingUrl: String,
      currentStatus: String,
      pickupScheduled: { type: Boolean, default: false },
    },
    exchangeStatus: {
      type: String,
      enum: ['none', 'requested', 'approved', 'rejected', 'return-initiated', 'return-delivered', 'exchange-shipped', 'completed'],
      default: 'none'
    },
    exchangeDetails: {
      reason: String,
      requestedSize: String,
      customerNotes: String,
      images: [String],
    },
    shiprocketReturnDetails: {
      returnOrderId: String,
      returnShipmentId: String,
      returnAwbCode: String,
      pickupScheduledDate: Date,
      currentStatus: String
    },
    deliveryProof: String,
    // Optional extra proof from the delivery partner app ("Delivery Proof" screen)
    deliverySignature: String, // image (data URL / uploaded URL) of the receiver's signature
    deliveryNote: { type: String, trim: true, maxlength: 300 },
    couponCode: String,
    discountAmount: {
      type: Number,
      default: 0
    },
    // Customer membership discount applied at checkout (capped at platformFee). With
    // tailorEarning + tailorCommissionAmount + platformFee − membershipDiscount + gstAmount + deliveryFee
    // + measurementVisitFee + fabricAmount − discountAmount it recomposes totalAmount.
    membershipDiscount: {
      type: Number,
      default: 0
    },
    fabricAmount: {
      type: Number,
      default: 0
    },
    acceptedAt: Date,
    assignedAt: Date,
    deliveryAcceptedAt: Date,
    pickupAt: Date,
    deliveryFee: {
      type: Number,
      default: 0,
    },
    platformFee: {
      type: Number,
      default: 0,
    },
    gstAmount: {
      type: Number,
      default: 0,
    },
    gstPercentage: {
      type: Number,
      default: 0,
    },
    // Tailor's take-home: stitching + add-ons − platform commission
    tailorEarning: {
      type: Number,
      default: 0,
    },
    // Commission rate locked when the order is placed (null = order from before commission)
    tailorCommissionPercentage: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    tailorCommissionAmount: {
      type: Number,
      default: 0,
    },
    deliveryPartnerEarning: {
      type: Number,
      default: 0,
    },
    // Contracted partner costs (immutable after create; used for phase payouts)
    actualDeliveryCost: {
      type: Number,
      default: 0,
    },
    pickupDeliveryCost: {
      type: Number,
      default: 0,
    },
    dropoffDeliveryCost: {
      type: Number,
      default: 0,
    },
    // Home measurement visit fee charged to customer (= executive payout budget)
    measurementVisitFee: {
      type: Number,
      default: 0,
    },
    measurementExecutiveEarning: {
      type: Number,
      default: 0,
    },
    measurementExecutivePaid: {
      type: Boolean,
      default: false,
    },
    netPlatformEarning: {
      type: Number,
      default: 0,
    },
    // Set when a paid order is cancelled (utils/orderRefund.js)
    refund: {
      status: { type: String, enum: ["awaiting_admin", "done"] },
      paidAmount: Number,
      amount: Number,
      tailorDeducted: Number,
      reason: String,
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: Date,
    },
    earningsSettled: {
      type: Boolean,
      default: false,
    },
    transactionId: {
      type: String,
    },
    paidAt: Date,
    deliveredAt: Date,
    isReviewed: {
      type: Boolean,
      default: false,
    },
    measurementMethod: {
      type: String,
      enum: ["shop", "home"],
      default: "shop",
    },
    measurementRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MeasurementRequest",
    },
    measurementReport: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MeasurementReport",
    },
    scheduledDate: {
      type: String,
      default: null,
    },
    scheduledTimeSlot: {
      type: String,
      default: null,
    },
    scheduledTime: {
      type: Date,
      default: null,
    },
    createdByAdmin: {
      type: Boolean,
      default: false,
      index: true,
    },
    // Store checkout: orders split per shop but paid with one Razorpay payment share this id
    checkoutGroup: { type: String, default: null, index: true },
    // Ready-made stock is deducted once, when the order is paid
    stockDeducted: { type: Boolean, default: false },
    // Placed by a measurement executive during a customer-requested home visit
    executiveVisit: { type: mongoose.Schema.Types.ObjectId, ref: "ExecutiveVisit", default: null },
    placedByExecutive: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    adminCreator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Indexes for optimization
orderSchema.index({ customer: 1, status: 1 });
orderSchema.index({ tailor: 1, status: 1 });
orderSchema.index({ deliveryPartner: 1, status: 1 });

// Virtual for Issue when this is an originalOrder
orderSchema.virtual('reportedIssue', {
  ref: 'Issue',
  localField: '_id',
  foreignField: 'originalOrder',
  justOne: true
});

// Lock the tailor's commission on every new order, whichever flow creates it, and again if the
// order moves to another tailor before anything is paid. Rework orders are free: no commission.
orderSchema.pre('save', async function() {
  if (this.isRework) return;
  const unpaid = this.paymentStatus !== 'paid' && this.advancePaymentStatus !== 'paid';
  const needsLock = this.isNew ? this.tailorCommissionPercentage == null : this.isModified('tailor') && unpaid;
  if (!needsLock) return;
  const { lockTailorCommission } = require("../utils/earningsEngine.js");
  await lockTailorCommission(this);
});

orderSchema.post('save', async function(doc) {
  if (doc.status === 'delivered' || doc.status === 'order-completed' || doc.status === 'cancelled') {
    const { processLoyaltyPoints } = require("../utils/loyaltyEngine.js");
    // We don't await this to avoid blocking the save operation, it runs in the background
    processLoyaltyPoints(doc).catch(err => console.error("Loyalty processing failed:", err));
  }
});

const Order = mongoose.model("Order", orderSchema);
module.exports = Order;
