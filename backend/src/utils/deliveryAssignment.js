const Delivery = require("../models/Delivery.js");
const Tailor = require("../models/Tailor.js");
const Order = require("../models/Order.js");
const Customer = require("../models/Customer.js");
const { sendNotification } = require("./notification.js");
const { tryGetIO } = require("../config/socket.js");
const { getDistanceFromLatLonInKm } = require("./haversine.js");
const { coordsFromLocation, resolvePickupStartCoords, resolveDropoffStartCoords } = require("./resolveDeliveryCoords.js");

const DEFAULT_SEARCH_RADIUS_M = 15000; // 15km

// Radius expansion: if nobody accepts within EXPAND_AFTER_MS the broadcast is repeated with
// a radius RADIUS_STEP_M larger, up to MAX_SEARCH_RADIUS_M. After that the admin is alerted.
const EXPAND_AFTER_MS = 5 * 60 * 1000;
const RADIUS_STEP_M = 10000;
const MAX_SEARCH_RADIUS_M = 35000;

const PICKUP_PHASE_STATUSES = ["fabric-ready-for-pickup"];
const DROPOFF_PHASE_STATUSES = ["ready", "ready-for-delivery", "ready-for-pickup"];

const maxRadiusFor = (baseM) => Math.max(MAX_SEARCH_RADIUS_M, baseM);

/**
 * Updates order.deliverySearch (does not save). Keeps the original startedAt while the
 * same cycle keeps searching, so "searching since" survives radius expansions.
 */
function setSearchState(order, cycle, state, { fresh = false } = {}) {
  const prev = order.deliverySearch || {};
  const continuing = !fresh && prev.cycle === cycle && ["searching", "escalated"].includes(prev.state);
  const now = new Date();
  order.deliverySearch = {
    cycle,
    state,
    startedAt: continuing && prev.startedAt ? prev.startedAt : now,
    updatedAt: now,
  };
}
exports.setSearchState = setSearchState;

/** Pushes the latest delivery-search state to the customer + tailor screens. */
function emitDeliveryState(order) {
  const io = tryGetIO();
  if (!io) return;
  const payload = {
    orderId: order.orderId,
    _id: order._id,
    status: order.status,
    pickupDeliveryStatus: order.pickupDeliveryStatus,
    dropoffDeliveryStatus: order.dropoffDeliveryStatus,
    deliverySearch: order.deliverySearch,
  };
  const tailorId = order.tailor?._id || order.tailor;
  const customerId = order.customer?._id || order.customer;
  if (tailorId) io.to(`user_${tailorId}`).emit("order_status_updated", payload);
  if (customerId) io.to(`user_${customerId}`).emit("order_status_updated", payload);
}
exports.emitDeliveryState = emitDeliveryState;

/**
 * Broadcasts a delivery job request to all available, in-radius partners.
 * @param {ObjectId} orderId - The Order ID
 * @param {String} cycle - "pickup" (Customer -> Tailor) or "dropoff" (Tailor -> Customer)
 * @param {Object} [opts]
 * @param {Number} [opts.radiusM] - search radius in metres (default: admin setting)
 * @param {Boolean} [opts.fresh] - start a new search (resets "searching since")
 */
