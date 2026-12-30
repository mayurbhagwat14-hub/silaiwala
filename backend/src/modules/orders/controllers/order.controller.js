const Order = require("../../../models/Order.js");
const mongoose = require("mongoose");
const User = require("../../../models/User.js");
const Tailor = require("../../../models/Tailor.js");
const Customer = require("../../../models/Customer.js");
const { isDefaultOtpEnabled } = require("../../../utils/envUtils");
const WalletTransaction = require("../../../models/WalletTransaction.js");
const Settings = require("../../../models/Settings.js");
const PaymentLedger = require("../../../models/PaymentLedger.js");
const { getIO } = require("../../../config/socket.js");
const crypto = require("crypto");
const { checkStock, deductStockForOrder, cleanVariantValue } = require("../../../utils/readymadeStock.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { sendNotification } = require("../../../utils/notification.js");
const razorpay = require("../../../config/razorpay.js");
const { isHomeMeasurementItem } = require("../../../utils/checkoutPricing.js");
const { invalidateCache } = require("../../../utils/cache.js");

const PromoCode = require("../../../models/PromoCode.js");
const StyleAddon = require("../../../models/StyleAddon.js");
const { autoAssignDelivery } = require("../../../utils/deliveryAssignment.js");
const axios = require("axios");

const autoGeocode = async (addressObj) => {
  if (!addressObj) return addressObj;

  const { resolvePickupStartCoords, inferCityFromText, normalizeCity, isValidIndiaCoords } = require("../../../utils/resolveDeliveryCoords.js");

  // Infer city from street when Unknown
  if (!normalizeCity(addressObj.city)) {
    const inferred = inferCityFromText(addressObj.street, addressObj.state);
    if (inferred) {
      addressObj.city = inferred.charAt(0).toUpperCase() + inferred.slice(1);
    }
  }

  const existing = addressObj.location?.coordinates;
  const hasCoords =
    existing &&
    existing.length === 2 &&
    existing[0] !== null &&
    isValidIndiaCoords(existing[0], existing[1]);

  // If coords exist but don't match city in the address text, force re-geocode
  let coordsLookWrong = false;
  if (hasCoords && addressObj.city) {
    const fakeOrder = { deliveryAddress: addressObj, orderId: "geocode-check" };
    const resolved = resolvePickupStartCoords(fakeOrder, null);
    if (
      resolved &&
      (Math.abs(resolved[0] - existing[0]) > 0.01 || Math.abs(resolved[1] - existing[1]) > 0.01)
    ) {
      coordsLookWrong = true;
      console.warn(`⚠️ [order.controller] Existing coords look wrong for city ${addressObj.city}, re-geocoding`);
    }
  }

  if (hasCoords && !coordsLookWrong) {
    return addressObj;
  }
  
  try {
      const addressString = `${addressObj.street || ''}, ${addressObj.city || ''}, ${addressObj.state || ''}, ${addressObj.zipCode || ''}, India`;
      const apiKey = process.env.GOOGLE_MAPS_API_KEY;
      
      if (apiKey && apiKey !== 'your_google_maps_api_key' && apiKey !== 'your_backend_google_maps_api_key_here') {
          console.log(`📍 [order.controller] Auto-geocoding typed address: ${addressString}`);
          const geoResponse = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
              params: {
                  address: addressString,
                  key: apiKey
              }
          });
          
          if (geoResponse.data.status === 'OK' && geoResponse.data.results.length > 0) {
              const location = geoResponse.data.results[0].geometry.location;
              console.log(`🗺️ [order.controller] Successfully geocoded to Lat: ${location.lat}, Lng: ${location.lng}`);
              addressObj.location = {
                  type: 'Point',
                  coordinates: [location.lng, location.lat]
              };
          } else {
              console.warn(`⚠️ [order.controller] Google Geocode API returned status: ${geoResponse.data.status}`);
          }
      }
  } catch (err) {
      console.error(`❌ [order.controller] Google Geocode API Error:`, err.message);
  }
  return addressObj;
};

// ─── Payment helpers (shared by create / verify / webhook) ───────────────────────

/** Admin default when walletConfig.advancePercentage is not configured (matches Settings schema default). */
const DEFAULT_ADVANCE_PCT = 30;
const getAdvancePct = (settings) =>
  Number(settings?.walletConfig?.advancePercentage) || DEFAULT_ADVANCE_PCT;

/** Customer (or admin / assigned partners collecting on the customer's behalf) may pay for an order. */
const canPayForOrder = (order, user) => {
  if (!order || !user) return false;
  if (["admin", "super_admin"].includes(user.role)) return true;
  const uid = String(user.id || user._id);
  if (String(order.customer?._id || order.customer) === uid) return true;
  if (user.role === "tailor" && String(order.tailor?._id || order.tailor) === uid) return true;
  if (user.role === "delivery") return true; // partner collecting balance at the doorstep
  return false;
};

/** True once the given payment stage has already been recorded (idempotency guard). */
const isPaymentAlreadyApplied = (order, paymentType) => {
  if (!order) return false;
  if (order.refund?.status === "done") return true; // cancelled and closed
  if (paymentType === "advance") {
    return order.advancePaymentStatus === "paid" || order.paymentStatus === "paid";
  }
  if (paymentType === "remaining") {
    return order.remainingPaymentStatus === "paid" || order.paymentStatus === "paid";
  }
  return order.paymentStatus === "paid";
};

/** Server-authoritative rupee amount for a payment stage of an order. */
const expectedAmountForPayment = (order, paymentType) => {
  const total = Math.round(Number(order?.totalAmount) || 0);
  const { splitAdvanceRemaining } = require("../../../utils/checkoutPricing.js");
  if (paymentType === "advance") {
    const adv = Math.round(Number(order.advancePaymentAmount) || 0);
    return adv > 0 ? adv : splitAdvanceRemaining(total, DEFAULT_ADVANCE_PCT).advanceAmount;
  }
  if (paymentType === "remaining") {
    const rem = Math.round(Number(order.remainingPaymentAmount) || 0);
    if (rem > 0) return rem;
    const advPaid = order.advancePaymentStatus === "paid" ? Math.round(Number(order.advancePaymentAmount) || 0) : 0;
    return Math.max(0, total - advPaid);
  }
  return total;
};

