const Notification = require("../../../models/Notification.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");

/**
 * @desc    Get all notifications for logged in user
 * @route   GET /api/v1/notifications
 * @access  Private
 */
exports.getNotifications = asyncHandler(async (req, res, next) => {
  const notifications = await Notification.find({ recipient: req.user.id })
    .sort("-createdAt")
    .limit(50);

  const unreadCount = await Notification.countDocuments({
    recipient: req.user.id,
    isRead: false,
  });

  res.status(200).json({
    success: true,
    unreadCount,
    count: notifications.length,
    data: notifications,
  });
});

/**
 * @desc    Mark notification as read
 * @route   PATCH /api/v1/notifications/:id/read
 * @access  Private
 */
exports.markAsRead = asyncHandler(async (req, res, next) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user.id },
    { isRead: true },
    { new: true }
  );

  if (!notification) {
    return next(new ErrorResponse("Notification not found", 404));
  }

  res.status(200).json({
    success: true,
    data: notification,
  });
});

/**
 * @desc    Mark all notifications as read
 * @route   PATCH /api/v1/notifications/read-all
 * @access  Private
 */
exports.markAllRead = asyncHandler(async (req, res, next) => {
  await Notification.updateMany(
    { recipient: req.user.id, isRead: false },
    { isRead: true }
  );

  res.status(200).json({
    success: true,
    message: "All notifications marked as read",
  });
});

/**
 * @desc    Delete a notification
 * @route   DELETE /api/v1/notifications/:id
 * @access  Private
 */
exports.deleteNotification = asyncHandler(async (req, res, next) => {
  const notification = await Notification.findOneAndDelete({
    _id: req.params.id,
    recipient: req.user.id,
  });

  if (!notification) {
    return next(new ErrorResponse("Notification not found", 404));
  }

  res.status(200).json({
    success: true,
    data: {},
  });
});

/**
 * @desc    Register or update FCM Token for user
 * @route   POST /api/v1/notifications/fcm-token
 * @access  Private
 */
exports.registerFcmToken = asyncHandler(async (req, res, next) => {
  const targetToken = req.body.fcmToken || req.body.token;
  const platform = (req.body.platform || req.body.deviceType || req.body.device || '').toString().toLowerCase();
  const userAgent = (req.headers['user-agent'] || '').toLowerCase();

  if (!targetToken) {
    return next(new ErrorResponse("Please provide an FCM token", 400));
  }

  const user = req.user;
  console.log(`[FCM-TOKEN] Received token registration for user ${user._id} (${user.role}) - token: ${targetToken.substring(0, 20)}..., platform: ${platform}`);

  // Ensure arrays exist
  if (!user.fcmToken) user.fcmToken = [];
  if (!user.fcmTokenMobile) user.fcmTokenMobile = [];

  const isMobile = 
    ['mobile', 'android', 'ios', 'react-native', 'flutter'].includes(platform) ||
    userAgent.includes('android') ||
    userAgent.includes('iphone') ||
    userAgent.includes('ipad') ||
    userAgent.includes('mobile');

  if (isMobile) {
    if (!user.fcmTokenMobile.includes(targetToken)) user.fcmTokenMobile.push(targetToken);
  } else {
    if (!user.fcmToken.includes(targetToken)) user.fcmToken.push(targetToken);
  }

  const User = require("../../../models/User.js");
  // Clean up this device token from other users so only the currently logged in user owns it
  await User.updateMany(
    { _id: { $ne: user._id }, $or: [{ fcmToken: targetToken }, { fcmTokenMobile: targetToken }] },
    { $pull: { fcmToken: targetToken, fcmTokenMobile: targetToken } }
  ).catch(e => console.error('[FCM-TOKEN] Error removing token from old users:', e.message));

  await user.save();
  console.log(`[FCM-TOKEN] Saved for user ${user._id} (${user.role}). Web tokens: ${user.fcmToken.length}, Mobile tokens: ${user.fcmTokenMobile.length}`);

  res.status(200).json({
    success: true,
    message: "FCM Token registered successfully",
  });
});

/**
 * @desc    Send a test push notification to the REQUESTING device
 * @route   POST /api/v1/notifications/test-push
 * @access  Private
 */
