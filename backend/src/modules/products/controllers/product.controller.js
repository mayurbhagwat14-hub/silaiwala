const Product = require("../../../models/Product.js");
const Category = require("../../../models/Category.js");
const Review = require("../../../models/Review.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");
const { getCached } = require("../../../utils/cache.js");
const { PUBLIC_PRODUCT_FILTER } = require("../../../utils/catalogVisibility.js");

exports.getProducts = asyncHandler(async (req, res, next) => {
  const { category, search, minPrice, maxPrice, sort, lat, lng, radius = 20000, page = 1, limit = 10, productType = 'store_item', storeSection } = req.query;

  // Build param-inclusive cache key
  const paramKey = [category, search, minPrice, maxPrice, sort, lat, lng, radius, page, limit, productType, storeSection].join(':');
  const cacheKey = `cache:products:list:${paramKey}`;

  const result = await getCached(cacheKey, 120, async () => {
  let query = { productType, ...PUBLIC_PRODUCT_FILTER };
  
  if (storeSection) {
    query.storeSection = storeSection;
  }

  // 1. Geo-Spatial Search
  if (lat && lng) {
    const Tailor = require("../../../models/Tailor.js");
    const nearbyTailors = await Tailor.find({
      location: {
        $near: {
          $geometry: {
            type: "Point",
            coordinates: [parseFloat(lng), parseFloat(lat)],
          },
          $maxDistance: parseInt(radius),
        },
      },
      isAvailable: true
    }).select("_id");

    const nearbyIds = nearbyTailors.map(t => t._id);
    query.tailor = { $in: nearbyIds };
  }

  // 2. Advanced Search (Text Index)
  if (search) {
    query.$text = { $search: search };
  }

  // 3. Category Filtering (Support both ID and Name)
  if (category && category !== "All") {
    const mongoose = require("mongoose");
    if (mongoose.Types.ObjectId.isValid(category)) {
      query.category = category;
    } else {
      const categoryDoc = await Category.findOne({ name: category });
      if (categoryDoc) query.category = categoryDoc._id;
    }
  }

  // 4. Optimized Price Range
  if (minPrice || maxPrice) {
    query.price = {};
    if (minPrice) query.price.$gte = Number(minPrice);
    if (maxPrice) query.price.$lte = Number(maxPrice);
  }

  // 5. Pagination Logic
  const skip = (page - 1) * limit;

  let productQuery = Product.find(query)
    .populate("category", "name")
    .populate({
      path: "tailor",
      select: "shopName",
      populate: { path: "user", select: "name profileImage" }
    })
    .skip(skip)
    .limit(Number(limit));

  // 5. Senior Sorting Options
  if (sort) {
    const sortBy = sort.split(",").join(" ");
    productQuery = productQuery.sort(sortBy);
  } else {
    productQuery = productQuery.sort("-createdAt");
  }

  const [products, total] = await Promise.all([
    productQuery.lean(),
    Product.countDocuments(query)
  ]);

  return {
    total,
    page: Number(page),
    pages: Math.ceil(total / limit),
    count: products.length,
    data: products,
  };
  }); // end getCached

  res.status(200).json({
    success: true,
    ...result,
  });
});

exports.getProductDetails = asyncHandler(async (req, res, next) => {
  const product = await Product.findById(req.params.id)
    .populate("category", "name basePrice")
    .populate("tailor", "shopName profileImage bio")
    .lean();

  if (!product) {
    return next(new ErrorResponse("Product not found", 404));
  }

  const isPubliclyVisible =
    product.isActive &&
    (product.status === "approved" || product.status == null || product.status === undefined);
  if (!isPubliclyVisible) {
    return next(new ErrorResponse("Product not found", 404));
  }

  // Optimization: Fetch reviews and related products in parallel
  const [reviews, relatedProducts] = await Promise.all([
    Review.find({ targetId: product._id, targetType: "Product" })
      .populate("user", "name profileImage")
      .sort("-createdAt")
      .limit(5)
      .lean(),
    Product.find({ 
      category: product.category._id, 
      _id: { $ne: product._id },
      ...PUBLIC_PRODUCT_FILTER,
    })
      .limit(4)
      .select("name title price originalPrice image discount")
      .lean()
  ]);

  res.status(200).json({
    success: true,
    data: {
      ...product,
      reviews,
      relatedProducts
    },
  });
});

/**
 * @desc    Get featured products for Store Home
 * @route   GET /api/v1/products/featured
 * @access  Public
 */
exports.getFeaturedProducts = asyncHandler(async (req, res, next) => {
  const products = await getCached("cache:products:featured", 120, async () => {
    return await Product.find({ isFeatured: true, productType: 'store_item', ...PUBLIC_PRODUCT_FILTER })
      .populate("category", "name")
      .limit(8)
      .lean();
  });

  res.status(200).json({
    success: true,
    data: products,
  });
});

/**
 * @desc    Get all categories
 * @route   GET /api/v1/products/categories
 * @access  Public
 */
exports.getCategories = asyncHandler(async (req, res, next) => {
  const { parent, type } = req.query;
  // exact=true: match only the listed type(s), e.g. ?type=store_item&exact=true or ?type=product,fabric&exact=true
  const exact = req.query.exact === 'true';
  const cacheKey = `cache:categories:list:${parent || 'all'}:${type || 'all'}:${exact ? 'exact' : 'grouped'}`;

  const categories = await getCached(cacheKey, 120, async () => {
    let query = { isActive: true };

    if (parent) {
      query.parentCategory = parent === 'null' ? null : parent;
    }
    if (type && exact) {
      query.type = { $in: String(type).split(',').map((t) => t.trim()).filter(Boolean) };
    } else if (type) {
      if (type === 'store_item' || type === 'product' || type === 'store' || type === 'fabric') {
        query.type = { $in: ['product', 'fabric', 'store_item', 'store'], $ne: 'service' };
      } else if (type === 'service') {
        query.type = { $in: ['service', 'garment'] };
      } else {
        query.type = type;
      }
    }

    return await Category.find(query).lean();
  });

  res.status(200).json({
    success: true,
    data: categories,
  });
});
