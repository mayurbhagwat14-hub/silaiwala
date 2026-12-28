const mongoose = require("mongoose");

const settingsSchema = new mongoose.Schema(
  {
    general: {
      platformName: { type: String, default: "Sewzella" },
      appLogos: {
        customer: { type: String, default: "" },
        tailor: { type: String, default: "" },
        delivery: { type: String, default: "" },
        measurementExecutive: { type: String, default: "" },
      },
      supportEmail: { type: String, default: "support@silaiwala.com" },
      supportPhone: { type: String, default: "+91 1800 123 4567" },
      emergencyPhone: { type: String, default: "+91 9999999999" },
      currencyDefault: { type: String, default: "INR" },
      // Social profile URLs shown in the landing-page footer (managed from Admin → CMS).
      socialLinks: {
        instagram: { type: String, default: "" },
        facebook: { type: String, default: "" },
        twitter: { type: String, default: "" },
        youtube: { type: String, default: "" },
        linkedin: { type: String, default: "" },
        whatsapp: { type: String, default: "" },
      },
    },
    maintenanceMode: {
      enabled: { type: Boolean, default: false },
      message: { type: String, default: "App will be temporarily unavailable to users." },
    },
    notifications: {
      emailEnabled: { type: Boolean, default: true },
      smsEnabled: { type: Boolean, default: false },
      smtpSettings: {
        host: String,
        port: Number,
        user: String,
        pass: String,
      }
    },
    paymentGateways: {
      razorpay: {
        enabled: { type: Boolean, default: true },
        keyId: String,
        keySecret: String,
      },
      stripe: {
        enabled: { type: Boolean, default: false },
        publishableKey: String,
        secretKey: String,
      }
    },
    appConfig: {
      androidVersion: { type: String, default: "1.0.0" },
      iosVersion: { type: String, default: "1.0.0" },
      forceUpdate: { type: Boolean, default: false },
    },
    visitFee: {
      baseFee: { type: Number, default: 150 },
      perKmFee: { type: Number, default: 20 },
      freeKm: { type: Number, default: 3 },
    },
    pricing: {
      gstPercentage: { type: Number, default: 5 },
      /** Order subtotal (₹) above which customer delivery fee is waived */
      freeDeliveryMinOrder: { type: Number, default: 999 },
    },
    // Default commission deducted from tailors (used when a tailor has no rate of their own).
    // Not the customer's platform fee: that is walletConfig.platformFeePercentage.
    commissions: {
      stitchingPercentage: { type: Number, default: 15, min: 0, max: 100 },
      readymadePercentage: { type: Number, default: 10, min: 0, max: 100 },
    },
    deliveryRates: {
      baseFee: { type: Number, default: 20 },
      perKmRate: { type: Number, default: 10 },
    },
    executiveRates: {
      baseFee: { type: Number, default: 50 },
      perKmRate: { type: Number, default: 15 },
    },
    walletConfig: {
      advancePercentage: { type: Number, default: 30 },
      platformFeePercentage: { type: Number, default: 5, min: 0, max: 100 },
      minDeliveryFee: { type: Number, default: 20 },
      withdrawalApprovalRequired: { type: Boolean, default: true },
    },
    // Bridal booking: advance paid online once admin accepts; rest collected at delivery
    bridalConfig: {
      advancePercentage: { type: Number, default: 30, min: 0, max: 100 },
      platformFee: { type: Number, default: 0, min: 0 },
    },
    // Home visit by a measurement executive (customer-requested): flat charge set by admin
    executiveVisitConfig: {
      visitCharge: { type: Number, default: 0, min: 0 },
    },
    codWalletConfig: {
      maxCashLimit: { type: Number, default: 5000 },
      maxDepositTimeHours: { type: Number, default: 48 },
      autoBlockOnLimit: { type: Boolean, default: true },
    },
    loyaltyConfig: {
      pointsPer100Spent: { type: Number, default: 1 },
      flatPointsPerBooking: { type: Number, default: 0 },
      redemptionValuePerPoint: { type: Number, default: 1 },
      cancellationPenalty: { type: Number, default: 0 },
    },
    referralConfig: {
      enabled: { type: Boolean, default: true },
      /** Loyalty points for referrer when referee signs up with their code */
      referrerPointsOnFirstAdvance: { type: Number, default: 50 },
      /** Loyalty points for new user when they sign up with a referral code */
      refereePointsOnFirstAdvance: { type: Number, default: 25 },
    },
    subscriptionConfig: {
      customerMembershipEnabled: { type: Boolean, default: true },
      tailorSubscriptionEnabled: { type: Boolean, default: true },
    },
    tailorSearch: {
      searchRadiusKm: { type: mongoose.Schema.Types.Mixed, default: "default" },
    },
    // Partner broadcast + admin escalation (Admin → Settings → Assignment)
    assignmentConfig: {
      deliveryRadiusKm: { type: Number, default: 15 },     // pickup / drop request broadcast range
      measurementRadiusKm: { type: Number, default: 25 },  // home-measurement request broadcast range
      adminEscalationMinutes: { type: Number, default: 10 }, // nobody accepted → alert admin to assign
    },
    landingCategories: [
      {
        title: { type: String, required: true },
        desc: { type: String, default: "" },
        img: { type: String, required: true },
        link: { type: String, default: "/user/services" },
        isActive: { type: Boolean, default: true },
      }
    ],
  },
  {
    timestamps: true,
  }
);

const DEFAULT_LANDING_CATEGORIES = [
  { title: "Women's Wear", desc: "Designer blouses, suits, kurtis, lehengas & more", img: "/landing/category_womens_wear.png", link: "/user/services", isActive: true },
  { title: "Men's Wear", desc: "Kurtas, shirts, pathani suits, formal wear", img: "/landing/category_mens_wear.png", link: "/user/services", isActive: true },
  { title: "Kids Wear", desc: "Adorable outfits for every occasion", img: "/landing/category_kids_wear.png", link: "/user/services", isActive: true },
  { title: "Bridal Wear", desc: "Wedding & festive custom stitching", img: "/landing/category_bridal_wear.png", link: "/user/services", isActive: true },
  { title: "Alterations", desc: "Perfect fitting for your existing outfits", img: "/landing/category_alterations.png", link: "/user/alterations", isActive: true },
  { title: "Bulk Stitching", desc: "For boutiques, schools, companies & more", img: "/landing/category_bulk_stitching.png", link: "/user/bulk-orders", isActive: true },
];

// We only want ONE settings document
settingsSchema.statics.getSettings = async function() {
  let settings = await this.findOne();
  if (!settings) {
    settings = await this.create({ landingCategories: DEFAULT_LANDING_CATEGORIES });
  } else if (!settings.landingCategories || settings.landingCategories.length === 0) {
    settings.landingCategories = DEFAULT_LANDING_CATEGORIES;
    await settings.save();
  }
  return settings;
};

settingsSchema.statics.DEFAULT_LANDING_CATEGORIES = DEFAULT_LANDING_CATEGORIES;

module.exports = mongoose.model("Settings", settingsSchema);