exports.autoAssignDelivery = async (orderId, cycle = "pickup", opts = {}) => {
  try {
    const order = await Order.findById(orderId).populate("tailor customer");
    if (!order) return false;

    // Flow guard: never broadcast for cancelled / finished orders, and never send a fabric
    // pickup before the tailor accepted + customer paid + asked for pickup.
    if (["cancelled", "delivered", "order-completed", "product-delivered"].includes(order.status)) {
      console.log(`ℹ️ [deliveryAssignment] Skip ${cycle} for ${order.orderId}: order is ${order.status}`);
      return false;
    }
    if (cycle === "pickup" && order.status === "pending" && !order.isRework) {
      console.log(`ℹ️ [deliveryAssignment] Skip pickup for ${order.orderId}: tailor has not accepted yet`);
      return false;
    }

    const query = {
      isAvailable: true,
      cashBlocked: { $ne: true },
      user: { $nin: order.rejectedBy || [] },
    };

    let startCoords = null; // [lng, lat]
    let customerDoc = null;

    if (order.customer) {
      customerDoc = await Customer.findOne({
        user: order.customer._id || order.customer,
      }).lean();
    }

    if (cycle === "pickup") {
      startCoords = resolvePickupStartCoords(order, customerDoc);

      // If still no usable coords, try live geocode from address text
      if (!startCoords && order.deliveryAddress) {
        try {
          const axios = require("axios");
          const apiKey = process.env.GOOGLE_MAPS_API_KEY;
          if (apiKey && apiKey !== "your_google_maps_api_key" && apiKey !== "your_backend_google_maps_api_key_here") {
            const a = order.deliveryAddress;
            const addressString = `${a.street || ""}, ${a.city || ""}, ${a.state || ""}, ${a.zipCode || ""}, India`;
            const geoResponse = await axios.get("https://maps.googleapis.com/maps/api/geocode/json", {
              params: { address: addressString, key: apiKey },
            });
            if (geoResponse.data.status === "OK" && geoResponse.data.results[0]) {
              const loc = geoResponse.data.results[0].geometry.location;
              startCoords = [loc.lng, loc.lat];
              console.log(`🗺️ [deliveryAssignment] Geocoded pickup start to [${loc.lat}, ${loc.lng}]`);
            }
          }
        } catch (geoErr) {
          console.warn("⚠️ [deliveryAssignment] Geocode fallback failed:", geoErr.message);
        }
      }

      // Persist corrected coords onto the order so later distance filters stay consistent
      if (startCoords) {
        if (!order.deliveryAddress) order.deliveryAddress = {};
        const existing = order.deliveryAddress.location?.coordinates;
        const needsCoordFix =
          !existing ||
          existing[0] !== startCoords[0] ||
          existing[1] !== startCoords[1];

        if (needsCoordFix) {
          order.deliveryAddress.location = {
            type: "Point",
            coordinates: startCoords,
          };
        }

        // Fix Unknown city/state from street text when possible
        const { inferCityFromText, normalizeCity } = require("./resolveDeliveryCoords.js");
        if (!normalizeCity(order.deliveryAddress.city)) {
          const inferred = inferCityFromText(
            order.deliveryAddress.street,
            order.deliveryAddress.state
          );
          if (inferred) {
            order.deliveryAddress.city =
              inferred.charAt(0).toUpperCase() + inferred.slice(1);
            if (!normalizeCity(order.deliveryAddress.state)) {
              order.deliveryAddress.state = "Madhya Pradesh";
            }
          }
        }
      }
    } else {
      const tailorProfile = await Tailor.findOne({
        user: order.tailor._id || order.tailor,
      }).lean();
      startCoords = resolveDropoffStartCoords(tailorProfile, order);
    }

    let candidateRiders = [];
    // Broadcast range is set by admin (Settings → Partner Assignment)
    const { getAssignmentConfig } = require("./assignmentEscalation.js");
    const { deliveryRadiusKm } = await getAssignmentConfig();
    const baseRadius = Math.round(deliveryRadiusKm * 1000) || DEFAULT_SEARCH_RADIUS_M;
    const maxRadius = maxRadiusFor(baseRadius);
    const searchRadius = Math.min(Math.max(Number(opts.radiusM) || baseRadius, baseRadius), maxRadius);

    if (startCoords) {
      try {
        candidateRiders = await Delivery.find({
          ...query,
          currentLocation: {
            $near: {
              $geometry: { type: "Point", coordinates: startCoords },
              $maxDistance: searchRadius,
            },
          },
        }).populate("user");
      } catch (geoError) {
        console.error("⚠️ Geospatial search failed:", geoError.message);
      }
    }

    // Find all available/online delivery partners
    const allRiders = await Delivery.find(query).populate("user");

    if (startCoords && candidateRiders.length > 0) {
      // Also include available riders who don't have location set yet so no online partner misses the broadcast
      const noLocRiders = allRiders.filter((r) => !r.currentLocation?.coordinates || r.currentLocation.coordinates.length < 2);
      const existingIds = new Set(candidateRiders.map((r) => r._id.toString()));
      for (const r of noLocRiders) {
        if (!existingIds.has(r._id.toString())) {
          candidateRiders.push(r);
        }
      }
    } else if (candidateRiders.length === 0) {
      console.warn(
        `⚠️ [deliveryAssignment] No geo candidates in ${searchRadius / 1000}km. Broadcasting to all ${allRiders.length} available partners...`
      );

      if (startCoords) {
        const destLat = startCoords[1];
        const destLng = startCoords[0];
        const maxKm = searchRadius / 1000;

        candidateRiders = allRiders
          .map((r) => {
            let distance = Infinity;
            const c = r.currentLocation?.coordinates;
            if (c?.length >= 2) {
              distance = getDistanceFromLatLonInKm(c[1], c[0], destLat, destLng);
            }
            return { rider: r, distance, hasNoLoc: !c || c.length < 2 };
          })
          .filter((item) => item.hasNoLoc || item.distance <= maxKm)
          .sort((a, b) => a.distance - b.distance)
          .map((item) => item.rider);
      }

      // No "notify everyone" fallback: requests stay inside the admin range. If nobody is
      // in range, admins are alerted below to assign a partner manually.
    }

    if (candidateRiders.length > 0) {
      console.log(`\n================================`);
      console.log(`🏍️  BROADCASTING TO ${candidateRiders.length} DELIVERY PARTNER(S)`);
      console.log(`Order ID: ${order.orderId}`);
      console.log(`Cycle: ${cycle}`);
      console.log(`Radius: ${searchRadius / 1000}km`);
      if (startCoords) console.log(`Start: [${startCoords[1]}, ${startCoords[0]}]`);
      console.log(`================================\n`);

      const candidateIds = candidateRiders.map((r) => r.user._id);

      order.pendingPartnerCandidates = candidateIds;
      order.requestSentAt = new Date();
      order.currentSearchRadius = searchRadius;
      order.deliveryEscalatedAt = null; // new broadcast → may escalate again after the timeout
      setSearchState(order, cycle, "searching", { fresh: opts.fresh });

      // Clean any stale assignments from previous cycle/failure (must $unset, not undefined)
      if (cycle === "pickup") {
        order.set("pickupPartner", undefined);
        order.pickupDeliveryStatus = "pending";
      } else {
        order.set("dropoffPartner", undefined);
        order.dropoffDeliveryStatus = "pending";
      }
      order.set("deliveryPartner", undefined);
      order.deliveryStatus = "pending";

      order.trackingHistory.push({
        status: "searching-delivery-partner",
        message: `Broadcasted job request for ${cycle} to ${candidateRiders.length} nearby available partners within ${searchRadius / 1000}km.`,
        timestamp: new Date(),
      });
      await order.save();

      const title =
        cycle === "pickup" ? "New Fabric Pickup Request! 🛵" : "New Delivery Request! 🛵";
      const message =
        cycle === "pickup"
          ? `New job: Fabric pickup for order ${order.orderId}. Please accept or reject.`
          : `New job: Final delivery for order ${order.orderId}. Please accept or reject.`;

      const taskType = cycle === "pickup" ? "fabric-pickup" : "final-delivery";
      const statusType =
        cycle === "pickup" ? "fabric-ready-for-pickup" : "ready-for-delivery";

      const io = tryGetIO();
      const defaultAddress =
        customerDoc?.addresses?.find((a) => a.isDefault) || customerDoc?.addresses?.[0];

      for (const rider of candidateRiders) {
        const partnerId = rider.user._id.toString();

        await sendNotification({
          recipient: partnerId,
          type: "NEW_DELIVERY_TASK",
          title,
          message,
          data: {
            orderId: order._id,
            orderId_str: order.orderId,
            type: statusType,
            taskType,
            requiresAcceptance: true,
            targetUrl: "/delivery/tasks",
            deliveryEarnings:
              order.deliveryPartnerEarning || order.deliveryEarnings || order.deliveryFee || 0,
            deliveryDistance: order.deliveryDistance,
          },
        });

        if (io) {
          io.to(`user_${partnerId}`).emit("new_notification", {
            type: "NEW_DELIVERY_TASK",
            title,
            message,
            data: {
              orderId: order._id,
              orderId_str: order.orderId,
              requiresAcceptance: true,
              taskType,
              targetUrl: "/delivery/tasks",
              deliveryEarnings:
                order.deliveryPartnerEarning || order.deliveryEarnings || order.deliveryFee || 0,
              deliveryDistance: order.deliveryDistance,
            },
          });

          io.to(`user_${partnerId}`).emit("new_order", {
            ...order.toObject(),
            id: order._id,
            _id: order._id,
            orderId: order.orderId,
            vendorName: order.tailor?.shopName || order.tailor?.name,
            vendorAddress: order.tailor?.address,
            vendorLocation: order.tailor?.location,
            customerLocation: defaultAddress?.location,
            address: defaultAddress,
            customer: order.customer?.name,
            isReturn: false,
            taskType,
            requiresAcceptance: true,
            deliveryFee:
              order.deliveryPartnerEarning || order.deliveryEarnings || order.deliveryFee || 0,
          });

          io.to(`user_${partnerId}`).emit("new_task", {
            _id: order._id,
            orderId: order.orderId,
            taskType,
            requiresAcceptance: true,
          });
        }
      }

      if (io) {
        const sharedBroadcastPayload = {
          ...order.toObject(),
          id: order._id,
          _id: order._id,
          orderId: order.orderId,
          status: order.status,
          taskType: cycle === "pickup" ? "fabric-pickup" : "order-delivery",
          vendorName: order.tailor?.shopName || order.tailor?.name || "Tailor Workshop",
          vendorAddress: order.tailor?.address,
          address: defaultAddress,
          customer: order.customer?.name,
          requiresAcceptance: true,
          deliveryEarnings: order.deliveryPartnerEarning || order.deliveryEarnings || order.deliveryFee || 20,
          deliveryDistance: order.deliveryDistance || 0,
        };

        // Broadcast rich payload to all online delivery partners
        io.to("delivery_partners").emit("receive_new_order", sharedBroadcastPayload);
        io.to("delivery_partners").emit("new_task", sharedBroadcastPayload);

        // Also trigger FCM Push Notification broadcast for all active delivery partners
        sendNotification({
          recipient: "delivery_partners",
          type: "NEW_DELIVERY_TASK",
          title: cycle === "pickup" ? "New Fabric Pickup Request! 🛵" : "New Delivery Request! 🛵",
          message: cycle === "pickup" 
            ? `New job: Fabric pickup for order ${order.orderId}. Please accept or reject.`
            : `New job: Final delivery for order ${order.orderId}. Please accept or reject.`,
          data: {
            orderId: order._id.toString(),
            orderId_str: order.orderId,
            type: statusType,
            taskType,
            requiresAcceptance: true,
            targetUrl: "/delivery/tasks",
            deliveryEarnings: order.deliveryPartnerEarning || order.deliveryEarnings || order.deliveryFee || 0,
            deliveryDistance: order.deliveryDistance,
          },
        }).catch(err => console.error("FCM broadcast error for delivery partners:", err));

      }

      emitDeliveryState(order);
      return true;
    }

    console.log(`No delivery partner available in radius for order ${order.orderId} (${cycle})`);

    // Nobody in range. While the radius can still grow, keep "searching" — the cron widens it
    // every few minutes. Once the max radius is reached, hand over to the admin.
    const canExpand = searchRadius < maxRadius;
    order.pendingPartnerCandidates = [];
    order.requestSentAt = new Date();
    order.currentSearchRadius = searchRadius;
    if (cycle === "pickup") {
      order.pickupDeliveryStatus = "pending";
    } else {
      order.dropoffDeliveryStatus = "pending";
    }
    order.deliveryEscalatedAt = null;
    setSearchState(order, cycle, canExpand ? "searching" : "escalated", { fresh: opts.fresh });
    order.trackingHistory.push({
      status: "searching-delivery-partner",
      message: canExpand
        ? `No delivery partners available within ${searchRadius / 1000}km. Search area will be widened shortly.`
        : `No delivery partners available within ${searchRadius / 1000}km. Admin has been asked to assign one.`,
      timestamp: new Date(),
    });
    await order.save();

    if (!canExpand) {
      try {
        const { escalateDeliveryNow } = require("./assignmentEscalation.js");
        await escalateDeliveryNow(order._id, cycle, `no delivery partner online within ${searchRadius / 1000} km`);
      } catch (escErr) {
        console.error("Admin escalation (no partners) failed:", escErr.message);
      }
    }
    emitDeliveryState(order);
    return false;
  } catch (error) {
    console.error("Auto-assignment failed:", error.message);
    return false;
  }
};

