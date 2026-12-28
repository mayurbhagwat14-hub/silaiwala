const CustomDesign = require("../../../models/CustomDesign.js");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Tailor = require("../../../models/Tailor.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const { normalizeAddress, applyQuote, applyRejection, createQuotePayment, applyQuotePayment } = require("../../../utils/quoteRequests.js");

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

  try {
    res.status(200).json({ success: true, data: await createQuotePayment("customDesign", customDesign) });
  } catch (error) {
    console.error("Custom design payment could not be started:", error);
    return next(error instanceof ErrorResponse ? error : new ErrorResponse("Razorpay order creation failed", 500));
  }
});

/**
 * @desc    Verify Razorpay payment and convert Custom Design to Order
 * @route   POST /api/v1/custom-designs/:id/verify
 * @access  Private (Customer)
 */
exports.verifyCustomDesignPayment = asyncHandler(async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  const sign = razorpay_order_id + "|" + razorpay_payment_id;
  const expectedSign = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(sign.toString())
    .digest("hex");

  if (razorpay_signature !== expectedSign) {
    return next(new ErrorResponse("Invalid payment signature!", 400));
  }

  const request = await CustomDesign.findById(req.params.id).select("customer").lean();
  if (!request) return next(new ErrorResponse("Custom design not found", 404));
  if (String(request.customer) !== req.user.id && req.user.role !== "admin") {
    return next(new ErrorResponse("Not authorized to pay for this request", 403));
  }

  let order;
  try {
    // The amounts come from the bill stored on the server, not from the app
    order = await applyQuotePayment("customDesign", req.params.id, { razorpay_order_id, razorpay_payment_id });
  } catch (error) {
    console.error("Custom design payment verification failed:", error);
    return next(error instanceof ErrorResponse ? error : new ErrorResponse("Payment processing failed", 500));
  }

  res.status(200).json({
    success: true,
    message: "Payment verified successfully",
    data: order
  });
});