/** One PaymentLedger row per successful payment stage (advance / remaining / full). */
const recordPaymentLedger = async (order, { paymentType, totalPaid, razorpay_payment_id, razorpay_order_id, session }) => {
  try {
    const ledgerId = `LED-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const baseTxn = order.transactionId || ledgerId;
    await PaymentLedger.create([{
      ledgerId,
      order: order._id,
      orderId: order.orderId,
      customer: order.customer,
      tailor: order.tailor,
      deliveryPartner: order.deliveryPartner || null,
      paymentId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      // transactionId is unique — suffix by stage so advance + remaining can coexist
      transactionId: `${baseTxn}-${String(paymentType).toUpperCase()}`,
      orderAmount: Math.max(0, (order.totalAmount || 0) - (order.gstAmount || 0) - (order.deliveryFee || 0)),
      gstAmount: order.gstAmount || 0,
      gstPercentage: order.gstPercentage || 0,
      deliveryFee: order.deliveryFee || 0,
      platformFee: order.platformFee || 0,
      discountAmount: order.discountAmount || 0,
      couponCode: order.couponCode || null,
      tailorEarning: order.tailorEarning || 0,
      tailorCommissionAmount: order.tailorCommissionAmount || 0,
      deliveryPartnerEarning: order.deliveryPartnerEarning || 0,
      netPlatformEarning: order.netPlatformEarning || 0,
      totalPaid: Math.round(Number(totalPaid) || 0),
      paymentType,
      paymentMethod: order.$locals?.paidByWallet ? "wallet" : "online",
      paymentStatus: "paid",
      paidAt: new Date(),
    }], session ? { session } : undefined);
  } catch (ledgerErr) {
    console.error(`Failed to create PaymentLedger (${paymentType}) entry:`, ledgerErr.message);
  }
};

/* ───────────── Customer wallet as a payment source ───────────── */

const { WalletShortError, walletShareFor, getWalletBalance, debitWalletForOrder, creditShortPaymentToWallet } = require("../../../utils/orderWallet.js");

/**
 * @desc    Create a new order in Razorpay
 * @route   POST /api/v1/orders/razorpay/create
 * @access  Private (Customer)
 */
exports.createRazorpayOrder = asyncHandler(async (req, res, next) => {
  const { orderObjectId, paymentType } = req.body;
  // Store checkout split across shops: one payment for the whole group
  if (req.body.checkoutGroup && !orderObjectId) {
    return require("./storeCheckout.controller.js").createGroupRazorpayOrder(req, res, next);
  }
  let amount = req.body.amount;
  const notes = {};

  // When the payment is for a platform order, the amount is ALWAYS derived from the
  // order on the server (never trust the client-side total / fallback math).
  if (orderObjectId) {
    if (!mongoose.Types.ObjectId.isValid(orderObjectId)) {
      return next(new ErrorResponse("Invalid order id", 400));
    }
    const order = await Order.findById(orderObjectId).lean();
    if (!order) return next(new ErrorResponse("Order not found", 404));
    if (!canPayForOrder(order, req.user)) {
      return next(new ErrorResponse("Not authorized to pay for this order", 403));
    }
    if (order.status === "cancelled") {
      return next(new ErrorResponse("This order has been cancelled", 400));
    }
    if (isPaymentAlreadyApplied(order, paymentType)) {
      return next(new ErrorResponse("This payment has already been completed", 400));
    }
    // Flow: the advance is collected only after the tailor has accepted the order
    if (paymentType === "advance" && order.status === "pending" && !order.acceptedAt) {
      return next(new ErrorResponse("Please wait for the tailor to accept your order before paying the advance", 400));
    }
    amount = expectedAmountForPayment(order, paymentType);
    notes.orderObjectId = String(order._id);
    notes.orderId = order.orderId;
    notes.paymentType = paymentType || "full";

    // Customer chose to use wallet balance: it covers all (→ pay-with-wallet) or part (→ Razorpay for the rest)
    const isOwner = String(order.customer) === String(req.user.id) && ["customer", "user"].includes(req.user.role);
    let walletPart = 0;
    if (req.body.useWallet && isOwner) {
      walletPart = Math.min(await getWalletBalance(req.user.id), Math.round(Number(amount)));
      if (walletPart > 0 && walletPart >= Math.round(Number(amount))) {
        return res.status(200).json({ success: true, data: { walletCovers: true, walletAmount: walletPart } });
      }
    }
    if (walletPart > 0) {
      amount = Math.round(Number(amount)) - walletPart;
      notes.walletAmount = String(walletPart);
    }
    req.walletPart = walletPart;
  }

  if (amount === undefined || amount === null) {
    return next(new ErrorResponse("Please provide an amount", 400));
  }

  if (isNaN(amount) || Number(amount) <= 0) {
    return next(new ErrorResponse("Amount must be greater than zero", 400));
  }

  const options = {
    amount: Math.round(Number(amount) * 100), // Razorpay expects amount in paise
    currency: "INR",
    receipt: `receipt_${crypto.randomBytes(5).toString("hex")}`,
    notes,
  };

  try {
    const razorpayOrder = await razorpay.orders.create(options);
    if (orderObjectId) {
      // Remember the wallet part for THIS Razorpay order (cleared when not using the wallet)
      await Order.updateOne(
        { _id: orderObjectId },
        req.walletPart > 0
          ? { $set: { walletShare: { razorpayOrderId: razorpayOrder.id, paymentType: paymentType || "full", amount: req.walletPart } } }
          : { $unset: { walletShare: 1 } }
      );
    }
    res.status(200).json({
      success: true,
      data: { ...razorpayOrder, key: process.env.RAZORPAY_KEY_ID, walletAmount: req.walletPart || 0 },
    });
  } catch (error) {
    console.error("Razorpay Error Object:", error);
    return res.status(500).json({
      success: false, 
      message: "Razorpay error", 
      error: error.message || error.description || JSON.stringify(error)
    });
  }
});

/**
 * @desc    Verify Razorpay payment signature
 * @route   POST /api/v1/orders/razorpay/verify
 * @access  Private (Customer)
 */
/**
 * Applies a signature-verified Razorpay payment to an order (status, wallet, ledger,
 * measurement request, notifications). Used by both the client verify call and the
 * webhook so a payment is never lost if the customer closes the app mid-verify.
 * Caller owns the transaction (start / commit / abort).
 */
async function applyVerifiedPayment(order, { paymentType, razorpay_payment_id, razorpay_order_id, session }) {
    // Alteration / custom design orders are paid before their first save, so the commission
    // must be locked here, before the tailor's wallet is credited.
    if (order.isNew && order.tailorCommissionPercentage == null) {
       await require("../../../utils/earningsEngine.js").lockTailorCommission(order);
    }

    if (paymentType === 'advance') {
       order.advancePaymentStatus = "paid";
       order.advancePaymentId = razorpay_payment_id;
       order.razorpayOrderId = razorpay_order_id;

       if (!order.advancePaymentAmount || order.advancePaymentAmount <= 0) {
           const settingsForAdv = await Settings.getSettings();
           const { splitAdvanceRemaining, resolveAdvancePct } = require("../../../utils/checkoutPricing.js");
           const advPct = resolveAdvancePct(settingsForAdv, { isReadyMade: (order.items || []).some((item) => !!item.product) });
           const split = splitAdvanceRemaining(order.totalAmount || 0, advPct);
           order.advancePaymentAmount = split.advanceAmount;
           order.remainingPaymentAmount = split.remainingAmount;
       }
       
       // Change status to trigger pickup
       const fabricPickupRequired = order.items.some(item => item.fabricSource === 'customer');
       let nextStatus = 'in-progress';
       
       if (order.isMeasurementHome) {
           nextStatus = 'measurement-requested';
       } else if (fabricPickupRequired) {
           nextStatus = 'accepted';
       }
       
       // Payment can advance the workflow without going through the tailor status
       // endpoint, so persist acceptance for refresh-safe UI and reporting.
       if (!order.acceptedAt) order.acceptedAt = new Date();
       // Only move forward from the pre-payment states; never rewind an order an admin /
       // partner has already progressed (e.g. late webhook after manual handling).
       if (["pending", "accepted"].includes(order.status)) {
         order.status = nextStatus;
       }
       order.trackingHistory.push({
         status: order.status,
         timestamp: new Date(),
         message: `Advance payment of ₹${order.advancePaymentAmount} successful. Order confirmed.`,
       });

       await sendNotification({
           recipient: order.tailor,
           type: "ORDER_CREATED",
           title: "Advance Paid - Start Order!",
           message: `Customer has paid the advance for ${order.orderId}. ${fabricPickupRequired ? 'Wait for fabric delivery.' : 'You can start processing.'}`,
           data: { orderId: order._id, targetUrl: "/partner/orders" }
       });
       
       // Emit socket
       const { getIO } = require("../../../config/socket.js");
       const io = getIO();
       if (io) {
           io.to(`user_${order.tailor}`).emit('order_status_updated', {
               orderId: order.orderId,
               status: order.status
           });
       }

       // --- Credit Tailor Wallet for Advance Payment ---
       try {
           const tailorProfile = await Tailor.findOne({ user: order.tailor });
           if (tailorProfile) {
               const { computeTailorPayout, commissionNote } = require("../../../utils/earningsEngine.js");
               const tailorTotalEarning = computeTailorPayout(order);
               // Credit the tailor the same fraction the customer actually paid as advance
               const orderTotal = Number(order.totalAmount) || 0;
               const paidFraction = orderTotal > 0
                 ? Math.min(1, (Number(order.advancePaymentAmount) || 0) / orderTotal)
                 : getAdvancePct(await Settings.getSettings()) / 100;
               const tailorAdvanceAmount = Math.round(tailorTotalEarning * paidFraction);

               await Tailor.updateOne({ user: order.tailor }, { $inc: { walletBalance: tailorAdvanceAmount } }, { session });

               await WalletTransaction.create([{
user: order.tailor,
                   amount: tailorAdvanceAmount,
                   type: "credit",
                   category: "advance_payment",
                   order: order._id,
                   description: `Advance payment received for order ${order.orderId}${commissionNote(order)}`
}], { session });
               console.log(`Credited ₹${tailorAdvanceAmount} advance to Tailor ${order.tailor}`);
           }
       } catch (err) {
           // Never record the payment without the tailor's share: roll back, Razorpay's webhook retries
           console.error("Failed to credit advance payment to Tailor:", err);
           throw err;
       }
       // -----------------------------------------------

       await recordPaymentLedger(order, {
         paymentType: "advance",
         totalPaid: order.advancePaymentAmount,
         razorpay_payment_id,
         razorpay_order_id,
         session,
       });

    } else if (paymentType === 'remaining') {
       order.remainingPaymentStatus = "paid";
       order.remainingPaymentMethod = "online";
       order.remainingPaymentId = razorpay_payment_id;
       
       // Keep checkout-locked platformFee; only snapshot partner/platform nets
       const { computeTailorPayout, computeDeliveryBudget, computePlatformNet } = require("../../../utils/earningsEngine.js");
       const tailorEarning = computeTailorPayout(order);
       const deliveryBudget = computeDeliveryBudget(order);
       order.tailorEarning = Math.max(tailorEarning, 0);
       order.deliveryPartnerEarning = deliveryBudget;
       order.netPlatformEarning = computePlatformNet(order);
       order.paidAt = new Date();
       
       order.paymentStatus = "paid"; // Overall payment complete

       order.trackingHistory.push({
         status: order.status,
         timestamp: new Date(),
         message: `Remaining payment of ₹${order.remainingPaymentAmount} successful.`,
       });

       await recordPaymentLedger(order, {
         paymentType: "remaining",
         totalPaid: order.remainingPaymentAmount || 0,
         razorpay_payment_id,
         razorpay_order_id,
         session,
       });

       await sendNotification({
           recipient: order.tailor,
           type: "PAYMENT_COMPLETED",
           title: "Final Payment Received",
           message: `Customer has paid the remaining balance for ${order.orderId}.`,
           data: { orderId: order._id, targetUrl: "/orders" }
       });
    } else if (paymentType === 'full') {
       order.advancePaymentStatus = "paid";
       order.advancePaymentId = razorpay_payment_id;
       order.advancePaymentAmount = order.totalAmount;
       order.remainingPaymentStatus = "paid";
       order.remainingPaymentId = razorpay_payment_id;
       order.remainingPaymentAmount = 0;
       order.paymentStatus = "paid";
       order.paymentId = razorpay_payment_id;
       order.razorpayOrderId = razorpay_order_id;
       order.paidAt = new Date();
       // A service order cancelled meanwhile stays cancelled and is refunded after the commit.
       // Ready-made orders cancelled only for late payment are revived by the payment.
       if (order.status === "cancelled" && !order.items.some((item) => item.product)) {
           // keep cancelled
       } else if (order.isMeasurementHome) {
           order.status = 'measurement-requested';
       } else if (order.items.some(item => item.fabricSource === 'customer')) {
           order.status = 'accepted';
       } else {
           order.status = 'in-progress';
       }
       if (!order.acceptedAt) order.acceptedAt = new Date();
       order.trackingHistory.push({
         status: order.status,
         timestamp: new Date(),
         message: `Full payment of ₹${order.totalAmount} successful. Order confirmed.`,
       });
       await sendNotification({
           recipient: order.tailor,
           type: "ORDER_CREATED",
           title: "Full Payment Received - Start Order!",
           message: `Customer has paid in full for ${order.orderId}. You can start processing.`,
           data: { orderId: order._id, targetUrl: "/partner/orders" }
       });

       // Emit socket
       const { getIO } = require("../../../config/socket.js");
       const io = getIO();
       if (io) {
           io.to(`user_${order.tailor}`).emit('order_status_updated', {
               orderId: order.orderId,
               status: order.status
           });
       }

       // --- Credit Tailor Wallet for Full Payment (merchandise only; settle rest on delivery) ---
       try {
           const tailorProfile = await Tailor.findOne({ user: order.tailor });
           if (tailorProfile) {
               const { computeTailorPayout, computeDeliveryBudget, computePlatformNet, commissionNote } = require("../../../utils/earningsEngine.js");
               const tailorShare = computeTailorPayout(order);
               const deliveryBudget = computeDeliveryBudget(order);
               order.tailorEarning = tailorShare;
               order.deliveryPartnerEarning = deliveryBudget;
               order.netPlatformEarning = computePlatformNet(order);

               if (tailorShare > 0) {
                 await WalletTransaction.create([{
                   user: tailorProfile.user,
                   amount: tailorShare,
                   type: 'credit',
                   category: 'advance_payment',
                   order: order._id,
                   description: `Full payment (tailor share) for order ${order.orderId}${commissionNote(order)}`
                 }], { session });
                 await Tailor.updateOne({ user: order.tailor }, { $inc: { walletBalance: tailorShare } }, { session });
               }
           }
       } catch (walletErr) {
           console.error("Wallet credit error (Full Payment):", walletErr);
           throw walletErr;
       }

       await recordPaymentLedger(order, {
         paymentType: "full",
         totalPaid: order.totalAmount,
         razorpay_payment_id,
         razorpay_order_id,
         session,
       });
    } else {
       // Legacy fallback or fully upfront payment
       order.paymentStatus = "paid";
       order.paymentId = razorpay_payment_id;
       order.razorpayOrderId = razorpay_order_id;
       order.paidAt = new Date();
       // A service order cancelled meanwhile stays cancelled and is refunded after the commit.
       // Ready-made orders cancelled only for late payment are revived by the payment.
       if (order.status === "cancelled" && !order.items.some((item) => item.product)) {
           // keep cancelled
       } else if (order.isMeasurementHome) {
           order.status = 'measurement-requested';
       } else if (order.items.some(item => item.fabricSource === 'customer')) {
           order.status = 'accepted';
       } else {
           order.status = 'in-progress';
       }
       if (!order.acceptedAt) order.acceptedAt = new Date();
       
       // Keep checkout-locked platformFee; snapshot nets only
       const { computeTailorPayout, computeDeliveryBudget, computePlatformNet } = require("../../../utils/earningsEngine.js");
       const tailorEarning = computeTailorPayout(order);
       const deliveryBudget = computeDeliveryBudget(order);
       order.tailorEarning = Math.max(tailorEarning, 0);
       order.deliveryPartnerEarning = deliveryBudget;
       order.netPlatformEarning = computePlatformNet(order);

       await recordPaymentLedger(order, {
         paymentType: "full",
         totalPaid: order.totalAmount,
         razorpay_payment_id,
         razorpay_order_id,
         session,
       });
    }

    // --- Helper for creating & auto-assigning MeasurementRequest ---
    const ensureMeasurementRequest = async (orderDoc, session = null) => {
        if (!orderDoc || !orderDoc.isMeasurementHome) return null;
        const MeasurementRequest = require("../../../models/MeasurementRequest.js");
        const { autoAssignMeasurementExecutive } = require("../../../utils/measurementAssignment.js");

        let existing = session 
            ? await MeasurementRequest.findOne({ order: orderDoc._id }).session(session)
            : await MeasurementRequest.findOne({ order: orderDoc._id });

        if (!existing) {
            console.log(`📐 [ensureMeasurementRequest] Creating MeasurementRequest for Order #${orderDoc.orderId}`);
            const createObj = {
                requestId: `MR${Date.now()}`,
                order: orderDoc._id,
                customer: orderDoc.customer,
                tailor: orderDoc.tailor,
                status: "pending",
                scheduledDate: orderDoc.scheduledDate || null,
                scheduledTimeSlot: orderDoc.scheduledTimeSlot || null,
                scheduledTime: orderDoc.scheduledTime || null,
                customerAddress: orderDoc.deliveryAddress ? {
                    street: orderDoc.deliveryAddress.street,
                    city: orderDoc.deliveryAddress.city,
                    state: orderDoc.deliveryAddress.state,
                    zipCode: orderDoc.deliveryAddress.zipCode
                } : undefined,
                customerLocation: orderDoc.deliveryAddress?.location?.coordinates?.length === 2 ? orderDoc.deliveryAddress.location : undefined
            };

            let mRequest;
            if (session) {
                const created = await MeasurementRequest.create([createObj], { session });
                mRequest = created[0];
            } else {
                mRequest = await MeasurementRequest.create(createObj);
            }

            orderDoc.measurementRequest = mRequest._id;
            if (session) {
                await orderDoc.save({ session });
            } else {
                await orderDoc.save();
            }
            existing = mRequest;
        } else {
            // Update scheduling info if order has it and existing was missing it
            let needsSave = false;
            if (!existing.scheduledDate && orderDoc.scheduledDate) {
                existing.scheduledDate = orderDoc.scheduledDate;
                needsSave = true;
            }
            if (!existing.scheduledTimeSlot && orderDoc.scheduledTimeSlot) {
                existing.scheduledTimeSlot = orderDoc.scheduledTimeSlot;
                needsSave = true;
            }
            if (!existing.scheduledTime && orderDoc.scheduledTime) {
                existing.scheduledTime = orderDoc.scheduledTime;
                needsSave = true;
            }
            if (needsSave) {
                if (session) await existing.save({ session });
                else await existing.save();
            }
        }

        // NOTE: executive auto-assignment runs AFTER the transaction commits (see verifyPayment /
        // webhook). Running it here would save the order outside the session while the
        // transaction still holds it (write conflict + leaking uncommitted payment state).
        return existing;
    };

    // --- Ready-made: deduct stock once the order is paid in full ---
    if (order.paymentStatus === "paid" && (order.items || []).some((item) => item.product)) {
        const oversold = await deductStockForOrder(order, session);
        if (oversold.length) order.$locals.oversold = oversold;
    }

    // --- Create Measurement Request if applicable ---
    if (order.isMeasurementHome && (paymentType === 'advance' || paymentType === 'full' || !['advance', 'remaining', 'full'].includes(paymentType))) {
        try {
            await ensureMeasurementRequest(order, session);
        } catch (mErr) {
            console.error(`[verifyPayment] ERROR creating MeasurementRequest:`, mErr);
            throw mErr;
        }
    }

    await order.save({ session });

    // --- Referral / first-payment loyalty (advance or full only) ---
    const { processReferralRewardsOnFirstPayment } = require("../../../utils/referralRewards.js");
    if (paymentType === "advance" || paymentType === "full") {
      await processReferralRewardsOnFirstPayment(order, session, paymentType);
    }

    return order;
}

/**
 * Side effects that must only happen once the payment transaction has COMMITTED
 * (notifications, sockets, measurement executive auto-assignment, cache busting).
 */
