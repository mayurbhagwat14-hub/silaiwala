const mongoose = require("mongoose");
const Tailor = require("../../../models/Tailor.js");
const Customer = require("../../../models/Customer.js");
const { isDefaultOtpEnabled } = require("../../../utils/envUtils");
const User = require("../../../models/User.js");
const Order = require("../../../models/Order.js");
const OfflineOrder = require("../../../models/OfflineOrder.js");
const Review = require("../../../models/Review.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const Notification = require("../../../models/Notification.js");
const { getIO } = require("../../../config/socket.js");
const { autoAssignDelivery } = require("../../../utils/deliveryAssignment.js");
const { getCached, invalidateCache } = require("../../../utils/cache.js");
const { getExpectedDeliveryDate } = require("../../../utils/deliveryEstimate.js");

// Alteration / custom design requests behind an order item: what the customer asked for
const REQUEST_REF_FIELDS = 'description images alterationId customDesignId quoteAmount estimatedCompletionTime estimatedDays';

/**
 * @desc    Get all tailors with filters and location
 * @route   GET /api/v1/tailors
 * @access  Public
 */
exports.getTailors = asyncHandler(async (req, res, next) => {
  const { lat, lng, radius = 5000, specialization, page = 1, limit = 10 } = req.query;

  const paramKey = [lat, lng, radius, specialization, page, limit].join(':');
  const cacheKey = `cache:tailors:list:${paramKey}`;

  const result = await getCached(cacheKey, 120, async () => {
  let query = { isAvailable: true };

  // 1. Geo-Spatial Search (Optimization: Only if coordinates provided)
  if (lat && lng) {
    query.location = {
      $near: {
        $geometry: {
          type: "Point",
          coordinates: [parseFloat(lng), parseFloat(lat)],
        },
        $maxDistance: parseInt(radius),
      },
    };
  }

  // 2. Filter by Specialization
  if (specialization) {
    query.specializations = { $in: [specialization] };
  }

  // 3. Optimization: Pagination & Field Selection
  const skip = (page - 1) * limit;

  const tailors = await Tailor.find(query)
    .populate({
      path: "user",
      select: "name profileImage email phoneNumber",
    })
    .select("shopName bio specializations rating totalReviews location isAvailable")
    .skip(skip)
    .limit(Number(limit))
    .lean();

  const total = await Tailor.countDocuments(query);

  return {
    total,
    page: Number(page),
    pages: Math.ceil(total / limit),
    count: tailors.length,
    data: tailors,
  };
  }); // end getCached

  res.status(200).json({
    success: true,
    ...result,
  });
});

/**
 * @desc    Get single tailor details
 * @route   GET /api/v1/tailors/:id
 * @access  Public
 */
exports.getTailorDetails = asyncHandler(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return next(new ErrorResponse("Invalid Tailor ID format", 400));
  }

  const tailor = await Tailor.findOne({
    $or: [{ _id: req.params.id }, { user: req.params.id }]
  })
    .populate({
      path: "user",
      select: "name profileImage email phoneNumber",
    })
    .lean();

  if (!tailor) {
    return next(new ErrorResponse("Tailor profile not found", 404));
  }

  const tailorUserObjectId = tailor.user?._id || tailor.user;
  const tailorDocObjectId = tailor._id;
  const userAndDocIds = [tailorUserObjectId, tailorDocObjectId].filter(Boolean);

  // 1. Online completed/active orders (Order.tailor stores User ObjectId)
  const onlineCount = await Order.countDocuments({
    tailor: { $in: userAndDocIds }
  });

  // 2. Offline shop orders
  const offlineCount = await OfflineOrder.countDocuments({
    $or: [
      { shopTailor: { $in: userAndDocIds } },
      { createdBy: { $in: userAndDocIds } }
    ]
  });

  const totalOrders = onlineCount + offlineCount;

  // 3. Ratings and Reviews from Review model
  const reviewsAgg = await Review.aggregate([
    {
      $match: {
        targetId: { $in: userAndDocIds },
        targetType: "Tailor"
      }
    },
    {
      $group: {
        _id: null,
        avgRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 }
      }
    }
  ]);

  if (reviewsAgg.length > 0) {
    tailor.rating = Number(reviewsAgg[0].avgRating.toFixed(1)) || tailor.rating || 5.0;
    tailor.totalReviews = reviewsAgg[0].reviewCount || 0;
  }

  tailor.ordersCompleted = totalOrders;

  res.status(200).json({
    success: true,
    data: tailor,
  });
});
/**
 * @desc    Get current tailor profile
 * @route   GET /api/v1/tailors/me
 * @access  Private (Tailor)
 */
/**
 * @desc    Reviews customers left for the logged-in tailor, with average rating
 * @route   GET /api/v1/tailors/my-reviews
 * @access  Private (tailor)
 */
exports.getMyReviews = asyncHandler(async (req, res, next) => {
  const tailor = await Tailor.findOne({ user: req.user.id }).select("_id user").lean();
  // Tailor reviews are stored against either the tailor's User id or the Tailor doc id
  const targetIds = [req.user.id, tailor?._id]
    .filter(Boolean)
    .map((id) => new mongoose.Types.ObjectId(String(id)));

  const reviews = await Review.find({ targetType: "Tailor", targetId: { $in: targetIds } })
    .populate("user", "name profileImage")
    .sort("-createdAt")
    .lean();

  const totalReviews = reviews.length;
  const rating = totalReviews
    ? Number((reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / totalReviews).toFixed(1))
    : 0;

  res.status(200).json({
    success: true,
    data: { rating, totalReviews, reviews },
  });
});

exports.getMyProfile = asyncHandler(async (req, res, next) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  const tailor = await Tailor.findOne({ user: req.user.id })
    .populate("user", "name email phoneNumber profileImage isActive")
    .populate("activePlan");

  if (!tailor) {
    return next(new ErrorResponse("Tailor profile not found", 404));
  }

  res.status(200).json({
    success: true,
    data: tailor,
  });
});

