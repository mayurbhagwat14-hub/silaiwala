const BulkOrder = require("../../../models/BulkOrder.js");
const User = require("../../../models/User.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const {
  buildQuote, normalizeLegacy, syncPaymentStatus, isQuoteLocked, applyBulkPayment, refundBulkOrder,
} = require("../../../utils/bulkPayments.js");
const { PRE_ACCEPT, CLOSED, moneySummary } = BulkOrder;

// @desc    Create a new bulk order inquiry (Customer or Admin)
// @route   POST /api/v1/bulk-orders
// @access  Private (Customer/Admin)
exports.createBulkOrder = asyncHandler(async (req, res, next) => {
    const {
      customerId,
      organizationName,
      contactPerson,
      phoneNumber,
      email,
      orderType,
      serviceType,
      category,
      estimatedQuantity,
      fabricPreference,
      expectedDeliveryDate,
      location,
      measurementMethod,
      sizeDistribution,
      customMeasurements,
      measurementSheet,
      notes,
      referenceImages,
      quote,
      status,
      tailor,
      deliveryPartner
    } = req.body;

    const isAdminUser = ['admin', 'super_admin'].includes(req.user.role);

    // Resolve user account
    let assignedUserId = req.user._id;
    if (isAdminUser) {
      if (customerId) {
        assignedUserId = customerId;
      } else if (email || phoneNumber) {
        const found = await User.findOne({
          $or: [
            ...(email ? [{ email: email.toLowerCase() }] : []),
            ...(phoneNumber ? [{ phoneNumber }] : [])
          ]
        });
        if (found) assignedUserId = found._id;
      }
    }

    const quantity = estimatedQuantity == null || estimatedQuantity === "" ? 10 : Number(estimatedQuantity);
    if (!Number.isInteger(quantity) || quantity < 10) {
      return next(new ErrorResponse("Quantity must be a whole number, at least 10", 400));
    }

    // Only an admin can set the price
    const hasQuote = isAdminUser && quote && (quote.pricePerUnit || quote.totalAmount);
    const newQuote = hasQuote
      ? buildQuote({ ...quote, adminNotes: quote.adminNotes || "Quote created by Admin." }, quantity)
      : undefined;

    const initialStatus = (isAdminUser && status) ? status : (newQuote ? "quoted" : "pending");
    if (initialStatus === "quoted" && !newQuote) {
      return next(new ErrorResponse("Enter the price before sending a quote", 400));
    }

    const bulkOrder = await BulkOrder.create({
      user: assignedUserId,
      createdByAdmin: !!isAdminUser,
      adminCreator: isAdminUser ? req.user._id : undefined,
      organizationName,
      contactPerson: contactPerson || (isAdminUser ? "Corporate Client" : req.user.name),
      phoneNumber: phoneNumber || req.user.phoneNumber || "",
      email: email ? email.toLowerCase() : req.user.email,
      orderType: orderType || "other",
      serviceType: serviceType || "Bulk Custom Tailoring",
      ...(category ? { category } : {}),
      estimatedQuantity: quantity,
      fabricPreference: fabricPreference || "platform-provided",
      expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : undefined,
      location: location && location.address ? location : { address: "Address provided", city: "Local", pincode: "110001" },
      measurementMethod: measurementMethod || "standard-sizes",
      sizeDistribution: sizeDistribution || { S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
      ...(customMeasurements && typeof customMeasurements === "object" ? { customMeasurements } : {}),
      measurementSheet,
      notes,
      referenceImages: referenceImages || [],
      quote: newQuote,
      tailor: (isAdminUser && tailor) ? tailor : undefined,
      deliveryPartner: (isAdminUser && deliveryPartner) ? deliveryPartner : undefined,
      status: initialStatus,
      paymentStatus: "pending",
      history: [
        {
          status: initialStatus,
          message: isAdminUser
            ? `Bulk Order created by ${req.user.name || 'Admin'} for ${contactPerson || 'Customer'}.`
            : "Request submitted by user.",
          updatedBy: req.user._id,
        },
      ],
    });

    res.status(201).json({
      success: true,
      data: bulkOrder,
    });
});

// @desc    Get user's bulk order inquiries
// @route   GET /api/v1/bulk-orders/my
// @access  Private (Customer)
exports.getMyBulkOrders = asyncHandler(async (req, res, next) => {
    const bulkOrders = await BulkOrder.find({ user: req.user._id })
      .populate("tailor", "name shopName phoneNumber")
      .populate("deliveryPartner", "name phoneNumber")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: bulkOrders.length,
      data: bulkOrders,
    });
});

// @desc    Get all bulk order inquiries (Admin)
// @route   GET /api/v1/bulk-orders
// @access  Private (Admin)
exports.getAllBulkOrders = asyncHandler(async (req, res, next) => {
    const bulkOrders = await BulkOrder.find()
      .populate("user", "name email phoneNumber")
      .populate("tailor", "name shopName phoneNumber")
      .populate("deliveryPartner", "name phoneNumber")
      .populate("adminCreator", "name email phoneNumber role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: bulkOrders.length,
      data: bulkOrders,
    });
});

