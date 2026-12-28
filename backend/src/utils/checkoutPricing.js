const mongoose = require("mongoose");
const axios = require("axios");
const { getDistanceFromLatLonInKm } = require("./haversine.js");

/**
 * Calculates road distance in km using Google Maps Distance Matrix API with automatic fallback to Haversine
 */
async function getRoadDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (apiKey && apiKey !== 'your_google_maps_api_key' && apiKey !== 'your_backend_google_maps_api_key_here') {
    try {
      const response = await axios.get('https://maps.googleapis.com/maps/api/distancematrix/json', {
        params: {
          origins: `${lat1},${lon1}`,
          destinations: `${lat2},${lon2}`,
          mode: 'driving',
          key: apiKey
        },
        timeout: 3000 // fast timeout to keep checkout instant
      });

      const data = response.data;
      if (data.status === 'OK' && data.rows?.[0]?.elements?.[0]?.status === 'OK') {
        const distanceMeters = data.rows[0].elements[0].distance.value;
        const km = Number((distanceMeters / 1000).toFixed(2));
        console.log(`🗺️ [Google Distance Matrix] Road distance: ${km} km (${lat1},${lon1} -> ${lat2},${lon2})`);
        return km;
      }
    } catch (err) {
      console.warn(`⚠️ [Google Distance Matrix] Failed, falling back to Haversine:`, err.message);
    }
  }

  // Fallback to Haversine formula
  return getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2);
}

/**
 * Same formula customer is charged for home measurement visit (Admin → visitFee).
 * Executive payout must use this (locked on order at create).
 */
function computeVisitFee(distanceKm, visitSettings = {}) {
  const baseFee = Number(visitSettings.baseFee) || 0;
  const perKmFee = Number(visitSettings.perKmFee) || 0;
  const freeKm = Number(visitSettings.freeKm) || 0;
  // maxFee 0 = "no cap" (admin choice); only fall back to 299 when it was never configured
  const maxFee = visitSettings.maxFee == null || visitSettings.maxFee === ""
    ? 299
    : Number(visitSettings.maxFee) || 0;
  const km = Math.max(0, Number(distanceKm) || 0);

  if (baseFee <= 0 && perKmFee <= 0) return 0;
  if (km <= freeKm) return Math.round(baseFee);
  const calculated = Math.round(baseFee + (km - freeKm) * perKmFee);
  return maxFee > 0 ? Math.min(calculated, maxFee) : calculated;
}

/**
 * One definition of "this item needs a home measurement visit", shared by pricing,
 * order creation and the price-summary endpoint (all the flag variants the apps send).
 */
function isHomeMeasurementItem(item) {
  if (!item) return false;
  return !!(
    item.isTailorAtHome ||
    item.configuration?.isTailorAtHome ||
    item.measurements?.type === "home" ||
    item.measurements?.option === "visit" ||
    item.configuration?.measurements?.type === "home" ||
    item.configuration?.measurements?.option === "visit"
  );
}

/**
 * Single source of truth for checkout totals (matches Bill Details on customer app).
 * Measurement visit fee is charged ONCE per order, scaled accurately with distance.
 */
