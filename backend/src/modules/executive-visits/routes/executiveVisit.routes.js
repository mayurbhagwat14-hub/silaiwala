const express = require("express");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");
const c = require("../controllers/executiveVisit.controller.js");

const router = express.Router();

// Public: visit charge + slots for the request form
router.get("/config", c.getConfig);

router.use(protect);

// Admin
router.get("/admin/list", authorize("admin", "support_agent"), c.adminGetVisits);
router.get("/admin/:id/executives", authorize("admin", "support_agent"), c.adminGetExecutives);
router.patch("/admin/:id/assign", authorize("admin", "support_agent"), c.adminAssign);
router.patch("/admin/:id/reject", authorize("admin", "support_agent"), c.adminReject);

// Measurement executive
router.get("/partner/list", authorize("measurement_executive"), c.executiveGetVisits);
router.patch("/partner/:id/start", authorize("measurement_executive"), c.executiveStart);
router.post("/partner/:id/location", authorize("measurement_executive"), c.executiveLocation);
router.patch("/partner/:id/arrive", authorize("measurement_executive"), c.executiveArrive);
router.post("/partner/:id/orders", authorize("measurement_executive"), c.executivePlaceOrder);
router.patch("/partner/:id/complete", authorize("measurement_executive"), c.executiveComplete);

// Customer
router.post("/", authorize("customer"), c.createVisit);
router.get("/me", authorize("customer"), c.getMyVisits);
router.patch("/:id/cancel", authorize("customer"), c.cancelVisit);
router.post("/:id/pay/razorpay", authorize("customer"), c.createVisitPaymentOrder);
router.post("/:id/pay/verify", authorize("customer"), c.verifyVisitPayment);
router.get("/:id", authorize("customer", "measurement_executive", "admin", "support_agent"), c.getVisit);

module.exports = router;
