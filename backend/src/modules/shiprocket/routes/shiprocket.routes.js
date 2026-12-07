const express = require("express");
const router = express.Router();
const {
  validateShipment,
  createShipment,
  generateAWBForOrder,
  schedulePickupForOrder,
  getLabel,
  webhookListener,
  createReturnShipment
} = require("../controllers/shiprocket.controller.js");

const { protect, authorize } = require("../../../middlewares/auth.middleware.js");

// Webhook (Public, but protected by signature in controller)
router.post("/webhook", webhookListener);

// Admin / Tailor protected routes
router.use(protect);

// A tailor may only ship their own orders
const Order = require("../../../models/Order.js");
const mongoose = require("mongoose");
router.param("orderId", async (req, res, next, orderId) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(orderId))) return res.status(404).json({ success: false, message: "Order not found" });
    if (req.user?.role === "tailor") {
      const own = await Order.exists({ _id: orderId, tailor: req.user.id });
      if (!own) return res.status(403).json({ success: false, message: "This order is not assigned to you" });
    }
    next();
  } catch (err) {
    next(err);
  }
});

router.get("/validate/:orderId", authorize("admin", "tailor"), validateShipment);
router.post("/create-shipment/:orderId", authorize("admin", "tailor"), createShipment);
router.post("/generate-awb/:orderId", authorize("admin", "tailor"), generateAWBForOrder);
router.post("/schedule-pickup/:orderId", authorize("admin", "tailor"), schedulePickupForOrder);
router.get("/label/:orderId", authorize("admin", "tailor"), getLabel);
router.post("/create-return/:orderId", authorize("admin", "tailor"), createReturnShipment);

module.exports = router;
