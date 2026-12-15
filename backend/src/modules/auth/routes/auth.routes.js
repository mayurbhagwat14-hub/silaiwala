const express = require("express");
const router = express.Router();
const { register, login, sendOTP, checkUserExists, deleteAccount, googleLogin, verifyOTP, logout, resetPassword, changePassword, getPasswordStatus } = require("../controllers/auth.controller.js");
const { validateRegister, validateLogin, validateOTP } = require("../validators/auth.validator.js");
const validate = require("../../../middlewares/validate.middleware.js");
const { protect } = require("../../../middlewares/auth.middleware.js");

router.post("/register", validateRegister, validate, register);
router.post("/register-customer", validateRegister, validate, register);
router.post("/send-otp", validateOTP, validate, sendOTP);
router.post("/verify-otp", validateOTP, validate, verifyOTP);
router.post("/reset-password", resetPassword);
router.post("/login", validateLogin, validate, login);
router.post("/google-login", googleLogin);
router.post("/check-user", checkUserExists);
router.post("/logout", logout);
router.delete("/delete-account", protect, deleteAccount);
router.patch("/change-password", protect, changePassword);
router.get("/password-status", protect, getPasswordStatus);

module.exports = router;
