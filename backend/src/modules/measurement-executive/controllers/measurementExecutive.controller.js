const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
const mongoose = require("mongoose");
const { isDefaultOtpEnabled } = require("../../../utils/envUtils");
const MeasurementRequest = require("../../../models/MeasurementRequest.js");
const MeasurementReport = require("../../../models/MeasurementReport.js");
const Order = require("../../../models/Order.js");
const { transitionOrder } = require("../../../utils/orderStateMachine.js");
const User = require("../../../models/User.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const { getIO } = require("../../../config/socket.js");

// Order statuses while the home-measurement visit is still in progress (before approval).
// Executive actions only move the order inside this window — never rewind it afterwards.
const MEASUREMENT_PHASE_STATUSES = [
  "accepted",
  "measurement-requested",
  "measurement-assigned",
  "measurement-accepted",
  "measurements-uploaded",
  "measurement-otp-verified",
  "measurement-revision-required",
];
const { autoAssignMeasurementExecutive } = require("../../../utils/measurementAssignment.js");
const { attachTailorShopPrivacy } = require("../../../utils/tailorPrivacy.js");
const crypto = require("crypto");

// ───────────────────────────────────────────────────────────────────────────────
// PROFILE
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Get executive profile
 * @route   GET /api/v1/measurement-executive/profile
 * @access  Private (measurement_executive)
 */
exports.getProfile = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  const profile = await MeasurementExecutive.findOne({ user: req.user.id });

  if (!profile) {
    return next(new ErrorResponse("Executive profile not found", 404));
  }

  res.status(200).json({
    success: true,
    data: { user, profile },
  });
});

/**
 * @desc    Update executive location
 * @route   PUT /api/v1/measurement-executive/location
 * @access  Private (measurement_executive)
 */
