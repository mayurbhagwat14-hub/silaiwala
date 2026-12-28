const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const Order = require("../../../models/Order.js");
const Tailor = require("../../../models/Tailor.js");
const Product = require("../../../models/Product.js");
const ShiprocketLog = require("../../../models/ShiprocketLog.js");
const ShiprocketValidationService = require("../services/shiprocketValidation.service.js");
const { sendNotification } = require("../../../utils/notification.js");
const { getIO } = require("../../../config/socket.js");
const { createOrder, generateAWB, requestPickup, generateLabel } = require("../../../utils/shiprocket.js");
const { isShiprocketEligibleOrder } = require("../../../utils/shiprocketOrderEligibility.js");

/**
 * @desc    Validate order for Shiprocket Shipment
 * @route   GET /api/v1/shiprocket/validate/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.validateShipment = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId).populate('customer').populate('items.product');
  if (!order) return next(new ErrorResponse("Order not found", 404));

  const tailorProfile = await Tailor.findOne({ user: order.tailor }).populate('user');
  
  const validationResult = ShiprocketValidationService.validateOrderForShipment(order, tailorProfile);
  
  res.status(200).json({
    success: true,
    data: validationResult
  });
});

/**
 * @desc    Create Shiprocket Shipment
 * @route   POST /api/v1/shiprocket/create-shipment/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.createShipment = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId).populate('customer').populate('items.product');

  if (!order) return next(new ErrorResponse("Order not found", 404));

  if (!isShiprocketEligibleOrder(order)) {
    return next(new ErrorResponse("Shiprocket is only available for garment store orders from this tailor", 400));
  }

  if (order.deliveryProvider === 'shiprocket' && order.shiprocketDetails?.shipmentId) {
    return next(new ErrorResponse("Shipment already exists for this order", 400));
  }

  if (order.paymentStatus !== 'paid') {
    return next(new ErrorResponse("This order is not paid yet", 400));
  }
  if (!['in-progress', 'ready', 'ready-for-delivery', 'ready-for-pickup'].includes(order.status)) {
    return next(new ErrorResponse(`Shipment cannot be created while the order is ${order.status}`, 400));
  }

  const tailorProfile = await Tailor.findOne({ user: order.tailor }).populate('user');
  
  // 1. Strict Validation
  const validationResult = ShiprocketValidationService.validateOrderForShipment(order, tailorProfile);
  if (!validationResult.isValid) {
    return res.status(400).json({
      success: false,
      message: "Shipment validation failed",
      errors: validationResult.errors
    });
  }

  // 2. Calculate dimensions and weight from products (guaranteed to exist by validation)
  let totalWeight = 0;
  let maxL = 0, maxW = 0, maxH = 0;
  
  order.items.forEach(item => {
    if (item.product) {
      totalWeight += item.product.weight * item.quantity;
      if (item.product.length > maxL) maxL = item.product.length;
      if (item.product.width > maxW) maxW = item.product.width;
      if (item.product.height > maxH) maxH = item.product.height;
    }
  });

  const orderItems = order.items.filter(item => item.product).map(item => ({
    name: item.product.name,
    sku: item.product._id.toString(),
    units: item.quantity,
    selling_price: item.price,
    discount: 0, // Using 0 here because total discount is handled at order level or if needed can distribute
    tax: 0, 
    hsn: ""
  }));

  const nameParts = order.customer.name.trim().split(' ');
  const firstName = nameParts[0];
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : ""; // empty string for single name

  const shiprocketOrderData = {
    order_id: order.orderId,
    order_date: new Date(order.createdAt).toISOString().split('T')[0], // Use Order creation date
    pickup_location: tailorProfile.shiprocketPickupLocation, // Dynamic, no fallback
    channel_id: "",
    comment: "SilaiWala Ready-Made Product",
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: order.deliveryAddress.street,
    billing_city: order.deliveryAddress.city,
    billing_pincode: order.deliveryAddress.zipCode,
    billing_state: order.deliveryAddress.state,
    billing_country: "India", // Only support India for now
    billing_email: order.customer.email,
    billing_phone: order.customer.phoneNumber,
    shipping_is_billing: true,
    order_items: orderItems,
    payment_method: order.paymentStatus === 'paid' ? 'Prepaid' : 'COD',
    sub_total: order.totalAmount, // Final amount
    length: maxL,
    breadth: maxW,
    height: maxH,
    weight: totalWeight
  };

  try {
    const srResponse = await createOrder(shiprocketOrderData);

    // Log Success
    await ShiprocketLog.create({
      order: order._id,
      shipmentId: srResponse.shipment_id?.toString(),
      action: 'CREATE_SHIPMENT',
      requestPayload: shiprocketOrderData,
      responseData: srResponse,
      status: 'SUCCESS'
    });

    order.deliveryProvider = 'shiprocket';
    order.shiprocketDetails = {
      orderId: srResponse.order_id?.toString(),
      shipmentId: srResponse.shipment_id?.toString(),
      currentStatus: 'NEW',
      pickupScheduled: false
    };

    // Move status to ready internally
    const { transitionOrder } = require("../../../utils/orderStateMachine.js");
    if (order.status !== 'ready' && order.status !== 'ready-for-delivery') {
      transitionOrder(order, 'ready', 'Order packed and Shiprocket shipment generated');
    }

    await order.save();

    res.status(200).json({
      success: true,
      data: order,
      message: "Shiprocket shipment created successfully"
    });
  } catch (error) {
    // Log Failure
    await ShiprocketLog.create({
      order: order._id,
      action: 'CREATE_SHIPMENT',
      requestPayload: shiprocketOrderData,
      status: 'FAILED',
      errorMessage: error.message
    });
    return next(new ErrorResponse(error.message, 500));
  }
});

/**
 * @desc    Generate AWB for Shipment
 * @route   POST /api/v1/shiprocket/generate-awb/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.generateAWBForOrder = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId);

  if (!order || order.deliveryProvider !== 'shiprocket' || !order.shiprocketDetails?.shipmentId) {
    return next(new ErrorResponse("Invalid order or Shiprocket shipment not found", 400));
  }

  if (order.shiprocketDetails?.awbCode) {
    return next(new ErrorResponse("AWB has already been generated.", 400));
  }

  try {
    const awbData = await generateAWB(order.shiprocketDetails.shipmentId);

    if (awbData.awb_assign_error || !awbData.awb_code) {
      const errorMsg = awbData.awb_assign_error || "Failed to generate AWB. Unknown error from Shiprocket.";
      await ShiprocketLog.create({
        order: order._id,
        shipmentId: order.shiprocketDetails.shipmentId,
        action: 'GENERATE_AWB',
        responseData: awbData,
        status: 'FAILED',
        errorMessage: errorMsg
      });
      return next(new ErrorResponse(errorMsg, 400));
    }

    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'GENERATE_AWB',
      responseData: awbData,
      status: 'SUCCESS'
    });

    order.shiprocketDetails.awbCode = awbData.awb_code;
    order.shiprocketDetails.courierName = awbData.courier_name;
    order.shiprocketDetails.trackingUrl = `https://shiprocket.co/tracking/${awbData.awb_code}`;
    await order.save();

    res.status(200).json({
      success: true,
      data: order,
      message: "AWB generated successfully"
    });
  } catch (error) {
    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'GENERATE_AWB',
      status: 'FAILED',
      errorMessage: error.message
    });
    return next(new ErrorResponse(error.message, 500));
  }
});

/**
 * @desc    Schedule Pickup
 * @route   POST /api/v1/shiprocket/schedule-pickup/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.schedulePickupForOrder = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId);

  if (!order || order.deliveryProvider !== 'shiprocket' || !order.shiprocketDetails?.shipmentId) {
    return next(new ErrorResponse("Invalid order or Shiprocket shipment not found", 400));
  }

  if (!order.shiprocketDetails.awbCode) {
    return next(new ErrorResponse("Please generate AWB first", 400));
  }

  if (order.shiprocketDetails?.pickupScheduled) {
    return next(new ErrorResponse("Pickup has already been scheduled.", 400));
  }

  try {
    const pickupData = await requestPickup(order.shiprocketDetails.shipmentId);

    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'SCHEDULE_PICKUP',
      responseData: pickupData,
      status: 'SUCCESS'
    });

    order.shiprocketDetails.pickupScheduled = true;
    await order.save();

    res.status(200).json({
      success: true,
      data: order,
      message: "Pickup scheduled successfully"
    });
  } catch (error) {
    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'SCHEDULE_PICKUP',
      status: 'FAILED',
      errorMessage: error.message
    });
    return next(new ErrorResponse(error.message, 500));
  }
});

/**
 * @desc    Get Label
 * @route   GET /api/v1/shiprocket/label/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.getLabel = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId);

  if (!order || order.deliveryProvider !== 'shiprocket' || !order.shiprocketDetails?.shipmentId) {
    return next(new ErrorResponse("Invalid order or Shiprocket shipment not found", 400));
  }

  try {
    const labelData = await generateLabel(order.shiprocketDetails.shipmentId);

    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'GET_LABEL',
      responseData: labelData,
      status: 'SUCCESS'
    });

    res.status(200).json({
      success: true,
      data: { label_url: labelData.label_url }
    });
  } catch (error) {
    await ShiprocketLog.create({
      order: order._id,
      shipmentId: order.shiprocketDetails.shipmentId,
      action: 'GET_LABEL',
      status: 'FAILED',
      errorMessage: error.message
    });
    return next(new ErrorResponse(error.message, 500));
  }
});

/**
 * @desc    Shiprocket Webhook Listener
 * @route   POST /api/v1/shiprocket/webhook
 * @access  Public
 */