// @desc    Get single bulk order details
// @route   GET /api/v1/bulk-orders/:id
// @access  Private (Customer/Admin/Tailor)
exports.getBulkOrder = asyncHandler(async (req, res, next) => {
    const bulkOrder = await BulkOrder.findById(req.params.id)
      .populate("user", "name email phoneNumber")
      .populate("tailor", "name shopName phoneNumber")
      .populate("deliveryPartner", "name phoneNumber")
      .populate("adminCreator", "name email phoneNumber role");

    if (!bulkOrder) {
        return next(new ErrorResponse("Order not found", 404));
    }

    // Check if the user is authorized to view this order
    const isStaff = ['admin', 'super_admin', 'tailor'].includes(req.user.role);
    if (
      !isStaff &&
      bulkOrder.user?._id?.toString() !== req.user._id.toString()
    ) {
        return next(new ErrorResponse("Not authorized to view this inquiry", 403));
    }

    res.status(200).json({
      success: true,
      data: bulkOrder,
    });
});

// @desc    Update bulk order (Admin - for Quoting, Assignment, and Status)
// @route   PUT /api/v1/bulk-orders/:id
// @access  Private (Admin)
exports.updateBulkOrderStatus = asyncHandler(async (req, res, next) => {
    const { status, quote, message, tailor, deliveryPartner } = req.body;

    let bulkOrder = await BulkOrder.findById(req.params.id);

    if (!bulkOrder) {
        return next(new ErrorResponse("Order not found", 404));
    }

    normalizeLegacy(bulkOrder);
    const money = moneySummary(bulkOrder);

    if (bulkOrder.refund?.at && status && !CLOSED.includes(status)) {
        return next(new ErrorResponse("This order is already refunded and cannot be reopened", 400));
    }
    if (quote) {
        if (isQuoteLocked(bulkOrder)) {
            return next(new ErrorResponse("The customer has already accepted this quote, so it cannot be changed", 400));
        }
        const newQuote = buildQuote(quote, bulkOrder.estimatedQuantity);
        if (newQuote.totalAmount < money.paid) {
            return next(new ErrorResponse(`The customer has already paid ₹${money.paid}; the total cannot be lower`, 400));
        }
        bulkOrder.quote = newQuote;
    }
    if (status && status !== bulkOrder.status) {
        if (PRE_ACCEPT.includes(status) && isQuoteLocked(bulkOrder)) {
            return next(new ErrorResponse("This quote is already accepted; the order cannot go back to the quote stage", 400));
        }
        if (status === "quoted" && !(moneySummary(bulkOrder).total > 0)) {
            return next(new ErrorResponse("Enter the price before sending a quote", 400));
        }
        bulkOrder.status = status;
    }
    syncPaymentStatus(bulkOrder);
    if (tailor) bulkOrder.tailor = tailor;
    if (deliveryPartner) bulkOrder.deliveryPartner = deliveryPartner;

    if (message || status || tailor || deliveryPartner) {
      bulkOrder.history.push({
        status: status || bulkOrder.status,
        message: message || `Inquiry details updated by ${req.user.name || 'System Admin'}`,
        updatedBy: req.user._id,
      });
    }

    await bulkOrder.save();

    res.status(200).json({
      success: true,
      data: bulkOrder,
    });
});

// ───────────────────────── Payments ─────────────────────────
// The amount always comes from the admin's quote and what is already paid (see utils/bulkPayments.js).
// A payment only counts after Razorpay confirms it — the client can never mark itself as paid.
const crypto = require("crypto");
const razorpay = require("../../../config/razorpay.js");

// Loads the inquiry and makes sure it belongs to the logged-in customer.
const loadOwnBulkOrder = async (req, next) => {
    const bulkOrder = await BulkOrder.findById(req.params.id);
    if (!bulkOrder) {
        next(new ErrorResponse("Order not found", 404));
        return null;
    }
    if (String(bulkOrder.user) !== String(req.user._id)) {
        next(new ErrorResponse("Not authorized to pay for this inquiry", 403));
        return null;
    }
    return bulkOrder;
};