async function afterPaymentCommitted(order, paymentType) {
    const isFinalPayment = paymentType === "remaining";

    // Payment that arrived just after the order was cancelled
    if (order.status === "cancelled") {
      await require("../../../utils/orderRefund.js").handleCancelledOrder(order._id);
      return;
    }

    // Balance paid online after the order was already delivered: settle the tailor now
    if (order.paymentStatus === "paid" && ["delivered", "product-delivered", "order-completed"].includes(order.status)) {
      try {
        await require("../../../utils/earningsEngine.js").distributeEarnings(order._id);
      } catch (settleErr) {
        console.error("Failed to settle tailor earnings after final payment:", settleErr);
      }
    }

    const productIds = (order.items || []).filter((item) => item.product).map((item) => item.product?._id || item.product);

    if (productIds.length && !isFinalPayment) {
      try {
        const Cart = require("../../../models/Cart.js");
        await Cart.updateOne({ user: order.customer }, { $pull: { items: { product: { $in: productIds } } } });
      } catch (cartErr) {
        console.error("Could not clear purchased items from cart:", cartErr.message);
      }
      const oversold = order.$locals?.oversold;
      if (oversold?.length) {
        await sendNotification({
          recipient: "admins",
          type: "STOCK_ALERT",
          title: "Oversold Stock",
          message: `Order #${order.orderId} was paid but stock ran out for: ${oversold.join(", ")}. Contact the shop.`,
          data: { orderId: order._id, targetUrl: "/admin/orders" },
        }).catch(() => {});
      }
    }

    try {
      await sendNotification({
          recipient: order.customer,
          type: "PAYMENT_SUCCESS",
          title: isFinalPayment ? "Payment Received" : "Order Confirmed!",
          message: isFinalPayment
            ? `Your remaining payment for order ${order.orderId} was successful.`
            : `Your payment for order ${order.orderId} was successful. Our tailor will start working on it soon.`,
          data: { orderId: order._id, targetUrl: "/profile/orders" }
      });

      // Orders booked by admin on the customer's behalf: let the customer know too
      if (order.createdByAdmin && !isFinalPayment) {
        await sendNotification({
          recipient: order.customer,
          type: "ORDER_CREATED",
          title: "New Order Created by Sewzella",
          message: `An order #${order.orderId} of ₹${order.totalAmount} has been booked for you.`,
          data: { orderId: order._id, targetUrl: `/orders/${order._id}` }
        });
      }

      await sendNotification({
          recipient: "admins",
          type: "NEW_ORDER",
          title: isFinalPayment ? "Final Payment Received 💰" : "New Paid Order Received! 🛍️",
          message: `Payment verified for Order #${order.orderId} (₹${order.totalAmount}).`,
          data: { orderId: order._id, targetUrl: "/admin/orders" }
      });
    } catch (notifyErr) {
      console.error("Payment notification failed:", notifyErr.message);
    }

    // --- Socket emission for tailor + customer (real-time UI sync) ---
    try {
        const io = getIO();
        if (io) {
            const payload = {
                orderId: order.orderId,
                _id: order._id,
                totalAmount: order.totalAmount,
                status: order.status,
                paymentStatus: order.paymentStatus,
                advancePaymentStatus: order.advancePaymentStatus,
                remainingPaymentStatus: order.remainingPaymentStatus,
            };
            if (!isFinalPayment) io.to(`user_${order.tailor}`).emit('receive_new_order', payload);
            io.to(`user_${order.tailor}`).emit('order_status_updated', payload);
            io.to(`user_${order.customer}`).emit('order_status_updated', payload);
            io.to(`order_${order._id}`).emit('order_status_updated', payload);
        }
    } catch (err) {
        console.error("Socket emission failed after payment:", err.message);
    }

    // Measurement executive is dispatched only once the advance/full payment is committed.
    // Delivery partner assignment waits for the customer's delivery preference (separate endpoint).
    if (order.isMeasurementHome && !isFinalPayment) {
        try {
            const { autoAssignMeasurementExecutive } = require("../../../utils/measurementAssignment.js");
            await autoAssignMeasurementExecutive(order);
        } catch (assignErr) {
            console.error("Failed to auto-assign measurement executive:", assignErr);
        }
    }

    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");
    await invalidateCache("cache:admin:finance-dashboard");
    await invalidateCache("cache:admin:finance-stats");
}

/**
 * @desc    Verify Razorpay payment signature and apply it to the order
 * @route   POST /api/v1/orders/razorpay/verify
 * @access  Private (Customer)
 */
/** Verify one Razorpay payment covering every order of a store checkout group */
async function verifyGroupPayment(req, res, next) {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, checkoutGroup } = req.body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return next(new ErrorResponse("Missing payment verification details", 400));
  }
  const expectedSign = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  const sigOk = expectedSign.length === String(razorpay_signature).length &&
    crypto.timingSafeEqual(Buffer.from(expectedSign), Buffer.from(String(razorpay_signature)));
  if (!sigOk) return next(new ErrorResponse("Invalid payment signature!", 400));

  let paidRupees = null;
  try {
    const rzpOrder = await razorpay.orders.fetch(razorpay_order_id);
    if (rzpOrder?.notes?.checkoutGroup && String(rzpOrder.notes.checkoutGroup) !== String(checkoutGroup)) {
      return next(new ErrorResponse("Payment does not belong to this checkout", 400));
    }
    paidRupees = Number(rzpOrder?.amount || 0) / 100;
  } catch (fetchErr) {
    console.warn("[verifyGroupPayment] Could not fetch Razorpay order:", fetchErr?.error?.description || fetchErr.message);
  }

  try {
    const { all } = await require("./storeCheckout.controller.js").applyGroupPayment({
      checkoutGroup,
      customerId: req.user.id,
      razorpay_order_id,
      razorpay_payment_id,
      paidRupees,
      applyVerifiedPayment,
      afterPaymentCommitted,
    });
    if (!all.length) return next(new ErrorResponse("Checkout not found", 404));
    return res.status(200).json({ success: true, message: "Payment verified successfully", data: all[0], orders: all });
  } catch (err) {
    if (err instanceof ErrorResponse) return next(err);
    if (err instanceof WalletShortError) {
      const first = await Order.findOne({ checkoutGroup: String(checkoutGroup), customer: req.user.id });
      if (paidRupees != null) {
        await creditShortPaymentToWallet(first, { rupees: paidRupees, razorpay_payment_id });
      } else {
        await sendNotification({
          recipient: "admins",
          type: "WALLET_PAYMENT_MISMATCH",
          title: "Checkout payment needs attention",
          message: `Payment ${razorpay_payment_id} for checkout ${checkoutGroup} could not be applied (wallet balance changed). Credit the paid amount to the customer's wallet.`,
          data: { targetUrl: "/admin/orders" },
        }).catch(() => {});
      }
      return next(new ErrorResponse("Your wallet balance changed during payment. The amount you paid was added to your wallet — please pay again.", 409));
    }
    console.error("Group payment transaction aborted:", err);
    return next(new ErrorResponse("Payment processing failed. If money was deducted it will be reconciled automatically.", 500));
  }
}

exports.verifyPayment = asyncHandler(async (req, res, next) => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    orderObjectId, // MongoDB Order _id
  } = req.body;
  const paymentType = req.body.paymentType || "full"; // 'advance' | 'remaining' | 'full'

  if (req.body.checkoutGroup && !orderObjectId) {
    return verifyGroupPayment(req, res, next);
  }

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !orderObjectId) {
    return next(new ErrorResponse("Missing payment verification details", 400));
  }
  if (!mongoose.Types.ObjectId.isValid(orderObjectId)) {
    return next(new ErrorResponse("Invalid order id", 400));
  }

  const expectedSign = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  if (razorpay_signature !== expectedSign) {
    return next(new ErrorResponse("Invalid payment signature!", 400));
  }

  const existing = await Order.findById(orderObjectId);
  if (!existing) return next(new ErrorResponse("Order not found during verification", 404));
  if (!canPayForOrder(existing, req.user)) {
    return next(new ErrorResponse("Not authorized to verify payment for this order", 403));
  }

  // Idempotent: webhook (or a double tap) may already have applied this payment
  if (isPaymentAlreadyApplied(existing, paymentType)) {
    return res.status(200).json({ success: true, message: "Payment already verified", data: existing });
  }

  // One payment can settle one stage only
  if ([existing.advancePaymentId, existing.remainingPaymentId, existing.paymentId].includes(razorpay_payment_id)) {
    return next(new ErrorResponse("This payment has already been used for this order", 400));
  }

  // Make sure the Razorpay order really is for THIS order and covers the amount due
  try {
    const rzpOrder = await razorpay.orders.fetch(razorpay_order_id);
    const notedOrder = rzpOrder?.notes?.orderObjectId;
    if (String(notedOrder || "") !== String(existing._id)) {
      return next(new ErrorResponse("Payment does not belong to this order", 400));
    }
    if (rzpOrder.notes.paymentType && rzpOrder.notes.paymentType !== paymentType) {
      return next(new ErrorResponse("This payment was made for a different part of the order", 400));
    }
    const paidRupees = Number(rzpOrder?.amount || 0) / 100;
    const dueRupees = expectedAmountForPayment(existing, paymentType);
    if (paidRupees + walletShareFor(existing, razorpay_order_id, paymentType) + 1 < dueRupees) {
      console.error(`[verifyPayment] Amount mismatch for ${existing.orderId}: paid ₹${paidRupees}, due ₹${dueRupees} (${paymentType})`);
      return next(new ErrorResponse(`Paid amount ₹${paidRupees} is less than the amount due ₹${dueRupees}`, 400));
    }
  } catch (fetchErr) {
    // Signature is already verified; don't block the customer on a transient Razorpay API error
    console.warn("[verifyPayment] Could not fetch Razorpay order for amount check:", fetchErr?.error?.description || fetchErr.message);
  }

  const session = await mongoose.startSession();
  let order;
  try {
    session.startTransaction();
    order = await Order.findById(orderObjectId).session(session);
    if (isPaymentAlreadyApplied(order, paymentType)) {
      await session.abortTransaction();
      return res.status(200).json({ success: true, message: "Payment already verified", data: order });
    }
    const share = walletShareFor(order, razorpay_order_id, paymentType);
    if (share > 0) {
      await debitWalletForOrder(order, { amount: share, paymentType, paymentRef: `WALLET-${razorpay_payment_id}`, session });
    }
    await applyVerifiedPayment(order, { paymentType, razorpay_payment_id, razorpay_order_id, session });
    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error instanceof WalletShortError) {
      const share = walletShareFor(existing, razorpay_order_id, paymentType);
      await creditShortPaymentToWallet(existing, { rupees: expectedAmountForPayment(existing, paymentType) - share, razorpay_payment_id });
      return next(new ErrorResponse("Your wallet balance changed during payment. The amount you paid was added to your wallet — please pay again.", 409));
    }
    console.error("Payment verification transaction aborted:", error);
    return next(new ErrorResponse("Payment processing failed. If money was deducted it will be reconciled automatically.", 500));
  } finally {
    session.endSession();
  }

  await afterPaymentCommitted(order, paymentType);

  res.status(200).json({
    success: true,
    message: "Payment verified successfully",
    data: order
  });
});

/**
 * @desc    Pay a whole store checkout group from the customer's wallet
 * @route   POST /api/v1/orders/pay-group-with-wallet
 * @access  Private (Customer)
 */
exports.payGroupWithWallet = asyncHandler(async (req, res, next) => {
  const { checkoutGroup } = req.body || {};
  if (!checkoutGroup) return next(new ErrorResponse("Checkout not found", 404));
  const all = await require("./storeCheckout.controller.js").payGroupWithWallet({
    checkoutGroup,
    customerId: req.user.id,
    applyVerifiedPayment,
    afterPaymentCommitted,
  });
  res.status(200).json({ success: true, message: "Paid from wallet", data: all[0], orders: all });
});

/**
 * @desc    Pay an order stage fully from the customer's wallet
 * @route   POST /api/v1/orders/:id/pay-with-wallet
 * @access  Private (Customer)
 */
exports.payWithWallet = asyncHandler(async (req, res, next) => {
  const paymentType = req.body?.paymentType || "full";
  if (!["advance", "remaining", "full"].includes(paymentType)) return next(new ErrorResponse("Invalid payment type", 400));
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorResponse("Order not found", 404));

  const existing = await Order.findById(req.params.id);
  if (!existing) return next(new ErrorResponse("Order not found", 404));
  if (String(existing.customer) !== String(req.user.id)) return next(new ErrorResponse("Not authorized to pay for this order", 403));
  if (existing.status === "cancelled") return next(new ErrorResponse("This order has been cancelled", 400));
  if (isPaymentAlreadyApplied(existing, paymentType)) {
    return res.status(200).json({ success: true, message: "Payment already completed", data: existing });
  }
  if (paymentType === "advance" && existing.status === "pending" && !existing.acceptedAt) {
    return next(new ErrorResponse("Please wait for the tailor to accept your order before paying the advance", 400));
  }

  const session = await mongoose.startSession();
  let order;
  try {
    session.startTransaction();
    order = await Order.findById(existing._id).session(session);
    if (isPaymentAlreadyApplied(order, paymentType)) {
      await session.abortTransaction();
      return res.status(200).json({ success: true, message: "Payment already completed", data: order });
    }
    const due = expectedAmountForPayment(order, paymentType);
    if (!(due > 0)) {
      await session.abortTransaction();
      return next(new ErrorResponse("Nothing to pay for this order", 400));
    }
    const ref = `WALLET-${order._id}-${paymentType}`;
    await debitWalletForOrder(order, { amount: due, paymentType, paymentRef: ref, session });
    order.$locals.paidByWallet = true;
    await applyVerifiedPayment(order, { paymentType, razorpay_payment_id: ref, razorpay_order_id: null, session });
    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error instanceof WalletShortError) return next(new ErrorResponse("Insufficient wallet balance", 400));
    console.error("Wallet payment aborted:", error);
    return next(new ErrorResponse("Wallet payment failed. No money was deducted.", 500));
  } finally {
    session.endSession();
  }

  await afterPaymentCommitted(order, paymentType);
  res.status(200).json({ success: true, message: "Paid from wallet", data: order });
});

/**
 * @desc    Razorpay Webhook Listener
 * @route   POST /api/v1/orders/razorpay/webhook
 * @access  Public (protected by signature)
 */