exports.webhookListener = asyncHandler(async (req, res, next) => {
  const payload = req.body;
  // Shiprocket sends the token configured in its webhook settings as "x-api-key".
  // Set SHIPROCKET_WEBHOOK_TOKEN to the same value to reject forged status updates.
  const expectedToken = process.env.SHIPROCKET_WEBHOOK_TOKEN;
  if (expectedToken && req.headers['x-api-key'] !== expectedToken) {
    return res.status(401).send("Unauthorized");
  }

  const awbCode = payload.awb;
  const currentStatus = payload.current_status;

  if (!awbCode) return res.status(200).send("OK");

  const order = await Order.findOne({ "shiprocketDetails.awbCode": awbCode });
  if (!order) return res.status(200).send("OK");

  order.shiprocketDetails.currentStatus = currentStatus;

  let internalStatusUpdate = null;
  const previousStatus = order.status;

  // Map Shiprocket status to internal status. Once the courier has the parcel it is on
  // its way to the customer, which the app shows as "Out for Delivery".
  const status = String(currentStatus || '').toUpperCase();
  if (['PICKED UP', 'SHIPPED', 'IN TRANSIT', 'OUT FOR DELIVERY', 'REACHED AT DESTINATION HUB'].includes(status)) {
    internalStatusUpdate = 'out-for-delivery';
  } else if (status === 'DELIVERED') {
    internalStatusUpdate = 'delivered';
  } else if (['CANCELED', 'CANCELLED'].includes(status)) {
    internalStatusUpdate = 'cancelled';
  }

  if (internalStatusUpdate && order.status !== internalStatusUpdate) {
    const { transitionOrder } = require("../../../utils/orderStateMachine.js");
    try {
      transitionOrder(order, internalStatusUpdate, `Shiprocket update: ${currentStatus}`);
      if (internalStatusUpdate === 'delivered' && !order.deliveredAt) order.deliveredAt = new Date();
    } catch (transitionErr) {
      // e.g. a late "IN TRANSIT" after DELIVERED — keep the status, still log the event
      console.warn(`[shiprocket webhook] Ignored ${order.status} → ${internalStatusUpdate} for ${order.orderId}: ${transitionErr.message}`);
      internalStatusUpdate = null;
    }
  } else {
    internalStatusUpdate = null;
  }

  order.trackingHistory.push({
    status: currentStatus,
    message: `Shiprocket: ${currentStatus}`,
    timestamp: new Date()
  });

  await order.save();

  if (internalStatusUpdate === "delivered" && order.paymentStatus === "paid") {
    try {
      await require("../../../utils/earningsEngine.js").distributeEarnings(order._id);
    } catch (settleErr) {
      console.error("Failed to settle tailor earnings:", settleErr);
    }
  }

  if (internalStatusUpdate === "cancelled") {
    await require("../../../utils/orderRefund.js").handleCancelledOrder(order._id, previousStatus);
  }

  // Notify customer
  if (internalStatusUpdate) {
    await sendNotification({
      recipient: order.customer,
      type: 'ORDER_STATUS_UPDATED',
      title: 'Shipment Update',
      message: `Your order ${order.orderId} is now ${currentStatus}.`,
      data: { orderId: order._id, targetUrl: `/orders/${order._id}/track` }
    });

    const io = getIO();
    if (io) {
      io.to(`user_${order.customer}`).emit('order_status_updated', {
        orderId: order.orderId,
        _id: order._id,
        status: order.status,
        shiprocketStatus: currentStatus
      });
    }
  }

  res.status(200).send("OK");
});

