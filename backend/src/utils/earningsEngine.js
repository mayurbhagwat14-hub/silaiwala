const WalletTransaction = require("../models/WalletTransaction.js");
const Tailor = require("../models/Tailor.js");
const Order = require("../models/Order.js");
const Settings = require("../models/Settings.js");
const mongoose = require("mongoose");

/**
 * Tailor merchandise = stitching base + style addons (excludes fabric, visit, fees, GST, delivery).
 */
/** Paid design options (neck, sleeves…) the customer was charged for on one piece. */
function customizationsPrice(customizations) {
  if (!customizations || typeof customizations !== "object") return 0;
  return Object.values(customizations).reduce(
    (sum, c) => sum + (c && c.enabled ? Math.max(0, Number(c.price) || 0) : 0),
    0
  );
}

function computeTailorMerchandise(order) {
  if (!order?.items?.length) return 0;
  return Math.round(
    order.items.reduce((sum, item) => {
      const qty = Number(item.quantity) || 1;
      const base = Number(item.price) || 0;
      let addons = 0;
      if (Array.isArray(item.styleAddons)) {
        for (const a of item.styleAddons) {
          addons += Number(a?.price) || 0;
        }
      }
      addons += customizationsPrice(item.customizations);
      return sum + (base + addons) * qty;
    }, 0)
  );
}

/**
 * Platform commission on the tailor's price (₹). Uses the rate locked on the order, never the
 * tailor's current rate. Orders from before commission existed have no rate, so it is 0.
 */
function computeTailorCommission(order) {
  const pct = Math.min(100, Math.max(0, Number(order?.tailorCommissionPercentage) || 0));
  return Math.round(computeTailorMerchandise(order) * (pct / 100));
}

/** What the tailor actually receives: merchandise − platform commission. */
function computeTailorPayout(order) {
  return computeTailorMerchandise(order) - computeTailorCommission(order);
}

const LEGACY_DEFAULT_COMMISSION = 20;

/**
 * The commission rates that apply to a tailor right now. Order of priority:
 * plan rate (while the plan runs) → rate set by admin for this tailor → global default.
 * An admin edit clears the plan rate, so the latest admin decision always wins.
 * @returns {{ stitching: number, readymade: number, source: "plan"|"own"|"default" }}
 */
function resolveTailorCommission(profile, settings) {
  const planRate = profile?.planCommissionPercentage;
  if (planRate != null && profile.planExpiryDate && new Date(profile.planExpiryDate) > new Date()) {
    return { stitching: planRate, readymade: planRate, source: "plan" };
  }
  const own = profile?.commissionPercentage;
  // 20 without the flag was filled in automatically on older profiles, nobody chose it
  if (own != null && (profile.commissionIsCustom || own !== LEGACY_DEFAULT_COMMISSION)) {
    return { stitching: own, readymade: own, source: "own" };
  }
  return {
    stitching: settings?.commissions?.stitchingPercentage ?? 15,
    readymade: settings?.commissions?.readymadePercentage ?? 10,
    source: "default",
  };
}

/**
 * Lock the tailor's current commission rate on the order (order creation / tailor change).
 * Later changes to the tailor's rate only affect new orders. Mutates the order, does not save.
 */
async function lockTailorCommission(order) {
  const profile = await Tailor.findOne({ user: order.tailor?._id || order.tailor })
    .select("commissionPercentage commissionIsCustom planCommissionPercentage planExpiryDate");
  if (profile) {
    const rates = resolveTailorCommission(profile, await Settings.getSettings());
    const isReadymade = order.items?.length > 0 && order.items.every((i) => i.product && !i.service);
    order.tailorCommissionPercentage = isReadymade ? rates.readymade : rates.stitching;
  } else {
    order.tailorCommissionPercentage = 0; // platform's own order (no tailor profile)
  }
  order.tailorCommissionAmount = computeTailorCommission(order);
  order.tailorEarning = computeTailorPayout(order);
}

/**
 * Total delivery partner budget for this order (never use customer deliveryFee when free delivery).
 */
function computeDeliveryBudget(order) {
  const actual = Number(order.actualDeliveryCost);
  if (Number.isFinite(actual) && actual > 0) return Math.round(actual);

  const pickup = Math.round(Number(order.pickupDeliveryCost) || 0);
  const dropoff = Math.round(Number(order.dropoffDeliveryCost) || 0);
  if (pickup + dropoff > 0) return pickup + dropoff;

  const stored = Number(order.deliveryPartnerEarning);
  if (Number.isFinite(stored) && stored > 0) return Math.round(stored);

  return Math.round(Number(order.deliveryEarnings) || Number(order.deliveryFee) || 0);
}

/**
 * Phase payout amount for fabric pickup vs final dropoff.
 */
function computePhaseDeliveryEarning(order, phase) {
  const pickup = Math.round(Number(order.pickupDeliveryCost) || 0);
  const dropoff = Math.round(Number(order.dropoffDeliveryCost) || 0);
  const budget = computeDeliveryBudget(order);

  if (phase === "pickup" || phase === "fabric-delivered") {
    if (pickup > 0) return pickup;
    // Legacy orders: split 50/50 when both trips exist
    if (order.fabricPickupRequired && dropoff === 0 && budget > 0) {
      return Math.round(budget / 2);
    }
    return pickup;
  }

  // dropoff / delivered
  if (dropoff > 0) return dropoff;
  if (order.fabricPickupRequired && pickup === 0 && budget > 0) {
    return Math.round(budget / 2);
  }
  if (pickup > 0 && dropoff === 0 && budget > pickup) {
    return budget - pickup;
  }
  return budget > 0 ? budget : Math.round(Number(order.deliveryFee) || 0);
}

