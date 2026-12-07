const mongoose = require("mongoose");

/**
 * Ready-made (store) stock rules.
 *
 * - Product with variants: stock is per size/color variant (product.stock is their sum).
 * - Product without variants: product.stock is used only when it is > 0;
 *   0 means "not tracked" (older products were created without stock), unless
 *   the tailor switched the product off with inStock: false.
 *
 * Stock is checked when the order is created and deducted once, when it is paid.
 */

const PLACEHOLDER_VALUES = new Set(["", "standard", "default", "free size", "one size"]);
const norm = (v) => String(v || "").trim().toLowerCase();

/** Cart sends "Standard"/"Default" when nothing was picked — treat those as empty. */
const cleanVariantValue = (v) => {
  const s = String(v || "").trim().slice(0, 40);
  return PLACEHOLDER_VALUES.has(s.toLowerCase()) ? "" : s;
};

const findVariant = (product, size, color) => {
  const variants = product?.variants || [];
  if (!variants.length) return null;
  const s = norm(size);
  const c = norm(color);
  const matches = variants.filter(
    (v) => (!s || norm(v.size) === s) && (!c || !v.color || norm(v.color) === c)
  );
  if (matches.length === 1) return matches[0];
  if (!s && !c && variants.length === 1) return variants[0];
  // Several colors for one size and no color chosen → the one with the most stock
  if (matches.length > 1) return [...matches].sort((a, b) => (b.stock || 0) - (a.stock || 0))[0];
  return null;
};

const productLabel = (p) => p?.name || p?.title || "This product";

/**
 * @param {Array<{product, quantity, selectedSize, selectedColor}>} items  product = id
 * @returns {Promise<string|null>} first problem, or null when everything is available
 */
async function checkStock(items) {
  const Product = require("../models/Product.js");
  const productItems = (items || []).filter((i) => i.product);
  if (!productItems.length) return null;

  const ids = [...new Set(productItems.map((i) => String(i.product)))].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const products = await Product.find({ _id: { $in: ids } }).select("name title stock inStock variants sizes").lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));

  // Same variant may appear on two lines — check the combined quantity
  const need = new Map();
  for (const it of productItems) {
    const p = byId.get(String(it.product));
    if (!p) return "A product in your cart is no longer available";
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    if (p.inStock === false) return `${productLabel(p)} is out of stock`;

    if (p.variants?.length) {
      const v = findVariant(p, it.selectedSize, it.selectedColor);
      if (!v) {
        return it.selectedSize
          ? `${productLabel(p)} is not available in size ${it.selectedSize}`
          : `Choose a size for ${productLabel(p)}`;
      }
      const key = `${p._id}:${v._id}`;
      need.set(key, { have: Number(v.stock) || 0, want: (need.get(key)?.want || 0) + qty, label: `${productLabel(p)}${v.size ? ` (${v.size})` : ""}` });
    } else if ((Number(p.stock) || 0) > 0) {
      const key = String(p._id);
      need.set(key, { have: Number(p.stock), want: (need.get(key)?.want || 0) + qty, label: productLabel(p) });
    }
  }

  for (const { have, want, label } of need.values()) {
    if (have <= 0) return `${label} is out of stock`;
    if (want > have) return `Only ${have} left of ${label}`;
  }
  return null;
}

/**
 * Deduct stock for a paid order (idempotent via order.stockDeducted).
 * Never throws: payment is already captured, so a shortfall is reported, not blocked.
 * @returns {Promise<string[]>} labels that could not be fully deducted (oversold)
 */
async function deductStockForOrder(order, session = null) {
  if (!order || order.stockDeducted) return [];
  const Product = require("../models/Product.js");
  const productItems = (order.items || []).filter((i) => i.product);
  if (!productItems.length) return [];

  const oversold = [];
  for (const it of productItems) {
    const pid = it.product?._id || it.product;
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    try {
      const p = await Product.findById(pid).select("name title stock variants").session(session).lean();
      if (!p) continue;
      if (p.variants?.length) {
        const v = findVariant(p, it.selectedSize, it.selectedColor);
        if (!v) {
          oversold.push(productLabel(p));
          continue;
        }
        const r = await Product.updateOne(
          { _id: p._id, variants: { $elemMatch: { _id: v._id, stock: { $gte: qty } } } },
          { $inc: { "variants.$.stock": -qty, stock: -qty } },
          { session }
        );
        if (!r.modifiedCount) oversold.push(`${productLabel(p)}${v.size ? ` (${v.size})` : ""}`);
        // Every variant sold out → hide "Add to cart" until the tailor restocks
        else await Product.updateOne({ _id: p._id, "variants.stock": { $not: { $gt: 0 } } }, { $set: { inStock: false } }, { session });
      } else if ((Number(p.stock) || 0) > 0) {
        const r = await Product.updateOne({ _id: p._id, stock: { $gte: qty } }, { $inc: { stock: -qty } }, { session });
        if (!r.modifiedCount) oversold.push(productLabel(p));
        else await Product.updateOne({ _id: p._id, stock: { $lte: 0 } }, { $set: { inStock: false } }, { session });
      }
    } catch (err) {
      console.error(`[stock] Could not deduct stock for ${pid} on ${order.orderId}:`, err.message);
      oversold.push(String(pid));
    }
  }
  order.stockDeducted = true;
  return oversold;
}

module.exports = { checkStock, deductStockForOrder, cleanVariantValue, findVariant };