exports.razorpayWebhook = asyncHandler(async (req, res, next) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
  const signature = req.headers["x-razorpay-signature"];

  if (!signature) {
    return res.status(400).send("No signature provided");
  }

  // To verify signature, we need the raw body. 
  // We use req.rawBody attached by express.json() verify function in app.js
  const payload = req.rawBody;
  
  if (!payload) {
     return res.status(400).send("Raw body missing");
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  if (expectedSignature !== signature) {
    console.error("Razorpay webhook signature mismatch");
    return res.status(400).send("Invalid signature");
  }

  const event = req.body.event;
  console.log(`\n================================`);
  console.log(`🔔 RAZORPAY WEBHOOK RECEIVED: ${event}`);
  console.log(`================================\n`);

  if (event === "payment.captured" || event === "order.paid") {
    const payment = req.body.payload?.payment?.entity;
    if (!payment?.order_id) return res.status(200).send("OK");

    const razorpay_order_id = payment.order_id;
    const razorpay_payment_id = payment.id;
    const amount = Number(payment.amount || 0) / 100; // paise → rupees

    // Prefer the notes we attached when creating the Razorpay order; fall back to the
    // Razorpay order notes, then to the stored razorpayOrderId (legacy orders).
    let notes = payment.notes || {};
    if (!notes.orderObjectId) {
      try {
        const rzpOrder = await razorpay.orders.fetch(razorpay_order_id);
        notes = { ...(rzpOrder?.notes || {}), ...notes };
      } catch (fetchErr) {
        console.warn("[webhook] Could not fetch Razorpay order notes:", fetchErr?.error?.description || fetchErr.message);
      }
    }

    // Tailor subscription / customer membership bought from the app
    if (notes.subscriptionPayment) {
      try {
        await require("../../subscriptions/controllers/subscription.controller.js").applySubscriptionPayment({
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
        });
      } catch (err) {
        console.error("[webhook] Failed to apply membership payment:", err.message);
        if (!(err instanceof ErrorResponse)) return res.status(500).send("Retry");
      }
      return res.status(200).send("OK");
    }

    // "Call Tailor at Home" visit charge (executive home visit)
    if (notes.executiveVisitPayment) {
      try {
        await require("../../executive-visits/controllers/executiveVisit.controller.js").applyVisitPayment({
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
        });
      } catch (err) {
        console.error("[webhook] Failed to apply executive visit payment:", err.message);
        return res.status(500).send("Retry");
      }
      return res.status(200).send("OK");
    }

    // Alteration / custom design quote
    if (notes.quoteKind && notes.quoteId) {
      try {
        await require("../../../utils/quoteRequests.js").applyQuotePayment(notes.quoteKind, notes.quoteId, {
          razorpay_order_id,
          razorpay_payment_id,
        });
      } catch (err) {
        console.error("[webhook] Failed to apply quote payment:", err.message);
        if (!(err instanceof ErrorResponse)) return res.status(500).send("Retry");
      }
      return res.status(200).send("OK");
    }

    // Bulk order deposit / balance
    if (notes.bulkOrderId) {
      try {
        await require("../../../utils/bulkPayments.js").applyBulkPayment(notes.bulkOrderId, {
          amount,
          kind: notes.paymentType === "bulk-balance" ? "balance" : "deposit",
          quoteTotal: notes.quoteTotal,
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
        });
      } catch (err) {
        console.error("[webhook] Failed to apply bulk order payment:", err.message);
        if (!(err instanceof ErrorResponse)) return res.status(500).send("Retry");
      }
      return res.status(200).send("OK");
    }

    // Store checkout paid as one group
    if (notes.checkoutGroup) {
      const anyOrder = await Order.findOne({ checkoutGroup: String(notes.checkoutGroup) }).select("customer").lean();
      if (anyOrder) {
        try {
          await require("./storeCheckout.controller.js").applyGroupPayment({
            checkoutGroup: notes.checkoutGroup,
            customerId: anyOrder.customer,
            razorpay_order_id,
            razorpay_payment_id,
            paidRupees: amount,
            applyVerifiedPayment,
            afterPaymentCommitted,
          });
        } catch (err) {
          if (err instanceof WalletShortError) {
            const first = await Order.findOne({ checkoutGroup: String(notes.checkoutGroup) });
            await creditShortPaymentToWallet(first, { rupees: amount, razorpay_payment_id });
            return res.status(200).send("OK");
          }
          console.error("[webhook] Failed to apply group payment:", err.message);
          if (!(err instanceof ErrorResponse)) return res.status(500).send("Retry");
        }
      }
      return res.status(200).send("OK");
    }

    let order = null;
    if (notes.orderObjectId && mongoose.Types.ObjectId.isValid(notes.orderObjectId)) {
      order = await Order.findById(notes.orderObjectId);
    }
    if (!order) {
      order = await Order.findOne({ razorpayOrderId: razorpay_order_id });
    }
    if (!order) {
      // Not a platform order (handled above or not ours)
      return res.status(200).send("OK");
    }

    // Work out which stage this payment is for
    let paymentType = notes.paymentType;
    if (!paymentType) {
      if (order.advancePaymentStatus !== "paid" && order.advancePaymentAmount && Math.abs(order.advancePaymentAmount - amount) < 1) {
        paymentType = "advance";
      } else if (order.remainingPaymentStatus !== "paid" && order.remainingPaymentAmount && Math.abs(order.remainingPaymentAmount - amount) < 1) {
        paymentType = "remaining";
      } else if (order.paymentStatus !== "paid" && Math.abs((order.totalAmount || 0) - amount) < 1) {
        paymentType = "full";
      }
    }

    // Money for a stage that is already paid, or for a refunded order: give it back to the wallet
    const knownPayment = [order.advancePaymentId, order.remainingPaymentId, order.paymentId].includes(razorpay_payment_id);
    if (paymentType && !knownPayment && isPaymentAlreadyApplied(order, paymentType)) {
      try {
        await creditShortPaymentToWallet(order, { rupees: amount, razorpay_payment_id, extra: true });
      } catch (err) {
        console.error("[webhook] Failed to return an extra payment:", err);
        return res.status(500).send("Retry");
      }
      return res.status(200).send("OK");
    }

    if (!paymentType || isPaymentAlreadyApplied(order, paymentType)) {
      // Already handled by the client verify call (or unknown) — nothing to do
      return res.status(200).send("OK");
    }

    const webhookShare = walletShareFor(order, razorpay_order_id, paymentType);
    if (amount + webhookShare + 1 < expectedAmountForPayment(order, paymentType)) {
      console.error(`[webhook] Underpayment for ${order.orderId}: ₹${amount} for ${paymentType}`);
      return res.status(200).send("OK");
    }

    const session = await mongoose.startSession();
    let applied = false;
    try {
      session.startTransaction();
      const fresh = await Order.findById(order._id).session(session);
      if (!isPaymentAlreadyApplied(fresh, paymentType)) {
        const share = walletShareFor(fresh, razorpay_order_id, paymentType);
        if (share > 0) {
          await debitWalletForOrder(fresh, { amount: share, paymentType, paymentRef: `WALLET-${razorpay_payment_id}`, session });
        }
        await applyVerifiedPayment(fresh, { paymentType, razorpay_payment_id, razorpay_order_id, session });
        fresh.trackingHistory.push({
          status: fresh.status,
          message: `${paymentType} payment of ₹${amount} captured via Razorpay webhook.`,
          timestamp: new Date(),
        });
        await fresh.save({ session });
        order = fresh;
        applied = true;
      }
      await session.commitTransaction();
    } catch (err) {
      if (session.inTransaction()) await session.abortTransaction();
      if (err instanceof WalletShortError) {
        await creditShortPaymentToWallet(order, { rupees: amount, razorpay_payment_id });
        return res.status(200).send("OK");
      }
      console.error("[webhook] Failed to apply payment:", err);
      // Non-2xx so Razorpay retries later
      return res.status(500).send("Retry");
    } finally {
      session.endSession();
    }

    if (applied) await afterPaymentCommitted(order, paymentType);
  }

  res.status(200).send("OK");
});

/**
 * @desc    Create a new order
 * @route   POST /api/v1/orders
 * @access  Private (Customer)
 */
/** Store cart lines grouped by the product's shop, each line carrying that shop's location */
async function groupCartItemsByShop(items) {
  const Product = require("../../../models/Product.js");
  const idOf = (item) => {
    const raw = item?.product?._id || item?.product || item?.productId || item?._id || item?.id;
    return raw && mongoose.Types.ObjectId.isValid(String(raw)) ? String(raw) : null;
  };
  const ids = [...new Set((items || []).map(idOf).filter(Boolean))];
  if (!ids.length) return null;
  const products = await Product.find({ _id: { $in: ids } }).select("tailor").populate("tailor", "location").lean();
  const shopOf = new Map(products.map((p) => [String(p._id), p.tailor]));
  const groups = new Map();
  for (const item of items || []) {
    const shop = shopOf.get(idOf(item));
    const key = String(shop?._id || "unknown");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(shop ? { ...item, tailor: shop } : item);
  }
  return [...groups.values()];
}