// @desc    Start paying whatever is due now: the deposit on a quote, or the balance after that
// @route   POST /api/v1/bulk-orders/:id/razorpay/create
// @access  Private (Customer who owns the inquiry)
exports.createBulkPayment = asyncHandler(async (req, res, next) => {
    const bulkOrder = await loadOwnBulkOrder(req, next);
    if (!bulkOrder) return;

    const money = moneySummary(bulkOrder);
    if (money.due <= 0) {
        return next(new ErrorResponse(
            bulkOrder.status === "quoted" ? "No deposit is due for this quote. Accept the quote instead." : "Nothing is due on this order right now",
            400
        ));
    }
    // The page may be showing an older amount
    if (req.body?.expectedAmount != null && Number(req.body.expectedAmount) !== money.due) {
        return next(new ErrorResponse(`The amount has changed to ₹${money.due}. Please open the order again.`, 409));
    }

    try {
        const rzpOrder = await razorpay.orders.create({
            amount: Math.round(money.due * 100), // paise
            currency: "INR",
            receipt: `bulk_${crypto.randomBytes(5).toString("hex")}`,
            notes: {
                bulkOrderId: String(bulkOrder._id),
                orderId: bulkOrder.orderId,
                paymentType: `bulk-${money.dueKind}`,
                quoteTotal: String(money.total),
            },
        });
        res.status(200).json({ success: true, data: { ...rzpOrder, key: process.env.RAZORPAY_KEY_ID } });
    } catch (error) {
        console.error("Bulk payment Razorpay error:", error);
        return next(new ErrorResponse(error?.error?.description || error.message || "Could not start the payment", 502));
    }
});

// @desc    Verify a deposit or balance payment
// @route   POST /api/v1/bulk-orders/:id/razorpay/verify
// @access  Private (Customer who owns the inquiry)
exports.verifyBulkPayment = asyncHandler(async (req, res, next) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return next(new ErrorResponse("Missing payment verification details", 400));
    }

    const bulkOrder = await loadOwnBulkOrder(req, next);
    if (!bulkOrder) return;

    const expected = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");
    if (expected !== razorpay_signature) {
        return next(new ErrorResponse("Invalid payment signature", 400));
    }

    let rzpOrder;
    try {
        rzpOrder = await razorpay.orders.fetch(razorpay_order_id);
    } catch (error) {
        console.error("Bulk payment verify error:", error);
        return next(new ErrorResponse("Could not confirm the payment with Razorpay. Please contact support if money was deducted.", 502));
    }
    if (String(rzpOrder?.notes?.bulkOrderId) !== String(bulkOrder._id)) {
        return next(new ErrorResponse("This payment does not belong to this order", 400));
    }
    if (Number(rzpOrder.amount_paid) < Number(rzpOrder.amount)) {
        return next(new ErrorResponse("Razorpay has not confirmed this payment yet. It will show on your order once confirmed.", 400));
    }

    const updated = await applyBulkPayment(bulkOrder._id, {
        amount: Number(rzpOrder.amount) / 100,
        kind: rzpOrder.notes.paymentType === "bulk-balance" ? "balance" : "deposit",
        quoteTotal: rzpOrder.notes.quoteTotal,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
    });
    res.status(200).json({ success: true, data: updated });
});

// @desc    Accept a quote that has no deposit left to pay
// @route   POST /api/v1/bulk-orders/:id/accept
// @access  Private (Customer who owns the inquiry)
exports.acceptFreeQuote = asyncHandler(async (req, res, next) => {
    const bulkOrder = await loadOwnBulkOrder(req, next);
    if (!bulkOrder) return;

    const money = moneySummary(bulkOrder);
    if (bulkOrder.status !== "quoted" || money.total <= 0) {
        return next(new ErrorResponse("This quote can no longer be accepted", 400));
    }
    if (money.due > 0) {
        return next(new ErrorResponse("A deposit is required for this quote", 400));
    }

    bulkOrder.status = "accepted";
    bulkOrder.quoteAcceptedAt = new Date();
    syncPaymentStatus(bulkOrder);
    bulkOrder.history.push({ status: "accepted", message: "Quote accepted. No deposit was due.", updatedBy: req.user._id });
    await bulkOrder.save();
    res.status(200).json({ success: true, data: bulkOrder });
});

// @desc    Record money received outside the app (cash / bank transfer)
// @route   POST /api/v1/bulk-orders/:id/payments
// @access  Private (Admin)
exports.recordOfflinePayment = asyncHandler(async (req, res, next) => {
    const bulkOrder = await BulkOrder.findById(req.params.id);
    if (!bulkOrder) return next(new ErrorResponse("Order not found", 404));
    const money = moneySummary(bulkOrder);
    if (CLOSED.includes(bulkOrder.status) || money.total <= 0) {
        return next(new ErrorResponse("This order has no active quote to record a payment for", 400));
    }
    const updated = await applyBulkPayment(bulkOrder._id, {
        amount: req.body.amount,
        kind: money.dueKind || "balance",
        method: "offline",
        note: String(req.body.note || "").trim().slice(0, 200) || undefined,
        by: req.user._id,
        paidBefore: req.body.paidBefore, // stops a double click from recording it twice
    });
    res.status(200).json({ success: true, data: updated });
});

// @desc    Refund a cancelled bulk order to the customer's wallet
// @route   POST /api/v1/bulk-orders/:id/refund
// @access  Private (Admin)
exports.refundBulkOrder = asyncHandler(async (req, res) => {
    const updated = await refundBulkOrder(req.params.id, { amount: req.body.amount, reason: req.body.reason, by: req.user._id });
    res.status(200).json({ success: true, data: updated });
});
