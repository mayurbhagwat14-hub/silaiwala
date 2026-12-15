const express = require("express");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");
const {
  submitCustomDesignRequest,
  getCustomDesigns,
  submitQuote,
  rejectCustomDesign,
  createRazorpayCustomDesignOrder,
  verifyCustomDesignPayment,
} = require("../controllers/customDesign.controller.js");

const router = express.Router();

router.use(protect);

router.post("/request", authorize("customer"), submitCustomDesignRequest);
router.get("/", authorize("customer", "tailor", "admin"), getCustomDesigns);
router.patch("/:id/quote", authorize("tailor", "admin"), submitQuote);
router.patch("/:id/reject", authorize("tailor", "admin"), rejectCustomDesign);
router.post("/:id/razorpay", authorize("customer"), createRazorpayCustomDesignOrder);
router.post("/:id/verify", authorize("customer"), verifyCustomDesignPayment);

module.exports = router;