exports.createOrder = asyncHandler(async (req, res, next) => {
  let { 
    tailorId, 
    items, 
    totalAmount, 
    deliveryAddress, 
    promoCode, 
    customerId, 
    deliveryFee, 
    isBridalConsultation, 
    isMeasurementHome, 
    bridalNotes, 
    bridalDate, 
    bridalTime,
    scheduledDate,
    scheduledTimeSlot,
    scheduledTime,
    specialInstructions
  } = req.body;
  const cleanInstructions = typeof specialInstructions === 'string'
    ? specialInstructions.trim().slice(0, 300)
    : '';

  // Single Service-Type Validation for Order Creation
  if (items && items.length > 0) {
    const hasProducts = items.some(item => item.product);
    const hasServices = items.some(item => item.service);

    if (hasProducts && hasServices) {
      return next(new ErrorResponse("An order cannot contain both products and services.", 400));
    }

    if (hasServices) {
      const Service = require("../../../models/Service.js");
      const serviceIds = items.filter(item => item.service).map(item => item.service);
      const services = await Service.find({ _id: { $in: serviceIds } }).populate('category');
      
      let hasAlteration = false;
      let hasStitching = false;

      for (const svc of services) {
        const isAlt = svc.category?.name?.toLowerCase().includes('alteration') || svc.tags?.some(t => t.toLowerCase().includes('alteration'));
        if (isAlt) hasAlteration = true;
        else hasStitching = true;
      }

      if (hasAlteration && hasStitching) {
        return next(new ErrorResponse("An order cannot contain both alteration and stitching services.", 400));
      }
    }
  }


  // Failsafe: Geocode delivery address if it's missing coordinates (e.g. old saved address)
  deliveryAddress = await autoGeocode(deliveryAddress);

  // Determine correct customer ID
  const isAdminUser = ['admin', 'super_admin'].includes(req.user.role);
  const finalCustomerId = (isAdminUser && customerId) ? customerId : req.user.id;

  // Resolve assigned tailor.
  // Preference order:
  // 1) Explicit customer-selected tailorId (User ID or Tailor profile ID)
  // 2) Fallback to the service/product owner's Tailor profile
  // Never override a deliberate tailor selection with the catalog service owner —
  // TailorSelection lets customers pick any available expert for a service.
  const Service = require("../../../models/Service.js");
  const Product = require("../../../models/Product.js");
  
  const extractIdString = (val) => {
    if (!val) return null;
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && (val._id || val.id)) return String(val._id || val.id);
    return String(val);
  };

  const validServiceIds = (items || [])
    .map((item) => extractIdString(item.service))
    .filter((id) => id && mongoose.Types.ObjectId.isValid(id));
  const validProductIds = (items || [])
    .map((item) => extractIdString(item.product))
    .filter((id) => id && mongoose.Types.ObjectId.isValid(id));

  const [ownedServices, ownedProducts] = await Promise.all([
    validServiceIds.length
      ? Service.find({ _id: { $in: validServiceIds } }).select("tailor isActive status basePrice").lean()
      : [],
    validProductIds.length
      ? Product.find({ _id: { $in: validProductIds } }).select("tailor isActive").lean()
      : [],
  ]);

  const ownerProfileIds = [
    ...ownedServices.map((service) => String(service.tailor)),
    ...ownedProducts.map((product) => String(product.tailor)),
  ].filter(Boolean);
  const uniqueOwnerProfileIds = [...new Set(ownerProfileIds)];

  const extractUserIdFromProfile = (profile) => {
    if (!profile) return null;
    if (profile.user) {
      if (typeof profile.user === 'object' && (profile.user._id || profile.user.id)) {
        return String(profile.user._id || profile.user.id);
      }
      if (mongoose.Types.ObjectId.isValid(String(profile.user))) {
        return String(profile.user);
      }
    }
    return null;
  };

  let targetTailorProfile = null;
  let targetTailorUserId = null;

  const rawTailorId = extractIdString(tailorId);

  if (rawTailorId && mongoose.Types.ObjectId.isValid(rawTailorId)) {
    // 1) Check Tailor profile by ID
    targetTailorProfile = await Tailor.findById(rawTailorId).populate("user");
    // 2) Check Tailor profile by User ID
    if (!targetTailorProfile) {
      targetTailorProfile = await Tailor.findOne({ user: rawTailorId }).populate("user");
    }
    // 3) Direct User document check
    if (!targetTailorProfile) {
      const directUser = await User.findOne({ _id: rawTailorId, role: "tailor" });
      if (directUser) targetTailorUserId = String(directUser._id);
    }
  }

  if (!targetTailorUserId && targetTailorProfile) {
    targetTailorUserId = extractUserIdFromProfile(targetTailorProfile);
  }

  // Fallback to service/product owner tailor if client tailorId was missing or unresolved
  if (!targetTailorUserId && uniqueOwnerProfileIds.length >= 1) {
    const ownerId = uniqueOwnerProfileIds[0];
    targetTailorProfile = await Tailor.findById(ownerId).populate("user");
    if (!targetTailorProfile) {
      targetTailorProfile = await Tailor.findOne({ user: ownerId }).populate("user");
    }
    if (targetTailorProfile) {
      targetTailorUserId = extractUserIdFromProfile(targetTailorProfile);
    } else {
      const ownerUser = await User.findOne({ _id: ownerId, role: "tailor" });
      if (ownerUser) targetTailorUserId = String(ownerUser._id);
    }
  }

  // System Fallback: ONLY if no tailor was specified and no service owner exists
  if (!targetTailorUserId) {
    targetTailorProfile = await Tailor.findOne({ registrationStatus: "verified" }).populate("user");
    if (!targetTailorProfile) {
      targetTailorProfile = await Tailor.findOne({ isAvailable: true }).populate("user");
    }
    if (!targetTailorProfile) {
      targetTailorProfile = await Tailor.findOne().populate("user");
    }
    targetTailorUserId = extractUserIdFromProfile(targetTailorProfile);
  }

  if (!targetTailorUserId || !mongoose.Types.ObjectId.isValid(targetTailorUserId)) {
    const fallbackTailorUser = await User.findOne({ role: "tailor" });
    if (fallbackTailorUser) {
      targetTailorUserId = String(fallbackTailorUser._id);
    }
  }

  if (!targetTailorUserId || !mongoose.Types.ObjectId.isValid(targetTailorUserId)) {
    return next(new ErrorResponse("Tailor account not found or invalid", 404));
  }

  // Bridal Consultation Distance & Fee Calculation
  if (isBridalConsultation) {
      if (!deliveryAddress) {
          const customerProfile = await Customer.findOne({ user: finalCustomerId });
          if (customerProfile && customerProfile.addresses && customerProfile.addresses.length > 0) {
              deliveryAddress = customerProfile.addresses.find(a => a.isDefault) || customerProfile.addresses[0];
          }
      }
      
      if (deliveryAddress && deliveryAddress.location && deliveryAddress.location.coordinates && deliveryAddress.location.coordinates.length >= 2) {
          const tailorProfileDoc = await Tailor.findOne({ user: targetTailorUserId });
          if (tailorProfileDoc && tailorProfileDoc.location && tailorProfileDoc.location.coordinates && tailorProfileDoc.location.coordinates.length >= 2) {
              const customerCoords = deliveryAddress.location.coordinates;
              const tailorCoords = tailorProfileDoc.location.coordinates;
              
              const { getDistanceFromLatLonInKm } = require("../../../utils/haversine.js");
              // Mongoose points are [lng, lat]
              const distance = getDistanceFromLatLonInKm(
                  customerCoords[1], customerCoords[0],
                  tailorCoords[1], tailorCoords[0]
              );
              
              const settings = await Settings.getSettings();
              const baseFee = settings?.deliveryRates?.baseFee || 20;
              const perKmRate = settings?.deliveryRates?.perKmRate || 10;
              
              const consultationFee = baseFee + (Math.ceil(distance) * perKmRate);
              if (!totalAmount || Number(totalAmount) === 0) {
                  totalAmount = consultationFee;
              }
              if (items && items.length > 0 && (!items[0].price || Number(items[0].price) === 0)) {
                  items[0].price = consultationFee;
              }
          }
      }
  }

  // 2. Optimization: Map items to ensure structure matches updated schema
  const StyleAddon = require("../../../models/StyleAddon.js");
  const { cleanQuantity, customizationUnitPrice } = require("../../../utils/checkoutPricing.js");
  const formattedItems = [];
  const servicePriceById = new Map(ownedServices.map((s) => [String(s._id), s.basePrice]));
  for (const item of items) {
    const rawService = item.service || item.serviceDetails?.id || item.serviceDetails?._id;
    const rawProduct = item.product || item.productDetails?.id || item.productDetails?._id;
    const rawFabric = item.selectedFabric?._id || item.selectedFabric?.id || item.selectedFabric;
    const validFabric = (rawFabric && mongoose.Types.ObjectId.isValid(rawFabric)) ? rawFabric : null;

    const validService = (rawService && mongoose.Types.ObjectId.isValid(rawService)) ? rawService : null;
    const validProduct = (rawProduct && mongoose.Types.ObjectId.isValid(rawProduct)) ? rawProduct : null;
    let rawMeasurements = item.measurements || {};
    if (rawMeasurements instanceof Map) {
      rawMeasurements = Object.fromEntries(rawMeasurements);
    } else if (typeof rawMeasurements !== 'object' || rawMeasurements === null) {
      rawMeasurements = {};
    }

    // Normalize slip photo fields so tailor UI always finds slipImage
    const slipSrc =
      rawMeasurements.slipImage ||
      rawMeasurements.image ||
      rawMeasurements.url ||
      rawMeasurements.slipUrl ||
      "";
    if (slipSrc) {
      rawMeasurements = {
        ...rawMeasurements,
        slipImage: slipSrc,
        type: rawMeasurements.type || "slip",
      };
      delete rawMeasurements.image;
      delete rawMeasurements.url;
      delete rawMeasurements.slipUrl;
      delete rawMeasurements.file;
    }
    // Drop non-display wrapper flags from nested self-measure payloads
    if (rawMeasurements.data && typeof rawMeasurements.data === "object") {
      rawMeasurements = {
        ...rawMeasurements.data,
        type: rawMeasurements.type || "self",
        notes: rawMeasurements.notes || rawMeasurements.data.notes || "",
        ...(rawMeasurements.slipImage ? { slipImage: rawMeasurements.slipImage } : {}),
        ...(rawMeasurements.sampleGarment ? { sampleGarment: true } : {}),
      };
    }

    // Persist style addons with prices & full metadata so tailor can view photos/descriptions
    const rawAddons = item.addons || item.styleAddons || item.configuration?.addons || [];
    const styleAddons = [];
    if (Array.isArray(rawAddons)) {
      for (const a of rawAddons) {
        const addonId = typeof a === "string" ? a : a?._id || a?.id || a?.addon;
        let price = typeof a === "object" && a !== null ? Number(a.price) || 0 : 0;
        let name = typeof a === "object" && a !== null ? a.name || a.title || "" : "";
        let image = typeof a === "object" && a !== null ? a.image || a.refImage || "" : "";
        let description = typeof a === "object" && a !== null ? a.description || "" : "";
        let category = typeof a === "object" && a !== null ? a.category || "" : "";

        if (addonId && mongoose.Types.ObjectId.isValid(addonId)) {
          try {
            const doc = await StyleAddon.findById(addonId).lean();
            if (doc) {
              // Catalog price is authoritative (same as checkout pricing) — never trust client addon price
              if (Number(doc.price) > 0) price = Number(doc.price);
              name = name || doc.name || "";
              image = image || doc.image || doc.referenceImages?.front || "";
              description = description || doc.description || "";
              category = category || doc.category || "";
            }
          } catch (err) {
            console.error("Error fetching StyleAddon doc:", err.message);
          }
        }
        if (addonId || name || price > 0 || image) {
          styleAddons.push({
            _id: addonId && mongoose.Types.ObjectId.isValid(addonId) ? addonId : undefined,
            name,
            price,
            image,
            description,
            category,
          });
        }
      }
    }

    // Enrich and normalize customizations
    const rawCustomizations = item.customizations || item.configuration?.customizations || {};
    const normalizedCustomizations = {};
    if (rawCustomizations && typeof rawCustomizations === "object") {
      for (const [slotKey, val] of Object.entries(rawCustomizations)) {
        if (!val) continue;
        if (typeof val === "string") {
          normalizedCustomizations[slotKey] = {
            name: val,
            price: 0,
            refImage: "",
            description: "",
            notes: "",
            enabled: true,
            isCustom: true,
          };
        } else if (typeof val === "object") {
          let cName = val.name || val.title || "";
          // Exactly what the customer is charged for it, because the tailor is paid from this price
          const cPrice = await customizationUnitPrice(val);
          let cImage = val.refImage || val.image || "";
          let cDesc = val.description || "";
          let cNotes = val.notes || "";
          let cAddonId = val.addonId || val._id || val.id;

          if (cAddonId && mongoose.Types.ObjectId.isValid(cAddonId) && (!cImage || !cName)) {
            try {
              const doc = await StyleAddon.findById(cAddonId).lean();
              if (doc) {
                cName = cName || doc.name || "";
                cImage = cImage || doc.image || doc.referenceImages?.front || "";
                cDesc = cDesc || doc.description || "";
              }
            } catch (err) {
              console.error("Error fetching customization StyleAddon doc:", err.message);
            }
          }

          normalizedCustomizations[slotKey] = {
            name: cName,
            price: cPrice,
            refImage: cImage,
            description: cDesc,
            notes: cNotes,
            addonId: cAddonId && mongoose.Types.ObjectId.isValid(cAddonId) ? cAddonId : undefined,
            enabled: val.enabled !== false,
            isCustom: !!val.isCustom,
          };
        }
      }
    }

    formattedItems.push({
      product: validProduct,
      service: validService,
      fabricSource: item.fabricSource || item.configuration?.fabricSource || (validProduct ? 'platform' : 'customer'),
      deliveryType: item.deliveryType || item.configuration?.deliveryType || 'standard',
      selectedFabric: validFabric,
      quantity: cleanQuantity(item.quantity),
      // Same base the customer was charged (checkoutPricing uses Service.basePrice first)
      price: Number(servicePriceById.get(String(validService))) || Number(item.pricing?.base) || Number(item.price) || 0,
      measurements: rawMeasurements,
      selectedStyle: item.selectedStyle || null,
      styleAddons,
      customizations: normalizedCustomizations,
      ...(validProduct ? {
        selectedSize: cleanVariantValue(item.selectedSize || item.size || item.config?.size) || undefined,
        selectedColor: cleanVariantValue(item.selectedColor || item.color || item.config?.color) || undefined,
      } : {}),
    });
  }

  // Ready-made: one order per shop (store checkout splits the cart) and enough stock
  if (formattedItems.some((it) => it.product)) {
    if (uniqueOwnerProfileIds.length > 1) {
      return next(new ErrorResponse("Products from different shops must be ordered through the store checkout", 400));
    }
    const stockProblem = await checkStock(formattedItems);
    if (stockProblem) return next(new ErrorResponse(stockProblem, 400));
  }

  // 3. Generate unique order ID
  const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  // 4. Check if fabric pickup is required
  const fabricPickupRequired = formattedItems.some(item => item.fabricSource === 'customer');
  const isReadyMade = formattedItems.some(item => item.product);
  // Ready-made stays "pending" until paid in full; payment moves it to in-progress (packing)
  const initialStatus = "pending";

  const settings = await Settings.getSettings();

  // 6. Server-side price verification (same formula as checkout Bill Details)
  const {
    computeCheckoutPricing,
    enrichOrderItemsForPricing,
    repriceCartItems,
  } = require("../../../utils/checkoutPricing.js");

  const isCartCheckout = formattedItems.some((item) => item.product);
  let pricingItems = items;
  if (!isCartCheckout) {
    pricingItems = await enrichOrderItemsForPricing(items, { isMeasurementHome: !!isMeasurementHome });
  } else {
    const Tailor = require("../../../models/Tailor.js");
    const tailorProfile = await Tailor.findOne({ user: targetTailorUserId }).lean();
    const repricedItems = await repriceCartItems(items);
    // Keep stored line prices identical to what the customer is charged
    formattedItems.forEach((fi, idx) => {
      if (fi.product && repricedItems[idx]) fi.price = Number(repricedItems[idx].price) || 0;
    });
    pricingItems = repricedItems.map((item) => ({
      ...item,
      tailor: tailorProfile ? { location: tailorProfile.location } : undefined,
    }));
  }

    const Customer = require("../../../models/Customer.js");
    const custRecord = await Customer.findOne({ user: finalCustomerId }).populate("activeCustomerPlan");
    let customerMembership = null;
    if (custRecord?.activeCustomerPlan && custRecord.customerPlanExpiryDate && new Date(custRecord.customerPlanExpiryDate) > new Date()) {
      customerMembership = custRecord.activeCustomerPlan;
    }

    const serverPricing = await computeCheckoutPricing(
      pricingItems,
      deliveryAddress,
      isCartCheckout,
      settings,
      customerMembership
    );

  let discountAmount = 0;
  let finalAmount = Math.round(serverPricing.total);
  let appliedPromoDoc = null;

  if (promoCode) {
    const { calculatePromoDiscount } = require("../../../utils/promoDiscount.js");
    const promo = await PromoCode.findOne({
      code: String(promoCode).trim().toUpperCase(),
      isActive: true,
    });

    if (!promo) {
      return next(new ErrorResponse("Invalid or expired promo code", 400));
    }

    const promoResult = calculatePromoDiscount(
      serverPricing.total,
      promo,
      isCartCheckout ? "store" : "service"
    );
    if (!promoResult.ok) {
      return next(new ErrorResponse(promoResult.reason || "Promo code could not be applied", 400));
    }

    discountAmount = promoResult.discount;
    finalAmount = promoResult.newTotal;
    appliedPromoDoc = promo;
  }

  const clientTotal = Math.round(Number(totalAmount) || 0);
  
  // Price verification: Log mismatch as warning but don't block order.
  // The server-computed total is always authoritative and used for the order.
  // When a promo is applied, compare against discounted finalAmount.
  const expectedClientTotal = promoCode ? finalAmount : Math.round(serverPricing.total);
  if (Math.abs(clientTotal - expectedClientTotal) > 5) {
    console.warn(
      `[Order Price Warning] Client sent ₹${clientTotal}, server expected ₹${expectedClientTotal}. ` +
      `Using server total. promo=${promoCode || 'none'}`
    );
  }

  const gstPct = serverPricing.gstPercentage;
  const gstAmount = serverPricing.taxes;
  const platformFee = serverPricing.platformFee;
  const verifiedDeliveryFee = serverPricing.delivery;
  // Store / ready-made = full amount up front; stitching services = configured advance %
  const { splitAdvanceRemaining, resolveAdvancePct } = require("../../../utils/checkoutPricing.js");
  const advancePctForOrder = resolveAdvancePct(settings, { isCartCheckout, isReadyMade });
  const { advanceAmount, remainingAmount } = splitAdvanceRemaining(finalAmount, advancePctForOrder);

  // 7. Generate transaction ID & compute scheduled visit time if provided
  const transactionId = `TXN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  let computedScheduledTime = null;
  if (scheduledTime) {
    computedScheduledTime = new Date(scheduledTime);
  } else if (scheduledDate && scheduledTimeSlot && scheduledTimeSlot.toLowerCase() !== 'asap') {
    try {
      const startTimeStr = scheduledTimeSlot.split('-')[0].trim();
      const [timePart, modifier] = startTimeStr.split(' ');
      let [hours, minutes] = timePart.split(':').map(Number);
      if (modifier && modifier.toUpperCase() === 'PM' && hours < 12) hours += 12;
      if (modifier && modifier.toUpperCase() === 'AM' && hours === 12) hours = 0;
      
      const parsedDate = new Date(scheduledDate);
      parsedDate.setHours(hours, minutes || 0, 0, 0);
      if (!isNaN(parsedDate.getTime())) {
        computedScheduledTime = parsedDate;
      }
    } catch (_) {}
  }

  // 8. Create Order with optimized object
  const order = await Order.create({
    orderId,
    customer: finalCustomerId,
    tailor: targetTailorUserId,
    items: formattedItems,
    totalAmount: finalAmount,
    deliveryFee: verifiedDeliveryFee,
    deliveryDistance: serverPricing.distanceKm || 0,
    deliveryEarnings: serverPricing.actualDeliveryCost || verifiedDeliveryFee,
    // Partner budget stays even when customer delivery is FREE (admin free-delivery threshold)
    deliveryPartnerEarning: serverPricing.actualDeliveryCost || verifiedDeliveryFee,
    actualDeliveryCost: serverPricing.actualDeliveryCost || 0,
    pickupDeliveryCost: serverPricing.pickupDeliveryCost || 0,
    dropoffDeliveryCost: serverPricing.dropoffDeliveryCost || 0,
    // Locked visit fee: customer charge = measurement executive payout
    measurementVisitFee: Math.round(Number(serverPricing.tailorAtHome) || 0),
    // tailorEarning + commission are set by the Order pre-save hook (locked commission rate)
    platformFee,
    gstAmount,
    gstPercentage: gstPct,
    membershipDiscount: Math.round(Number(serverPricing.membershipDiscount) || 0),
    fabricAmount: Math.round(Number(serverPricing.fabric) || 0),
    transactionId,
    discountAmount,
    couponCode: appliedPromoDoc ? appliedPromoDoc.code : undefined,
    advancePaymentAmount: advanceAmount,
    remainingPaymentAmount: remainingAmount,
    deliveryAddress,
    specialInstructions: cleanInstructions || undefined,
    status: initialStatus,
    createdByAdmin: !!isAdminUser,
    adminCreator: isAdminUser ? req.user.id : undefined,
    fabricPickupRequired,
    isMeasurementHome: !!isMeasurementHome || (items || []).some(isHomeMeasurementItem),
    scheduledDate: scheduledDate || null,
    scheduledTimeSlot: scheduledTimeSlot || null,
    scheduledTime: computedScheduledTime,
    isBridalConsultation: isBridalConsultation || false,
    bridalNotes,
    bridalDate,
    bridalTime,
    trackingHistory: [{ 
        status: initialStatus, 
        message: isReadyMade ? "Order placed. Waiting for payment." : "Waiting for the tailor to accept the order before assigning a delivery partner."
    }],
  });

  // Increment promo usage only after order is successfully created (avoid burning codes on failed create)
  if (appliedPromoDoc) {
    try {
      appliedPromoDoc.usedCount = (appliedPromoDoc.usedCount || 0) + 1;
      await appliedPromoDoc.save();
    } catch (promoErr) {
      console.error("Failed to increment promo usedCount after order create:", promoErr.message);
    }
  }

  // Create MeasurementRequest and trigger auto-assignment if home measurement is selected
  if (order.isMeasurementHome) {
      try {
          const MeasurementRequest = require("../../../models/MeasurementRequest.js");
          const { autoAssignMeasurementExecutive } = require("../../../utils/measurementAssignment.js");
          
          let existing = await MeasurementRequest.findOne({ order: order._id });
          if (!existing) {
              const mRequest = await MeasurementRequest.create({
                  requestId: `MR${Date.now()}`,
                  order: order._id,
                  customer: order.customer,
                  tailor: order.tailor,
                  status: "pending",
                  scheduledDate: order.scheduledDate || null,
                  scheduledTimeSlot: order.scheduledTimeSlot || null,
                  scheduledTime: order.scheduledTime || null,
                  customerAddress: order.deliveryAddress ? {
                      street: order.deliveryAddress.street,
                      city: order.deliveryAddress.city,
                      state: order.deliveryAddress.state,
                      zipCode: order.deliveryAddress.zipCode
                  } : undefined,
                  customerLocation: order.deliveryAddress?.location?.coordinates?.length === 2 ? order.deliveryAddress.location : undefined
              });
              order.measurementRequest = mRequest._id;
              await order.save();
          }
          await autoAssignMeasurementExecutive(order);
      } catch (mErr) {
          console.error("Failed creating/assigning MeasurementRequest in createOrder:", mErr);
      }
  }

  // 7. Socket Emission and Notification for Tailor
  // Ready-made orders are announced to the tailor only once paid (see afterPaymentCommitted).
  if (!isReadyMade) try {
    const io = getIO();
    if (io) {
        io.to(`user_${String(targetTailorUserId)}`).emit('receive_new_order', {
            orderId: order.orderId,
            _id: order._id,
            totalAmount: order.totalAmount,
            status: order.status,
            tailor: String(targetTailorUserId),
        });
        console.log(`📡 Socket: Notified Tailor ${targetTailorUserId} of new order creation`);
    }

    const notificationTitle = isReadyMade ? "New Ready-Made Order" : "New Order Placed";
    const notificationMessage = isReadyMade 
        ? `A new ready-made order ${order.orderId} has been automatically assigned to you.`
        : `A new order ${order.orderId} has been placed. Please review and accept or reject it.`;

    await sendNotification({
        recipient: targetTailorUserId,
        type: "ORDER_CREATED",
        title: notificationTitle,
        message: notificationMessage,
        data: { orderId: order._id, targetUrl: "/partner/orders" }
    });

    const adminMsg = order.isMeasurementHome && (order.scheduledDate || order.scheduledTimeSlot)
        ? `New Order #${order.orderId} (₹${order.totalAmount}). Measurement Scheduled: ${order.scheduledDate || ''} (${order.scheduledTimeSlot || 'ASAP'}).`
        : `New Order #${order.orderId} of ₹${order.totalAmount} placed.`;

    await sendNotification({
        recipient: "admins",
        type: "NEW_ORDER",
        title: order.isMeasurementHome ? "New Home Measurement Order! 📐" : "New Order Placed! 🛍️",
        message: adminMsg,
        data: { 
            orderId: order._id, 
            targetUrl: "/admin/orders",
            isMeasurementHome: !!order.isMeasurementHome,
            scheduledDate: order.scheduledDate,
            scheduledTimeSlot: order.scheduledTimeSlot,
            scheduledTime: order.scheduledTime
        }
    });
  } catch (err) {
    console.error("Socket/Notification emission failed in createOrder:", err.message);
  }

  await invalidateCache("cache:admin:dashboard-stats");
  await invalidateCache("cache:admin:crm-dashboard");
  await invalidateCache("cache:admin:finance-stats");
  await invalidateCache("cache:products:*");

  res.status(201).json({
    success: true,
    data: order,
    assignedTailor: String(targetTailorUserId),
  });
});