async function computeCheckoutPricing(items, deliveryAddress, isCartCheckout, settings, customerMembership = null) {
  const visitSettings = settings.visitFee || { baseFee: 150, perKmFee: 20, freeKm: 3 };
  const deliveryRates = settings.deliveryRates || { baseFee: 20, perKmRate: 10 };
  const platformFeePercentage = settings.walletConfig?.platformFeePercentage ?? 5;
  const gstPercentage = settings.pricing?.gstPercentage ?? 5;
  const freeDeliveryMinOrder =
    settings.pricing?.freeDeliveryMinOrder != null
      ? Number(settings.pricing.freeDeliveryMinOrder)
      : 999;

  let totalBase = 0;
  let totalAddons = 0;
  let totalFabric = 0;
  let totalTailorAtHome = 0;
  let orderDeliveryFee = 0;
  let freeDeliveryApplied = false;
  let actualDeliveryCost = 0; // what delivery partners should earn (never zeroed by free-delivery promo)
  let pickupDeliveryCost = 0;
  let dropoffDeliveryCost = 0;
  let distanceKm = 0;
  let maxDistanceKm = 0;

  let uLat = null;
  let uLng = null;
  if (deliveryAddress?.location?.coordinates?.length >= 2) {
    uLng = deliveryAddress.location.coordinates[0];
    uLat = deliveryAddress.location.coordinates[1];
  }

  if (isCartCheckout) {
    totalBase = items.reduce(
      (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
      0
    );

    const firstItem = items[0];
    let tLat = null;
    let tLng = null;

    if (firstItem?.tailor?.location?.coordinates?.length >= 2) {
      tLng = firstItem.tailor.location.coordinates[0];
      tLat = firstItem.tailor.location.coordinates[1];
    }

    orderDeliveryFee = Number(deliveryRates.baseFee) || 0;
    if (uLat != null && uLng != null && tLat != null && tLng != null) {
      distanceKm = await getRoadDistanceKm(uLat, uLng, tLat, tLng);
      if (distanceKm > 0) {
        orderDeliveryFee = Math.round(
          Number(deliveryRates.baseFee) + distanceKm * Number(deliveryRates.perKmRate)
        );
      }
    }
    actualDeliveryCost = orderDeliveryFee;
    dropoffDeliveryCost = orderDeliveryFee;

    // Free delivery for customer when merchandise meets threshold or membership grants it
    // (partner cost still tracked in actualDeliveryCost)
    if ((freeDeliveryMinOrder > 0 && totalBase >= freeDeliveryMinOrder) || customerMembership?.freeDelivery) {
      orderDeliveryFee = 0;
      freeDeliveryApplied = true;
    }
  } else {
    let pickupTrips = 0;
    let deliveryTrips = 0;
    let hasHomeMeasurement = false;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const itemBase = Number(item.pricing?.base) || 0;
      const itemAddons = Number(item.pricing?.addons) || 0;
      const itemFabric = Number(item.pricing?.fabric) || 0;

      let distanceKm = 0;
      let tLat = null;
      let tLng = null;

      if (item.serviceDetails?.tailorCoordinates?.length >= 2) {
        tLng = item.serviceDetails.tailorCoordinates[0];
        tLat = item.serviceDetails.tailorCoordinates[1];
      }

      if (uLat != null && uLng != null && tLat != null && tLng != null) {
        distanceKm = await getRoadDistanceKm(uLat, uLng, tLat, tLng);
        if (distanceKm > maxDistanceKm) maxDistanceKm = distanceKm;
      }

      // Check if any service in the order requested home measurement
      if (isHomeMeasurementItem(item)) {
        hasHomeMeasurement = true;
      }

      totalBase += itemBase;
      totalAddons += itemAddons;
      totalFabric += itemFabric;

      if (item.configuration?.fabricSource === "customer" || item.fabricSource === "customer") {
        pickupTrips = 1;
      }

      if (
        (item.configuration?.deliveryType && item.configuration.deliveryType !== "self") ||
        (item.deliveryType && item.deliveryType !== "self")
      ) {
        deliveryTrips = 1;
      }
    }

    // ═══ SINGLE VISIT FEE FOR THE ORDER (Distance Based) ═══
    if (hasHomeMeasurement) {
      totalTailorAtHome = computeVisitFee(maxDistanceKm, visitSettings);
    } else {
      totalTailorAtHome = 0;
    }

    const totalTrips = pickupTrips + deliveryTrips;

    if (totalTrips > 0) {
      const perTrip =
        maxDistanceKm > 0
          ? Math.round(
              Number(deliveryRates.baseFee) + maxDistanceKm * Number(deliveryRates.perKmRate)
            )
          : Math.round(Number(deliveryRates.baseFee) || 0);
      if (pickupTrips > 0) pickupDeliveryCost = perTrip * pickupTrips;
      if (deliveryTrips > 0) dropoffDeliveryCost = perTrip * deliveryTrips;
      actualDeliveryCost = pickupDeliveryCost + dropoffDeliveryCost;
      orderDeliveryFee = actualDeliveryCost;
    }

    const merchandiseSubtotal = totalBase + totalAddons + totalFabric + totalTailorAtHome;
    if ((freeDeliveryMinOrder > 0 && merchandiseSubtotal >= freeDeliveryMinOrder) || customerMembership?.freeDelivery) {
      orderDeliveryFee = 0;
      freeDeliveryApplied = true;
    }
  }

  const finalDistanceKm = isCartCheckout ? distanceKm : maxDistanceKm;

  // Platform fee on stitching + style addons only (not fabric / visit / delivery / GST)
  const platformFeeAmount = Math.round(
    (totalBase + totalAddons) * (platformFeePercentage / 100)
  );

  // Membership discount (on stitching + addons). Applied BEFORE GST so tax is charged
  // on the discounted value, not on money the customer never pays.
  // Capped at the platform fee: the discount comes out of the platform's own share, so
  // the customer never pays less than the tailor's price (tailorEarning = base + addons).
  const rawMembershipDiscount = customerMembership?.discountPercentage
    ? Math.round((totalBase + totalAddons) * (Number(customerMembership.discountPercentage) / 100))
    : 0;
  const membershipDiscount = Math.min(rawMembershipDiscount, platformFeeAmount);

  const taxableAmount = Math.max(
    0,
    totalBase + totalAddons + totalFabric + totalTailorAtHome + platformFeeAmount - membershipDiscount
  );
  const totalTaxes = Math.round(taxableAmount * (gstPercentage / 100));

  // Grand total customer pays (delivery fee may be 0 if free-delivery promo or membership)
  const finalTotal = Math.max(0, Math.round(
    totalBase +
      totalAddons +
      totalFabric +
      totalTailorAtHome +
      platformFeeAmount +
      totalTaxes +
      orderDeliveryFee -
      membershipDiscount
  ));

  // Sanity: components must recombine to total
  const recomposed =
    Math.round(totalBase) +
    Math.round(totalAddons) +
    Math.round(totalFabric) +
    Math.round(totalTailorAtHome) +
    platformFeeAmount +
    totalTaxes +
    Math.round(orderDeliveryFee) -
    membershipDiscount;
  if (recomposed !== finalTotal) {
    console.warn(
      `[checkoutPricing] recompose mismatch: recomposed=${recomposed} finalTotal=${finalTotal}`
    );
  }

  return {
    total: finalTotal,
    base: Math.round(totalBase),
    taxes: totalTaxes,
    delivery: Math.round(orderDeliveryFee),
    actualDeliveryCost: Math.round(actualDeliveryCost),
    pickupDeliveryCost: Math.round(pickupDeliveryCost),
    dropoffDeliveryCost: Math.round(dropoffDeliveryCost),
    addons: Math.round(totalAddons),
    tailorAtHome: Math.round(totalTailorAtHome),
    fabric: Math.round(totalFabric),
    platformFee: platformFeeAmount,
    platformFeePercentage,
    gstPercentage,
    subtotalBeforeTax: Math.round(taxableAmount),
    distanceKm: Number((finalDistanceKm || 0).toFixed(2)),
    freeDeliveryApplied,
    freeDeliveryMinOrder,
    membershipDiscount,
    isMembershipPerkApplied: !!(customerMembership && (customerMembership.freeDelivery || customerMembership.discountPercentage > 0)),
  };
}