/**
 * @desc    Create Return Shipment in Shiprocket
 * @route   POST /api/v1/shiprocket/create-return/:orderId
 * @access  Private (Tailor/Admin)
 */
exports.createReturnShipment = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.orderId).populate('customer').populate('items.product');

  if (!order) return next(new ErrorResponse("Order not found", 404));

  if (order.exchangeStatus !== 'approved') {
    return next(new ErrorResponse("Exchange request must be approved first", 400));
  }

  const tailorProfile = await Tailor.findOne({ user: order.tailor }).populate('user');
  
  // Prepare order items
  let totalWeight = 0;
  let maxL = 0, maxW = 0, maxH = 0;
  
  order.items.forEach(item => {
    if (item.product) {
      totalWeight += item.product.weight * item.quantity;
      if (item.product.length > maxL) maxL = item.product.length;
      if (item.product.width > maxW) maxW = item.product.width;
      if (item.product.height > maxH) maxH = item.product.height;
    }
  });

  const orderItems = order.items.filter(item => item.product).map(item => ({
    name: item.product.name,
    sku: item.product._id.toString(),
    units: item.quantity,
    selling_price: item.price,
    discount: 0,
    tax: 0,
    hsn: ""
  }));

  const nameParts = order.customer.name.trim().split(' ');
  const firstName = nameParts[0];
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : "";

  const shiprocketReturnData = {
    order_id: `RET_${order.orderId}`,
    order_date: new Date().toISOString().split('T')[0],
    pickup_customer_name: firstName,
    pickup_last_name: lastName,
    pickup_address: order.deliveryAddress.street,
    pickup_city: order.deliveryAddress.city,
    pickup_state: order.deliveryAddress.state,
    pickup_country: "India",
    pickup_pincode: order.deliveryAddress.zipCode,
    pickup_email: order.customer.email,
    pickup_phone: order.customer.phone || "9999999999",
    
    shipping_customer_name: tailorProfile.shopName || tailorProfile.user.name,
    shipping_last_name: "",
    shipping_address: tailorProfile.location?.address || 'Address not provided',
    shipping_city: tailorProfile.location?.city || '',
    shipping_country: "India",
    shipping_pincode: tailorProfile.location?.pincode || '',
    shipping_state: tailorProfile.location?.state || '',
    shipping_email: tailorProfile.user.email,
    shipping_phone: tailorProfile.user.phoneNumber || "9999999999",
    
    order_items: orderItems,
    payment_method: "Prepaid", // Returns don't collect COD
    shipping_charges: 0,
    giftwrap_charges: 0,
    transaction_charges: 0,
    total_discount: 0,
    sub_total: order.totalAmount,
    length: maxL || 10,
    breadth: maxW || 10,
    height: maxH || 5,
    weight: totalWeight || 0.5,
  };

  const { createReturnOrder, generateAWB, requestPickup } = require("../../../utils/shiprocket.js");
  
  // 1. Create Return Order
  const srReturnOrder = await createReturnOrder(shiprocketReturnData);
  
  // 2. Generate Return AWB
  const awbDetails = await generateAWB(srReturnOrder.shipment_id);
  
  // 3. Request Return Pickup
  const pickupDetails = await requestPickup(srReturnOrder.shipment_id);

  // Update order
  order.shiprocketReturnDetails = {
    returnOrderId: srReturnOrder.order_id,
    returnShipmentId: srReturnOrder.shipment_id,
    returnAwbCode: awbDetails.awb_code,
    pickupScheduledDate: pickupDetails.pickup_scheduled_date,
    currentStatus: "RETURN_PICKUP_SCHEDULED"
  };
  
  order.exchangeStatus = 'return-initiated';

  await order.save();

  await sendNotification({
    recipient: order.customer,
    type: "RETURN_PICKUP",
    title: "Return Pickup Scheduled",
    message: `A pickup has been scheduled for your exchange item.`,
    data: { orderId: order._id, targetUrl: `/orders/${order._id}/track` }
  });

  res.status(200).json({
    success: true,
    data: order
  });
});
