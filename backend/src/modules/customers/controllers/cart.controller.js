const Cart = require("../../../models/Cart.js");
const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");

/**
 * @desc    Get user cart
 * @route   GET /api/v1/customers/cart
 * @access  Private
 */
exports.getCart = asyncHandler(async (req, res, next) => {
  let cart = await Cart.findOne({ user: req.user.id })
    .populate({
        path: "items.product",
        select: "name title price image images tailor",
        populate: { path: "tailor", select: "location" }
    })
    .populate({
        path: "items.service",
        select: "title basePrice image images tailor",
        populate: { path: "tailor", select: "location" }
    });

  if (!cart) {
    cart = await Cart.create({ user: req.user.id, items: [] });
  }

  res.status(200).json({
    success: true,
    data: cart,
  });
});

/**
 * @desc    Add or Update item in cart
 * @route   POST /api/v1/customers/cart
 * @access  Private
 */
exports.addToCart = asyncHandler(async (req, res, next) => {
  const { productId, serviceId, isAlteration, isCustomDesign, tailorId, quantity, price, config } = req.body;

  let cart = await Cart.findOne({ user: req.user.id });

  if (!cart) {
    cart = new Cart({ user: req.user.id, items: [] });
  }


  // Single Service-Type Cart Validation
  if (cart.items && cart.items.length > 0) {
    const hasProducts = cart.items.some(item => item.product);
    const hasServices = cart.items.some(item => item.service);

    if (productId && (hasServices || cart.items.some(i => i.isAlteration) || cart.items.some(i => i.isCustomDesign))) {
      return next(new ErrorResponse("This cart already contains a different service type. Please complete or clear your cart.", 400));
    }
    if (serviceId && (hasProducts || cart.items.some(i => i.isAlteration) || cart.items.some(i => i.isCustomDesign))) {
      return next(new ErrorResponse("This cart already contains a different service type. Please complete or clear your cart.", 400));
    }
    if (isAlteration && (hasProducts || hasServices || cart.items.some(i => i.isCustomDesign))) {
      return next(new ErrorResponse("This cart already contains a different service type. Please complete or clear your cart.", 400));
    }
    if (isCustomDesign && (hasProducts || hasServices || cart.items.some(i => i.isAlteration))) {
      return next(new ErrorResponse("This cart already contains a different service type. Please complete or clear your cart.", 400));
    }

    if (serviceId && hasServices) {
      const Service = require("../../../models/Service.js");
      const incomingService = await Service.findById(serviceId).populate('category');
      const existingService = await Service.findById(cart.items.find(item => item.service).service).populate('category');
      
      if (incomingService && existingService) {
        const isIncomingAlt = incomingService.category?.name?.toLowerCase().includes('alteration') || incomingService.tags?.some(t => t.toLowerCase().includes('alteration'));
        const isExistingAlt = existingService.category?.name?.toLowerCase().includes('alteration') || existingService.tags?.some(t => t.toLowerCase().includes('alteration'));
        
        if (isIncomingAlt !== isExistingAlt) {
           return next(new ErrorResponse("This cart already contains a different service type. Please complete or clear your cart.", 400));
        }
      }
    }
  }

  // Check if item already exists (Alterations don't stack by ID usually, but we check if it's identical or just add new)
  // Same product in another size/color is a separate cart line
  const sameVariant = (item) =>
    String(item.config?.size || "") === String(config?.size || "") &&
    String(item.config?.color || "") === String(config?.color || "");
  const itemIndex = cart.items.findIndex(item => 
    (productId && item.product?.toString() === productId && sameVariant(item)) || 
    (serviceId && item.service?.toString() === serviceId && !isAlteration && !isCustomDesign)
  );

  if (itemIndex > -1 && !isAlteration && !isCustomDesign) {
    cart.items[itemIndex].quantity = Math.min(50, cart.items[itemIndex].quantity + (quantity || 1));
    if (config) cart.items[itemIndex].config = config;
  } else {
    cart.items.push({
      product: productId || null,
      service: serviceId || null,
      isAlteration: isAlteration || false,
      isCustomDesign: isCustomDesign || false,
      tailor: tailorId || null,
      quantity: quantity || 1,
      price: price || 0,
      config
    });
  }

  await cart.save();

  res.status(200).json({
    success: true,
    data: cart,
  });
});

/**
 * @desc    Set the quantity of one cart line
 * @route   PATCH /api/v1/customers/cart/:itemId
 * @access  Private
 */
exports.updateCartItem = asyncHandler(async (req, res, next) => {
  const quantity = Math.floor(Number(req.body?.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
    return next(new ErrorResponse("Quantity must be between 1 and 50", 400));
  }
  const cart = await Cart.findOneAndUpdate(
    { user: req.user.id, "items._id": req.params.itemId },
    { $set: { "items.$.quantity": quantity } },
    { returnDocument: "after" }
  );
  if (!cart) return next(new ErrorResponse("Cart item not found", 404));
  res.status(200).json({ success: true, data: cart });
});

/**
 * @desc    Empty the cart
 * @route   DELETE /api/v1/customers/cart
 * @access  Private
 */
exports.clearCart = asyncHandler(async (req, res) => {
  await Cart.updateOne({ user: req.user.id }, { $set: { items: [] } });
  res.status(200).json({ success: true, data: { items: [] } });
});

/**
 * @desc    Remove item from cart
 * @route   DELETE /api/v1/customers/cart/:itemId
 * @access  Private
 */
exports.removeFromCart = asyncHandler(async (req, res, next) => {
  console.log("removeFromCart called with itemId:", req.params.itemId);
  
  if (!req.params.itemId || req.params.itemId === 'undefined') {
    return next(new ErrorResponse("Invalid item ID provided", 400));
  }

  const cart = await Cart.findOne({ user: req.user.id });

  if (!cart) {
    console.log("Cart not found for user:", req.user.id);
    return next(new ErrorResponse("Cart not found", 404));
  }

  // Find if item exists before pulling
  const itemExists = cart.items.find(i => i._id.toString() === req.params.itemId);
  if (!itemExists) {
     console.log("Item not found in cart array:", req.params.itemId);
  } else {
     // Use filter and markModified to guarantee Mongoose detects the array change
     cart.items = cart.items.filter(item => item._id.toString() !== req.params.itemId);
     cart.markModified('items');
  }

  await cart.save();
  console.log("Item removed and cart saved successfully");

  res.status(200).json({
    success: true,
    data: cart,
  });
});