/**
 * @desc    Get customer orders
 * @route   GET /api/v1/orders/my-orders
 * @access  Private (Customer)
 */
exports.getMyOrders = asyncHandler(async (req, res, next) => {
  let query = {};

  // This endpoint is used by the customer app, so we always look for orders where the user is the customer
  query = { customer: req.user.id, isRework: { $ne: true } };

    const orders = await Order.find(query)
      .populate("tailor", "name shopName phoneNumber profileImage location")
      .populate("customer", "name phoneNumber")
      .populate("deliveryPartner", "name phoneNumber profileImage")
      .populate("pickupPartner", "name phoneNumber profileImage")
      .populate("dropoffPartner", "name phoneNumber profileImage")
    .populate("items.service", "title image")
    .populate("items.product", "name image images")
    .populate("items.selectedFabric", "name image images")
    .populate("items.alterationRef", "description images")
    .populate("items.customDesignRef", "description images")
    .select('+pickupDeliveryOtp +dropoffDeliveryOtp')
    .sort("-createdAt")
    .lean();

  // Populate tracking coordinates for all orders
  const enhancedOrders = await Promise.all(orders.map(async (order) => {
    let vendorLatitude, vendorLongitude, customerLatitude, customerLongitude;
    
    if (order.tailor?._id) {
      const tailorDoc = await Tailor.findOne({ user: order.tailor._id }).lean();
      if (tailorDoc) {
        if (typeof order.tailor === 'object') {
          order.tailor.shopName = tailorDoc.shopName || order.tailor.shopName || null;
          delete order.tailor.name;
        }
        if (tailorDoc.location?.coordinates?.length >= 2) {
          vendorLongitude = tailorDoc.location.coordinates[0];
          vendorLatitude = tailorDoc.location.coordinates[1];
        }
      } else if (typeof order.tailor === 'object') {
        delete order.tailor.name;
      }
    }

    if (order.customer?._id) {
      const customerDoc = await Customer.findOne({ user: order.customer._id }).lean();
      if (customerDoc?.addresses?.length > 0) {
        const defaultAddress = customerDoc.addresses.find(a => a.isDefault) || customerDoc.addresses[0];
        if (defaultAddress?.location?.coordinates?.length >= 2) {
          customerLongitude = defaultAddress.location.coordinates[0];
          customerLatitude = defaultAddress.location.coordinates[1];
        }
      }
    }
    
    const isFabricPhase =
      ["pending", "accepted", "fabric-ready-for-pickup", "fabric-picked-up", "waiting-for-customer-dropoff", "fabric-delivered"].includes(order.status) ||
      order.pickupDeliveryStatus === "reached-dropoff";

    return {
      ...order,
      dropoffDeliveryOtp: isFabricPhase ? undefined : order.dropoffDeliveryOtp,
      vendorLatitude,
      vendorLongitude,
      customerLatitude,
      customerLongitude
    };
  }));

  res.status(200).json({
    success: true,
    count: enhancedOrders.length,
    data: enhancedOrders,
  });
});

/**
 * @desc    Get single order details
 * @route   GET /api/v1/orders/:id
 * @access  Private (Customer/Tailor)
 */
exports.getOrderDetails = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id)
    .select('+pickupDeliveryOtp +dropoffDeliveryOtp')
    .populate("customer", "name phoneNumber")
    .populate("tailor", "name shopName phoneNumber location profileImage")
    .populate("deliveryPartner", "name phoneNumber profileImage")
    .populate("pickupPartner", "name phoneNumber profileImage")
    .populate("dropoffPartner", "name phoneNumber profileImage")
    .populate("items.service", "title image")
    .populate("items.product", "name image images")
    .populate("items.selectedFabric", "name image images")
    .populate("items.alterationRef", "description images")
    .populate("items.customDesignRef", "description images")
    .lean();

  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Check ownership
  if (
    order.customer?._id?.toString() !== req.user.id &&
    order.tailor?._id?.toString() !== req.user.id &&
    order.deliveryPartner?.toString() !== req.user.id &&
    req.user.role !== "admin"
  ) {
    return next(new ErrorResponse("Not authorized to view this order", 403));
  }

  // Fetch coordinates for live map tracking
  let vendorLatitude, vendorLongitude, customerLatitude, customerLongitude;
  
  if (order.tailor?._id) {
    const tailorDoc = await Tailor.findOne({ user: order.tailor._id }).lean();
    if (tailorDoc) {
      if (typeof order.tailor === 'object') {
        order.tailor.shopName = tailorDoc.shopName || order.tailor.shopName || null;
        delete order.tailor.name;
        order.tailor.rating = tailorDoc.rating || 0;
        order.tailor.totalReviews = tailorDoc.totalReviews || 0;
        order.tailor.experienceInYears = tailorDoc.experienceInYears || 0;
        order.tailor.tailorProfileId = tailorDoc._id;
        // Shop address — the customer needs it for fabric self drop-off
        if (tailorDoc.location?.address) {
          order.tailor.shopAddress = [tailorDoc.location.address, tailorDoc.location.city, tailorDoc.location.pincode]
            .filter(Boolean)
            .join(", ");
        }
        if (!order.tailor.profileImage && tailorDoc.user?.profileImage) {
          order.tailor.profileImage = tailorDoc.user.profileImage;
        }
      }
      if (tailorDoc.location?.coordinates?.length >= 2) {
        vendorLongitude = tailorDoc.location.coordinates[0];
        vendorLatitude = tailorDoc.location.coordinates[1];
      }
    } else if (typeof order.tailor === 'object') {
      delete order.tailor.name;
    }
  }

  if (order.customer?._id) {
    const customerDoc = await Customer.findOne({ user: order.customer._id }).lean();
    // Prefer order.deliveryAddress coords, then matching saved address, then default
    if (order.deliveryAddress?.location?.coordinates?.length >= 2) {
      customerLongitude = order.deliveryAddress.location.coordinates[0];
      customerLatitude = order.deliveryAddress.location.coordinates[1];
    } else if (customerDoc?.addresses?.length > 0) {
      const matched =
        customerDoc.addresses.find((a) =>
          order.deliveryAddress?.street && a.street === order.deliveryAddress.street
        ) ||
        customerDoc.addresses.find((a) => a.isDefault) ||
        customerDoc.addresses[0];
      if (matched?.location?.coordinates?.length >= 2) {
        customerLongitude = matched.location.coordinates[0];
        customerLatitude = matched.location.coordinates[1];
      }
    }
  }

  // Fetch Measurement OTP & Executive details if the order is in measurement-accepted phase and user is customer
  let measurementOtp = null;
  let measurementExecutive = null;
  let measurementRequestInfo = null;

  if (order.isMeasurementHome) {
      const MeasurementRequest = require("../../../models/MeasurementRequest.js");
      const mReq = await MeasurementRequest.findOne({ order: order._id })
          .select('+otp')
          .populate('executive', 'name phoneNumber profileImage')
          .sort({ createdAt: -1 })
          .lean();

      if (mReq) {
          measurementRequestInfo = mReq;
          if (mReq.executive) {
              measurementExecutive = mReq.executive;
              try {
                const MeasurementExecutive = require("../../../models/MeasurementExecutive.js");
                const execProfile = await MeasurementExecutive.findOne({ user: mReq.executive._id || mReq.executive }).select('currentLocation');
                if (execProfile?.currentLocation?.coordinates?.length === 2) {
                  measurementRequestInfo.executiveLocation = {
                    latitude: execProfile.currentLocation.coordinates[1],
                    longitude: execProfile.currentLocation.coordinates[0],
                  };
                }
              } catch (e) {
                console.error("Error fetching executive location:", e);
              }
          }
          if (order.customer?._id?.toString() === req.user.id && ['otp_sent', 'accepted'].includes(mReq.status) && mReq.otp) {
              measurementOtp = mReq.otp;
          }
      }
  }

  // Check if an issue exists for this order
  let reportedIssue = null;
  try {
      const Issue = require("../../../models/Issue.js");
      reportedIssue = await Issue.findOne({ originalOrder: order._id })
          .populate({
              path: 'reworkOrder',
              select: '+pickupDeliveryOtp +dropoffDeliveryOtp status pickupDeliveryStatus dropoffDeliveryStatus pickupOtpVerified dropoffOtpVerified'
          })
          .lean();
  } catch (err) {
      console.error("Error checking for existing issue:", err);
  }

  // Scope dropoffDeliveryOtp to appropriate recipient (Customer vs Tailor) based on phase
  const isFabricPhase =
    ["pending", "accepted", "fabric-ready-for-pickup", "fabric-picked-up", "waiting-for-customer-dropoff", "fabric-delivered"].includes(order.status) ||
    order.pickupDeliveryStatus === "reached-dropoff";

  const isCustomer = order.customer?._id?.toString() === req.user.id;
  const isTailor = order.tailor?._id?.toString() === req.user.id;
  // Self drop-off: the customer shows the code at the shop and the tailor types it in,
  // so here (unlike a partner drop-off) the customer holds it and the tailor must not see it.
  const isSelfDropoff = order.status === "waiting-for-customer-dropoff";

  if (isCustomer && isFabricPhase && !isSelfDropoff) {
    order.dropoffDeliveryOtp = undefined;
  } else if (isTailor && (!isFabricPhase || isSelfDropoff)) {
    order.dropoffDeliveryOtp = undefined;
  }

  // Fetch delivery tracking location if available
  let deliveryTracking = null;
  try {
    const DeliveryTracking = require("../../../models/DeliveryTracking.js");
    const dTrack = await DeliveryTracking.findOne({ orderId: order._id }).lean();
    if (dTrack && dTrack.currentLocation?.latitude && dTrack.currentLocation?.longitude) {
      deliveryTracking = {
        currentLocation: dTrack.currentLocation,
        eta: dTrack.eta || null,
        distanceRemaining: dTrack.distanceRemaining ?? null,
        lastUpdated: dTrack.lastUpdated || null
      };
    }
  } catch (trackErr) {
    console.error("Error fetching delivery tracking:", trackErr.message);
  }

  res.status(200).json({
    success: true,
    data: {
      ...order,
      vendorLatitude,
      vendorLongitude,
      customerLatitude,
      customerLongitude,
      measurementOtp,
      measurementExecutive,
      measurementRequestInfo,
      reportedIssue,
      deliveryTracking,
      existingIssueId: reportedIssue?._id // Keep this for backward compatibility with the button
    },
  });
});

