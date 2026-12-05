/**
 * Single source of truth for bridal booking totals.
 * total = stitching + fabric + platform fee + visit charge + adjustment
 * advance = total × advance% (rounded); remaining = total − advance
 */
const computeBridalPricing = ({ items = [], platformFee = 0, visitCharge = 0, adjustment = 0, advancePercentage = 30 }) => {
  let stitchingTotal = 0;
  let fabricTotal = 0;
  for (const it of items) {
    const qty = Number(it.quantity) || 0;
    stitchingTotal += (Number(it.unitPrice) || 0) * qty;
    if (it.fabricSource === "tailor") fabricTotal += (Number(it.fabricPrice) || 0) * qty;
  }
  const pf = Math.max(0, Number(platformFee) || 0);
  const vc = Math.max(0, Number(visitCharge) || 0);
  const adj = Number(adjustment) || 0;
  const totalAmount = Math.max(0, Math.round(stitchingTotal + fabricTotal + pf + vc + adj));
  const pct = Math.min(100, Math.max(0, Number(advancePercentage) || 0));
  const advanceAmount = Math.round((totalAmount * pct) / 100);
  return {
    stitchingTotal,
    fabricTotal,
    platformFee: pf,
    visitCharge: vc,
    adjustment: adj,
    totalAmount,
    advancePercentage: pct,
    advanceAmount,
    remainingAmount: totalAmount - advanceAmount,
  };
};

/** Today's date (YYYY-MM-DD) in India time — bookings compare against this */
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const isDateStr = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

module.exports = { computeBridalPricing, todayIST, isDateStr };
