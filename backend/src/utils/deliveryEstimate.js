/**
 * Expected delivery date of an order — one rule for the customer and the tailor apps.
 *
 * - An order that stores `expectedDeliveryDate` (alteration / custom design quotes,
 *   bulk orders) uses it as is.
 * - Otherwise: accepted date (or placed date) + days for the item's delivery type
 *   (premium 7, express 10, standard 15) — the same rule the customer tracking page shows.
 */
const DELIVERY_DAYS = { premium: 7, express: 10, standard: 15 };

/** "5", "2-3 Days", "1 week" → whole days (upper bound of a range), or null */
function parseEstimatedDays(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? Math.ceil(value) : null;
  const text = String(value).toLowerCase();
  const numbers = (text.match(/\d+(\.\d+)?/g) || []).map(Number).filter((n) => n > 0);
  if (!numbers.length) return null;
  const n = Math.max(...numbers);
  if (/week/.test(text)) return Math.ceil(n * 7);
  if (/month/.test(text)) return Math.ceil(n * 30);
  if (/hour|hr/.test(text)) return Math.max(1, Math.ceil(n / 24));
  return Math.ceil(n);
}

function addDays(base, days) {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function getExpectedDeliveryDate(order) {
  if (!order) return null;
  if (order.expectedDeliveryDate) return new Date(order.expectedDeliveryDate);
  const base = order.acceptedAt || order.createdAt;
  if (!base) return null;
  const type = order.items?.[0]?.deliveryType || "standard";
  return addDays(base, DELIVERY_DAYS[type] || DELIVERY_DAYS.standard);
}

module.exports = { DELIVERY_DAYS, parseEstimatedDays, addDays, getExpectedDeliveryDate };