/**
 * @desc    Change tailor for an order (Customer)
 * @route   PATCH /api/v1/orders/:id/change-tailor
 * @access  Private (Customer)
 */
exports.changeTailorRequest = asyncHandler(async (req, res, next) => {
    const { newTailorId } = req.body;
    const orderId = req.params.id;

    if (!newTailorId) {
        return next(new ErrorResponse("Please provide a new tailor ID", 400));
    }

    const order = await Order.findById(orderId);
    if (!order) {
        return next(new ErrorResponse("Order not found", 404));
    }

    // Check ownership
    if (order.customer.toString() !== req.user.id && req.user.role !== 'admin') {
        return next(new ErrorResponse("Not authorized to modify this order", 403));
    }

    if (order.status !== 'pending') {
        return next(new ErrorResponse("Can only change tailor while order is pending acceptance", 400));
    }

    // Add old tailor to rejectedBy
    if (!order.rejectedBy.includes(order.tailor)) {
        order.rejectedBy.push(order.tailor);
    }

    // Validate new tailor
    let tailor = await User.findOne({ _id: newTailorId, role: { $in: ["tailor", "admin"] } });
    if (!tailor) {
        const Tailor = require("../../../models/Tailor.js");
        const tailorProfile = await Tailor.findById(newTailorId).populate("user");
        if (tailorProfile && tailorProfile.user) {
            tailor = tailorProfile.user;
        }
    }
    
    if (!tailor) {
        return next(new ErrorResponse("New Tailor account not found or invalid", 404));
    }

    // Update order
    order.tailor = tailor._id;
    order.tailorTimeoutNotified = false;
    order.createdAt = new Date(); // Reset timeout clock
    order.trackingHistory.push({
        status: 'pending',
        message: 'Order reassigned to a new tailor.',
        timestamp: new Date()
    });

    await order.save();

    // Notify new tailor
    try {
        const { getIO } = require("../../../config/socket.js");
        const io = getIO();
        if (io) {
            io.to(`user_${tailor._id}`).emit('receive_new_order', {
                orderId: order.orderId,
                _id: order._id,
                totalAmount: order.totalAmount,
                status: order.status
            });
        }
        await sendNotification({
            recipient: tailor._id,
            type: "ORDER_CREATED",
            title: "New Order Request",
            message: `You have a new order request #${order.orderId}.`,
            data: { orderId: order._id, targetUrl: "/partner/orders" }
        });
    } catch (err) {}

    res.status(200).json({
        success: true,
        message: "Tailor changed successfully",
        data: order
    });
});

/**
 * @desc    Update delivery preference (self vs partner) after payment
 * @route   POST /api/v1/orders/:id/delivery-preference
 * @access  Private (Customer)
 */
/**
 * @desc    Restart the delivery-partner search after it was escalated to the admin
 *          (nobody accepted even at the max radius). Starts again at the default radius
 *          and gives partners who declined earlier another chance.
 * @route   POST /api/v1/orders/:id/delivery/retry-search
 * @access  Private (customer or tailor of this order)
 */
exports.retryDeliverySearch = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorResponse("Order not found", 404));

  const uid = String(req.user.id);
  const isOwner = String(order.customer) === uid || String(order.tailor) === uid;
  if (!isOwner && req.user.role !== "admin") {
    return next(new ErrorResponse("Not authorized to update this order", 403));
  }

  const { searchableCycle, autoAssignDelivery } = require("../../../utils/deliveryAssignment.js");
  const cycle = searchableCycle(order);
  if (!cycle) {
    return next(new ErrorResponse("This order is not waiting for a delivery partner", 400));
  }
  if (order.deliverySearch?.state === "searching") {
    return next(new ErrorResponse("We are already searching for a delivery partner", 409));
  }

  order.rejectedBy = [];
  order.trackingHistory.push({
    status: "searching-delivery-partner",
    message: `${req.user.role === "tailor" ? "Tailor" : "Customer"} restarted the delivery partner search.`,
    timestamp: new Date(),
  });
  await order.save();

  await autoAssignDelivery(order._id, cycle, { fresh: true });

  const updated = await Order.findById(order._id).select("deliverySearch pickupDeliveryStatus dropoffDeliveryStatus status");
  res.status(200).json({ success: true, message: "Searching for a delivery partner again", data: updated });
});

exports.updateDeliveryPreference = asyncHandler(async (req, res, next) => {
  const { preference } = req.body;
  const orderId = req.params.id;

  if (!['self', 'partner'].includes(preference)) {
    return next(new ErrorResponse("Invalid delivery preference", 400));
  }

  const order = await Order.findById(orderId);
  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Ensure this order belongs to the customer
  if (order.customer.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse("Not authorized to update this order", 403));
  }

  // ── Flow guards ── fabric hand-off is chosen only after the tailor accepted, the advance
  // is paid, and (for home measurement) measurements are approved. Never rewind an order
  // that is already further along.
  const needsCustomerFabric =
    order.fabricPickupRequired ||
    (Array.isArray(order.items) && order.items.some((item) => item.fabricSource === 'customer'));
  if (!needsCustomerFabric) {
    return next(new ErrorResponse("This order uses platform fabric — no fabric hand-off is needed", 400));
  }
  const PREFERENCE_ALLOWED_FROM = ['accepted', 'measurements-approved', 'fabric-ready-for-pickup', 'waiting-for-customer-dropoff'];
  if (!PREFERENCE_ALLOWED_FROM.includes(order.status)) {
    return next(new ErrorResponse(`Fabric delivery preference can't be changed while the order is '${order.status}'`, 400));
  }
  const advancePending =
    order.advancePaymentAmount > 0 &&
    order.advancePaymentStatus !== 'paid' &&
    order.paymentStatus !== 'paid';
  if (advancePending) {
    return next(new ErrorResponse("Please pay the advance before choosing how the fabric reaches the tailor", 400));
  }
  const pickupUnderway = ['accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'].includes(order.pickupDeliveryStatus);
  if (preference === 'self' && order.status === 'fabric-ready-for-pickup' && pickupUnderway) {
    return next(new ErrorResponse("A delivery partner has already accepted this pickup", 400));
  }
  if (order.fabricDeliveryPreference === preference && order.status !== 'accepted' && order.status !== 'measurements-approved') {
    // Same choice again (double tap) — no-op
    return res.status(200).json({ success: true, message: "Delivery preference already set", data: order });
  }

  order.fabricDeliveryPreference = preference;

  if (preference === 'self') {
    order.status = 'waiting-for-customer-dropoff';
    if (order.deliverySearch?.state) {
      require("../../../utils/deliveryAssignment.js").setSearchState(order, "pickup", "idle");
    }
    order.dropoffDeliveryOtp = isDefaultOtpEnabled() ? '123456' : Math.floor(100000 + Math.random() * 900000).toString();
    order.dropoffOtpVerified = false;
    order.trackingHistory.push({
      status: order.status,
      timestamp: new Date(),
      message: "Customer opted for self delivery of fabric.",
    });
  } else if (preference === 'partner') {
    order.status = 'fabric-ready-for-pickup';
    order.pickupDeliveryStatus = 'pending';
    order.set('pickupPartner', undefined);
    order.set('deliveryPartner', undefined);
    order.pendingPartnerCandidates = [];
    order.trackingHistory.push({
      status: order.status,
      timestamp: new Date(),
      message: "Customer requested a delivery partner. Searching for partners.",
    });
  }

  await order.save();

  if (preference === 'partner') {
    const { autoAssignDelivery } = require("../../../utils/deliveryAssignment.js");
    await autoAssignDelivery(order._id, "pickup");
  }

  try {
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io && order.tailor) {
      io.to(`user_${order.tailor}`).emit('order_status_updated', {
          orderId: order.orderId,
          status: order.status
      });
    }
    if (order.tailor) {
      await sendNotification({
        recipient: order.tailor,
        type: "ORDER_STATUS_UPDATED",
        title: "Delivery Preference Updated",
        message: preference === 'self'
          ? `Customer will self-deliver fabric for order #${order.orderId}.`
          : `Customer requested a delivery partner for order #${order.orderId}.`,
        data: { orderId: order._id, targetUrl: "/partner/orders" }
      });
    }
  } catch (err) {
    console.error("Socket emission failed:", err);
  }

  res.status(200).json({
    success: true,
    message: "Delivery preference updated successfully",
    data: order
  });
});

/**
 * @desc    Approve measurements for an order
 * @route   POST /api/v1/orders/:id/measurements/approve
 * @access  Private (Customer)
 */
exports.approveMeasurements = asyncHandler(async (req, res, next) => {
  const orderId = req.params.id;

  const order = await Order.findById(orderId);
  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Ensure this order belongs to the customer
  if (order.customer.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse("Not authorized to update this order", 403));
  }

  // Only uploaded measurements can be approved (never rewind an order that moved on)
  if (order.status === 'measurements-approved') {
    return res.status(200).json({ success: true, message: "Measurements already approved", data: order });
  }
  if (!['measurements-uploaded', 'measurement-otp-verified'].includes(order.status)) {
    return next(new ErrorResponse(`Measurements can't be approved while the order is '${order.status}'`, 400));
  }

  order.status = 'measurements-approved';
  order.trackingHistory.push({
    status: order.status,
    timestamp: new Date(),
    message: "Customer approved the uploaded measurements.",
  });

  await order.save();

  // Flow 2: customer's fabric is picked up by a delivery partner automatically
  try {
    const { startFabricPickupAfterMeasurement } = require("../../../utils/fabricPickup.js");
    await startFabricPickupAfterMeasurement(order._id);
  } catch (pickupErr) {
    console.error("Auto fabric pickup after approval failed:", pickupErr.message);
  }

  try {
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io && order.tailor) {
      io.to(`user_${order.tailor}`).emit('order_status_updated', {
          orderId: order.orderId,
          status: order.status
      });
    }
    if (order.tailor) {
      await sendNotification({
        recipient: order.tailor,
        type: "ORDER_STATUS_UPDATED",
        title: "Measurements Approved",
        message: `Customer approved measurements for order #${order.orderId}. You can start work.`,
        data: { orderId: order._id, targetUrl: "/partner/orders" }
      });
    }
  } catch (err) {
    console.error("Socket emission failed:", err);
  }

  res.status(200).json({
    success: true,
    message: "Measurements approved successfully",
    data: order
  });
});

/**
 * @desc    Request revision for measurements
 * @route   POST /api/v1/orders/:id/measurements/request-revision
 * @access  Private (Customer)
 */
exports.requestMeasurementRevision = asyncHandler(async (req, res, next) => {
  const { notes } = req.body;
  const orderId = req.params.id;

  if (!notes) {
    return next(new ErrorResponse("Please provide revision notes", 400));
  }

  const order = await Order.findById(orderId);
  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  if (order.customer.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse("Not authorized to update this order", 403));
  }

  // Revision is only possible after upload and before the measurements are approved
  if (!['measurements-uploaded', 'measurement-otp-verified'].includes(order.status)) {
    return next(new ErrorResponse(`Revision can't be requested while the order is '${order.status}'`, 400));
  }

  order.status = 'measurement-revision-required';
  order.trackingHistory.push({
    status: order.status,
    timestamp: new Date(),
    message: "Customer requested changes to the measurements.",
  });

  await order.save();

  // Find corresponding MeasurementRequest and set its status to rejected/revision
  const MeasurementRequest = require("../../../models/MeasurementRequest.js");
  const mRequest = await MeasurementRequest.findOne({ order: order._id }).sort("-createdAt");
  
  if (mRequest) {
    // Back to "accepted" so the SAME executive can re-measure and upload again
    // ('rejected' had no path forward in the executive app — the order got stuck).
    mRequest.status = 'accepted';
    mRequest.otp = undefined;
    mRequest.otpExpiresAt = undefined;
    mRequest.notes = (mRequest.notes ? mRequest.notes + "\n" : "") + `Revision Request: ${notes}`;
    await mRequest.save();

    // Notify executive if assigned
    if (mRequest.executive) {
      const { sendNotification } = require("../../../utils/notification.js");
      await sendNotification({
          recipient: mRequest.executive,
          type: "MEASUREMENT_REJECTED",
          title: "Measurement Revision Needed",
          message: `Customer requested changes for order ${order.orderId}.`,
          data: { orderId: order._id }
      });
      
      try {
        const { getIO } = require("../../../config/socket.js");
        const io = getIO();
        if (io) {
          io.to(`user_${mRequest.executive}`).emit('measurement_request_updated', {
              requestId: mRequest.requestId,
              status: mRequest.status
          });
        }
      } catch (err) {}
    }
  }

  try {
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io && order.tailor) {
      io.to(`user_${order.tailor}`).emit('order_status_updated', {
          orderId: order.orderId,
          status: order.status
      });
    }
  } catch (err) {}

  res.status(200).json({
    success: true,
    message: "Measurement revision requested",
    data: order
  });
});



/**
 * @desc    Get Measurement Report for Customer
 * @route   GET /api/v1/orders/:id/measurements
 * @access  Private (Customer, Admin)
 */
exports.getMeasurementReportForCustomer = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new ErrorResponse(`Order not found with id of ${req.params.id}`, 404));
  }

  if (order.customer.toString() !== req.user.id && req.user.role !== "admin") {
    return next(new ErrorResponse("Not authorized to view this order", 401));
  }

  const MeasurementReport = require("../../../models/MeasurementReport.js");
  const report = await MeasurementReport.findOne({ order: order._id }).sort({ createdAt: -1 }); // latest (after revisions)

  if (!report) {
    return res.status(200).json({ success: true, data: null });
  }

  const reportData = report.toJSON();
  if (report.formData && report.formData instanceof Map) {
    reportData.formData = Object.fromEntries(report.formData);
  }

  res.status(200).json({ success: true, data: reportData });
});

