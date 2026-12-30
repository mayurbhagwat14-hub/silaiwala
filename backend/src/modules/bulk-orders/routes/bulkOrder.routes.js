const express = require("express");
const router = express.Router();
const {
  createBulkOrder,
  getMyBulkOrders,
  getAllBulkOrders,
  getBulkOrder,
  updateBulkOrderStatus,
  createBulkPayment,
  verifyBulkPayment,
  acceptFreeQuote,
  recordOfflinePayment,
  refundBulkOrder,
} = require("../controllers/bulkOrder.controller.js");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");

// All routes require protection
router.use(protect);

// Customer & Admin routes
router.post("/", authorize("customer", "admin"), createBulkOrder);
router.get("/my", authorize("customer", "admin"), getMyBulkOrders);
router.get("/:id", authorize("customer", "admin", "tailor"), getBulkOrder);

// Customer pays the deposit, then the balance (amount comes from the quote, never the client)
router.post("/:id/razorpay/create", authorize("customer"), createBulkPayment);
router.post("/:id/razorpay/verify", authorize("customer"), verifyBulkPayment);
router.post("/:id/accept", authorize("customer"), acceptFreeQuote);

// Admin-only routes
router.get("/", authorize("admin"), getAllBulkOrders);
router.put("/:id", authorize("admin"), updateBulkOrderStatus);
router.post("/:id/payments", authorize("admin"), recordOfflinePayment);
router.post("/:id/refund", authorize("admin"), refundBulkOrder);

module.exports = router;