exports.testPushNotification = asyncHandler(async (req, res, next) => {
  const targetToken = req.body.deviceToken || req.body.fcmToken || req.body.token;
  const User = require("../../../models/User.js");
  const { sendMulticastNotification } = require("../../../utils/firebaseHelper.js");

  try {
    const freshUser = await User.findById(req.user._id);
    if (!freshUser) {
      return next(new ErrorResponse("User not found", 404));
    }

    const webTokens = freshUser.fcmToken || [];
    const mobileTokens = freshUser.fcmTokenMobile || [];
    let targetTokens = Array.from(new Set([
      ...(targetToken ? [targetToken] : []),
      ...webTokens,
      ...mobileTokens
    ])).filter(Boolean);

    if (targetTokens.length === 0) {
      return next(new ErrorResponse("No notification token found for your account. Please allow notification permissions in your app/browser settings and reload.", 400));
    }

    console.log(`[TEST-PUSH] Sending test push to ${targetTokens.length} device token(s) for user ${freshUser._id}...`);

    // Debug: log token sources and short samples (don't print full tokens)
    try {
      console.log(`[TEST-PUSH] provided deviceToken param: ${targetToken ? (String(targetToken).substring(0,20) + '...') : 'none'}`);
      console.log(`[TEST-PUSH] webTokens: ${webTokens.length}, mobileTokens: ${mobileTokens.length}`);
      const sample = (arr) => (Array.isArray(arr) ? arr.slice(0,5).map(t => (String(t).substring(0,15) + '...')) : []);
      console.log('[TEST-PUSH] targetTokens sample:', sample(targetTokens));
    } catch (e) {
      console.warn('[TEST-PUSH] Failed to stringify tokens for debug log', e && e.message);
    }
    const results = await sendMulticastNotification({
      tokens: targetTokens,
      title: "Test Push Notification 🔔",
      body: "This is a test push notification from SewZella. Setup is working correctly!",
      data: {
        type: "TEST",
        url: "/partner/notifications",
        timestamp: new Date().toISOString()
      },
      isUrgent: true
    });

    if (results.successCount === 0) {
      return res.status(200).json({
        success: false,
        message: `FCM push attempted for ${targetTokens.length} token(s), but 0 succeeded (token may be expired or blocked by browser). Please refresh your browser page to re-register a fresh FCM token.`,
        data: results
      });
    }

    res.status(200).json({
      success: true,
      message: `Test push sent successfully! Delivered to ${results.successCount} device(s).`,
      data: results
    });
  } catch (fcmError) {
    console.error("[TEST-PUSH] FCM Error:", fcmError.message);
    return next(new ErrorResponse("Failed to send test notification: " + fcmError.message, 500));
  }
});

/**
 * @desc    Remove FCM token on logout (removes from both web and mobile arrays)
 * @route   POST /api/v1/notifications/fcm-token/remove
 * @access  Private
 */
exports.removeFcmToken = asyncHandler(async (req, res, next) => {
  const token = req.body?.token || req.body?.fcmToken;

  if (!token) {
    return res.status(200).json({ success: true, message: "No token to remove" });
  }

  const user = req.user;
  let removed = false;

  // Remove from web tokens
  if (user.fcmToken && user.fcmToken.includes(token)) {
    user.fcmToken = user.fcmToken.filter(t => t !== token);
    removed = true;
    console.log(`[FCM-TOKEN] Removed token from WEB list for user ${user._id}`);
  }

  // Remove from mobile tokens
  if (user.fcmTokenMobile && user.fcmTokenMobile.includes(token)) {
    user.fcmTokenMobile = user.fcmTokenMobile.filter(t => t !== token);
    removed = true;
    console.log(`[FCM-TOKEN] Removed token from MOBILE list for user ${user._id}`);
  }

  if (removed) {
    await user.save();
    console.log(`[FCM-TOKEN] After removal — Web: ${user.fcmToken.length}, Mobile: ${user.fcmTokenMobile.length}`);
  } else {
    console.log(`[FCM-TOKEN] Token not found in any list for user ${user._id}`);
  }

  res.status(200).json({
    success: true,
    message: "FCM Token removed successfully",
  });
});
