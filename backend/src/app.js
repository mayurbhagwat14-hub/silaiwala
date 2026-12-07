const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const connectDB = require("./config/db.js");

// Database connection is handled by server.js or the serverless function handler

const app = express();

// Trust Vercel's proxy (required for express-rate-limit)
app.set("trust proxy", 1);

// ─── Security Middlewares ────────────────────────────────────────────────────

// Set secure HTTP headers
// Set secure HTTP headers with cross-origin resource policy disabled for static files
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false,
  })
);

// CORS – allow frontend origin
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://sewzella.com",
  "https://www.sewzella.com"
];
if (process.env.CLIENT_URL) {
  allowedOrigins.push(process.env.CLIENT_URL);
}

app.use(
  cors({
    origin: function(origin, callback) {
      if (
        !origin ||
        process.env.NODE_ENV !== "production" ||
        allowedOrigins.includes(origin) ||
        origin.includes("localhost") ||
        origin.includes("127.0.0.1") ||
        /^https?:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin) ||
        /^https?:\/\/10\.\d+\.\d+\.\d+(:\d+)?$/.test(origin) ||
        /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+(:\d+)?$/.test(origin) ||
        origin.endsWith(".vercel.app") ||
        origin.endsWith(".ngrok-free.app") ||
        origin.endsWith(".ngrok.io") ||
        origin.endsWith(".loca.lt")
      ) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cache-Control", "Pragma", "Expires", "X-Requested-With"],
  })
);
// ─── Rate Limiting (tiered, all optional — safe defaults apply if unset) ──────
const { globalLimiter, authLimiter } = require("./middlewares/rateLimiter.middleware.js");

app.use(globalLimiter);
app.use("/api/v1/auth", authLimiter);

// ─── Body Parsers ────────────────────────────────────────────────────────────

app.use(express.json({ 
  limit: "10mb",
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// ─── Sanitization ────────────────────────────────────────────────────────────
const sanitizeRequest = require("./middlewares/sanitizeRequest.js");
app.use(sanitizeRequest);

// ─── Static Files ────────────────────────────────────────────────────────────
app.use("/uploads", express.static(path.join(__dirname, "../uploads")));
app.use("/api/v1/uploads", express.static(path.join(__dirname, "../uploads")));
app.use("/api/uploads", express.static(path.join(__dirname, "../uploads")));

// ─── HTTP Request Logger ─────────────────────────────────────────────────────

if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
} else {
  app.use(morgan("combined"));
}

// ─── Health Check ────────────────────────────────────────────────────────────
app.get("/favicon.ico", (req, res) => res.status(204).end());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Tailor Platform API is live 🚀",
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Tailor Platform API is running 🚀",
    environment: process.env.NODE_ENV || "development",
    timestamp: new Date().toISOString(),
  });
});

// ─── API Routes ──────────────────────────────────────────────────────────────
app.use("/api/v1/auth", require("./modules/auth/routes/auth.routes.js"));
app.use("/api/auth", require("./modules/auth/routes/auth.routes.js"));
app.use("/api/user", require("./routes/user.routes.js"));
app.use("/api/v1/user", require("./routes/user.routes.js"));
app.use("/api/v1/customers", require("./modules/customers/routes/customer.routes.js"));
app.use("/api/v1/orders", require("./modules/orders/routes/order.routes.js"));
app.use("/api/v1/products", require("./modules/products/routes/product.routes.js"));
app.use("/api/v1/measurements", require("./modules/measurements/routes/measurement.routes.js"));
app.use("/api/v1/reviews", require("./modules/reviews/routes/review.routes.js"));
app.use("/api/v1/services", require("./modules/services/routes/service.routes.js"));
app.use("/api/v1/notifications", require("./modules/notifications/routes/notification.routes.js"));
app.use("/api/v1/tailors", require("./modules/tailors/routes/tailor.routes.js"));
app.use("/api/v1/distance", require("./modules/distance/routes/distance.routes.js"));
app.use("/api/v1/deliveries", require("./modules/deliveries/routes/delivery.routes.js"));
app.use("/api/v1/wallet", require("./modules/wallet/wallet.routes.js"));
app.use("/api/v1/admin", require("./modules/admin/routes/admin.routes.js"));
app.use("/api/v1/custom-bookings", require("./modules/bookings/routes/booking.routes.js"));
app.use("/api/v1/bulk-orders", require("./modules/bulk-orders/routes/bulkOrder.routes.js"));
app.use("/api/v1/style-addons", require("./modules/styleAddons/routes/styleAddon.routes.js"));
app.use("/api/v1/cms", require("./modules/public/routes/cms.routes.js"));
app.use("/api/v1/public/offline-orders", require("./modules/public/routes/offlineTrack.routes.js"));
app.use("/api/v1/support", require("./modules/support/routes/support.routes.js"));
app.use("/api/v1/subscriptions", require("./modules/subscriptions/routes/subscription.routes.js"));
app.use("/api/v1/upload", require("./routes/upload.routes.js"));
app.use("/api/v1/measurement-executive", require("./modules/measurement-executive/routes/measurementExecutive.routes.js"));
app.use("/api/v1/alterations", require("./modules/alterations/routes/alteration.routes.js"));
app.use("/api/v1/custom-designs", require("./modules/customDesigns/routes/customDesign.routes.js"));
app.use("/api/v1/bridal", require("./modules/bridal/routes/bridal.routes.js"));
app.use("/api/v1/executive-visits", require("./modules/executive-visits/routes/executiveVisit.routes.js"));
app.use("/api/v1/issues", require("./modules/issues/routes/issue.routes.js"));
app.use("/api/v1/shiprocket", require("./modules/shiprocket/routes/shiprocket.routes.js"));
// Courier tracking webhook. Shiprocket rejects webhook URLs containing
// "shiprocket", "kartrocket", "sr" or "kr", so it is also served here.
app.post("/api/v1/courier-updates/webhook", require("./modules/shiprocket/controllers/shiprocket.controller.js").webhookListener);

// ─── 404 Handler ─────────────────────────────────────────────────────────────

app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ─── Global Error Handler ────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[ERROR] ${err.message}`);
  console.error(err.stack);

  // Mongoose validation error
  if (err.name === "ValidationError") {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: "Validation Error",
      errors: messages,
    });
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    return res.status(409).json({
      success: false,
      message: `${field} already exists.`,
    });
  }

  // JWT errors
  if (err.name === "JsonWebTokenError") {
    return res.status(401).json({ success: false, message: "Invalid token." });
  }
  if (err.name === "TokenExpiredError") {
    return res.status(401).json({ success: false, message: "Token expired." });
  }

  // Default server error
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

module.exports = app;