/** Suffix for wallet entries, so the tailor sees why the credit is below their price. */
function commissionNote(order) {
  return computeTailorCommission(order) > 0 ? ` (after ${order.tailorCommissionPercentage}% platform commission)` : "";
}

/** Match any prior wallet credit for the same delivery phase (status + complete APIs). */
function phaseDeliveryTxQuery(orderId, partnerId, phase) {
  const isPickup = phase === "pickup" || phase === "fabric-delivered";
  const desc = isPickup
    ? /(Delivery payout for fabric-delivered|Earnings for Fabric Delivery|Earnings for Pickup of order)/i
    : /(Delivery payout for delivered|Earnings for Delivery of order)/i;
  return {
    user: partnerId,
    order: orderId,
    category: { $in: ["order_earnings", "delivery_earnings"] },
    description: desc,
  };
}

/**
 * Residual platform money after partner payouts.
 * Includes: tailor commission + platformFee + GST + fabric + customer delivery − coupon − free-delivery subsidy.
 */
function computePlatformNet(order) {
  const total = Math.round(Number(order.totalAmount) || 0);
  const tailor = computeTailorPayout(order);
  const delivery = computeDeliveryBudget(order);
  const measurement = Math.round(
    Number(order.measurementVisitFee) ||
      Number(order.measurementExecutiveEarning) ||
      0
  );
  return total - tailor - delivery - measurement;
}

/**
 * Distributes remaining tailor earnings upon successful delivery.
 * Delivery partner payouts are handled per-phase in delivery.controller.js.
 * Platform absorbs free-delivery subsidy and coupon discount (no silent loss to partners).
 */
const distributeEarnings = async (orderId) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const order = await Order.findById(orderId).session(session);
    if (!order || !["delivered", "product-delivered", "order-completed"].includes(order.status)) {
      throw new Error("Invalid order or order not delivered");
    }

    if (order.earningsSettled) {
      await session.abortTransaction();
      return;
    }

    if (order.paymentStatus !== "paid") {
      await session.abortTransaction();
      return;
    }

    const { tailor } = order;
    const deliveryBudget = computeDeliveryBudget(order);

    let tailorShare = computeTailorPayout(order);

    // Deduct advance already credited to tailor wallet
    let tailorAdvanceReceived = 0;
    if (order.advancePaymentStatus === "paid" && order.advancePaymentAmount > 0) {
      const existingAdvance = await WalletTransaction.findOne({
        user: tailor,
        order: orderId,
        category: "advance_payment",
        type: "credit",
      }).session(session);

      if (existingAdvance) {
        tailorAdvanceReceived = Math.round(Number(existingAdvance.amount) || 0);
      } else {
        // Same fraction the advance credit used (order.controller): what the customer actually
        // paid as advance on this order — never today's admin %, which may have changed since.
        const orderTotal = Number(order.totalAmount) || 0;
        const paidFraction = orderTotal > 0
          ? Math.min(1, (Number(order.advancePaymentAmount) || 0) / orderTotal)
          : 0;
        tailorAdvanceReceived = Math.round(tailorShare * paidFraction);
      }
      tailorShare = Math.max(0, tailorShare - tailorAdvanceReceived);
    }

    // Prevent duplicate tailor final settlement
    const existingFinal = await WalletTransaction.findOne({
      user: tailor,
      order: orderId,
      category: "order_earnings",
      type: "credit",
      description: new RegExp(`Final settlement for order`, "i"),
    }).session(session);

    if (!existingFinal && tailorShare > 0) {
      const credited = await Tailor.updateOne({ user: tailor }, { $inc: { walletBalance: tailorShare } }, { session });
      if (credited.matchedCount) {
        await WalletTransaction.create(
          [
            {
              user: tailor,
              amount: tailorShare,
              type: "credit",
              category: "order_earnings",
              order: orderId,
              description: `Final settlement for order ${order.orderId}${commissionNote(order)}`,
            },
          ],
          { session }
        );
      }
    }

    const totalTailorEarning = computeTailorPayout(order);
    const tailorCommission = computeTailorCommission(order);
    const measurementBudget = Math.round(
      Number(order.measurementVisitFee) ||
        Number(order.measurementExecutiveEarning) ||
        0
    );
    const platformNet = computePlatformNet(order);

    order.tailorEarning = totalTailorEarning;
    order.tailorCommissionAmount = tailorCommission;
    order.deliveryPartnerEarning = deliveryBudget;
    order.actualDeliveryCost = order.actualDeliveryCost || deliveryBudget;
    order.measurementExecutiveEarning =
      order.measurementExecutiveEarning || measurementBudget;
    // Never invent platformFee from totalAmount — keep checkout-locked commission
    order.netPlatformEarning = platformNet;
    order.earningsSettled = true;

    await order.save({ session });
    await session.commitTransaction();
    console.log(
      `Earnings distributed for order ${order.orderId}: tailor=₹${totalTailorEarning}, commission=₹${tailorCommission}, delivery=₹${deliveryBudget}, measurement=₹${measurementBudget}, platformFee=₹${order.platformFee || 0}, platformNet=₹${platformNet}`
    );
  } catch (error) {
    await session.abortTransaction();
    console.error("Earnings distribution failed:", error);
    throw error;
  } finally {
    session.endSession();
  }
};

module.exports = {
  distributeEarnings,
  customizationsPrice,
  computeTailorMerchandise,
  computeTailorCommission,
  computeTailorPayout,
  lockTailorCommission,
  resolveTailorCommission,
  commissionNote,
  computeDeliveryBudget,
  computePhaseDeliveryEarning,
  computePlatformNet,
  phaseDeliveryTxQuery,
};
