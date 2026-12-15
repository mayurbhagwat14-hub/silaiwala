const CustomDesign = require("../../../models/CustomDesign.js");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Tailor = require("../../../models/Tailor.js");
const Settings = require("../../../models/Settings.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const razorpay = require("../../../config/razorpay.js");
const { normalizeAddress, applyQuote, applyRejection, buildOrderFromRequest } = require("../../../utils/quoteRequests.js");

const getAdvancePercentage = async (session = null) => {
  const query = Settings.findOne();
  if (session) query.session(session);
  const adminSettings = (await query) || (await Settings.create({}));
  return adminSettings.walletConfig?.advancePercentage || 30;
};

/**
 * @desc    Submit a Custom Design Request from Cart
 * @route   POST /api/v1/custom-designs/request
 * @access  Private (Customer)
 */
exports.submitCustomDesignRequest = asyncHandler(async (req, res, next) => {
  const { tailorId, description, images, deliveryAddress } = req.body;

  if (!tailorId || !description || !images || images.length === 0 || !deliveryAddress) {
    return next(new ErrorResponse("Tailor, description, images, and delivery address are required", 400));
  }

  // Resolve tailorId (can be Tailor Profile ID or User ID) to the User ID
  let targetTailorUserId = null;
  if (mongoose.Types.ObjectId.isValid(String(tailorId))) {
    const rawId = String(tailorId);
    const profile = await Tailor.findById(rawId);
    if (profile && profile.user) {
      targetTailorUserId = profile.user.toString();
    } else {
      const profileByUser = await Tailor.findOne({ user: rawId });
      if (profileByUser) {
        targetTailorUserId = profileByUser.user.toString();
      } else {
        targetTailorUserId = rawId;
      }
    }
  }

  if (!targetTailorUserId) {
    return next(new ErrorResponse("Tailor account not found or invalid", 404));
  }

  const customDesignId = `CDR-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  const customDesign = await CustomDesign.create({
    customDesignId,
    customer: req.user.id,
    tailor: targetTailorUserId,
    description: description,
    images: images,
    pickupAddress: normalizeAddress(deliveryAddress), // Reused as deliveryAddress in the Order
    quotationStatus: "pending"
  });

  // Notify Particular Tailor
  await sendNotification({
      recipient: targetTailorUserId,
      type: "CUSTOM_DESIGN_REQUEST",
      title: "New Custom Design Request!",
      message: `You have received a new custom design request (${customDesignId}). Please review and provide a quote.`,
      data: { customDesignId: customDesign._id, targetUrl: "/partner/custom-designs" }
  });

  res.status(201).json({
    success: true,
    data: customDesign
  });
});

/**
 * @desc    Get all custom designs for the logged in user (customer or tailor)
 * @route   GET /api/v1/custom-designs
 * @access  Private
 */
exports.getCustomDesigns = asyncHandler(async (req, res, next) => {
  let query = {};

  if (req.user.role === 'customer') {
    query.customer = req.user.id;
  } else if (req.user.role === 'tailor') {
    query.tailor = req.user.id;
  } else if (req.user.role === 'admin') {
    // admin gets all
  } else {
    return next(new ErrorResponse("Not authorized to view custom designs", 403));
  }

  const customDesigns = await CustomDesign.find(query)
    .populate('customer', 'name email phoneNumber profileImage')
    .populate('tailor', 'name email phoneNumber profileImage')
    .populate('linkedOrderId', 'orderId status expectedDeliveryDate acceptedAt createdAt paymentStatus')
    .sort('-createdAt');

  const tailorUserIds = customDesigns.map(a => a.tailor?._id).filter(Boolean);
  const tailors = await Tailor.find({ user: { $in: tailorUserIds } });

  const data = customDesigns.map(cd => {
     const cdObj = cd.toObject();
     if (cdObj.tailor) {
       const tailorProfile = tailors.find(t => t.user.toString() === cdObj.tailor._id.toString());
       if (tailorProfile && tailorProfile.location) {
           cdObj.tailor.location = tailorProfile.location;
       }
       // Shop name for the order cards ("Tailor: Laila The Boutique")
       if (tailorProfile?.shopName) cdObj.tailor.shopName = tailorProfile.shopName;
     }
     return cdObj;
  });

  res.status(200).json({
    success: true,
    count: customDesigns.length,
    data: data
  });
});

/**
 * @desc    Tailor submits a quote for a custom design
 * @route   PATCH /api/v1/custom-designs/:id/quote
 * @access  Private (Tailor)
 */
exports.submitQuote = asyncHandler(async (req, res, next) => {
  const customDesign = await CustomDesign.findById(req.params.id);

  if (!customDesign) {
    return next(new ErrorResponse("Custom Design not found", 404));
  }

  if (customDesign.tailor.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse("Not authorized to quote this custom design", 403));
  }

  const quoteError = applyQuote(customDesign, req.body);
  if (quoteError) return next(quoteError);
  await customDesign.save();

  // Notify Customer
  await sendNotification({
      recipient: customDesign.customer,
      type: "CUSTOM_DESIGN_QUOTE",
      title: "Custom Design Quote Received",
      message: `Your tailor has quoted ₹${customDesign.quoteAmount} for your custom design (${customDesign.customDesignId}), ready in about ${customDesign.estimatedCompletionTime}. Please review and pay to proceed.`,
      data: { customDesignId: customDesign._id, targetUrl: "/profile/custom-designs" }
  });

  res.status(200).json({
    success: true,
    data: customDesign
  });
});

/**
 * @desc    Tailor declines a custom design request
 * @route   PATCH /api/v1/custom-designs/:id/reject
 * @access  Private (Tailor)
 */
exports.rejectCustomDesign = asyncHandler(async (req, res, next) => {
  const customDesign = await CustomDesign.findById(req.params.id);

  if (!customDesign) {
    return next(new ErrorResponse("Custom Design not found", 404));
  }

  if (customDesign.tailor.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse("Not authorized to decline this custom design", 403));
  }

  const rejectError = applyRejection(customDesign, req.body?.reason);
  if (rejectError) return next(rejectError);
  await customDesign.save();

  await sendNotification({
      recipient: customDesign.customer,
      type: "CUSTOM_DESIGN_QUOTE",
      title: "Custom Design Request Declined",
      message: `Your tailor could not take up custom design ${customDesign.customDesignId}.${customDesign.rejectionReason ? ` Reason: ${customDesign.rejectionReason}` : ''} You can send the design to another tailor.`,
      data: { customDesignId: customDesign._id, targetUrl: "/profile/custom-designs" }
  });

  res.status(200).json({
    success: true,
    data: customDesign
  });
});

/**
 * @desc    Initialize Razorpay payment for Custom Design Advance
 * @route   POST /api/v1/custom-designs/:id/razorpay
 * @access  Private (Customer)
 */
exports.createRazorpayCustomDesignOrder = asyncHandler(async (req, res, next) => {
  const customDesign = await CustomDesign.findById(req.params.id);

  if (!customDesign) {
    return next(new ErrorResponse("Custom Design not found", 404));
  }

  if (customDesign.customer.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized to pay for this custom design", 403));
  }

  if (customDesign.quotationStatus !== 'quoted') {
    return next(new ErrorResponse("This custom design is not ready for payment", 400));
  }

  if (customDesign.paymentStatus === 'paid') {
    return next(new ErrorResponse("This custom design is already paid", 400));
  }

  const finalTotal = req.body.finalTotal || customDesign.quoteAmount;

  // Calculate Advance Amount
  const advancePercentage = await getAdvancePercentage();
  const advancePaymentAmount = Math.round(finalTotal * (advancePercentage / 100));

  const options = {
    amount: Math.round(advancePaymentAmount * 100), // amount in paise
    currency: "INR",
    receipt: `cdr_receipt_${crypto.randomBytes(5).toString("hex")}`,
  };

  try {
    const razorpayOrder = await razorpay.orders.create(options);
    res.status(200).json({
      success: true,
      data: { ...razorpayOrder, key: process.env.RAZORPAY_KEY_ID },
    });
  } catch (error) {
    return next(new ErrorResponse("Razorpay order creation failed", 500));
  }
});

/**
 * @desc    Verify Razorpay payment and convert Custom Design to Order
 * @route   POST /api/v1/custom-designs/:id/verify
 * @access  Private (Customer)
 */
exports.verifyCustomDesignPayment = asyncHandler(async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, finalTotal, deliveryFee, platformFee, taxes } = req.body;

  const sign = razorpay_order_id + "|" + razorpay_payment_id;
  const expectedSign = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(sign.toString())
    .digest("hex");

  if (razorpay_signature !== expectedSign) {
    return next(new ErrorResponse("Invalid payment signature!", 400));
  }

  // Lazy: the order controller is large and loads many modules
  const { applyVerifiedPayment, afterPaymentCommitted } = require("../../orders/controllers/order.controller.js");

  const session = await mongoose.startSession();
  session.startTransaction();

  let order;
  try {
    const customDesign = await CustomDesign.findById(req.params.id).session(session);
    if (!customDesign) {
      await session.abortTransaction(); return next(new ErrorResponse("Custom Design not found", 404));
    }

    if (customDesign.customer.toString() !== req.user.id) {
      await session.abortTransaction(); return next(new ErrorResponse("Not authorized to pay for this custom design", 403));
    }

    if (customDesign.paymentStatus === 'paid') {
      await session.abortTransaction(); return next(new ErrorResponse("Already paid", 400));
    }

    customDesign.paymentStatus = 'paid';
    customDesign.quotationStatus = 'accepted';

    // Bridge the Custom Design into the main Order system. It runs through the same
    // advance-payment pipeline as a regular stitching order with home measurement:
    // status → measurement-requested, a MeasurementRequest is created and an executive is
    // assigned; once the customer approves the measurements the fabric is picked up
    // automatically. The tailor wallet and payment ledger are updated as usual.
    const advancePct = await getAdvancePercentage(session);
    order = buildOrderFromRequest("customDesign", customDesign, { finalTotal, deliveryFee, platformFee, taxes, advancePct });
    await applyVerifiedPayment(order, { paymentType: "advance", razorpay_payment_id, razorpay_order_id, session });

    customDesign.linkedOrderId = order._id;
    await customDesign.save({ session });

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    console.error("Custom Design payment verification failed:", error);
    return next(new ErrorResponse("Payment processing failed", 500));
  } finally {
    session.endSession();
  }

  // Notifications, sockets and measurement-executive assignment run after commit
  await afterPaymentCommitted(order, "advance");

  res.status(200).json({
    success: true,
    message: "Payment verified successfully",
    data: order
  });
});