/** Pieces of one line. The same rule must price the order and store it. */
const cleanQuantity = (q) => Math.min(50, Math.max(1, Math.floor(Number(q) || 1)));

/**
 * Price of one design option. The catalog price wins over whatever the client sent;
 * options that are switched off (or are only a name) cost nothing.
 */
async function customizationUnitPrice(c) {
  if (!c || typeof c !== "object" || !c.enabled) return 0;
  const addonId = c.addonId || c._id || c.id;
  if (addonId && mongoose.Types.ObjectId.isValid(addonId)) {
    const doc = await require("../models/StyleAddon.js").findById(addonId).select("price").lean();
    if (Number(doc?.price) > 0) return Number(doc.price);
  }
  return Math.max(0, Number(c.price) || 0);
}

/**
 * Build checkout-shaped items from POST /orders body for server-side repricing.
 */
async function enrichOrderItemsForPricing(items, options = {}) {
  const orderLevelHomeMeasurement = !!options.isMeasurementHome;
  const Service = require("../models/Service.js");
  const Product = require("../models/Product.js");
  const Tailor = require("../models/Tailor.js");
  const StyleAddon = require("../models/StyleAddon.js");

  const enriched = [];
  for (const item of items) {
    if (item.product) {
      enriched.push(item);
      continue;
    }
    const serviceId = item.service || item.serviceDetails?.id || item.serviceDetails?._id;
    if (!serviceId) continue;

    let svc = null;
    if (mongoose.Types.ObjectId.isValid(serviceId)) {
      svc = await Service.findById(serviceId).lean();
    }
    // Service.tailor is a ref to the Tailor profile model _id (not User._id)
    const tailorProfileId = svc?.tailor || item.serviceDetails?.tailorId || item.serviceDetails?.tailor;
    let tailorProfile = null;
    if (tailorProfileId && mongoose.Types.ObjectId.isValid(tailorProfileId)) {
      // First try as Tailor profile _id
      tailorProfile = await Tailor.findById(tailorProfileId).lean();
      // Fallback: maybe it's a User._id
      if (!tailorProfile) {
        tailorProfile = await Tailor.findOne({ user: tailorProfileId }).lean();
      }
    }

    const selectedFabric = item.selectedFabric || item.configuration?.selectedFabric;
    let fabricPrice = 0;
    if (selectedFabric) {
      const fabricId =
        typeof selectedFabric === "object"
          ? selectedFabric._id || selectedFabric.id
          : selectedFabric;
      if (fabricId && mongoose.Types.ObjectId.isValid(fabricId)) {
        const fabric = await Product.findById(fabricId).lean();
        fabricPrice = Number(fabric?.price) || Number(selectedFabric?.price) || 0;
      } else if (typeof selectedFabric === "object" && Number(selectedFabric.price) > 0) {
        fabricPrice = Number(selectedFabric.price);
      }
    }

    const addons = item.addons || item.styleAddons || item.configuration?.addons;
    let addonsTotal = 0;
    if (Array.isArray(addons) && addons.length > 0) {
      for (const a of addons) {
        const addonId = typeof a === "string" ? a : a?._id || a?.id || a?.addon;
        if (addonId && mongoose.Types.ObjectId.isValid(addonId)) {
          const addonDoc = await StyleAddon.findById(addonId).lean();
          if (addonDoc && Number(addonDoc.price) > 0) {
            addonsTotal += Number(addonDoc.price);
          }
        } else if (typeof a === "object" && a !== null && Number(a.price) > 0) {
          // Fallback only if it's a dynamic text-based addon without an ID
          addonsTotal += Number(a.price);
        }
      }
    } else if (Number(item.pricing?.addons) > 0) {
      addonsTotal = Number(item.pricing.addons);
    }

    // Include customization price additions
    const custs = item.customizations || item.configuration?.customizations;
    if (custs && typeof custs === 'object') {
      for (const c of Object.values(custs)) {
        addonsTotal += await customizationUnitPrice(c);
      }
    } else if (Number(item.pricing?.customizations) > 0) {
      addonsTotal += Number(item.pricing.customizations);
    }

    const basePrice =
      Number(svc?.basePrice) ||
      Number(item.pricing?.base) ||
      Number(item.price) ||
      0;

    const isTailorAtHome = orderLevelHomeMeasurement || isHomeMeasurementItem(item);

    const fabricSource =
      item.fabricSource || item.configuration?.fabricSource || "customer";

    const deliveryType =
      item.deliveryType || item.configuration?.deliveryType || "standard";

    const tailorCoordinates =
      tailorProfile?.location?.coordinates || item.serviceDetails?.tailorCoordinates;

    // Each garment is stitched (and its add-ons / fabric supplied) once per piece; the
    // tailor app shows (price + add-ons) × quantity, so charge the same here.
    const qty = cleanQuantity(item.quantity);

    enriched.push({
      pricing: {
        base: basePrice * qty,
        addons: addonsTotal * qty,
        fabric: fabricPrice * qty,
        tailorAtHome: Number(item.pricing?.tailorAtHome) || 0,
      },
      configuration: {
        isTailorAtHome,
        fabricSource,
        deliveryType,
      },
      serviceDetails: {
        tailorCoordinates,
      },
    });
  }
  return enriched;
}