/**
 * @desc    Update tailor profile
 * @route   PATCH /api/v1/tailors/profile
 * @access  Private (Tailor)
 */
exports.updateProfile = asyncHandler(async (req, res, next) => {
  const { 
    shopName, 
    bio, 
    specializations, 
    experienceInYears, 
    location, 
    address,
    isAvailable,
    name,
    email,
    phoneNumber,
    profileImage,
    latitude,
    longitude
  } = req.body;

  let tailor = await Tailor.findOne({ user: req.user.id });

  if (!tailor) {
    return next(new ErrorResponse("Tailor profile not found", 404));
  }

  // Update Tailor fields
  if (shopName) tailor.shopName = shopName;
  if (bio) tailor.bio = bio;
  if (specializations) tailor.specializations = specializations;
  if (experienceInYears !== undefined) tailor.experienceInYears = experienceInYears;
  if (location) tailor.location = location;
  if (address) tailor.location.address = address;
  if (latitude && longitude) tailor.location.coordinates = [longitude, latitude];
  if (isAvailable !== undefined) tailor.isAvailable = isAvailable;

  await tailor.save();

  // Update User fields if provided
  if (name || email || phoneNumber || profileImage) {
    const user = await User.findById(req.user.id);
    if (!user) return next(new ErrorResponse("User not found", 404));
    
    if (name && typeof name === 'string') user.name = name;
    if (email && typeof email === 'string') user.email = email;
    if (phoneNumber && typeof phoneNumber === 'string') user.phoneNumber = phoneNumber;
    if (profileImage && typeof profileImage === 'string') user.profileImage = profileImage;
    await user.save();
  }

  // Get updated profile with user info
  const updatedTailor = await Tailor.findOne({ user: req.user.id }).populate("user", "name email phoneNumber profileImage");

  await invalidateCache("cache:tailors:*");
  res.status(200).json({
    success: true,
    data: updatedTailor,
  });
});

/**
 * @desc    Update rejected documents
 * @route   PATCH /api/v1/tailors/documents
 * @access  Private (Tailor)
 */
exports.updateDocuments = asyncHandler(async (req, res, next) => {
  const { documents } = req.body;
  if (!documents || !Array.isArray(documents)) {
    return next(new ErrorResponse("Please provide valid documents array", 400));
  }

  const tailor = await Tailor.findOne({ user: req.user.id });
  if (!tailor) {
    return next(new ErrorResponse("Tailor profile not found", 404));
  }

  tailor.documents = documents;
  tailor.registrationStatus = "pending";
  tailor.rejectionReason = null;
  await tailor.save();

  await invalidateCache("cache:tailors:*");
  res.status(200).json({
    success: true,
    data: tailor,
  });
});


/**
 * @desc    Get comprehensive tailor dashboard data (Stats + Recent Activity)
 * @route   GET /api/v1/tailors/dashboard
 * @access  Private (Tailor)
 */
exports.getDashboardData = asyncHandler(async (req, res, next) => {
  const tailorId = new mongoose.Types.ObjectId(req.user.id);
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  // Optimization: Single database trip using Aggregation $facet
  const dashboardData = await Order.aggregate([
    { $match: { tailor: tailorId, $nor: [UNPAID_READYMADE] } },
    {
      $facet: {
        // 1. General Stats
        stats: [
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              pendingOrders: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "pending"] },
                        { $eq: [{ $type: "$acceptedAt" }, "missing"] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              activeOrders: { 
                $sum: {
                  $cond: [
                    {
                      $not: [{
                        $in: [
                          "$status",
                          ["pending", "delivered", "product-delivered", "order-completed", "failed-delivery", "cancelled"]
                        ]
                      }]
                    },
                    1,
                    0
                  ]
                }
              },
              completedOrders: {
                $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] }
              },
              totalEarnings: { 
                $sum: { 
                  $cond: [
                    { 
                      $and: [
                        { $eq: ["$paymentStatus", "paid"] },
                        { $ne: ["$status", "pending"] },
                        { $ne: ["$status", "cancelled"] }
                      ]
                    },
                    // Tailor's share (stitching + add-ons), not the customer's total
                    // (which includes GST, delivery, platform fee, visit fee).
                    {
                      $ifNull: [
                        "$tailorEarning",
                        {
                          $max: [0, {
                            $subtract: [
                              { $ifNull: ["$totalAmount", 0] },
                              { $add: [
                                { $ifNull: ["$gstAmount", 0] },
                                { $ifNull: ["$deliveryFee", 0] },
                                { $ifNull: ["$platformFee", 0] },
                                { $ifNull: ["$measurementVisitFee", 0] }
                              ] }
                            ]
                          }]
                        }
                      ]
                    },
                    0
                  ] 
                }
              }
            }
          }
        ],
        // 2. Weekly Performance
        weeklyProgress: [
          { $match: { status: "delivered", deliveredAt: { $gte: oneWeekAgo } } },
          { $count: "completedThisWeek" }
        ],
        // 3. Avg Delivery Time (In Hours)
        deliveryAnalysis: [
          { $match: { status: "delivered", acceptedAt: { $exists: true }, deliveredAt: { $exists: true } } },
          {
            $group: {
              _id: null,
              avgTimeMs: { $avg: { $subtract: ["$deliveredAt", "$acceptedAt"] } }
            }
          }
        ],
        // 4. Recent Activity (Latest 5 orders)
        recentActivity: [
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: "users",
              localField: "customer",
              foreignField: "_id",
              as: "customerInfo"
            }
          },
          { $unwind: "$customerInfo" },
          {
            $lookup: {
              from: "users",
              localField: "deliveryPartner",
              foreignField: "_id",
              as: "deliveryPartnerInfo"
            }
          },
          { $unwind: { path: "$deliveryPartnerInfo", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              orderId: 1,
              totalAmount: 1,
              status: 1,
              createdAt: 1,
              customerName: "$customerInfo.name",
              deliveryPartner: {
                name: "$deliveryPartnerInfo.name",
                phoneNumber: "$deliveryPartnerInfo.phoneNumber"
              },
              items: 1
            }
          }
        ],
        // 5. Upcoming Pickups (orders needing fabric pickup or final delivery)
        upcomingPickups: [
          { 
            $match: { 
              status: { $in: ["fabric-ready-for-pickup", "fabric-picked-up", "ready", "ready-for-delivery", "ready-for-pickup"] } 
            } 
          },
          { $sort: { updatedAt: -1 } },
          { $limit: 4 },
          {
            $lookup: {
              from: "users",
              localField: "customer",
              foreignField: "_id",
              as: "customerInfo"
            }
          },
          { $unwind: "$customerInfo" },
          {
            $project: {
              orderId: 1,
              totalAmount: 1,
              status: 1,
              customerName: "$customerInfo.name",
              customer: { name: "$customerInfo.name" }
            }
          }
        ]
      }
    }
  ]);

  // Populate items in recentActivity to get service/product titles
  if (dashboardData[0].recentActivity.length > 0) {
    await Order.populate(dashboardData[0].recentActivity, [
      { path: 'items.service', select: 'title' },
      { path: 'items.product', select: 'name' }
    ]);
  }

  const stats = dashboardData[0].stats[0] || { totalOrders: 0, pendingOrders: 0, activeOrders: 0, completedOrders: 0, totalEarnings: 0 };
  const weekly = dashboardData[0].weeklyProgress[0]?.completedThisWeek || 0;
  const avgMs = dashboardData[0].deliveryAnalysis[0]?.avgTimeMs || 0;
  
  // Convert ms to hours
  const avgHours = (avgMs / (1000 * 60 * 60)).toFixed(1);

  // Get tailor wallet balance
  const tailorProfile = await Tailor.findOne({ user: req.user.id });

  res.status(200).json({
    success: true,
    data: {
      shopName: tailorProfile?.shopName || 'Partner',
      tailorName: req.user.name || 'Tailor',
      registrationStatus: tailorProfile?.registrationStatus,
      rejectionReason: tailorProfile?.rejectionReason,
      summary: {
        totalEarnings: stats.totalEarnings,
        totalOrders: stats.totalOrders,
        pendingOrders: stats.pendingOrders,
        activeOrders: stats.activeOrders,
        completedThisWeek: weekly,
        avgDeliveryTime: parseFloat(avgHours),
        walletBalance: tailorProfile?.walletBalance || 0,
        rating: tailorProfile?.rating || 0,
        totalReviews: tailorProfile?.totalReviews || 0
      },
      recentActivity: dashboardData[0].recentActivity,
      upcomingPickups: dashboardData[0].upcomingPickups || []
    },
  });
});