/**
 * @desc    Initiate an exchange request
 * @route   POST /api/v1/orders/:id/exchange
 * @access  Private (Customer)
 */
exports.requestExchange = asyncHandler(async (req, res, next) => {
  const { reason, requestedSize, customerNotes, images } = req.body;
  
  const order = await Order.findOne({ _id: req.params.id, customer: req.user.id })
    .populate('items.product');

  if (!order) return next(new ErrorResponse("Order not found", 404));

  if (order.status !== 'delivered' && order.status !== 'order-completed' && order.status !== 'product-delivered') {
    return next(new ErrorResponse("Only delivered orders can be exchanged", 400));
  }
  
  const hasService = order.items.some(item => !!item.service || item.isAlteration || item.isCustomDesign);
  if (hasService) {
    return next(new ErrorResponse("Only ready-made garments can be exchanged", 400));
  }
  
  if (order.exchangeStatus !== 'none' && order.exchangeStatus !== 'rejected') {
    return next(new ErrorResponse("Exchange already requested for this order", 400));
  }

  order.exchangeStatus = 'requested';
  order.exchangeDetails = {
    reason,
    requestedSize,
    customerNotes,
    images: images || []
  };
  
  order.trackingHistory.push({
    status: "exchange-requested",
    message: `Exchange requested for size ${requestedSize}. Reason: ${reason}`
  });

  await order.save();

  await sendNotification({
    recipient: order.tailor,
    type: "EXCHANGE_REQUEST",
    title: "New Exchange Request",
    message: `Customer requested exchange for order #${order.orderId}`,
    data: { orderId: order._id, targetUrl: "/orders" }
  });

  res.status(200).json({
    success: true,
    data: order
  });
});

/**
 * @desc    Update exchange status
 * @route   PATCH /api/v1/orders/:id/exchange/status
 * @access  Private (Tailor/Admin)
 */
exports.updateExchangeStatus = asyncHandler(async (req, res, next) => {
  const { status } = req.body;
  
  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorResponse("Order not found", 404));

  if (req.user.role === 'tailor' && order.tailor.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized to update this order", 403));
  }

  if (order.exchangeStatus === 'none') {
    return next(new ErrorResponse("No exchange request found", 400));
  }

  order.exchangeStatus = status;

  order.trackingHistory.push({
    status: `exchange-${status}`,
    message: `Exchange request has been ${status}`
  });

  await order.save();

  await sendNotification({
    recipient: order.customer,
    type: "EXCHANGE_STATUS",
    title: `Exchange Request ${status}`,
    message: `Your exchange request for order #${order.orderId} has been ${status}`,
    data: { orderId: order._id, targetUrl: "/profile/orders" }
  });

  res.status(200).json({
    success: true,
    data: order
  });
});

/**
 * @desc    Calculate price summary for checkout
 * @route   POST /api/v1/orders/price-summary
 * @access  Private (Customer, Admin)
 */
exports.calculatePriceSummary = asyncHandler(async (req, res, next) => {
  const { items, deliveryAddress, isCartCheckout } = req.body;
  const Settings = require("../../../models/Settings.js");
  const {
    computeCheckoutPricing,
    enrichOrderItemsForPricing,
  } = require("../../../utils/checkoutPricing.js");

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(200).json({
      success: true,
      data: { total: 0, base: 0, taxes: 0, delivery: 0, addons: 0, tailorAtHome: 0, fabric: 0, platformFee: 0, platformFeePercentage: 0, gstPercentage: 0 }
    });
  }

  const settings = await Settings.getSettings();
  
  // Enrich / reprice items from DB so the summary matches createOrder exactly
  let pricingItems = items;
  if (!isCartCheckout) {
    pricingItems = await enrichOrderItemsForPricing(items, { isMeasurementHome: !!req.body.isMeasurementHome });
  } else {
    const { repriceCartItems } = require("../../../utils/checkoutPricing.js");
    pricingItems = await repriceCartItems(items);
  }

  const Customer = require("../../../models/Customer.js");
  const custRecord = req.user?.id
    ? await Customer.findOne({ user: req.user.id }).populate("activeCustomerPlan")
    : null;
  let customerMembership = null;
  if (custRecord?.activeCustomerPlan && custRecord.customerPlanExpiryDate && new Date(custRecord.customerPlanExpiryDate) > new Date()) {
    customerMembership = custRecord.activeCustomerPlan;
  }

  let data;
  // Store cart: each shop becomes its own order with its own delivery fee — price per shop and add up
  const shopGroups = isCartCheckout ? await groupCartItemsByShop(pricingItems) : null;
  if (shopGroups && shopGroups.length > 1) {
    const parts = [];
    for (const g of shopGroups) parts.push(await computeCheckoutPricing(g, deliveryAddress, true, settings, customerMembership));
    const SUM = ["total", "base", "taxes", "delivery", "actualDeliveryCost", "pickupDeliveryCost", "dropoffDeliveryCost", "addons", "tailorAtHome", "fabric", "platformFee", "subtotalBeforeTax", "membershipDiscount"];
    data = { ...parts[0] };
    for (const k of SUM) data[k] = parts.reduce((sum, p) => sum + (Number(p[k]) || 0), 0);
    data.distanceKm = Math.max(...parts.map((p) => Number(p.distanceKm) || 0));
    data.freeDeliveryApplied = parts.every((p) => p.freeDeliveryApplied);
    data.shopCount = shopGroups.length;
    data.perShop = parts.map((p) => ({ total: p.total, delivery: p.delivery }));
  } else {
    data = await computeCheckoutPricing(shopGroups?.[0] || pricingItems, deliveryAddress, !!isCartCheckout, settings, customerMembership);
    if (shopGroups) data.shopCount = 1;
  }

  // Same advance rule createOrder applies, so the screens show exactly what Razorpay will charge
  const { resolveAdvancePct, splitAdvanceRemaining } = require("../../../utils/checkoutPricing.js");
  const isReadyMade = Array.isArray(items) && items.some((item) => !!item?.product);
  data.advancePercentage = resolveAdvancePct(settings, { isCartCheckout: !!isCartCheckout, isReadyMade });
  const split = splitAdvanceRemaining(data.total, data.advancePercentage);
  data.advanceAmount = split.advanceAmount;
  data.remainingAmount = split.remainingAmount;

  res.status(200).json({
    success: true,
    data,
  });
});

/**
 * @desc    Broadcast Customer Location for Self Delivery tracking
 * @route   POST /api/v1/orders/:id/customer-location
 * @access  Private (Customer)
 */
exports.broadcastCustomerLocation = asyncHandler(async (req, res, next) => {
  const { latitude, longitude, distanceRemaining, eta } = req.body;
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Ensure only the customer of this order can broadcast
  if (order.customer.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized to broadcast location for this order", 401));
  }

  const io = require("../../../config/socket.js").getIO();
  if (io) {
    io.to(`order_${order._id}`).emit('locationUpdated', {
      orderId: order._id,
      currentLocation: { latitude, longitude },
      distanceRemaining,
      eta,
      timestamp: new Date()
    });
  }

  res.status(200).json({ success: true });
});

/**
 * @desc    Update Order Status (For Customer Live Journey)
 * @route   PATCH /api/v1/orders/:id/status
 * @access  Private (Customer)
 */
exports.updateOrderStatus = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id).select('customer status');

  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  if (order.customer.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized to update status for this order", 401));
  }

  // Customers never move an order themselves. Every self hand-over is confirmed by the
  // other side entering the customer's code:
  //  • fabric self drop-off → the tailor enters the customer's drop-off code
  //  • tailor self-delivery → the tailor enters the customer's delivery code
  // Letting the customer set a status (even with an OTP they can see) would let them
  // mark fabric received / order delivered on their own.
  return next(
    new ErrorResponse(
      "Show your code to the tailor — they confirm the hand-over in their app.",
      403
    )
  );
});

/**
 * @desc    Broadcast Tailor Location for Self-Delivery tracking
 * @route   POST /api/v1/orders/:id/tailor-location
 * @access  Private (Tailor)
 */
exports.broadcastTailorLocation = asyncHandler(async (req, res, next) => {
  const { latitude, longitude, distanceRemaining, eta } = req.body;
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Ensure only the tailor of this order can broadcast
  if (order.tailor.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized to broadcast location for this order", 401));
  }

  // Only allow broadcasting when order is out-for-delivery and tailor is delivering
  if (order.status !== 'out-for-delivery' || order.deliveryMethod !== 'tailor') {
    return next(new ErrorResponse("Order is not in tailor self-delivery state", 400));
  }

  const io = require("../../../config/socket.js").getIO();
  if (io) {
    io.to(`order_${order._id}`).emit('locationUpdated', {
      orderId: order._id,
      currentLocation: { latitude, longitude },
      distanceRemaining,
      eta,
      isTailorDelivery: true,
      timestamp: new Date()
    });
  }

  res.status(200).json({ success: true });
});

/**
 * @desc    Complete Tailor Self-Delivery (OTP verify + payment gate)
 * @route   PATCH /api/v1/orders/:id/tailor-complete-delivery
 * @access  Private (Tailor)
 */
exports.completeTailorSelfDelivery = asyncHandler(async (req, res, next) => {
  const { otp, paymentMethod } = req.body;

  if (!otp) {
    return next(new ErrorResponse("OTP is required to complete delivery", 400));
  }

  const order = await Order.findById(req.params.id).select('+dropoffDeliveryOtp');

  if (!order) {
    return next(new ErrorResponse("Order not found", 404));
  }

  // Only the tailor of this order
  if (order.tailor.toString() !== req.user.id) {
    return next(new ErrorResponse("Not authorized", 401));
  }

  // Must be in out-for-delivery with tailor method
  if (order.status !== 'out-for-delivery' || order.deliveryMethod !== 'tailor') {
    return next(new ErrorResponse("Order is not in tailor self-delivery state", 400));
  }

  // Verify OTP
  if (order.dropoffDeliveryOtp !== otp && !(isDefaultOtpEnabled() && otp === "123456")) {
    return next(new ErrorResponse("Invalid OTP", 400));
  }

  // Handle payment if remaining amount exists
  if (order.remainingPaymentAmount > 0 && order.remainingPaymentStatus !== 'paid') {
    if (paymentMethod === 'cash') {
      order.remainingPaymentMethod = 'cash';
      order.remainingPaymentStatus = 'paid';
      order.paymentStatus = 'paid';
      
      // Update tailor COD wallet balance
      const Tailor = require("../../../models/Tailor.js");
      const tailorProfile = await Tailor.findOne({ user: order.tailor });
      if (tailorProfile) {
        tailorProfile.codWalletBalance = (tailorProfile.codWalletBalance || 0) + order.remainingPaymentAmount;
        tailorProfile.lastCashCollectionDate = new Date();
        await tailorProfile.save();
        console.log(`💵 Tailor COD wallet updated (+₹${order.remainingPaymentAmount}). New Balance: ₹${tailorProfile.codWalletBalance}`);
      }
    } else if (paymentMethod === 'online' || paymentMethod === 'qr') {
      // Online money is only trusted once Razorpay has verified it (customer pays in the app,
      // verifyPayment / webhook marks remainingPaymentStatus = 'paid'). The tailor cannot
      // declare an online payment on the customer's behalf.
      return next(new ErrorResponse(
        `Online payment not received yet. Ask the customer to pay ₹${order.remainingPaymentAmount} in their app, or collect cash.`,
        400
      ));
    } else {
      return next(new ErrorResponse("Payment method is required. Remaining amount: ₹" + order.remainingPaymentAmount, 400));
    }
  }

  // Payment Gate: final check
  const isPaymentConfirmed = order.paymentStatus === 'paid' || 
      (order.remainingPaymentStatus === 'paid' && order.advancePaymentStatus === 'paid') ||
      (order.remainingPaymentAmount === 0 && order.advancePaymentStatus === 'paid');
  if (!isPaymentConfirmed) {
    return next(new ErrorResponse("Payment must be completed before marking as delivered", 400));
  }

  // Mark as delivered
  order.dropoffOtpVerified = true;
  order.otpVerifiedAt = new Date();
  order.dropoffDeliveryOtp = null; // Invalidate OTP
  order.status = 'delivered';
  order.deliveredAt = new Date();
  order.trackingHistory.push({
    status: 'delivered',
    timestamp: new Date(),
    message: 'Order delivered by tailor personally. OTP verified.'
  });

  await order.save();

  // Distribute Tailor Earnings
  try {
    const { distributeEarnings } = require("../../../utils/earningsEngine.js");
    await distributeEarnings(order._id);
  } catch (err) {
    console.error("Failed to distribute tailor earnings:", err);
  }

  // Notify Customer
  const { sendNotification } = require("../../../utils/notification.js");
  await sendNotification({
    recipient: order.customer,
    type: "ORDER_DELIVERED",
    title: "Order Delivered! 🎉",
    message: `Your order ${order.orderId} has been successfully delivered by your tailor.`,
    data: { orderId: order._id, targetUrl: "/orders" }
  });

  // Socket: notify both parties and stop tracking
  try {
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io) {
      const selfDeliveryPayload = {
        orderId: order.orderId,
        _id: order._id,
        status: 'delivered',
        deliveryStatus: 'delivered',
        dropoffDeliveryStatus: 'delivered',
      };
      io.to(`user_${order.customer}`).emit('order_status_updated', selfDeliveryPayload);
      io.to(`user_${order.tailor}`).emit('order_status_updated', selfDeliveryPayload);
      io.to(`order_${order._id}`).emit('order_status_updated', selfDeliveryPayload);
      // Signal to stop live tracking on both sides
      io.to(`order_${order._id}`).emit('delivery_completed', { orderId: order._id });
      
      const orderRoom = `order_${order._id}`;
      setTimeout(() => {
        io.in(orderRoom).socketsLeave(orderRoom);
      }, 1000);
    }
  } catch (err) {
    console.error("Socket emission failed in completeTailorSelfDelivery:", err.message);
  }

  console.log(`\n======================================================`);
  console.log(`✅ TAILOR SELF-DELIVERY COMPLETED | Order: ${order.orderId}`);
  console.log(`======================================================\n`);

  res.status(200).json({ success: true, data: order });
});


// Shared payment pipeline, reused by the alteration / custom design flows when a paid
// quote becomes an order (see utils/quoteRequests.js).
exports.applyVerifiedPayment = applyVerifiedPayment;
exports.afterPaymentCommitted = afterPaymentCommitted;