/**
 * Store / cart checkout: replace client-sent unit prices with the catalog Product.price
 * so totals (and what Razorpay charges) can't be lowered from the client.
 * Items that don't resolve to a Product (alteration / custom-design placeholders) are left as-is.
 */
async function repriceCartItems(items) {
  const Product = require("../models/Product.js");
  const idOf = (item) => {
    const raw = item?.product?._id || item?.product?.id || item?.product || item?.productId || item?._id || item?.id;
    return raw && mongoose.Types.ObjectId.isValid(String(raw)) ? String(raw) : null;
  };
  const ids = [...new Set((items || []).map(idOf).filter(Boolean))];
  if (!ids.length) return items || [];
  const products = await Product.find({ _id: { $in: ids } }).select("price").lean();
  const priceById = new Map(products.map((p) => [String(p._id), Number(p.price) || 0]));
  return (items || []).map((item) => {
    const id = idOf(item);
    const quantity = cleanQuantity(item?.quantity);
    if (id && priceById.has(id)) return { ...item, quantity, price: priceById.get(id) };
    return { ...item, quantity };
  });
}

/** Admin default when walletConfig.advancePercentage is not configured (matches Settings schema default). */
const DEFAULT_ADVANCE_PCT = 30;

/**
 * THE advance rule (single source of truth — checkout screens, createOrder, tailor accept and
 * earnings all use it): store / ready-made items are paid in full up front; stitching
 * services pay the admin-configured advance %.
 */
function resolveAdvancePct(settings, { isCartCheckout = false, isReadyMade = false } = {}) {
  if (isCartCheckout || isReadyMade) return 100;
  return Number(settings?.walletConfig?.advancePercentage) || DEFAULT_ADVANCE_PCT;
}

function splitAdvanceRemaining(total, advancePercentage) {
  const pct = Math.min(100, Math.max(0, Number(advancePercentage) || 0));
  const totalInt = Math.round(Number(total) || 0);
  if (pct >= 100) {
    return { advanceAmount: totalInt, remainingAmount: 0 };
  }
  const advanceAmount = Math.round(totalInt * (pct / 100));
  return {
    advanceAmount,
    remainingAmount: totalInt - advanceAmount,
  };
}

module.exports = {
  computeCheckoutPricing,
  enrichOrderItemsForPricing,
  splitAdvanceRemaining,
  resolveAdvancePct,
  DEFAULT_ADVANCE_PCT,
  computeVisitFee,
  getRoadDistanceKm,
  isHomeMeasurementItem,
  repriceCartItems,
  cleanQuantity,
  customizationUnitPrice,
};

