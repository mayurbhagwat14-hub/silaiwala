const express = require("express");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");

const {
  submitAlterationRequest,
  getAlterations,
  submitQuote,
  rejectAlteration,
  createRazorpayAlterationOrder,
  verifyAlterationPayment
} = require("../controllers/alteration.controller.js");

const router = express.Router();

// Apply auth middleware
router.use(protect);

// Customer endpoints
router.post("/request", authorize("customer", "admin"), submitAlterationRequest);
router.post("/:id/razorpay", authorize("customer", "admin"), createRazorpayAlterationOrder);
router.post("/:id/verify", authorize("customer", "admin"), verifyAlterationPayment);

// Tailor endpoints
router.patch("/:id/quote", authorize("tailor", "admin"), submitQuote);
router.patch("/:id/reject", authorize("tailor", "admin"), rejectAlteration);

// General endpoints
router.get("/", getAlterations);

module.exports = router;