/**
 * @desc    Get historical earning data for graphs
 * @route   GET /api/v1/tailors/earnings
 * @access  Private (Tailor)
 */
exports.getEarningsData = asyncHandler(async (req, res, next) => {
  const tailorId = new mongoose.Types.ObjectId(req.user.id);
  const { period = 'week' } = req.query; // 'day', 'week', 'month'

  const tailorProfile = await Tailor.findOne({ user: req.user.id });

  // Get date threshold
  const threshold = new Date();
  if (period === 'week') threshold.setDate(threshold.getDate() - 7);
  else if (period === 'month') threshold.setMonth(threshold.getMonth() - 1);
  else if (period === 'day') threshold.setHours(threshold.getHours() - 24);

  // Grouping format based on period
  let groupByFormat = "%Y-%m-%d"; // Daily grouping for week/month
  if (period === 'day') groupByFormat = "%Y-%m-%d %H:00";

  // Tailor earnings = money actually credited to the tailor's wallet (advance share +
  // final settlement + bonuses). Previously this summed the customer's order totalAmount,
  // which wrongly included GST, delivery, platform fee, fabric and measurement visit fee,
  // and skipped orders where only the advance was paid.
  const WalletTransaction = require("../../../models/WalletTransaction.js");
  const EARNING_CATEGORIES = ["advance_payment", "order_earnings", "referral_bonus"];
  const creditMatch = {
    user: tailorId,
    // Money taken back for a cancelled order (debit, category "refund") lowers the earnings
    $or: [
      { type: "credit", category: { $in: EARNING_CATEGORIES } },
      { type: "debit", category: "refund" },
    ],
    createdAt: { $gte: threshold },
  };

  const signedAmount = { $cond: [{ $eq: ["$type", "debit"] }, { $multiply: ["$amount", -1] }, "$amount"] };

  const [earnings, byCategory] = await Promise.all([
    WalletTransaction.aggregate([
      { $match: creditMatch },
      {
        $group: {
          _id: { $dateToString: { format: groupByFormat, date: "$createdAt" } },
          revenue: { $sum: signedAmount },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    WalletTransaction.aggregate([
      { $match: creditMatch },
      { $group: { _id: "$category", total: { $sum: signedAmount } } }
    ]),
  ]);

  // Total in period
  const periodTotal = Math.round(earnings.reduce((acc, curr) => acc + curr.revenue, 0));
  const catTotal = (cat) => Math.round(byCategory.find((c) => c._id === cat)?.total || 0);
  const breakdown = {
    orderEarnings: catTotal("advance_payment") + catTotal("order_earnings") + catTotal("refund"),
    incentives: catTotal("referral_bonus"),
    bonus: 0,
  };

  // Map to expected frontend format (e.g., { name: 'Mon', revenue: 1200 })
  const formattedChartData = earnings.map(item => {
    // If daily, format as short day or time
    let name = item._id;
    if (period === 'week' || period === 'month') {
        const d = new Date(item._id);
        name = d.toLocaleDateString('en-US', { weekday: 'short' });
    }
    return { name, revenue: item.revenue };
  });

  res.status(200).json({
    success: true,
    data: {
      chartData: formattedChartData,
      summary: {
        periodTotal,
        breakdown,
        walletBalance: tailorProfile?.walletBalance || 0,
        totalWithdrawn: tailorProfile?.totalWithdrawn || 0,
        availableToWithdraw: tailorProfile?.walletBalance || 0
      }
    }
  });
});

/**
 * @desc    Get orders assigned to the tailor
 * @route   GET /api/v1/tailors/orders
 * @access  Private (Tailor)
 *
 * Tab grouping for the tailor Orders screen:
 * new     → still waiting for the tailor to accept
 * history → terminal states
 * active  → everything in between (accepted, measurement, fabric, production, dispatch)
 */
const TAILOR_NEW_STATUSES = ["pending"];
/** Store order still waiting for the customer's payment (hidden from the shop) */
const UNPAID_READYMADE = { "items.product": { $ne: null }, "items.service": null, paymentStatus: { $ne: "paid" } };
const isUnpaidReadymade = (order) =>
  (order.items || []).some((i) => i.product) && !(order.items || []).some((i) => i.service) && order.paymentStatus !== "paid";
const TAILOR_HISTORY_STATUSES = [
  "delivered",
  "product-delivered",
  "order-completed",
  "failed-delivery",
  "cancelled",
];

/**
 * OTPs the customer holds must never reach the tailor, otherwise the tailor could confirm
 * the hand-over alone. Customer self drop-off: the customer shows the code and the tailor
 * enters it. Tailor self-delivery: same, at the customer's door.
 */
const hideCustomerHeldOtps = (o) => {
  if (!o) return o;
  const customerHoldsDropoffOtp =
    o.status === 'waiting-for-customer-dropoff' ||
    (o.status === 'out-for-delivery' && o.deliveryMethod === 'tailor');
  if (customerHoldsDropoffOtp) delete o.dropoffDeliveryOtp;
  return o;
};

exports.getOrders = asyncHandler(async (req, res, next) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  const { status, page = 1, limit = 10 } = req.query;
  const skip = (page - 1) * limit;

  // Ready-made orders reach the tailor only once paid in full
  let query = { tailor: req.user.id, isRework: { $ne: true }, $nor: [UNPAID_READYMADE] };

  if (status) {
    const statusLower = status.toLowerCase();
    if (statusLower === 'new') {
      // Only orders the tailor has not acted on yet
      query.status = { $in: TAILOR_NEW_STATUSES };
      query.acceptedAt = { $exists: false };
    }
    else if (statusLower === 'active') {
      // Anything already accepted and not finished — derived by exclusion so new
      // workflow statuses never silently disappear from the tailor's Active tab.
      query.$or = [
        { status: { $nin: [...TAILOR_NEW_STATUSES, ...TAILOR_HISTORY_STATUSES] } },
        { status: { $in: TAILOR_NEW_STATUSES }, acceptedAt: { $exists: true } },
      ];
    }
    else if (statusLower === 'history') {
      query.status = { $in: TAILOR_HISTORY_STATUSES };
    }
    else if (statusLower === 'issues') {
      const Issue = require('../../../models/Issue');
      const activeIssues = await Issue.find({
        tailor: req.user.id,
        status: { $nin: ['resolved', 'rejected', 'closed'] }
      });
      query._id = { $in: activeIssues.map(i => i.originalOrder) };
    }
    else if (statusLower !== 'all') {
      query.status = status;
    }
  }

  const orders = await Order.find(query)
    .populate('customer', 'name profileImage phoneNumber')
    .populate('deliveryPartner', 'name phoneNumber profileImage')
    .populate('pickupPartner', 'name phoneNumber profileImage')
    .populate('dropoffPartner', 'name phoneNumber profileImage')
    .populate({
      path: 'items.service',
      select: 'title image'
    })
    .populate({
      path: 'items.product',
      select: 'name image images'
    })
    .populate({
      path: 'items.selectedFabric',
      select: 'title image'
    })
    .populate({ path: 'items.alterationRef', select: REQUEST_REF_FIELDS })
    .populate({ path: 'items.customDesignRef', select: REQUEST_REF_FIELDS })
    .select('+pickupDeliveryOtp +dropoffDeliveryOtp')
    .sort('-createdAt')
    .skip(skip)
    .limit(Number(limit));

  const Issue = require('../../../models/Issue');
  const Tailor = require('../../../models/Tailor');
  const DeliveryTracking = require('../../../models/DeliveryTracking');

  const orderIds = orders.map(o => o._id);
  const [issues, tailorProfile, trackings] = await Promise.all([
    Issue.find({ originalOrder: { $in: orderIds } }).populate('reworkOrder', '+pickupDeliveryOtp +dropoffDeliveryOtp'),
    Tailor.findOne({ user: req.user.id }).lean(),
    DeliveryTracking.find({ orderId: { $in: orderIds } }).lean(),
  ]);
  
  const issueMap = {};
  issues.forEach(issue => {
    issueMap[issue.originalOrder.toString()] = issue;
  });

  const trackingMap = {};
  trackings.forEach(t => {
    trackingMap[t.orderId.toString()] = t;
  });

  let vendorLatitude = null;
  let vendorLongitude = null;
  if (tailorProfile?.location?.coordinates?.length >= 2) {
    vendorLongitude = tailorProfile.location.coordinates[0];
    vendorLatitude = tailorProfile.location.coordinates[1];
  }

  const modifiedOrders = orders.map(order => {
    const o = order.toObject ? order.toObject({ virtuals: true }) : order;
    hideCustomerHeldOtps(o);
    o.reportedIssue = issueMap[o._id.toString()] || null;
    o.expectedDeliveryDate = getExpectedDeliveryDate(o);
    o.vendorLatitude = vendorLatitude;
    o.vendorLongitude = vendorLongitude;
    if (tailorProfile) {
      o.tailor = {
        _id: req.user.id,
        shopName: tailorProfile.shopName || 'Tailor Shop',
        location: tailorProfile.location || null,
        phoneNumber: req.user.phoneNumber,
        experienceInYears: tailorProfile.experienceInYears,
        rating: tailorProfile.rating
      };
    }
    if (trackingMap[o._id.toString()]) {
      const dt = trackingMap[o._id.toString()];
      if (dt.currentLocation?.latitude && dt.currentLocation?.longitude) {
        o.deliveryTracking = {
          currentLocation: dt.currentLocation,
          eta: dt.eta || null,
          distanceRemaining: dt.distanceRemaining ?? null,
          lastUpdated: dt.lastUpdated || null
        };
      }
    }
    return o;
  });

  const total = await Order.countDocuments(query);

  res.status(200).json({
    success: true,
    total,
    count: modifiedOrders.length,
    data: modifiedOrders,
  });
});

/**
 * @desc    Get active delivery details and history for the tailor
 * @route   GET /api/v1/tailors/delivery-details
 * @access  Private (Tailor)
 */
exports.getDeliveryDetails = asyncHandler(async (req, res, next) => {
  const tailorId = req.user.id;

  // Active deliveries (those assigned to a partner and NOT delivered yet)
  const activeOrders = await Order.find({
    tailor: tailorId,
    $or: [
      { deliveryPartner: { $exists: true, $ne: null } },
      { pickupPartner: { $exists: true, $ne: null } },
      { dropoffPartner: { $exists: true, $ne: null } }
    ],
    isRework: { $ne: true },
    status: { $in: ["fabric-ready-for-pickup", "fabric-picked-up", "ready-for-pickup", "out-for-delivery"] }
  })
  .populate("customer", "name phoneNumber")
  .populate("deliveryPartner", "name phoneNumber profileImage email")
  .populate("pickupPartner", "name phoneNumber profileImage email")
  .populate("dropoffPartner", "name phoneNumber profileImage email")
  .sort("-updatedAt");

  // Recent history (already delivered)
  const history = await Order.find({
    tailor: tailorId,
    isRework: { $ne: true },
    status: "delivered"
  })
  .populate("deliveryPartner", "name phoneNumber")
  .populate("dropoffPartner", "name phoneNumber")
  .sort("-deliveredAt")
  .limit(10);

  // Get active courier (the one from the most recent active order)
  const activePartner = activeOrders.length > 0 
    ? (['ready-for-pickup', 'out-for-delivery'].includes(activeOrders[0].status) 
        ? (activeOrders[0].dropoffPartner || activeOrders[0].deliveryPartner) 
        : (activeOrders[0].pickupPartner || activeOrders[0].deliveryPartner))
    : null;

  res.status(200).json({
    success: true,
    data: {
      activePartner: activePartner ? {
        id: activePartner._id,
        name: activePartner.name,
        phone: activePartner.phoneNumber,
        email: activePartner.email,
        profileImage: activePartner.profileImage,
        task: activeOrders[0].status.replace(/-/g, ' ').toUpperCase(),
        orderId: activeOrders[0].orderId
      } : null,
      activeTasks: activeOrders.map(order => ({
          orderId: order.orderId,
          status: order.status,
          customerName: order.customer?.name,
          updatedAt: order.updatedAt
      })),
      history: history.map(h => ({
          orderId: h.orderId,
          partnerName: h.deliveryPartner?.name || 'Assigned Rider',
          deliveredAt: h.deliveredAt,
          status: "COMPLETED",
          task: "Final Delivery"
      }))
    }
  });
});

/**
 * @desc    Update order status (Tailor Workflow)
 * @route   PATCH /api/v1/tailors/orders/:id/status
 * @access  Private (Tailor)
 */
exports.updateOrderStatus = asyncHandler(async (req, res, next) => {
  const { status, message, autoAssign, deliveryMethod, otp } = req.body;
  const allowedStatuses = ["accepted", "order-received", "fabric-selected", "fabric-received", "measurement-verification", "cutting", "stitching", "finishing", "quality-check", "ready-for-pickup", "ready-for-delivery", "out-for-delivery", "delivered", "product-delivered", "order-completed", "cancelled", "ready", "in-progress"];

  if (!allowedStatuses.includes(status)) {
    return next(new ErrorResponse("Invalid status update", 400));
  }

  const order = await Order.findOne({ _id: req.params.id, tailor: req.user.id }).select('+dropoffDeliveryOtp');

  if (!order) {
    return next(new ErrorResponse("Order not found or not assigned to you", 404));
  }

  if (isUnpaidReadymade(order) && !(order.createdByAdmin && status === "cancelled")) {
    return next(new ErrorResponse("The customer has not paid for this order yet", 400));
  }

  // Accept is a one-way action from New → Active. If an order has already moved
  // further through the workflow (e.g. fabric-picked-up), gracefully return the current order.
  if (status === "accepted" && !["pending", "accepted"].includes(order.status)) {
    return res.status(200).json({
      success: true,
      message: `Order is already in ${order.status} status`,
      data: order,
    });
  }

  // Check Subscription Limits when accepting an order
  if (status === "accepted" && order.status !== "accepted") {
    const Settings = require("../../../models/Settings.js");
    const settings = await Settings.getSettings();
    const tailorSubscriptionEnabled = settings.subscriptionConfig?.tailorSubscriptionEnabled ?? true;

    if (tailorSubscriptionEnabled) {
      const Tailor = require("../../../models/Tailor.js");
      const SubscriptionPlan = require("../../../models/SubscriptionPlan.js");
      const tailorProfile = await Tailor.findOne({ user: req.user.id }).populate('activePlan');
      
      if (tailorProfile && tailorProfile.activePlan && tailorProfile.activePlan.maxOrdersPerMonth !== -1) {
        const maxOrders = tailorProfile.activePlan.maxOrdersPerMonth;
        
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const acceptedOrdersCount = await Order.countDocuments({
          tailor: req.user.id,
          acceptedAt: { $gte: startOfMonth },
          status: { $ne: 'cancelled' }
        });

        if (acceptedOrdersCount >= maxOrders) {
          return next(new ErrorResponse(`You have reached your subscription plan limit of ${maxOrders} orders per month. Please upgrade your plan.`, 403));
        }
      }
    }
  }

  // Set helper timestamps for performance tracking
  if (status === "accepted" && !order.acceptedAt) {
    order.acceptedAt = new Date();
  }
  if (status === "delivered" && !order.deliveredAt) {
    order.deliveredAt = new Date();
  }

  // LOGIC: Status just becomes the new status. 
  // We don't auto-change to fabric-ready-for-pickup on "accepted" because we wait for payment.
  // Only initialize payment split on first accept from pending — never rewind paid mid-flow orders.
  if (status === "accepted") {
    if (order.advancePaymentStatus !== "paid") {
      // 1. Fetch Admin Settings for Wallet Config
      const Settings = require("../../../models/Settings.js");
      const adminSettings = await Settings.findOne() || await Settings.create({});
      
      // 2. Keep the split the customer saw at checkout. Only orders created without a valid
      //    split get one now — with the same rule as checkout/createOrder (resolveAdvancePct).
      const total = Math.round(Number(order.totalAmount) || 0);
      const adv = Math.round(Number(order.advancePaymentAmount) || 0);
      const rem = Math.round(Number(order.remainingPaymentAmount) || 0);
      if (order.isBridalConsultation) {
          order.advancePaymentAmount = total;
          order.remainingPaymentAmount = 0;
      } else if (!(adv > 0 && adv + rem === total)) {
          const { resolveAdvancePct, splitAdvanceRemaining } = require("../../../utils/checkoutPricing.js");
          const isReadyMade = (order.items || []).some((item) => !!item.product);
          const split = splitAdvanceRemaining(total, resolveAdvancePct(adminSettings, { isReadyMade }));
          order.advancePaymentAmount = split.advanceAmount;
          order.remainingPaymentAmount = split.remainingAmount;
      }
      order.advancePaymentStatus = "pending";
      order.remainingPaymentStatus = "pending";
      order.paymentStatus = "pending"; // Overall status
    }
  }

  if (status === "ready-for-delivery" || status === "ready") {
    // Tell Customer the remaining amount is due
    if (order.remainingPaymentAmount > 0 && order.remainingPaymentStatus !== "paid") {
       order.remainingPaymentMethod = "pending"; // Reset to ensure customer selects cash/online
    }
  }

  // Hard block: tailor cannot mark fabric received until it has actually arrived
  // (partner OTP drop-off → fabric-delivered, or customer self drop-off).
  if (status === "fabric-received") {
    const needsCustomerFabric =
      order.fabricPickupRequired ||
      (Array.isArray(order.items) && order.items.some((item) => item.fabricSource === "customer"));

    if (needsCustomerFabric) {
      const fabricArrived =
        order.status === "fabric-delivered" ||
        order.status === "waiting-for-customer-dropoff" ||
        order.pickupDeliveryStatus === "delivered";

      if (!fabricArrived) {
        return next(
          new ErrorResponse(
            "Fabric has not reached you yet. Wait for the delivery partner (or customer drop-off) and confirm with OTP before marking fabric received.",
            400
          )
        );
      }
    }

    // Customer self drop-off: the customer shows their drop-off code, the tailor enters it.
    if (order.status === "waiting-for-customer-dropoff") {
      const code = String(otp || "").trim();
      if (!/^\d{6}$/.test(code)) {
        return next(new ErrorResponse("Enter the 6-digit code shown in the customer's app to confirm you received the fabric", 400));
      }
      const matches =
        (order.dropoffDeliveryOtp && order.dropoffDeliveryOtp === code) ||
        (isDefaultOtpEnabled() && code === "123456");
      if (!matches) {
        return next(new ErrorResponse("Invalid code. Ask the customer for the drop-off code shown in their app.", 400));
      }
      order.dropoffOtpVerified = true;
      order.otpVerifiedAt = new Date();
      order.dropoffDeliveryOtp = null;
    }
  }

  const { transitionOrder } = require("../../../utils/orderStateMachine.js");
  const previousStatus = order.status;
  transitionOrder(order, status, message || `Order status updated to ${status}`, status === 'accepted');

  await order.save();

  if (["delivered", "product-delivered", "order-completed"].includes(order.status) && order.paymentStatus === "paid") {
    try {
      await require("../../../utils/earningsEngine.js").distributeEarnings(order._id);
    } catch (settleErr) {
      console.error("Failed to settle tailor earnings:", settleErr);
    }
  }

  if (order.status === "cancelled" && previousStatus !== "cancelled") {
    await require("../../../utils/orderRefund.js").handleCancelledOrder(order._id, previousStatus);
  }

  // Emit the persisted status independently of notifications/assignment work.
  // A notification provider failure must never prevent Tailor/Customer UI sync.
  try {
    const statusIo = getIO();
    const statusPayload = {
      orderId: order.orderId,
      _id: order._id,
      status: order.status,
      acceptedAt: order.acceptedAt,
      advancePaymentStatus: order.advancePaymentStatus,
      advancePaymentAmount: order.advancePaymentAmount,
      dropoffDeliveryStatus: order.dropoffDeliveryStatus,
      pickupDeliveryStatus: order.pickupDeliveryStatus,
    };
    statusIo.to(`user_${order.customer}`).emit("order_status_updated", statusPayload);
    statusIo.to(`user_${req.user.id}`).emit("order_status_updated", statusPayload);
    statusIo.to(`order_${order._id}`).emit("order_status_updated", statusPayload);
  } catch (socketError) {
    console.error("⚠️ Persisted status socket emission failed:", socketError.message);
  }

  // --- All post-save notifications (non-critical, should not block response) ---
  try {
    let notificationType = "ORDER_STATUS_UPDATED";
    let title = "Order Update";
    let notificationMessage = message || `Your order ${order.orderId} status has been updated to ${status.replace(/-/g, ' ')}.`;
    
    if (status === "accepted") {
      notificationType = "ORDER_ACCEPTED";
      title = "Order Accepted - Advance Payment Required";
      notificationMessage = `Your order ${order.orderId} has been accepted by the tailor. Please pay the advance amount of ₹${order.advancePaymentAmount} to proceed.`;
    } else if (status === "cancelled") {
      notificationType = "ORDER_REJECTED";
      title = "Order Cancelled";
      notificationMessage = `Your order ${order.orderId} was cancelled.`;
    } else if ((status === "ready-for-delivery" || status === "ready") && order.remainingPaymentAmount > 0 && order.remainingPaymentStatus !== "paid") {
      notificationType = "ORDER_STATUS_UPDATED";
      title = "Order Ready - Final Payment Due";
      notificationMessage = `Your order ${order.orderId} is ready for delivery. Please complete your remaining payment of ₹${order.remainingPaymentAmount}.`;
    } else if (status === "ready-for-delivery" || status === "ready") {
      title = "Order Packed";
      notificationMessage = `Your order ${order.orderId} is packed and ready to ship.`;
    }

    // Notify Customer about status update
    await sendNotification({
      recipient: order.customer,
      type: notificationType,
      title,
      message: notificationMessage,
      data: { orderId: order._id, targetUrl: `/orders/${order._id}/track` }
    });
    
    // Auto-Assignment Logic for Deliveries (Second Cycle)
    // For Bridal Consultations, we bypass delivery partner assignment as the tailor handles it manually.
    // Broadcast/autoAssign must stay on ready-for-delivery until a partner accepts — do NOT jump to out-for-delivery.
    const isExplicitNonFleet = ["manual", "shiprocket", "self", "tailor"].includes(deliveryMethod);
    const shouldAutoAssign =
      !order.isBridalConsultation &&
      !isExplicitNonFleet &&
      (
        !!autoAssign ||
        deliveryMethod === "broadcast" ||
        deliveryMethod === "auto" ||
        status === "ready" ||
        status === "ready-for-delivery" ||
        status === "out-for-delivery"
      );

    if (shouldAutoAssign) {
      order.deliveryMethod = deliveryMethod === "broadcast" ? "broadcast" : "auto";
      if (status === "out-for-delivery") {
        // Hold at ready-for-delivery while searching for a partner
        order.status = "ready-for-delivery";
        order.dropoffDeliveryStatus = "pending";
        order.trackingHistory.push({
          status: "ready-for-delivery",
          timestamp: new Date(),
          message: "Broadcasting delivery request to nearby partners.",
        });
        await order.save();
      } else {
        await order.save();
      }
      const { autoAssignDelivery } = require("../../../utils/deliveryAssignment.js");
      await autoAssignDelivery(order._id, "dropoff");
    }

    // If tailor specifically requested Manual or Shiprocket or Self or Tailor Self-Deliver
    if ((status === "ready-for-pickup" || status === "ready-for-delivery" || status === "out-for-delivery") && deliveryMethod && deliveryMethod !== 'auto' && deliveryMethod !== 'broadcast') {
        order.deliveryMethod = deliveryMethod;

        if (deliveryMethod === "manual") {
          order.pendingPartnerCandidates = [];
          order.dropoffDeliveryStatus = "pending";
          // UI shows "our team is assigning a partner" instead of an endless "searching"
          require("../../../utils/deliveryAssignment.js").setSearchState(order, "dropoff", "escalated", { fresh: true });
          order.trackingHistory.push({
            status: order.status,
            timestamp: new Date(),
            message: "Tailor requested admin manual assignment of delivery partner.",
          });
          await sendNotification({
            recipient: "admins",
            type: "SYSTEM_NOTICE",
            title: "Manual Delivery Assignment Required",
            message: `Order ${order.orderId} is ready — please assign a delivery partner manually.`,
            data: { orderId: order._id, targetUrl: "/admin/delivery" },
          });
          const { tryGetIO } = require("../../../config/socket.js");
          const adminIo = tryGetIO();
          if (adminIo) {
            adminIo.to("admin_room").emit("manual_delivery_request", {
              orderId: order.orderId,
              _id: order._id,
            });
          }
        }
        
        // Generate OTP for Self Delivery (Customer Pickup)
        if (deliveryMethod === 'self' && (status === 'ready-for-pickup' || status === 'ready-for-delivery')) {
            order.pickupDeliveryOtp = isDefaultOtpEnabled() ? '123456' : Math.floor(100000 + Math.random() * 900000).toString();
            order.pickupOtpVerified = false;
        }

        // Tailor Self-Delivery: Tailor delivers to customer themselves
        if (deliveryMethod === 'tailor') {
            const otp = isDefaultOtpEnabled() ? '123456' : Math.floor(100000 + Math.random() * 900000).toString();
            order.dropoffDeliveryOtp = otp;
            order.dropoffOtpVerified = false;
            order.status = 'out-for-delivery';
            order.trackingHistory.push({
                status: 'out-for-delivery',
                timestamp: new Date(),
                message: 'Tailor is personally delivering your order.'
            });

            console.log(`\n======================================================`);
            console.log(`🧵 TAILOR SELF-DELIVERY STARTED | OTP: ${otp}`);
            console.log(`Order: ${order.orderId} | Tailor: ${req.user.id}`);
            console.log(`======================================================\n`);

            // Notify Customer
            await sendNotification({
                recipient: order.customer,
                type: "OUT_FOR_DELIVERY",
                title: "Your Tailor is on the Way! 🚗",
                message: `Your tailor is personally delivering order ${order.orderId}. Track their live location in the app.`,
                data: { orderId: order._id, targetUrl: `/orders/${order._id}/track` }
            });
        }

        await order.save();
    }

    // --- Delivery broadcast ---
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io) {
        const finalStatus = order.status;

        const skipFleetBroadcast = ["manual", "shiprocket", "self", "tailor"].includes(order.deliveryMethod);
        const isDispatchStatus =
          finalStatus === "ready-for-pickup" ||
          finalStatus === "ready-for-delivery" ||
          finalStatus === "fabric-ready-for-pickup" ||
          finalStatus === "ready";
        if (isDispatchStatus && !skipFleetBroadcast && (shouldAutoAssign || ["auto", "broadcast"].includes(order.deliveryMethod))) {
            io.to('delivery_partners').emit('receive_new_order', {
                orderId: order.orderId,
                _id: order._id,
                status: finalStatus,
                taskType: (finalStatus === 'ready' || finalStatus === 'ready-for-delivery') ? 'order-delivery' : 'fabric-pickup'
            });
            console.log(`📡 Socket: Broadcasted task ${order.orderId} to Delivery Room`);
        }
    }
  } catch (notifError) {
    console.error("⚠️ Post-save notification/socket error (non-critical):", notifError.message);
  }

  // Some dispatch branches above can change the status after the first save.
  // Re-emit the final durable state (safe/idempotent for ordinary acceptance).
  try {
    const finalIo = getIO();
    const finalPayload = {
      orderId: order.orderId,
      _id: order._id,
      status: order.status,
      acceptedAt: order.acceptedAt,
      dropoffDeliveryStatus: order.dropoffDeliveryStatus,
      pickupDeliveryStatus: order.pickupDeliveryStatus,
    };
    finalIo.to(`user_${order.customer}`).emit("order_status_updated", finalPayload);
    finalIo.to(`user_${req.user.id}`).emit("order_status_updated", finalPayload);
  } catch (socketError) {
    console.error("⚠️ Final status socket emission failed:", socketError.message);
  }

  const updatedOrder = await Order.findById(order._id)
    .populate('customer', 'name profileImage phoneNumber')
    .populate('deliveryPartner', 'name phoneNumber profileImage')
    .populate('pickupPartner', 'name phoneNumber profileImage')
    .populate('dropoffPartner', 'name phoneNumber profileImage')
    .populate({ path: 'items.service', select: 'title image' })
    .populate({ path: 'items.product', select: 'name image images' })
    .populate({ path: 'items.selectedFabric', select: 'title image' })
    .populate({ path: 'items.alterationRef', select: REQUEST_REF_FIELDS })
    .populate({ path: 'items.customDesignRef', select: REQUEST_REF_FIELDS })
    .select('+pickupDeliveryOtp +dropoffDeliveryOtp')
    .lean();

  const responseOrder = updatedOrder || (order.toObject ? order.toObject() : order);
  responseOrder.expectedDeliveryDate = getExpectedDeliveryDate(responseOrder);
  res.status(200).json({
    success: true,
    data: hideCustomerHeldOtps(responseOrder),
  });
});


/**
 * @desc    Request customer to approve uploaded measurements
 * @route   POST /api/v1/tailors/orders/:id/send-measurement-confirmation
 * @access  Private (Tailor)
 */
exports.sendMeasurementForConfirmation = asyncHandler(async (req, res, next) => {
  const order = await Order.findOne({ _id: req.params.id, tailor: req.user.id });
  if (!order) return next(new ErrorResponse('Order not found or not assigned to you', 404));
  
  if (!['measurements-uploaded', 'pending', 'accepted', 'in-progress', 'order-received', 'fabric-received', 'fabric-selected'].includes(order.status)) {
    return next(new ErrorResponse('Order must be in an initial or in-progress state to request approval', 400));
  }
  
  const { transitionOrder } = require("../../../utils/orderStateMachine.js");
  transitionOrder(order, 'measurements-uploaded', 'Measurements sent to customer for approval', true);
  await order.save();

  // Notify Customer
  try {
    const { sendNotification } = require("../../../utils/notification.js");
    await sendNotification({
      recipient: order.customer,
      type: 'MEASUREMENT_APPROVAL_REQUEST',
      title: 'Review Your Measurements 📏',
      message: `Tailor has requested your approval for the measurements of order ${order.orderId}`,
      data: { orderId: order._id, targetUrl: `/orders/${order._id}/track` }
    });
  } catch (err) {
    console.error("Notification failed:", err);
  }

  // Emit socket
  try {
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io) {
      io.to(`user_${order.customer}`).emit('order_status_updated', { orderId: order.orderId, status: order.status });
    }
  } catch (err) {
    console.error("Socket emission failed:", err);
  }

  res.status(200).json({ success: true, data: order });
});

/**
 * @desc    Get Measurement Report for an order
 * @route   GET /api/v1/tailors/orders/:id/measurement-report
 * @access  Private (Tailor)
 */
exports.getMeasurementReport = asyncHandler(async (req, res, next) => {
  const mongoose = require("mongoose");
  const query = mongoose.Types.ObjectId.isValid(req.params.id)
    ? { _id: req.params.id, tailor: req.user.id }
    : { orderId: req.params.id, tailor: req.user.id };

  const order = await Order.findOne(query).populate('customer', 'name profileImage');
  if (!order) return next(new ErrorResponse('Order not found or not assigned to you', 404));

  const MeasurementReport = require("../../../models/MeasurementReport.js");
  const report = await MeasurementReport.findOne({ order: order._id }).sort({ createdAt: -1 }).populate("executive", "name phoneNumber profileImage");
  let reportData = null;
  if (report) {
    reportData = report.toJSON();
    if (report.formData && report.formData instanceof Map) {
      reportData.formData = Object.fromEntries(report.formData);
    }
  }

  // Return null report instead of 404 to allow the frontend to handle empty state
  res.status(200).json({ success: true, data: { report: reportData, order } });
});

/**
 * @desc    Update Measurement Report
 * @route   PUT /api/v1/tailors/orders/:id/measurement-report
 * @access  Private (Tailor)
 */
exports.updateMeasurementReport = asyncHandler(async (req, res, next) => {
  const { measurements } = req.body;
  
  const mongoose = require("mongoose");
  const query = mongoose.Types.ObjectId.isValid(req.params.id)
    ? { _id: req.params.id, tailor: req.user.id }
    : { orderId: req.params.id, tailor: req.user.id };
    
  const order = await Order.findOne(query);

  if (!order) {
    return next(new ErrorResponse("Order not found or not authorized", 404));
  }

  const MeasurementReport = require("../../../models/MeasurementReport.js");
  let report = await MeasurementReport.findOne({ order: order._id }).sort({ createdAt: -1 });

  if (!report) {
    // Create report if it doesn't exist
    report = new MeasurementReport({
      order: order._id,
      formData: measurements || {},
      unit: "inches"
    });
  } else if (measurements && typeof measurements === 'object') {
    report.formData = measurements;
  }

  await report.save();

  res.status(200).json({
    success: true,
    data: report
  });
});