exports.updateLocation = asyncHandler(async (req, res, next) => {
  const { coordinates } = req.body; // [longitude, latitude]

  if (!coordinates || coordinates.length < 2) {
    return next(new ErrorResponse("Please provide valid coordinates [longitude, latitude]", 400));
  }

  let address = undefined;
  
  try {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (apiKey) {
      // coordinates are [lng, lat], Google Maps expects lat,lng
      const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${coordinates[1]},${coordinates[0]}&key=${apiKey}`);
      const data = await response.json();
      
      if (data.status === "OK" && data.results && data.results.length > 0) {
        address = data.results[0].formatted_address;
      }
    }
  } catch (error) {
    console.error("Geocoding failed:", error.message);
  }

  const updateData = {
    currentLocation: {
      type: "Point",
      coordinates,
    },
  };

  if (address) {
    updateData.address = address;
  }

  const profile = await MeasurementExecutive.findOneAndUpdate(
    { user: req.user.id },
    updateData,
    { new: true }
  );

  if (!profile) {
    return next(new ErrorResponse("Executive profile not found", 404));
  }

  // Broadcast location update to active measurement order rooms
  try {
    const { getIO } = require("../../../config/socket.js");
    const MeasurementRequest = require("../../../models/MeasurementRequest.js");
    const io = getIO();
    if (io) {
      const activeRequests = await MeasurementRequest.find({
        executive: req.user.id,
        status: { $in: ['accepted', 'otp_sent', 'reached'] }
      }).select('order _id');

      for (const mReq of activeRequests) {
        if (mReq.order) {
          io.to(`order_${mReq.order}`).emit('locationUpdated', {
            orderId: mReq.order,
            requestId: mReq._id,
            isMeasurementExecutive: true,
            currentLocation: {
              latitude: coordinates[1],
              longitude: coordinates[0],
            },
            timestamp: new Date()
          });
        }
      }
    }
  } catch (err) {
    console.error("Failed to broadcast executive location socket:", err.message);
  }

  res.status(200).json({
    success: true,
    data: profile,
  });
});

/**
 * @desc    Toggle availability status
 * @route   PUT /api/v1/measurement-executive/availability
 * @access  Private (measurement_executive)
 */
exports.toggleAvailability = asyncHandler(async (req, res, next) => {
  const { status } = req.body; // "online" or "offline"

  if (!["online", "offline"].includes(status)) {
    return next(new ErrorResponse("Status must be 'online' or 'offline'", 400));
  }

  const profile = await MeasurementExecutive.findOneAndUpdate(
    { user: req.user.id },
    { availabilityStatus: status },
    { new: true }
  );

  if (!profile) {
    return next(new ErrorResponse("Executive profile not found", 404));
  }

  res.status(200).json({
    success: true,
    message: `You are now ${status}`,
    data: profile,
  });
});

/**
 * @desc    Update executive profile
 * @route   PUT /api/v1/measurement-executive/profile
 * @access  Private (measurement_executive)
 */
exports.updateProfile = asyncHandler(async (req, res, next) => {
  const allowedFields = [
    "address", "serviceRadius", "profilePhoto", "aadharNumber",
    "emergencyContact", "bankDetails", "documents",
    "workingDays", "workingHours",
  ];

  const updateData = {};
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      updateData[field] = req.body[field];
    }
  });

  // Working schedule validation
  if (updateData.workingDays !== undefined) {
    const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    if (!Array.isArray(updateData.workingDays) || updateData.workingDays.some((d) => !DAYS.includes(d))) {
      return next(new ErrorResponse("workingDays must be a list of mon…sun", 400));
    }
    updateData.workingDays = DAYS.filter((d) => updateData.workingDays.includes(d));
  }
  if (updateData.workingHours !== undefined) {
    const { from, to } = updateData.workingHours || {};
    const isTime = (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if (!isTime(from) || !isTime(to)) {
      return next(new ErrorResponse("Working hours must be in HH:mm format", 400));
    }
    if (from >= to) {
      return next(new ErrorResponse("Working hours 'From' must be earlier than 'To'", 400));
    }
    updateData.workingHours = { from, to };
  }

  const profile = await MeasurementExecutive.findOneAndUpdate(
    { user: req.user.id },
    updateData,
    { new: true, runValidators: true }
  );

  if (!profile) {
    return next(new ErrorResponse("Executive profile not found", 404));
  }

  // Also update user-level fields if provided
  if (req.body.name || req.body.profileImage) {
    const userUpdate = {};
    if (req.body.name && typeof req.body.name === 'string') userUpdate.name = req.body.name;
    if (req.body.profileImage && typeof req.body.profileImage === 'string') userUpdate.profileImage = req.body.profileImage;
    if (Object.keys(userUpdate).length > 0) {
      await User.findByIdAndUpdate(req.user.id, userUpdate);
    }
  }

  res.status(200).json({
    success: true,
    data: profile,
  });
});

// ───────────────────────────────────────────────────────────────────────────────
// REQUESTS
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Get measurement requests for the executive
 * @route   GET /api/v1/measurement-executive/requests
 * @access  Private (measurement_executive)
 */
exports.getMyRequests = asyncHandler(async (req, res, next) => {
  const { status } = req.query;

  let query = {};

  if (status) {
    if (status === "active") {
      query = { executive: req.user.id, status: { $in: ["accepted", "otp_sent", "otp_verified", "measurements_uploaded"] } };
    } else if (status === "completed") {
      query = { executive: req.user.id, status: "completed" };
    } else if (status === "pending") {
      // Show assigned to them OR unassigned pending (broadcast pool fallback)
      query = {
        $or: [
          { executive: req.user.id, status: "assigned" },
          { executive: req.user.id, status: "pending" },
          {
            executive: null,
            status: "pending",
            rejectedBy: { $ne: req.user.id }, // never show a request back to someone who declined it
            $or: [{ broadcastCandidates: req.user.id }, { broadcastCandidates: { $size: 0 } }],
          }
        ]
      };
    } else {
      query = { executive: req.user.id, status: status };
    }
  } else {
    // Default query: show requests assigned to this executive OR unassigned pending requests
    query = {
      $or: [
        { executive: req.user.id },
        { executive: null, status: "pending", $or: [{ broadcastCandidates: req.user.id }, { broadcastCandidates: { $size: 0 } }] }
      ]
    };
  }

  const requests = await MeasurementRequest.find(query)
    .populate("customer", "name phoneNumber profileImage")
    .populate("tailor", "phoneNumber profileImage")
    .populate({
      path: "order",
      select: "orderId totalAmount status items advancePaymentAmount advancePaymentStatus paymentStatus",
      // service title for the "Suit (Salwar Kameez)" pill on appointment cards
      populate: { path: "items.service", select: "title name" },
    })
    .sort("-createdAt")
    .lean();

  await attachTailorShopPrivacy(requests);

  const validRequests = requests.filter(r => {
    // Completed visits always stay in History, whatever happened to the order later
    if (r.status === "completed") return true;
    if (!r.order) return false; // order was deleted: an open visit can never be finished
    if (r.order.status === "cancelled") return false;
    const isAdvancePending = (r.order.advancePaymentAmount > 0) && 
                            r.order.advancePaymentStatus !== 'paid' && 
                            r.order.paymentStatus !== 'paid';
    return !isAdvancePending;
  });

  const profile = await MeasurementExecutive.findOne({ user: req.user.id }).lean();
  let execCoords = null;
  if (profile?.currentLocation?.coordinates?.length === 2) {
    execCoords = profile.currentLocation.coordinates;
  }

  const requestsWithDistance = validRequests.map(request => {
    let distance = null;
    if (execCoords && request.customerLocation?.coordinates?.length === 2) {
      const [lon1, lat1] = execCoords;
      const [lon2, lat2] = request.customerLocation.coordinates;
      
      // Haversine formula
      const R = 6371; // km
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      distance = (R * c).toFixed(1);
    }
    return { ...request, distance };
  });

  res.status(200).json({
    success: true,
    count: requestsWithDistance.length,
    data: requestsWithDistance,
  });
});

/**
 * @desc    Get single request detail
 * @route   GET /api/v1/measurement-executive/requests/:id
 * @access  Private (measurement_executive, admin)
 */
exports.getRequestDetail = asyncHandler(async (req, res, next) => {
  const request = await MeasurementRequest.findById(req.params.id)
    .populate("customer", "name phoneNumber profileImage email")
    .populate("tailor", "phoneNumber profileImage")
    .populate("executive", "name phoneNumber profileImage")
    .populate({
      path: "order",
      select: "orderId totalAmount status items deliveryAddress exchangeDetails",
      populate: [
        {
          path: "items.service",
          select: "title name image images category measurementFields",
          populate: {
            path: "category",
            select: "name measurementFields"
          }
        },
        {
          path: "items.product",
          select: "name image images"
        },
        {
          path: "items.selectedFabric",
          select: "name image images"
        },
        {
          path: "items.customDesignRef",
          select: "name image images referenceImages"
        }
      ]
    })
    .lean();

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  await attachTailorShopPrivacy(request);

  // Check ownership (executive or admin)
  if (
    request.executive?._id?.toString() !== req.user.id &&
    req.user.role !== "admin"
  ) {
    return next(new ErrorResponse("Not authorized to view this request", 403));
  }

  // Also fetch report if exists
  const report = await MeasurementReport.findOne({
    measurementRequest: request._id,
  }).sort({ createdAt: -1 }).lean(); // latest (after revisions)

  const profile = await MeasurementExecutive.findOne({ user: req.user.id }).lean();
  let distance = null;
  if (profile?.currentLocation?.coordinates?.length === 2 && request.customerLocation?.coordinates?.length === 2) {
    const [lon1, lat1] = profile.currentLocation.coordinates;
    const [lon2, lat2] = request.customerLocation.coordinates;
    
    // Haversine formula
    const R = 6371; // km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    distance = (R * c).toFixed(1);
  }

  res.status(200).json({
    success: true,
    data: { ...request, report, distance },
  });
});

/**
 * @desc    Accept a measurement request
 * @route   PUT /api/v1/measurement-executive/requests/:id/accept
 * @access  Private (measurement_executive)
 */
exports.acceptRequest = asyncHandler(async (req, res, next) => {
  const request = await MeasurementRequest.findById(req.params.id);

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive && request.executive.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is assigned to someone else", 403));
  }

  if (request.status !== "assigned" && request.status !== "pending") {
    return next(new ErrorResponse(`Cannot accept request in '${request.status}' state`, 400));
  }

  // Flow guard: a visit is only dispatched once the order is live and the advance is paid
  const linkedOrder = await Order.findById(request.order)
    .select("status advancePaymentAmount advancePaymentStatus paymentStatus")
    .lean();
  if (linkedOrder) {
    if (linkedOrder.status === "cancelled") {
      return next(new ErrorResponse("This order has been cancelled", 400));
    }
    const advancePending =
      linkedOrder.advancePaymentAmount > 0 &&
      linkedOrder.advancePaymentStatus !== "paid" &&
      linkedOrder.paymentStatus !== "paid";
    if (advancePending) {
      return next(new ErrorResponse("Customer has not paid the advance yet for this order", 400));
    }
  }

  // Atomic claim: with a broadcast, several executives may tap Accept at once — only the
  // first one wins; everyone else gets "already accepted".
  const claimed = await MeasurementRequest.findOneAndUpdate(
    {
      _id: request._id,
      status: { $in: ["pending", "assigned"] },
      $or: [{ executive: null }, { executive: req.user.id }],
    },
    { $set: { executive: req.user.id, status: "accepted" } },
    { new: true }
  );
  if (!claimed) {
    return next(new ErrorResponse("This request was already accepted by another executive", 409));
  }
  const otherCandidates = (request.broadcastCandidates || []).map(String).filter((id) => id !== String(req.user.id));
  request.executive = claimed.executive;
  request.status = claimed.status;

  // Update order status
  const order = await Order.findById(request.order);
  if (order && MEASUREMENT_PHASE_STATUSES.includes(order.status)) {
    order.status = "measurement-accepted";
    order.trackingHistory.push({
      status: "measurement-accepted",
      message: "Measurement executive has accepted the request and is on the way.",
      timestamp: new Date(),
    });
    await order.save();
  }

  // Get executive user info
  const execUser = await User.findById(req.user.id).lean();

  // Notify customer
  await sendNotification({
    recipient: request.customer,
    type: "MEASUREMENT_ACCEPTED",
    title: "Measurement Executive On The Way! 🏃",
    message: `${execUser?.name || "An executive"} has accepted your measurement request for order ${order?.orderId || "N/A"}.`,
    data: { orderId: order?._id, targetUrl: "/user/orders" },
  });

  // Socket notifications
  const io = getIO();
  if (io) {
    io.to(`user_${request.customer}`).emit("measurement_request_accepted", {
      requestId: request._id,
      orderId: order?.orderId,
      executiveName: execUser?.name,
      executivePhone: execUser?.phoneNumber,
    });

    io.to(`user_${request.customer}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });

    io.to(`user_${request.tailor}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });

    // Remove the request from every other executive's list
    for (const candidateId of otherCandidates) {
      io.to(`user_${candidateId}`).emit("measurement_request_claimed", {
        requestId: request._id,
        claimedBy: req.user.id,
      });
    }
  }

  res.status(200).json({
    success: true,
    message: "Request accepted successfully",
    data: request,
  });
});

/**
 * @desc    Reject a measurement request
 * @route   PUT /api/v1/measurement-executive/requests/:id/reject
 * @access  Private (measurement_executive)
 */
exports.rejectRequest = asyncHandler(async (req, res, next) => {
  const request = await MeasurementRequest.findById(req.params.id);

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }

  if (!["assigned", "accepted"].includes(request.status)) {
    return next(new ErrorResponse(`Cannot reject request in '${request.status}' state`, 400));
  }

  // Add to rejectedBy and reset
  request.rejectedBy.push(req.user.id);
  request.executive = null;
  request.status = "pending";
  await request.save();

  // Try to re-assign to next nearest executive
  const order = await Order.findById(request.order);
  if (order) {
    order.status = "measurement-requested";
    order.trackingHistory.push({
      status: "measurement-requested",
      message: "Previous executive declined. Searching for another executive.",
      timestamp: new Date(),
    });
    await order.save();

    await autoAssignMeasurementExecutive(order);
  }

  res.status(200).json({
    success: true,
    message: "Request rejected. Searching for another executive.",
    data: request,
  });
});

// ───────────────────────────────────────────────────────────────────────────────
// VISIT: ARRIVAL & RESCHEDULE
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Executive reached the customer's address ("Mark Arrival").
 *          Does not change the request status — it only records the time and tells the customer.
 * @route   PUT /api/v1/measurement-executive/requests/:id/arrive
 * @access  Private (measurement_executive)
 */
exports.markArrival = asyncHandler(async (req, res, next) => {
  const request = await MeasurementRequest.findById(req.params.id);
  if (!request) return next(new ErrorResponse("Measurement request not found", 404));
  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }
  if (request.status !== "accepted") {
    return next(new ErrorResponse("You can mark arrival only after accepting the visit", 400));
  }

  if (!request.arrivedAt) {
    request.arrivedAt = new Date();
    await request.save();

    const order = await Order.findById(request.order).select("orderId trackingHistory status");
    if (order) {
      order.trackingHistory.push({
        status: order.status,
        message: "Measurement executive has arrived at your address.",
        timestamp: new Date(),
      });
      await order.save();
    }

    const execUser = await User.findById(req.user.id).select("name").lean();
    await sendNotification({
      recipient: request.customer,
      type: "MEASUREMENT_EXECUTIVE_ARRIVED",
      title: "Measurement Executive Arrived 📍",
      message: `${execUser?.name || "Your measurement executive"} has reached your address for order ${order?.orderId || ""}.`,
      data: { orderId: order?._id, targetUrl: "/user/orders" },
    });

    const io = getIO();
    if (io) {
      const payload = { requestId: request._id, orderId: order?.orderId, arrivedAt: request.arrivedAt };
      io.to(`user_${request.customer}`).emit("measurement_executive_arrived", payload);
      if (order?._id) io.to(`order_${order._id}`).emit("measurement_executive_arrived", payload);
    }
  }

  res.status(200).json({ success: true, message: "Arrival marked", data: request });
});

/**
 * @desc    Move the visit to another date / time slot (before measurements are taken)
 * @route   PUT /api/v1/measurement-executive/requests/:id/reschedule
 * @body    { scheduledDate: "YYYY-MM-DD", scheduledTimeSlot: "10:00 AM - 12:00 PM", reason? }
 * @access  Private (measurement_executive)
 */
exports.rescheduleRequest = asyncHandler(async (req, res, next) => {
  const { scheduledDate, scheduledTimeSlot, reason } = req.body || {};

  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate || "")) {
    return next(new ErrorResponse("Please choose a valid date", 400));
  }
  if (!scheduledTimeSlot || typeof scheduledTimeSlot !== "string") {
    return next(new ErrorResponse("Please choose a time slot", 400));
  }
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (scheduledDate < todayStr) {
    return next(new ErrorResponse("The new date can't be in the past", 400));
  }

  const request = await MeasurementRequest.findById(req.params.id);
  if (!request) return next(new ErrorResponse("Measurement request not found", 404));
  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }
  if (!["assigned", "accepted"].includes(request.status)) {
    return next(new ErrorResponse("This visit can no longer be rescheduled", 400));
  }

  request.rescheduleHistory.push({
    fromDate: request.scheduledDate,
    fromSlot: request.scheduledTimeSlot,
    toDate: scheduledDate,
    toSlot: scheduledTimeSlot,
    reason: typeof reason === "string" ? reason.slice(0, 200) : undefined,
  });
  request.scheduledDate = scheduledDate;
  request.scheduledTimeSlot = scheduledTimeSlot;
  request.scheduledTime = null;
  request.arrivedAt = null;
  await request.save();

  const label = `${scheduledDate} (${scheduledTimeSlot})`;
  const order = await Order.findById(request.order);
  if (order) {
    order.scheduledDate = scheduledDate;
    order.scheduledTimeSlot = scheduledTimeSlot;
    order.trackingHistory.push({
      status: order.status,
      message: `Measurement visit rescheduled to ${label}${reason ? ` — ${reason}` : ""}.`,
      timestamp: new Date(),
    });
    await order.save();
  }

  const notifyData = { orderId: order?._id, requestId: request._id };
  await sendNotification({
    recipient: request.customer,
    type: "MEASUREMENT_RESCHEDULED",
    title: "Measurement Visit Rescheduled 📅",
    message: `Your measurement visit for order ${order?.orderId || ""} is now on ${label}.`,
    data: { ...notifyData, targetUrl: "/user/orders" },
  });
  await sendNotification({
    recipient: request.tailor,
    type: "MEASUREMENT_RESCHEDULED",
    title: "Measurement Visit Rescheduled",
    message: `Measurement visit for order ${order?.orderId || ""} moved to ${label}.`,
    data: { ...notifyData, targetUrl: "/orders" },
  });

  const io = getIO();
  if (io && order) {
    const payload = { orderId: order.orderId, _id: order._id, status: order.status, scheduledDate, scheduledTimeSlot };
    io.to(`user_${request.customer}`).emit("order_status_updated", payload);
    io.to(`user_${request.tailor}`).emit("order_status_updated", payload);
  }

  res.status(200).json({ success: true, message: `Visit rescheduled to ${label}`, data: request });
});

// ───────────────────────────────────────────────────────────────────────────────
// OTP
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Generate OTP for measurement verification
 * @route   POST /api/v1/measurement-executive/requests/:id/generate-otp
 * @access  Private (measurement_executive)
 */
exports.generateOTP = asyncHandler(async (req, res, next) => {
  const request = await MeasurementRequest.findById(req.params.id);

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }

  if (!["measurements_uploaded", "otp_sent"].includes(request.status)) {
    return next(new ErrorResponse("You must upload measurements before generating OTP", 400));
  }

  const otp = isDefaultOtpEnabled() 
    ? '123456' 
    : String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  request.otp = otp;
  request.otpExpiresAt = expiresAt;
  request.status = "otp_sent";
  await request.save();

  // Notify customer with OTP (In-App & Socket only - saving SMS credits for Auth)
  await sendNotification({
    recipient: request.customer,
    type: "MEASUREMENT_OTP",
    title: "Measurement Verification OTP",
    message: `Your OTP for measurement verification is: ${otp}. Please share with the executive. Valid for 10 minutes.`,
    data: {
      requestId: request._id,
      otp, // Include in notification for easy access
      targetUrl: "/user/orders",
    },
  });

  // Socket: notify customer
  const io = getIO();
  if (io) {
    const otpEventData = {
      requestId: request._id,
      requestIdStr: request.requestId,
      message: "OTP sent for measurement verification. Please share with the executive.",
      otp, // Send to customer's app
    };

    io.to(`user_${request.customer}`).emit("measurement_otp_sent", otpEventData);
    
    // Also emit to the order room so the OrderTracking page receives it immediately
    if (request.order) {
        const Order = require("../../../models/Order.js");
        const orderDoc = await Order.findById(request.order).lean();
        if (orderDoc) {
            io.to(`order_${orderDoc._id}`).emit("measurement_otp_sent", otpEventData);
        }
    }
  }

  res.status(200).json({
    success: true,
    message: "OTP generated and sent to customer",
  });
});

/**
 * @desc    Verify OTP
 * @route   POST /api/v1/measurement-executive/requests/:id/verify-otp
 * @access  Private (measurement_executive)
 */
exports.verifyOTP = asyncHandler(async (req, res, next) => {
  const { otp } = req.body;

  if (!otp) {
    return next(new ErrorResponse("Please provide the OTP", 400));
  }

  const request = await MeasurementRequest.findById(req.params.id).select("+otp");

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }

  if (request.status !== "otp_sent") {
    return next(new ErrorResponse("OTP has not been sent yet", 400));
  }

  // Check expiry
  if (request.otpExpiresAt && new Date() > request.otpExpiresAt) {
    return next(new ErrorResponse("OTP has expired. Please generate a new one.", 400));
  }

  // Allow dev bypass: "123456"
  // Master OTP only when USE_DEFAULT_OTP is on (same rule as every other OTP)
  const isDev = isDefaultOtpEnabled();
  const isValid = request.otp === otp || (isDev && otp === "123456");

  if (!isValid) {
    return next(new ErrorResponse("Invalid OTP", 400));
  }

  request.otpVerified = true;
  request.status = "otp_verified";
  request.otp = undefined; // Clear OTP after verification
  // Consents ticked on the "Verify Customer" screen (optional for older app versions)
  const { consents } = req.body;
  if (consents && typeof consents === "object") {
    request.consents = {
      measurement: Boolean(consents.measurement),
      privacy: Boolean(consents.privacy),
      confirmation: Boolean(consents.confirmation),
      acceptedAt: new Date(),
    };
  }
  await request.save();

  // Update order
  const order = await Order.findById(request.order);
  // Only while the order is still in the measurement phase — if the customer already
  // approved in the app (order moved to pickup/stitching), never rewind it.
  if (order && MEASUREMENT_PHASE_STATUSES.includes(order.status)) {
    order.status = "measurement-otp-verified";
    order.trackingHistory.push({
      status: "measurement-otp-verified",
      message: "Customer confirmed the measurements with OTP.",
      timestamp: new Date(),
    });
    await order.save();
  }

  // Socket notifications
  const io = getIO();
  if (io) {
    io.to(`user_${request.customer}`).emit("measurement_otp_verified", {
      requestId: request._id,
      orderId: order?.orderId,
    });

    io.to(`user_${request.tailor}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });
  }

  res.status(200).json({
    success: true,
    message: "OTP verified successfully. You can now upload measurements.",
  });
});