/**
 * Cron (every minute): searches nobody accepted within EXPAND_AFTER_MS are rebroadcast with a
 * wider radius. Once the max radius has had its turn, the search is escalated to the admin.
 */
exports.expandStuckDeliverySearches = async () => {
  try {
    const threshold = new Date(Date.now() - EXPAND_AFTER_MS);
    const { getAssignmentConfig } = require("./assignmentEscalation.js");
    const { deliveryRadiusKm } = await getAssignmentConfig();
    const baseRadius = Math.round(deliveryRadiusKm * 1000) || DEFAULT_SEARCH_RADIUS_M;
    const maxRadius = maxRadiusFor(baseRadius);

    const stuckOrders = await Order.find({
      "deliverySearch.state": "searching",
      requestSentAt: { $lt: threshold },
    })
      .select("orderId status tailor customer deliverySearch requestSentAt currentSearchRadius pickupPartner dropoffPartner")
      .limit(20);

    for (const order of stuckOrders) {
      const cycle = order.deliverySearch?.cycle;
      const phaseStatuses = cycle === "pickup" ? PICKUP_PHASE_STATUSES : DROPOFF_PHASE_STATUSES;
      const partner = cycle === "pickup" ? order.pickupPartner : order.dropoffPartner;

      // Search no longer relevant (partner found, order moved on) → close it quietly
      if (!cycle || partner || !phaseStatuses.includes(order.status)) {
        await Order.updateOne(
          { _id: order._id },
          { $set: { "deliverySearch.state": "idle", "deliverySearch.updatedAt": new Date() } }
        );
        continue;
      }

      // Claim this tick atomically so parallel servers don't double-broadcast
      const claimed = await Order.updateOne(
        { _id: order._id, requestSentAt: order.requestSentAt, "deliverySearch.state": "searching" },
        { $set: { requestSentAt: new Date() } }
      );
      if (claimed.modifiedCount === 0) continue;

      const currentRadius = order.currentSearchRadius || baseRadius;
      if (currentRadius < maxRadius) {
        const nextRadius = Math.min(currentRadius + RADIUS_STEP_M, maxRadius);
        console.log(`⏳ [Cron] ${order.orderId}: no ${cycle} partner yet, widening search to ${nextRadius / 1000}km`);
        await exports.autoAssignDelivery(order._id, cycle, { radiusM: nextRadius });
      } else {
        await exports.escalateDeliverySearch(order._id, cycle, `no delivery partner accepted within ${maxRadius / 1000} km`);
      }
    }
  } catch (error) {
    console.error("❌ Error in expandStuckDeliverySearches:", error);
  }
};

/** Marks the search as escalated, alerts admins (once) and updates the customer/tailor UI. */
exports.escalateDeliverySearch = async (orderId, cycle, reason) => {
  const order = await Order.findById(orderId);
  if (!order) return;
  setSearchState(order, cycle, "escalated");
  order.trackingHistory.push({
    status: "searching-delivery-partner",
    message: "No delivery partner accepted yet. Our team has been asked to assign one.",
    timestamp: new Date(),
  });
  await order.save();

  const { escalateDeliveryNow } = require("./assignmentEscalation.js");
  await escalateDeliveryNow(order._id, cycle, reason);
  emitDeliveryState(order);
};

/** Cycle whose partner search can be (re)started right now, or null. */
exports.searchableCycle = (order) => {
  if (PICKUP_PHASE_STATUSES.includes(order.status) && !order.pickupPartner && order.fabricDeliveryPreference === "partner") {
    return "pickup";
  }
  if (
    DROPOFF_PHASE_STATUSES.includes(order.status) &&
    !order.dropoffPartner &&
    // "manual" = tailor asked the admin to pick a partner; partners can't self-claim those
    !["self", "tailor", "shiprocket", "manual"].includes(order.deliveryMethod)
  ) {
    return "dropoff";
  }
  return null;
};
