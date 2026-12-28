const SubscriptionPlan = require("../../../models/SubscriptionPlan.js");
const Tailor = require("../../../models/Tailor.js");
const Customer = require("../../../models/Customer.js");
const User = require("../../../models/User.js");
const Settings = require("../../../models/Settings.js");
const { resolveTailorCommission } = require("../../../utils/earningsEngine.js");
const LoyaltyPointTransaction = require("../../../models/LoyaltyPointTransaction.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const razorpay = require("../../../config/razorpay.js");
const crypto = require("crypto");

async function getSubConfig() {
  const settings = await Settings.getSettings();
  return {
    customerMembershipEnabled: settings.subscriptionConfig?.customerMembershipEnabled ?? true,
    tailorSubscriptionEnabled: settings.subscriptionConfig?.tailorSubscriptionEnabled ?? true,
  };
}

const SubscriptionPayment = require("../../../models/SubscriptionPayment.js");

/** Razorpay checkout signature check (constant-time) */
const signatureValid = (orderId, paymentId, signature) => {
  if (!orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Renewing the same plan before it ends adds to the days left; anything else starts today */
const nextExpiry = (currentPlanId, currentExpiry, plan) => {
  const now = new Date();
  const keepsRunning =
    currentPlanId && String(currentPlanId) === String(plan._id) && currentExpiry && new Date(currentExpiry) > now;
  const expiry = new Date(keepsRunning ? currentExpiry : now);
  expiry.setDate(expiry.getDate() + (plan.durationDays || 30));
  return expiry;
};

/** Put the plan on the tailor / customer profile. @returns {Promise<Date>} new expiry */
async function activatePlan(audience, userId, plan) {
  if (audience === "tailor") {
    const tailor = await Tailor.findOne({ user: userId });
    if (!tailor) throw new ErrorResponse("Tailor profile not found", 404);
    const expiry = nextExpiry(tailor.activePlan, tailor.planExpiryDate, plan);
    tailor.activePlan = plan._id;
    tailor.planExpiryDate = expiry;
    // Kept apart from the tailor's own rate, which applies again when the plan ends
    tailor.planCommissionPercentage = plan.commissionPercentage ?? undefined;
    await tailor.save();
    return expiry;
  }
  let customer = await Customer.findOne({ user: userId });
  if (!customer) customer = await Customer.create({ user: userId });
  const expiry = nextExpiry(customer.activeCustomerPlan, customer.customerPlanExpiryDate, plan);
  customer.activeCustomerPlan = plan._id;
  customer.customerPlanExpiryDate = expiry;
  await customer.save();
  return expiry;
}

/** Razorpay order for a paid plan; the plan is locked to the order here */
async function createPlanOrder(audience, userId, plan) {
  const razorpayOrder = await razorpay.orders.create({
    amount: Math.round(plan.price * 100),
    currency: "INR",
    receipt: `${audience === "tailor" ? "sub" : "cust_sub"}_${crypto.randomBytes(5).toString("hex")}`,
    notes: { subscriptionPayment: "1", audience, planId: String(plan._id), userId: String(userId) },
  });
  await SubscriptionPayment.create({
    user: userId,
    audience,
    plan: plan._id,
    planName: plan.name,
    amount: plan.price,
    durationDays: plan.durationDays || 30,
    razorpayOrderId: razorpayOrder.id,
  });
  return razorpayOrder;
}

/**
 * Activate the plan a Razorpay order was created for. Used by the app's verify
 * call and by the Razorpay webhook; a payment activates its plan only once.
 * @param {{ razorpayOrderId: string, razorpayPaymentId: string, userId?: string }} p  userId is checked when given
 */
async function applySubscriptionPayment({ razorpayOrderId, razorpayPaymentId, userId = null }) {
  const filter = { razorpayOrderId: String(razorpayOrderId), status: "created" };
  if (userId) filter.user = userId;
  const sp = await SubscriptionPayment.findOneAndUpdate(
    filter,
    { $set: { status: "processing", razorpayPaymentId } },
    { returnDocument: "after" }
  );

  if (!sp) {
    const existing = await SubscriptionPayment.findOne({ razorpayOrderId: String(razorpayOrderId) }).populate("plan");
    if (existing && existing.status !== "created" && (!userId || String(existing.user) === String(userId))) {
      return { payment: existing, plan: existing.plan, validTill: existing.validTill, alreadyApplied: true };
    }
    throw new ErrorResponse("This payment does not match a membership purchase", 400);
  }

  try {
    const plan = await SubscriptionPlan.findById(sp.plan);
    if (!plan) throw new ErrorResponse("The plan you paid for no longer exists. Please contact support.", 400);
    const validTill = await activatePlan(sp.audience, sp.user, plan);
    sp.status = "paid";
    sp.paidAt = new Date();
    sp.validTill = validTill;
    await sp.save();
    return { payment: sp, plan, validTill, alreadyApplied: false };
  } catch (err) {
    // Let a retry (or the webhook) try again
    await SubscriptionPayment.updateOne({ _id: sp._id, status: "processing" }, { $set: { status: "created" } });
    throw err;
  }
}
exports.applySubscriptionPayment = applySubscriptionPayment;

/** Cron: drop plans whose time is up, so expired tailors/customers lose their perks and ranking */
exports.expireEndedPlans = async () => {
  const now = new Date();
  const [t, c] = await Promise.all([
    Tailor.updateMany({ activePlan: { $ne: null }, planExpiryDate: { $lt: now } }, { $set: { activePlan: null }, $unset: { planCommissionPercentage: 1 } }),
    Customer.updateMany({ activeCustomerPlan: { $ne: null }, customerPlanExpiryDate: { $lt: now } }, { $set: { activeCustomerPlan: null } }),
  ]);
  return (t.modifiedCount || 0) + (c.modifiedCount || 0);
};

/**
 * @desc    Get subscription system configuration (ON/OFF status)
 * @route   GET /api/v1/subscriptions/config
 * @access  Public / Authenticated
 */
exports.getSubscriptionConfig = asyncHandler(async (req, res, next) => {
  const config = await getSubConfig();
  res.status(200).json({
    success: true,
    data: config,
  });
});

/**
 * @desc    Update subscription system configuration (Admin)
 * @route   PUT /api/v1/subscriptions/config
 * @access  Private (Admin only)
 */
exports.updateSubscriptionConfig = asyncHandler(async (req, res, next) => {
  const { customerMembershipEnabled, tailorSubscriptionEnabled } = req.body;
  const settings = await Settings.getSettings();

  if (!settings.subscriptionConfig) {
    settings.subscriptionConfig = {};
  }

  if (customerMembershipEnabled !== undefined) {
    settings.subscriptionConfig.customerMembershipEnabled = !!customerMembershipEnabled;
  }
  if (tailorSubscriptionEnabled !== undefined) {
    settings.subscriptionConfig.tailorSubscriptionEnabled = !!tailorSubscriptionEnabled;
  }

  await settings.save();

  res.status(200).json({
    success: true,
    message: "Subscription configuration updated successfully",
    data: {
      customerMembershipEnabled: settings.subscriptionConfig.customerMembershipEnabled,
      tailorSubscriptionEnabled: settings.subscriptionConfig.tailorSubscriptionEnabled,
    },
  });
});

/**
 * @desc    Get all subscription plans
 * @route   GET /api/v1/subscriptions
 * @access  Public or Authenticated
 */
exports.getPlans = asyncHandler(async (req, res, next) => {
  const config = await getSubConfig();
  const audience = req.query.audience === "customer" ? "customer" : "tailor";

  if (audience === "customer" && !config.customerMembershipEnabled) {
    return res.status(200).json({
      success: true,
      isEnabled: false,
      data: [],
    });
  }

  if (audience === "tailor" && !config.tailorSubscriptionEnabled) {
    return res.status(200).json({
      success: true,
      isEnabled: false,
      data: [],
    });
  }

  const filter = { isActive: { $ne: false } };
  if (audience === "customer") {
    filter.audience = "customer";
  } else {
    filter.$or = [{ audience: "tailor" }, { audience: { $exists: false } }];
  }
  const plans = await SubscriptionPlan.find(filter).sort({ sortOrder: 1, price: 1, pointsPrice: 1 });

  res.status(200).json({
    success: true,
    isEnabled: true,
    data: plans,
  });
});

/**
 * @desc    Create a razorpay order for subscription
 * @route   POST /api/v1/subscriptions/create-order
 * @access  Private (Tailor only)
 */
exports.createSubscriptionOrder = asyncHandler(async (req, res, next) => {
  const { planId } = req.body;

  if (req.user.role !== "tailor") {
    return next(new ErrorResponse("Not authorized to access this route", 403));
  }

  const config = await getSubConfig();
  if (!config.tailorSubscriptionEnabled) {
    return next(new ErrorResponse("Tailor subscriptions are currently disabled by administrator", 403));
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || plan.audience === "customer") {
    return next(new ErrorResponse("Subscription plan not found", 404));
  }
  if (plan.isActive === false) {
    return next(new ErrorResponse("This plan is currently not available", 400));
  }
  if (plan.price <= 0) {
    return next(new ErrorResponse("Plan price is zero, directly subscribe instead", 400));
  }

  try {
    const razorpayOrder = await createPlanOrder("tailor", req.user.id, plan);
    res.status(200).json({
      success: true,
      data: {
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        planId: plan._id,
        key: process.env.RAZORPAY_KEY_ID
      }
    });
  } catch (error) {
    console.error("Razorpay Error:", error);
    return next(new ErrorResponse("Razorpay order creation failed", 500));
  }
});

/**
 * @desc    Subscribe to a plan (verify payment, or take a free plan)
 * @route   POST /api/v1/subscriptions/subscribe
 * @access  Private (Tailor only)
 */
exports.subscribe = asyncHandler(async (req, res, next) => {
  const { planId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  if (req.user.role !== "tailor") {
    return next(new ErrorResponse("Not authorized to access this route", 403));
  }

  // Paid plan: the plan comes from the Razorpay order, not from the request
  if (razorpay_order_id) {
    if (!signatureValid(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      return next(new ErrorResponse("Invalid payment signature", 400));
    }
    const { plan, validTill } = await applySubscriptionPayment({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      userId: req.user.id,
    });
    return res.status(200).json({
      success: true,
      message: "Successfully subscribed to plan",
      data: { activePlan: plan, planExpiryDate: validTill },
    });
  }

  const config = await getSubConfig();
  if (!config.tailorSubscriptionEnabled) {
    return next(new ErrorResponse("Tailor subscriptions are currently disabled by administrator", 403));
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || plan.audience === "customer" || plan.isActive === false) {
    return next(new ErrorResponse("Subscription plan not found", 404));
  }
  if (plan.price > 0) {
    return next(new ErrorResponse("Payment details are required for this plan", 400));
  }

  const expiryDate = await activatePlan("tailor", req.user.id, plan);

  res.status(200).json({
    success: true,
    message: "Successfully subscribed to plan",
    data: {
      activePlan: plan,
      planExpiryDate: expiryDate
    }
  });
});

/**
 * @desc    Redeem a customer subscription plan with loyalty points
 * @route   POST /api/v1/subscriptions/redeem-with-points
 * @access  Private (Customer)
 */
exports.redeemWithPoints = asyncHandler(async (req, res, next) => {
  const { planId } = req.body;

  if (req.user.role !== "customer") {
    return next(new ErrorResponse("Only customers can redeem plans with points", 403));
  }

  const config = await getSubConfig();
  if (!config.customerMembershipEnabled) {
    return next(new ErrorResponse("Customer membership is currently disabled by administrator", 403));
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || plan.audience !== "customer") {
    return next(new ErrorResponse("Customer subscription plan not found", 404));
  }
  if (plan.isActive === false) {
    return next(new ErrorResponse("This plan is not available", 400));
  }

  const pointsCost = Number(plan.pointsPrice) || 0;
  if (pointsCost <= 0) {
    return next(new ErrorResponse("This plan is not configured for points redemption", 400));
  }

  // Deduct only if the balance is still enough (two taps can't spend the same points twice)
  const user = await User.findOneAndUpdate(
    { _id: req.user.id, loyaltyPoints: { $gte: pointsCost } },
    { $inc: { loyaltyPoints: -pointsCost } },
    { returnDocument: "after" }
  );
  if (!user) {
    return next(new ErrorResponse("Insufficient loyalty points", 400));
  }

  let expiryDate;
  try {
    expiryDate = await activatePlan("customer", req.user.id, plan);
  } catch (err) {
    await User.updateOne({ _id: req.user.id }, { $inc: { loyaltyPoints: pointsCost } });
    throw err;
  }

  await LoyaltyPointTransaction.create({
    user: user._id,
    points: pointsCost,
    type: "debit",
    reason: "subscription_redeem",
    subscriptionPlan: plan._id,
    description: `Redeemed ${plan.name} (${pointsCost} points)`,
    balanceAfter: user.loyaltyPoints,
  });

  res.status(200).json({
    success: true,
    message: "Plan activated with loyalty points",
    data: {
      activePlan: plan,
      planExpiryDate: expiryDate,
      loyaltyPoints: user.loyaltyPoints,
    },
  });
});

/**
 * @desc    Get active customer membership & points
 * @route   GET /api/v1/subscriptions/my-membership
 * @access  Private (Customer)
 */
exports.getMyMembership = asyncHandler(async (req, res, next) => {
  const config = await getSubConfig();
  if (!config.customerMembershipEnabled) {
    return res.status(200).json({
      success: true,
      isEnabled: false,
      data: {
        activePlan: null,
        planExpiryDate: null,
        daysRemaining: 0,
        isExpired: true,
        loyaltyPoints: 0,
      },
    });
  }

  const customer = await Customer.findOne({ user: req.user.id })
    .populate("activeCustomerPlan");

  const user = await User.findById(req.user.id).select("loyaltyPoints");
  const loyaltyPoints = user?.loyaltyPoints || 0;

  if (!customer || !customer.activeCustomerPlan) {
    return res.status(200).json({
      success: true,
      data: {
        activePlan: null,
        planExpiryDate: null,
        daysRemaining: 0,
        isExpired: true,
        loyaltyPoints,
      },
    });
  }

  const now = new Date();
  const expiry = customer.customerPlanExpiryDate ? new Date(customer.customerPlanExpiryDate) : null;
  const isExpired = !expiry || expiry < now;

  if (isExpired) {
    customer.activeCustomerPlan = null;
    await customer.save();
    return res.status(200).json({
      success: true,
      data: {
        activePlan: null,
        planExpiryDate: null,
        daysRemaining: 0,
        isExpired: true,
        loyaltyPoints,
      },
    });
  }

  const daysRemaining = Math.max(0, Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

  res.status(200).json({
    success: true,
    data: {
      activePlan: customer.activeCustomerPlan,
      planExpiryDate: expiry,
      daysRemaining,
      isExpired: false,
      loyaltyPoints,
    },
  });
});

/**
 * @desc    Create Razorpay order for customer membership
 * @route   POST /api/v1/subscriptions/create-customer-order
 * @access  Private (Customer)
 */
exports.createCustomerSubscriptionOrder = asyncHandler(async (req, res, next) => {
  const { planId } = req.body;

  if (req.user.role !== "customer") {
    return next(new ErrorResponse("Only customers can purchase membership", 403));
  }

  const config = await getSubConfig();
  if (!config.customerMembershipEnabled) {
    return next(new ErrorResponse("Customer membership is currently disabled by administrator", 403));
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || plan.audience !== "customer") {
    return next(new ErrorResponse("Customer membership plan not found", 404));
  }
  if (plan.isActive === false) {
    return next(new ErrorResponse("This plan is currently not available", 400));
  }
  if (!plan.price || plan.price <= 0) {
    return next(new ErrorResponse("This plan is free or redeemed with points only", 400));
  }

  try {
    const razorpayOrder = await createPlanOrder("customer", req.user.id, plan);
    res.status(200).json({
      success: true,
      data: {
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        planId: plan._id,
        key: process.env.RAZORPAY_KEY_ID,
      },
    });
  } catch (error) {
    console.error("Razorpay Customer Subscription Error:", error);
    return next(new ErrorResponse("Razorpay order creation failed", 500));
  }
});

/**
 * @desc    Activate customer membership after payment (or a free plan)
 * @route   POST /api/v1/subscriptions/subscribe-customer
 * @access  Private (Customer)
 */
exports.subscribeCustomer = asyncHandler(async (req, res, next) => {
  const { planId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  if (req.user.role !== "customer") {
    return next(new ErrorResponse("Only customers can purchase membership", 403));
  }

  // Paid plan: the plan comes from the Razorpay order, not from the request
  if (razorpay_order_id) {
    if (!signatureValid(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      return next(new ErrorResponse("Invalid payment signature", 400));
    }
    const { plan, validTill } = await applySubscriptionPayment({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      userId: req.user.id,
    });
    return res.status(200).json({
      success: true,
      message: `Successfully activated ${plan?.name || "your"} membership!`,
      data: { activePlan: plan, planExpiryDate: validTill },
    });
  }

  const config = await getSubConfig();
  if (!config.customerMembershipEnabled) {
    return next(new ErrorResponse("Customer membership is currently disabled by administrator", 403));
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || plan.audience !== "customer" || plan.isActive === false) {
    return next(new ErrorResponse("Customer membership plan not found", 404));
  }
  if (plan.price > 0) {
    return next(new ErrorResponse("Payment details are required for this plan", 400));
  }
  if ((Number(plan.pointsPrice) || 0) > 0) {
    return next(new ErrorResponse("This plan is redeemed with loyalty points", 400));
  }

  const expiryDate = await activatePlan("customer", req.user.id, plan);

  res.status(200).json({
    success: true,
    message: `Successfully activated ${plan.name} membership!`,
    data: {
      activePlan: plan,
      planExpiryDate: expiryDate,
    },
  });
});

/**
 * @desc    Get all subscription plans (Admin)
 * @route   GET /api/v1/subscriptions/admin
 * @access  Private (Admin only)
 */
exports.getAllPlansAdmin = asyncHandler(async (req, res, next) => {
  const plans = await SubscriptionPlan.find().sort({ sortOrder: 1, price: 1 });

  res.status(200).json({
    success: true,
    data: plans,
  });
});

/**
 * @desc    Create a subscription plan (Admin)
 * @route   POST /api/v1/subscriptions/admin
 * @access  Private (Admin only)
 */
exports.createPlan = asyncHandler(async (req, res, next) => {
  const plan = await SubscriptionPlan.create(req.body);

  res.status(201).json({
    success: true,
    data: plan,
  });
});

/**
 * @desc    Update a subscription plan (Admin)
 * @route   PUT /api/v1/subscriptions/admin/:id
 * @access  Private (Admin only)
 */
exports.updatePlan = asyncHandler(async (req, res, next) => {
  let plan = await SubscriptionPlan.findById(req.params.id);

  if (!plan) {
    return next(new ErrorResponse(`Plan not found with id of ${req.params.id}`, 404));
  }

  plan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: plan,
  });
});

/**
 * @desc    Delete a subscription plan (Admin)
 * @route   DELETE /api/v1/subscriptions/admin/:id
 * @access  Private (Admin only)
 */
exports.deletePlan = asyncHandler(async (req, res, next) => {
  const plan = await SubscriptionPlan.findById(req.params.id);

  if (!plan) {
    return next(new ErrorResponse(`Plan not found with id of ${req.params.id}`, 404));
  }

  // Check if tailors are subscribed to this plan
  const subscribedTailorsCount = await Tailor.countDocuments({ activePlan: req.params.id });
  if (subscribedTailorsCount > 0) {
    return next(
      new ErrorResponse(
        `Cannot delete plan. ${subscribedTailorsCount} tailors are currently subscribed to it. Please disable it instead.`,
        400
      )
    );
  }

  await plan.deleteOne();

  res.status(200).json({
    success: true,
    data: {},
  });
});

/**
 * @desc    Toggle subscription plan status (Admin)
 * @route   PATCH /api/v1/subscriptions/admin/:id/toggle
 * @access  Private (Admin only)
 */
exports.togglePlanStatus = asyncHandler(async (req, res, next) => {
  const plan = await SubscriptionPlan.findById(req.params.id);

  if (!plan) {
    return next(new ErrorResponse(`Plan not found with id of ${req.params.id}`, 404));
  }

  plan.isActive = !plan.isActive;
  await plan.save();

  res.status(200).json({
    success: true,
    data: plan,
    message: `Plan successfully ${plan.isActive ? 'enabled' : 'disabled'}`,
  });
});

/**
 * @desc    Get all subscribed tailors (Admin)
 * @route   GET /api/v1/subscriptions/admin/subscribers
 * @access  Private (Admin only)
 */
exports.getSubscribedTailorsAdmin = asyncHandler(async (req, res, next) => {
  const Tailor = require("../../../models/Tailor.js");
  const tailors = await Tailor.find({ activePlan: { $ne: null } })
    .populate("user", "name email phoneNumber profileImage")
    .populate("activePlan", "name price billingCycle durationDays commissionPercentage theme maxOrdersPerMonth features")
    .sort("-updatedAt")
    .lean();

  res.status(200).json({
    success: true,
    count: tailors.length,
    data: tailors,
  });
});

/**
 * @desc    The logged-in tailor's plan: details, days left, this month's order usage
 *          (same count the accept-order limit uses) and paid plan history
 * @route   GET /api/v1/subscriptions/my-plan
 * @access  Private (Tailor)
 */
exports.getMyTailorPlan = asyncHandler(async (req, res, next) => {
  const Order = require("../../../models/Order.js");
  const config = await getSubConfig();
  const tailor = await Tailor.findOne({ user: req.user.id }).populate("activePlan");
  if (!tailor) return next(new ErrorResponse("Tailor profile not found", 404));

  const now = new Date();
  const expiry = tailor.planExpiryDate ? new Date(tailor.planExpiryDate) : null;
  const plan = tailor.activePlan && expiry && expiry > now ? tailor.activePlan : null;

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const [ordersThisMonth, payments] = await Promise.all([
    Order.countDocuments({ tailor: req.user.id, acceptedAt: { $gte: startOfMonth }, status: { $ne: "cancelled" } }),
    SubscriptionPayment.find({ user: req.user.id, audience: "tailor", status: "paid" })
      .sort({ paidAt: -1 })
      .limit(10)
      .select("planName amount durationDays paidAt validTill razorpayPaymentId")
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      isEnabled: config.tailorSubscriptionEnabled,
      activePlan: plan,
      planExpiryDate: plan ? expiry : null,
      // Plan that ran out (still shown so the tailor knows what to renew)
      expiredPlan: !plan && tailor.activePlan && expiry ? { name: tailor.activePlan.name, expiredOn: expiry } : null,
      daysLeft: plan ? Math.max(0, Math.ceil((expiry - now) / 86400000)) : 0,
      commissionPercentage: resolveTailorCommission(tailor, await Settings.getSettings()).stitching,
      usage: {
        ordersThisMonth,
        maxOrdersPerMonth: plan ? plan.maxOrdersPerMonth : null, // -1 = unlimited
        monthStart: startOfMonth,
      },
      payments,
    },
  });
});
