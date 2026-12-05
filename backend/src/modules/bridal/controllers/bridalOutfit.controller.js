const BridalOutfit = require("../../../models/BridalOutfit.js");
const Settings = require("../../../models/Settings.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");

const slugKey = (label) =>
  String(label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// Keep only well-formed form rows; derive missing keys from labels
const sanitizeMeasurementFields = (fields) => {
  if (!Array.isArray(fields)) return [];
  const seen = new Set();
  return fields
    .map((f, i) => {
      const type = f?.type === "heading" ? "heading" : "field";
      const label = String(f?.label || "").trim();
      if (!label) return null;
      let key = String(f?.key || "").trim() || slugKey(label) || `${type}_${i}`;
      while (seen.has(key)) key = `${key}_${i}`;
      seen.add(key);
      return {
        type,
        key,
        label,
        placeholder: String(f?.placeholder || ""),
        isRequired: type === "heading" ? false : f?.isRequired !== false,
      };
    })
    .filter(Boolean);
};

const pickOutfitFields = (body) => {
  const data = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.description !== undefined) data.description = String(body.description || "").trim();
  if (body.images !== undefined) {
    data.images = (Array.isArray(body.images) ? body.images : [body.images]).filter(
      (u) => typeof u === "string" && u.trim()
    );
  }
  if (body.price !== undefined) data.price = Number(body.price);
  if (body.deliveryTime !== undefined) data.deliveryTime = String(body.deliveryTime || "").trim();
  if (body.measurementFields !== undefined) data.measurementFields = sanitizeMeasurementFields(body.measurementFields);
  if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  return data;
};

const getBridalConfig = async () => {
  const settings = await Settings.getSettings();
  const cfg = settings.bridalConfig || {};
  return {
    advancePercentage: Number.isFinite(cfg.advancePercentage) ? cfg.advancePercentage : 30,
    platformFee: Number.isFinite(cfg.platformFee) ? cfg.platformFee : 0,
  };
};
exports.getBridalConfig = getBridalConfig;

/**
 * @desc    List active bridal outfits (customer catalog)
 * @route   GET /api/v1/bridal/outfits
 * @access  Public
 */
exports.getActiveOutfits = asyncHandler(async (req, res) => {
  const outfits = await BridalOutfit.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 });
  res.status(200).json({ success: true, count: outfits.length, data: outfits });
});

/**
 * @desc    Single active bridal outfit
 * @route   GET /api/v1/bridal/outfits/:id
 * @access  Public
 */
exports.getOutfit = asyncHandler(async (req, res, next) => {
  const outfit = await BridalOutfit.findOne({ _id: req.params.id, isActive: true });
  if (!outfit) return next(new ErrorResponse("Bridal outfit not found", 404));
  res.status(200).json({ success: true, data: outfit });
});

/**
 * @desc    Bridal pricing config (advance %, platform fee)
 * @route   GET /api/v1/bridal/config
 * @access  Public
 */
exports.getConfig = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: await getBridalConfig() });
});

/**
 * @desc    List all bridal outfits incl. inactive
 * @route   GET /api/v1/bridal/admin/outfits
 * @access  Admin
 */
exports.adminGetOutfits = asyncHandler(async (req, res) => {
  const outfits = await BridalOutfit.find().sort({ sortOrder: 1, createdAt: -1 });
  res.status(200).json({ success: true, count: outfits.length, data: outfits });
});

/**
 * @desc    Create bridal outfit
 * @route   POST /api/v1/bridal/admin/outfits
 * @access  Admin
 */
exports.adminCreateOutfit = asyncHandler(async (req, res, next) => {
  const data = pickOutfitFields(req.body);
  if (!data.name) return next(new ErrorResponse("Outfit name is required", 400));
  if (!Number.isFinite(data.price) || data.price < 0) return next(new ErrorResponse("Valid price is required", 400));
  const outfit = await BridalOutfit.create(data);
  res.status(201).json({ success: true, data: outfit });
});

/**
 * @desc    Update bridal outfit (partial)
 * @route   PUT /api/v1/bridal/admin/outfits/:id
 * @access  Admin
 */
exports.adminUpdateOutfit = asyncHandler(async (req, res, next) => {
  const data = pickOutfitFields(req.body);
  if (data.name !== undefined && !data.name) return next(new ErrorResponse("Outfit name is required", 400));
  if (data.price !== undefined && (!Number.isFinite(data.price) || data.price < 0)) {
    return next(new ErrorResponse("Valid price is required", 400));
  }
  if (Object.keys(data).length === 0) return next(new ErrorResponse("No valid fields to update", 400));

  const outfit = await BridalOutfit.findByIdAndUpdate(
    req.params.id,
    { $set: data },
    { new: true, runValidators: true }
  );
  if (!outfit) return next(new ErrorResponse("Bridal outfit not found", 404));
  res.status(200).json({ success: true, data: outfit });
});

/**
 * @desc    Delete bridal outfit
 * @route   DELETE /api/v1/bridal/admin/outfits/:id
 * @access  Admin
 */
exports.adminDeleteOutfit = asyncHandler(async (req, res, next) => {
  const outfit = await BridalOutfit.findById(req.params.id);
  if (!outfit) return next(new ErrorResponse("Bridal outfit not found", 404));
  await outfit.deleteOne();
  res.status(200).json({ success: true, data: {} });
});