// ───────────────────────────────────────────────────────────────────────────────
// MEASUREMENT UPLOAD
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Upload measurement data
 * @route   POST /api/v1/measurement-executive/requests/:id/upload
 * @access  Private (measurement_executive)
 */
exports.uploadMeasurement = asyncHandler(async (req, res, next) => {
  const { formData, unit, pdfUrl, photos, notes } = req.body;

  const request = await MeasurementRequest.findById(req.params.id);

  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive?.toString() !== req.user.id) {
    return next(new ErrorResponse("This request is not assigned to you", 403));
  }

  if (request.status !== "accepted") {
    return next(new ErrorResponse("Measurements can only be uploaded when request is accepted", 400));
  }

  if (!formData || Object.keys(formData).length === 0) {
    return next(new ErrorResponse("Please provide measurement data", 400));
  }

  // Create MeasurementReport
  const report = await MeasurementReport.create({
    measurementRequest: request._id,
    order: request.order,
    executive: req.user.id,
    formData,
    unit: unit || "inches",
    pdfUrl: pdfUrl || null,
    photos: photos || [],
    notes: notes || "",
  });

  // Update request status
  request.status = "measurements_uploaded";
  await request.save();

  // Update order with measurement report reference
  const order = await Order.findById(request.order);
  if (order && MEASUREMENT_PHASE_STATUSES.includes(order.status)) {
    order.measurementReport = report._id;
    order.status = "measurements-uploaded";
    order.trackingHistory.push({
      status: "measurements-uploaded",
      message: "Measurements have been uploaded by the executive.",
      timestamp: new Date(),
    });
    await order.save();
  }

  // Update executive stats
  await MeasurementExecutive.findOneAndUpdate(
    { user: req.user.id },
    { $inc: { totalMeasurements: 1 } }
  );

  // Get executive info for notifications
  const execUser = await User.findById(req.user.id).lean();

  // Notify tailor
  await sendNotification({
    recipient: request.tailor,
    type: "MEASUREMENT_UPLOADED",
    title: "Measurements Received! 📏",
    message: `Measurements for order ${order?.orderId || "N/A"} have been uploaded by ${execUser?.name || "executive"}.`,
    data: {
      orderId: order?._id,
      reportId: report._id,
      targetUrl: "/orders",
    },
  });

  // Notify customer
  await sendNotification({
    recipient: request.customer,
    type: "MEASUREMENT_UPLOADED",
    title: "Measurements Submitted ✅",
    message: `Your measurements for order ${order?.orderId || "N/A"} have been recorded successfully.`,
    data: { orderId: order?._id, targetUrl: "/user/orders" },
  });

  // Socket notifications
  const io = getIO();
  if (io) {
    io.to(`user_${request.tailor}`).emit("measurement_uploaded", {
      requestId: request._id,
      orderId: order?.orderId,
      reportId: report._id,
    });

    io.to(`user_${request.tailor}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });

    io.to(`user_${request.customer}`).emit("measurement_uploaded", {
      requestId: request._id,
      orderId: order?.orderId,
      reportId: report._id,
    });

    io.to(`user_${request.customer}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });
  }

  res.status(201).json({
    success: true,
    message: "Measurements uploaded successfully",
    data: report,
  });
});

