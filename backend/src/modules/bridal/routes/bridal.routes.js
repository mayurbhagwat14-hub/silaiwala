const express = require("express");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");
const {
  getActiveOutfits,
  getOutfit,
  getConfig,
  adminGetOutfits,
  adminCreateOutfit,
  adminUpdateOutfit,
  adminDeleteOutfit,
} = require("../controllers/bridalOutfit.controller.js");
const {
  getBridalFabrics,
  createBooking,
  getMyBookings,
  getBooking,
  cancelBooking,
  respondToProposal,
  createAdvanceOrder,
  verifyAdvancePayment,
} = require("../controllers/bridalBooking.controller.js");
const {
  adminGetBookings,
  adminAcceptBooking,
  adminProposeDate,
  adminRejectBooking,
  adminGetTeamOptions,
  adminAssignTeam,
} = require("../controllers/bridalAdmin.controller.js");

const partner = require("../controllers/bridalPartner.controller.js");

const router = express.Router();

// Public catalog
router.get("/outfits", getActiveOutfits);
router.get("/outfits/:id", getOutfit);
router.get("/config", getConfig);
router.get("/fabrics", getBridalFabrics);

// Customer bookings
router.post("/bookings", protect, authorize("customer"), createBooking);
router.get("/bookings/me", protect, authorize("customer"), getMyBookings);
router.get("/bookings/:id", protect, authorize("customer", "admin", "support_agent", "finance_manager"), getBooking);
router.patch("/bookings/:id/cancel", protect, authorize("customer"), cancelBooking);
router.patch("/bookings/:id/respond-proposal", protect, authorize("customer"), respondToProposal);
router.post("/bookings/:id/advance/razorpay", protect, authorize("customer"), createAdvanceOrder);
router.post("/bookings/:id/advance/verify", protect, authorize("customer"), verifyAdvancePayment);

// Admin booking review
const bookingAdmins = [protect, authorize("admin", "support_agent")];
router.get("/admin/bookings", ...bookingAdmins, adminGetBookings);
router.patch("/admin/bookings/:id/accept", ...bookingAdmins, adminAcceptBooking);
router.patch("/admin/bookings/:id/propose-date", ...bookingAdmins, adminProposeDate);
router.patch("/admin/bookings/:id/reject", ...bookingAdmins, adminRejectBooking);
router.get("/admin/team-options", ...bookingAdmins, adminGetTeamOptions);
router.patch("/admin/bookings/:id/assign", ...bookingAdmins, adminAssignTeam);
router.patch("/admin/bookings/:id/items/:itemId/verify", ...bookingAdmins, partner.adminVerifyProgress);

// Partner panels
router.get("/partner/tailor/jobs", protect, authorize("tailor"), partner.tailorGetJobs);
router.post("/partner/tailor/jobs/:id/items/:itemId/progress", protect, authorize("tailor"), partner.tailorRequestProgress);
router.get("/partner/executive/visits", protect, authorize("measurement_executive"), partner.executiveGetVisits);
router.post("/partner/executive/visits/:id/measurements", protect, authorize("measurement_executive"), partner.executiveSubmitMeasurements);
router.get("/partner/delivery/jobs", protect, authorize("delivery"), partner.deliveryGetJobs);
router.patch("/partner/delivery/jobs/:id/fabric", protect, authorize("delivery"), partner.deliveryUpdateFabric);
router.patch("/partner/delivery/jobs/:id/out-for-delivery", protect, authorize("delivery"), partner.deliveryOutForDelivery);
router.patch("/partner/delivery/jobs/:id/delivered", protect, authorize("delivery"), partner.deliveryMarkDelivered);

// Admin catalog management
const adminOnly = [protect, authorize("admin", "content_manager")];
router.get("/admin/outfits", ...adminOnly, adminGetOutfits);
router.post("/admin/outfits", ...adminOnly, adminCreateOutfit);
router.put("/admin/outfits/:id", ...adminOnly, adminUpdateOutfit);
router.delete("/admin/outfits/:id", ...adminOnly, adminDeleteOutfit);

module.exports = router;