/**
 * @desc    Complete a measurement request
 * @route   PUT /api/v1/measurement-executive/requests/:id/complete
 * @access  Private (measurement_executive)
 */
exports.completeMeasurement = asyncHandler(async (req, res, next) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {

  const request = await MeasurementRequest.findById(req.params.id).session(session);

  if (!request) {
    await session.abortTransaction();
      return next(new ErrorResponse("Measurement request not found", 404));
  }

  if (request.executive?.toString() !== req.user.id) {
    await session.abortTransaction();
      return next(new ErrorResponse("This request is not assigned to you", 403));
  }

  if (request.status !== "otp_verified") {
    await session.abortTransaction();
      return next(new ErrorResponse("OTP must be verified before completing", 400));
  }

  request.status = "completed";
  request.completedAt = new Date();
  await request.save({ session });

  // Calculate and process payout for the Measurement Executive
  // Must match customer visit fee (order.measurementVisitFee / visitFee settings) — not executiveRates
  try {
    const Order = require("../../../models/Order.js");
    const Settings = require("../../../models/Settings.js");
    const WalletTransaction = require("../../../models/WalletTransaction.js");
    const { computeVisitFee } = require("../../../utils/checkoutPricing.js");

    const order = await Order.findById(request.order).session(session);
    const settings = await Settings.findOne().session(session).lean();
    const visitSettings = settings?.visitFee || { baseFee: 150, perKmFee: 20, freeKm: 3 };

    let earnedAmount = Math.round(Number(order?.measurementVisitFee) || 0);

    // Legacy orders / missing lock: recompute with same visitFee formula as checkout
    if (earnedAmount <= 0) {
      const profile = await MeasurementExecutive.findOne({ user: req.user.id }).session(session).lean();
      let distance = 0;
      if (profile?.currentLocation?.coordinates?.length === 2 && request.customerLocation?.coordinates?.length === 2) {
        const [lon1, lat1] = profile.currentLocation.coordinates;
        const [lon2, lat2] = request.customerLocation.coordinates;
        const { getRoadDistanceKm } = require("../../../utils/checkoutPricing.js");
        distance = await getRoadDistanceKm(lat1, lon1, lat2, lon2);
      }
      earnedAmount = computeVisitFee(distance, visitSettings);
    }

    const existingTx = await WalletTransaction.findOne({
      user: req.user.id,
      order: request.order,
      category: "executive_earnings"
    }).session(session);

    if (!existingTx && earnedAmount > 0) {
      await MeasurementExecutive.findOneAndUpdate(
        { user: req.user.id },
        {
          $inc: {
            walletBalance: earnedAmount,
            totalEarned: earnedAmount
          }
        },
        { session }
      );

      await WalletTransaction.create([{
        user: req.user.id,
        amount: earnedAmount,
        type: "credit",
        category: "executive_earnings",
        order: request.order,
        description: `Measurement visit payout (matches customer visit fee) for order ${order?.orderId || request.order}`,
      }], { session });

      if (order) {
        order.measurementVisitFee = order.measurementVisitFee || earnedAmount;
        order.measurementExecutiveEarning = earnedAmount;
        order.measurementExecutivePaid = true;
        await order.save({ session });
      }

      console.log(`Credited ₹${earnedAmount} to Measurement Executive ${req.user.id} (visit-fee aligned)`);
    }
  } catch (err) {
    console.error("Failed to process measurement executive payout:", err);
  }

  // Update order
  const order = await Order.findById(request.order).session(session);
  // Don't rewind an order the customer already approved in the app (it may already be
  // on fabric pickup / stitching). The executive still gets paid above.
  if (order && MEASUREMENT_PHASE_STATUSES.includes(order.status)) {
    order.status = "measurements-approved";
    order.trackingHistory.push({
      status: "measurements-approved",
      message: "Measurement process completed. Order is ready for processing.",
      timestamp: new Date(),
    });
    await order.save({ session });
  }

  // Socket notifications
  const io = getIO();
  if (io) {
    io.to(`user_${request.customer}`).emit("measurement_completed", {
      requestId: request._id,
      orderId: order?.orderId,
    });
    io.to(`user_${request.tailor}`).emit("measurement_completed", {
      requestId: request._id,
      orderId: order?.orderId,
    });
    io.to(`user_${request.tailor}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });
    io.to(`user_${request.customer}`).emit("order_status_updated", {
      orderId: order?.orderId,
      _id: order?._id,
      status: order?.status,
    });
  }

  await session.commitTransaction();

  // Flow 2: customer approved (OTP) → customer's fabric goes to the tailor via a delivery partner
  if (order) {
    try {
      const { startFabricPickupAfterMeasurement } = require("../../../utils/fabricPickup.js");
      await startFabricPickupAfterMeasurement(order._id);
    } catch (pickupErr) {
      console.error("Auto fabric pickup after measurement failed:", pickupErr.message);
    }
  }

    res.status(200).json({
    success: true,
    message: "Measurement completed successfully",
    data: request,
  });
  } catch (error) {
    await session.abortTransaction();
    console.error("Transaction aborted in completeMeasurement:", error);
    return next(new ErrorResponse("Transaction failed", 500));
  } finally {
    session.endSession();
  }
});

// ───────────────────────────────────────────────────────────────────────────────
// ADMIN ENDPOINTS
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @desc    Get all measurement executives (Admin)
 * @route   GET /api/v1/measurement-executive/admin/executives
 * @access  Private (admin)
 */
exports.getAllExecutives = asyncHandler(async (req, res, next) => {
  const { status } = req.query;
  const query = {};
  if (status) query.verificationStatus = status;

  const executives = await MeasurementExecutive.find(query)
    .populate("user", "name email phoneNumber profileImage isActive")
    .sort("-createdAt")
    .lean();

  res.status(200).json({
    success: true,
    count: executives.length,
    data: executives,
  });
});

/**
 * @desc    Approve/Reject/Suspend an executive (Admin)
 * @route   PUT /api/v1/measurement-executive/admin/executives/:id/status
 * @access  Private (admin)
 */
exports.updateExecutiveStatus = asyncHandler(async (req, res, next) => {
  const { verificationStatus } = req.body;

  if (!["pending", "verified", "rejected"].includes(verificationStatus)) {
    return next(new ErrorResponse("Invalid verification status", 400));
  }

  const profile = await MeasurementExecutive.findById(req.params.id);
  if (!profile) {
    return next(new ErrorResponse("Executive profile not found", 404));
  }

  profile.verificationStatus = verificationStatus;
  await profile.save();

  // Activate/deactivate user account
  const isActive = verificationStatus === "verified";
  await User.findByIdAndUpdate(profile.user, { isActive, isVerified: isActive });

  // Notify executive
  const title =
    verificationStatus === "verified"
      ? "Account Approved! ✅"
      : "Account Status Updated";
  const message =
    verificationStatus === "verified"
      ? "Your measurement executive account has been approved. You can now go online!"
      : `Your account status has been updated to: ${verificationStatus}`;

  await sendNotification({
    recipient: profile.user,
    type: "ACCOUNT_STATUS",
    title,
    message,
    data: { targetUrl: "/executive/dashboard" },
  });

  res.status(200).json({
    success: true,
    message: `Executive status updated to ${verificationStatus}`,
    data: profile,
  });
});

/**
 * @desc    Get all measurement requests (Admin)
 * @route   GET /api/v1/measurement-executive/admin/requests
 * @access  Private (admin)
 */
exports.getAllRequests = asyncHandler(async (req, res, next) => {
  const { status } = req.query;
  const query = {};
  if (status) query.status = status;

  const requests = await MeasurementRequest.find(query)
    .populate("customer", "name phoneNumber profileImage")
    .populate("tailor", "name phoneNumber profileImage")
    .populate("executive", "name phoneNumber profileImage")
    .populate("order", "orderId totalAmount status")
    .sort("-createdAt")
    .lean();

  res.status(200).json({
    success: true,
    count: requests.length,
    data: requests,
  });
});

/**
 * @desc    Admin manually assign/reassign executive
 * @route   PUT /api/v1/measurement-executive/admin/requests/:id/assign
 * @access  Private (admin)
 */
exports.adminAssignExecutive = asyncHandler(async (req, res, next) => {
  const { executiveUserId } = req.body;

  if (!executiveUserId) {
    return next(new ErrorResponse("Please provide executiveUserId", 400));
  }

  const request = await MeasurementRequest.findById(req.params.id);
  if (!request) {
    return next(new ErrorResponse("Measurement request not found", 404));
  }

  // Verify the executive exists and is verified
  const execProfile = await MeasurementExecutive.findOne({
    user: executiveUserId,
    verificationStatus: "verified",
  });
  if (!execProfile) {
    return next(new ErrorResponse("Executive not found or not verified", 404));
  }

  // Once the executive has verified the customer's OTP the visit is underway — reassigning
  // then would orphan the measurements being taken.
  if (["otp_verified", "measurements_uploaded", "completed"].includes(request.status)) {
    return next(new ErrorResponse(`Cannot reassign a request in '${request.status}' state`, 400));
  }

  // Everyone who could still see this request (previous executive + broadcast pool) must drop it
  const previousHolders = [
    request.executive ? String(request.executive) : null,
    ...(request.broadcastCandidates || []).map(String),
  ].filter((id) => id && id !== String(executiveUserId));

  request.executive = executiveUserId;
  request.status = "assigned";
  request.broadcastCandidates = [];
  await request.save();

  // Update order (only while it is still in the measurement phase)
  const order = await Order.findById(request.order);
  if (order && MEASUREMENT_PHASE_STATUSES.includes(order.status)) {
    order.status = "measurement-assigned";
    order.trackingHistory.push({
      status: "measurement-assigned",
      message: "Measurement executive manually assigned by admin.",
      timestamp: new Date(),
    });
    await order.save();
  }

  // Notify the executive
  const customer = await User.findById(request.customer).lean();
  const scheduleLabel = request.scheduledDate 
    ? `${request.scheduledDate}${request.scheduledTimeSlot ? ' (' + request.scheduledTimeSlot + ')' : ''}`
    : (request.scheduledTime ? new Date(request.scheduledTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'As soon as possible');

  await sendNotification({
    recipient: executiveUserId,
    type: "NEW_MEASUREMENT_REQUEST",
    title: "New Measurement Assignment 📐",
    message: `You have been assigned a measurement request for order ${order?.orderId || "N/A"} (${scheduleLabel}). Customer: ${customer?.name || "N/A"}.`,
    data: {
      requestId: request._id,
      requestIdStr: request.requestId,
      orderId: order?._id,
      orderIdStr: order?.orderId,
      scheduledDate: request.scheduledDate,
      scheduledTimeSlot: request.scheduledTimeSlot,
      scheduledTime: request.scheduledTime,
      targetUrl: "/executive/requests",
    },
  });

  const io = getIO();
  if (io) {
    io.to(`user_${executiveUserId}`).emit("new_measurement_request", {
      requestId: request._id,
      requestIdStr: request.requestId,
      orderId: order?._id,
      orderIdStr: order?.orderId,
      customerName: customer?.name || "N/A",
      customerPhone: customer?.phoneNumber || "N/A",
      address: request.customerAddress,
      scheduledDate: request.scheduledDate,
      scheduledTimeSlot: request.scheduledTimeSlot,
      scheduledTime: request.scheduledTime,
      status: "assigned",
    });

    // Remove it from the previous executive's / other candidates' pending lists
    for (const holderId of [...new Set(previousHolders)]) {
      io.to(`user_${holderId}`).emit("measurement_request_claimed", {
        requestId: request._id,
        claimedBy: String(executiveUserId),
        reason: "reassigned",
      });
    }
  }

  res.status(200).json({
    success: true,
    message: "Executive assigned successfully",
    data: request,
  });
});

/**
 * @desc    Get dashboard stats for executive
 * @route   GET /api/v1/measurement-executive/dashboard
 * @access  Private (measurement_executive)
 */
exports.getDashboardStats = asyncHandler(async (req, res, next) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Week starts on Monday
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  let profile = await MeasurementExecutive.findOne({ user: req.user.id }).populate("user", "name email phoneNumber profileImage");
  if (!profile) {
    profile = await MeasurementExecutive.create({
      user: req.user.id,
      verificationStatus: "verified",
      availabilityStatus: "online"
    });
    profile = await MeasurementExecutive.findById(profile._id).populate("user", "name email phoneNumber profileImage");
  }

  const WalletTransaction = require("../../../models/WalletTransaction.js");
  const ExecutiveVisit = require("../../../models/ExecutiveVisit.js");
  const BridalBooking = require("../../../models/BridalBooking.js");
  const execObjectId = new mongoose.Types.ObjectId(req.user.id);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const [pendingRequests, acceptedRequests, completedToday, totalCompletedReq, execVisits, bridalVisits, earningsAgg] =
    await Promise.all([
      // Same visibility rule as the Requests list: hide unpaid-advance / cancelled orders
      MeasurementRequest.find({
        $or: [
          { executive: req.user.id, status: "assigned" },
          { executive: null, status: "pending", $or: [{ broadcastCandidates: req.user.id }, { broadcastCandidates: { $size: 0 } }] }
        ]
      }).populate("order", "status advancePaymentAmount advancePaymentStatus paymentStatus scheduledDate").select("order scheduledDate createdAt").lean(),
      // Active visits whose order still exists (deleted orders can't be finished)
      MeasurementRequest.find({
        executive: req.user.id,
        status: { $in: ["accepted", "otp_sent", "otp_verified", "measurements_uploaded"] },
      }).populate("order", "status scheduledDate").select("order scheduledDate createdAt").lean(),
      MeasurementRequest.countDocuments({
        executive: req.user.id,
        status: "completed",
        updatedAt: { $gte: today },
      }),
      MeasurementRequest.countDocuments({
        executive: req.user.id,
        status: "completed",
      }),
      ExecutiveVisit.find({ executive: req.user.id })
        .select("status preferredDate updatedAt createdAt")
        .lean(),
      BridalBooking.find({
        executive: req.user.id,
        measurementMode: "home_visit",
        status: { $nin: ["cancelled", "rejected"] },
      })
        .select("homeVisit updatedAt createdAt")
        .lean(),
      // Actual visit-fee credits (same amount the customer was charged)
      WalletTransaction.aggregate([
        { $match: { user: execObjectId, type: "credit", category: "executive_earnings" } },
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" },
            today: { $sum: { $cond: [{ $gte: ["$createdAt", today] }, "$amount", 0] } },
            week: { $sum: { $cond: [{ $gte: ["$createdAt", weekStart] }, "$amount", 0] } },
            month: { $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, "$amount", 0] } },
          },
        },
      ]),
    ]);

  const validPendingReqs = pendingRequests.filter((r) => {
    if (!r.order) return false; // order deleted
    if (r.order.status === "cancelled") return false;
    const advancePending =
      r.order.advancePaymentAmount > 0 &&
      r.order.advancePaymentStatus !== "paid" &&
      r.order.paymentStatus !== "paid";
    return !advancePending;
  });
  const validAcceptedReqs = acceptedRequests.filter((r) => r.order && r.order.status !== "cancelled");

  const activeExecVisits = execVisits.filter((v) => ["assigned", "on_the_way", "arrived"].includes(v.status));
  const completedExecVisits = execVisits.filter((v) => v.status === "completed");
  const completedExecToday = completedExecVisits.filter((v) => v.updatedAt && new Date(v.updatedAt) >= today).length;

  const activeBridalVisits = bridalVisits.filter((b) => b.homeVisit?.status !== "completed");
  const completedBridalVisits = bridalVisits.filter((b) => b.homeVisit?.status === "completed");
  const completedBridalToday = completedBridalVisits.filter((b) => b.updatedAt && new Date(b.updatedAt) >= today).length;

  const isSameDay = (val) => {
    if (!val) return false;
    if (typeof val === "string" && val.slice(0, 10) === todayStr) return true;
    const d = new Date(val);
    return !Number.isNaN(d.getTime()) && d >= today && d < tomorrow;
  };

  const todayVisits =
    validPendingReqs.filter((r) => isSameDay(r.scheduledDate || r.order?.scheduledDate || r.createdAt)).length +
    validAcceptedReqs.filter((r) => isSameDay(r.scheduledDate || r.order?.scheduledDate || r.createdAt)).length +
    activeExecVisits.filter((v) => isSameDay(v.preferredDate || v.createdAt)).length +
    activeBridalVisits.filter((b) => isSameDay(b.homeVisit?.date || b.createdAt)).length;

  const totalPending = validPendingReqs.length + activeExecVisits.length + activeBridalVisits.length;
  const totalAccepted = validAcceptedReqs.length;
  const totalCompleted = totalCompletedReq + completedExecVisits.length + completedBridalVisits.length;
  const totalCompletedToday = completedToday + completedExecToday + completedBridalToday;
  const todayEarnings = Math.round(earningsAgg[0]?.today || 0);
  const totalEarnings = Math.round(earningsAgg[0]?.total || profile?.totalEarned || 0);

  res.status(200).json({
    success: true,
    data: {
      profile,
      stats: {
        todayEarnings,
        weekEarnings: Math.round(earningsAgg[0]?.week || 0),
        monthEarnings: Math.round(earningsAgg[0]?.month || 0),
        totalEarnings,
        todayVisits,
        totalPending,
        totalAccepted,
        completedToday: totalCompletedToday,
        totalCompleted,
        totalMeasurements: profile?.totalMeasurements || totalCompleted,
      },
    },
  });
});
