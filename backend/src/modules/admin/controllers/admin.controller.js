const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../../../models/User.js");
const Order = require("../../../models/Order.js");
const Banner = require("../../../models/Banner.js");
const Delivery = require("../../../models/Delivery.js");
const Tailor = require("../../../models/Tailor.js");
const Customer = require("../../../models/Customer.js");
const Category = require("../../../models/Category.js");
const CMSContent = require("../../../models/CMSContent.js");
const Product = require("../../../models/Product.js");
const PromoCode = require("../../../models/PromoCode.js");
const Payout = require("../../../models/Payout.js");
const Settings = require("../../../models/Settings.js");
const Alteration = require("../../../models/Alteration.js");
const path = require("path");
const Service = require("../../../models/Service.js");
const { sendNotification } = require("../../../utils/notification.js");
const { getCached, invalidateCache } = require("../../../utils/cache.js");
const ShiprocketLog = require("../../../models/ShiprocketLog.js");
const { createPickupLocation } = require("../../../utils/shiprocket.js");

// --- DASHBOARD & GENERAL ---

exports.getDashboardStats = async (req, res) => {
  try {
    const timeframe = req.query.timeframe || 'this-week';
    const cacheKey = `cache:admin:dashboard-stats:${timeframe}`;

    const data = await getCached(cacheKey, 30, async () => {
      const totalUsers = await User.countDocuments();
      const totalCustomers = await User.countDocuments({ role: "customer" });
      const totalTailors = await User.countDocuments({ role: "tailor" });
      const totalDeliveries = await User.countDocuments({ role: "delivery" });
      const totalOrdersCount = await Order.countDocuments();
      
      // Calculate total revenue from valid non-cancelled orders
      const validOrders = await Order.find({ status: { $nin: ["cancelled", "refunded"] } }).select("totalAmount advancePaymentAmount paymentStatus advancePaymentStatus status");
      const totalRevenue = validOrders.reduce((acc, order) => {
        const amt = (order.paymentStatus === 'paid' || order.status === 'delivered')
          ? (order.totalAmount || 0)
          : (order.advancePaymentStatus === 'paid' ? (order.advancePaymentAmount || 0) : (order.totalAmount || 0));
        return acc + amt;
      }, 0);
      
      // Active orders are any orders in progress
      const activeOrdersCount = await Order.countDocuments({ status: { $nin: ["delivered", "cancelled", "completed"] } });

      // Pending Tailor applications
      const pendingTailorsCount = await User.countDocuments({ role: "tailor", isVerified: false });

      // Pending Payouts calculation
      const pendingPayoutsData = await Payout.aggregate([
        { $match: { status: { $in: ["pending", "processing"] } } },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ]);
      const pendingPayouts = pendingPayoutsData.length > 0 ? pendingPayoutsData[0].total : 0;

      // Recent 10 orders
      const recentOrders = await Order.find()
        .populate("customer", "name phoneNumber")
        .populate("items.service", "title")
        .populate("items.product", "name")
      .populate("adminCreator", "name email phoneNumber role")
        .populate("tailor", "name shopName")
        .sort("-createdAt")
        .limit(10);

      // Top 5 Tailors by completed orders
      const topTailors = await Order.aggregate([
        { $match: { status: { $in: ["delivered", "completed"] } } },
        { $group: { _id: "$tailor", completedOrders: { $sum: 1 }, totalRevenue: { $sum: "$totalAmount" } } },
        { $sort: { completedOrders: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "userDetails"
          }
        },
        {
          $lookup: {
            from: "tailors",
            localField: "_id",
            foreignField: "user",
            as: "tailorProfile"
          }
        },
        {
          $project: {
            name: { $ifNull: [{ $arrayElemAt: ["$tailorProfile.shopName", 0] }, { $arrayElemAt: ["$userDetails.name", 0] }] },
            completedOrders: 1,
            totalRevenue: 1,
            rating: { $ifNull: [{ $arrayElemAt: ["$tailorProfile.rating", 0] }, 5.0] }
          }
        }
      ]);

      // Financial stats for the chart based on timeframe
      const formattedChartData = [];
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      let startDate = new Date();
      let endDate = new Date();

      if (timeframe === 'last-week') {
        startDate.setDate(startDate.getDate() - 13);
        startDate.setHours(0, 0, 0, 0);
        endDate.setDate(endDate.getDate() - 7);
        endDate.setHours(23, 59, 59, 999);

        for (let i = 13; i >= 7; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          formattedChartData.push({
            name: days[d.getDay()],
            dateStr: d.toISOString().split('T')[0],
            revenue: 0
          });
        }
      } else if (timeframe === 'this-month') {
        startDate.setDate(startDate.getDate() - 29);
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);

        // Group into 6 periods of 5 days or weekly
        for (let i = 29; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          formattedChartData.push({
            name: `${d.getDate()} ${d.toLocaleString('default', { month: 'short' })}`,
            dateStr: d.toISOString().split('T')[0],
            revenue: 0
          });
        }
      } else {
        // Default: this-week (last 7 days)
        startDate.setDate(startDate.getDate() - 6);
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);

        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          formattedChartData.push({
            name: days[d.getDay()],
            dateStr: d.toISOString().split('T')[0],
            revenue: 0
          });
        }
      }

      const chartData = await Order.aggregate([
        { 
          $match: { 
            status: { $nin: ["cancelled", "refunded"] },
            createdAt: { $gte: startDate, $lte: endDate }
          } 
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            revenue: { $sum: "$totalAmount" }
          }
        }
      ]);

      chartData.forEach(d => {
        const match = formattedChartData.find(fc => fc.dateStr === d._id);
        if (match) {
          match.revenue = d.revenue;
        }
      });

      formattedChartData.forEach(d => delete d.dateStr);

      const systemHealth = {
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        databaseStatus: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
      };

      return {
        stats: {
          totalUsers,
          totalCustomers,
          totalTailors,
          totalDeliveries,
          totalOrdersCount,
          activeOrdersCount,
          totalRevenue,
          pendingTailorsCount,
          pendingPayouts
        },
        systemHealth,
        recentOrders,
        topTailors,
        revenueChart: formattedChartData
      };
    }); // end getCached

    res.status(200).json({ success: true, ...data });
  } catch (error) {
    console.error("Error in getDashboardStats:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- USER MANAGEMENT ---

exports.getAllUsers = async (req, res) => {
  try {
    const { role, limit = 50, page = 1 } = req.query;
    const skip = (page - 1) * limit;
    let query = {};
    if (role === 'admins') {
      query.role = { $in: ['admin', 'super_admin', 'support_agent', 'finance_manager', 'content_manager'] };
    } else if (role) {
      query.role = role;
    }

    if (role === 'customer') {
      const customerQuery = { role: 'customer' };
      if (req.query.search) {
        const s = req.query.search.trim();
        customerQuery.$or = [
          { name: { $regex: s, $options: 'i' } },
          { email: { $regex: s, $options: 'i' } },
          { phoneNumber: { $regex: s, $options: 'i' } }
        ];
      }
      const total = await User.countDocuments(customerQuery);
      const users = await User.find(customerQuery).select("-password").sort("-createdAt").limit(Number(limit)).skip(skip).lean();
      const userIds = users.map(u => u._id);
      
      const [profiles, orders, alterations] = await Promise.all([
        Customer.find({ user: { $in: userIds } }).lean(),
        Order.find({ customer: { $in: userIds } }).lean(),
        Alteration.find({ customer: { $in: userIds } }).lean()
      ]);

      const data = users.map(user => {
        const profile = profiles.find(p => p.user?.toString() === user._id.toString());
        const userOrders = orders.filter(o => o.customer?.toString() === user._id.toString());
        const userAlterations = alterations.filter(a => a.customer?.toString() === user._id.toString());
        
        const totalOrderAmount = userOrders.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0);
        const totalAlterationAmount = userAlterations.reduce((acc, curr) => acc + (curr.quoteAmount || 0), 0);
        
        return {
          ...user,
          orderCount: userOrders.length + userAlterations.length,
          totalSpent: totalOrderAmount + totalAlterationAmount,
          addresses: profile?.addresses || []
        };
      });

      return res.status(200).json({ success: true, count: data.length, total, pages: Math.ceil(total / limit), data });
    }

    if (role === 'tailor') {
      const total = await User.countDocuments({ role: 'tailor' });
      const users = await User.find({ role: 'tailor' }).select("-password").sort("-createdAt").limit(Number(limit)).skip(skip).lean();
      const userIds = users.map(u => u._id);
      
      const profiles = await Tailor.find({ user: { $in: userIds } }).lean();
      const { resolveTailorCommission } = require("../../../utils/earningsEngine.js");
      const settings = await Settings.getSettings();

      const data = users.map(user => {
        const profile = profiles.find(p => p.user?.toString() === user._id.toString());
        return {
          ...user,
          profile: profile || null,
          // The rates new orders will actually be charged
          commission: resolveTailorCommission(profile, settings)
        };
      });

      return res.status(200).json({ success: true, count: data.length, total, pages: Math.ceil(total / limit), data });
    }

    const total = await User.countDocuments(query);
    const users = await User.find(query).select("-password").sort("-createdAt").limit(Number(limit)).skip(skip);
    res.status(200).json({ success: true, count: users.length, total, pages: Math.ceil(total / limit), data: users });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getTailorById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("-password").lean();
    if (!user || user.role !== 'tailor') {
      return res.status(404).json({ success: false, message: "Tailor not found" });
    }
    
    const profile = await Tailor.findOne({ user: req.params.id }).lean();
    
    res.status(200).json({
      success: true,
      data: {
        ...user,
        profile: profile || null
      }
    });
  } catch (error) {
    console.error("Error in getTailorById:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive, role } = req.body;
    
    let updateFields = {};
    if (isActive !== undefined) updateFields.isActive = isActive;
    if (role !== undefined) updateFields.role = role;
    
    const user = await User.findByIdAndUpdate(id, updateFields, { new: true });
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    
    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");
    res.status(200).json({ success: true, data: user });
  } catch (error) {
    console.error("Error in updateUserStatus:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createAdminUser = async (req, res) => {
  try {
    const { name, email, phoneNumber, password, role = "admin" } = req.body;

    if (!name || !email || !phoneNumber || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields: name, email, phoneNumber, and password"
      });
    }

    const allowedRoles = ["admin", "super_admin", "support_agent", "finance_manager", "content_manager"];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid admin role selected"
      });
    }

    // Clean phone and email
    const cleanEmail = email.toLowerCase().trim();
    const cleanPhone = phoneNumber.replace(/[\s\-+]/g, "").slice(-10);

    if (cleanPhone.length !== 10) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid 10-digit mobile number"
      });
    }

    // Check existing user
    const existingUser = await User.findOne({
      $or: [
        { email: cleanEmail },
        { phoneNumber: cleanPhone },
        { phoneNumber: `+91${cleanPhone}` }
      ]
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: existingUser.email === cleanEmail
          ? "User with this email already exists"
          : "User with this phone number already exists"
      });
    }

    const newUser = await User.create({
      name: name.trim(),
      email: cleanEmail,
      phoneNumber: cleanPhone,
      password: password,
      role,
      isActive: true
    });

    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");

    res.status(201).json({
      success: true,
      message: "Admin user created successfully",
      data: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        phoneNumber: newUser.phoneNumber,
        role: newUser.role,
        isActive: newUser.isActive,
        createdAt: newUser.createdAt
      }
    });
  } catch (error) {
    console.error("Error in createAdminUser:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to create admin user"
    });
  }
};

exports.getDeliveryPartners = async (req, res) => {
  try {
    const { limit = 50, page = 1 } = req.query;
    const skip = (page - 1) * limit;
    const total = await User.countDocuments({ role: "delivery" });
    // 1. Get all users with delivery role
    const users = await User.find({ role: "delivery" }).select("-password").sort("-createdAt").limit(Number(limit)).skip(skip).lean();
    const userIds = users.map(u => u._id);

    // 2. Get delivery profiles for these users
    const profiles = await Delivery.find({ user: { $in: userIds } }).lean();

    // 3. Map profiles back to users
    const data = users.map(user => {
      const profile = profiles.find(p => p.user?.toString() === user._id.toString());
      return {
        ...user,
        profile: profile || null
      };
    });

    res.status(200).json({ success: true, count: data.length, total, pages: Math.ceil(total / limit), data });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- TAILOR APPROVALS ---

exports.getPendingTailors = async (req, res) => {
  try {
    const { limit = 50, page = 1 } = req.query;
    const skip = (page - 1) * limit;
    const filter = { role: "tailor", $or: [{ isActive: false }, { isVerified: false }] };
    const total = await User.countDocuments(filter);
    const users = await User.find(filter).select("-password").limit(Number(limit)).skip(skip).lean();
    const userIds = users.map(u => u._id);
    const profiles = await Tailor.find({ user: { $in: userIds } }).lean();

    const data = users.map(user => {
      const profile = profiles.find(p => p.user?.toString() === user._id.toString());
      return {
        ...user,
        profile: profile || null,
        documents: profile?.documents || []
      };
    });

    res.status(200).json({ success: true, count: data.length, total, pages: Math.ceil(total / limit), data });
  } catch (error) {
    console.error("Error in getPendingTailors:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.approveTailor = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { isActive: true, isVerified: true }, { new: true });
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Update Tailor profile's registration status
    const tailor = await Tailor.findOne({ user: user._id });
    if (tailor) {
      tailor.registrationStatus = 'verified';
      await tailor.save();
    }

    // --- Auto-create Shiprocket Pickup Location ---
    let shiprocketSetupFailed = false;
    let shiprocketError = null;

    if (tailor) {
      try {
        const shopNameSlug = (tailor.shopName || user.name || 'Shop')
          .replace(/[^a-zA-Z0-9\s]/g, '')
          .trim()
          .replace(/\s+/g, '_');
        const pickupLocationName = `${shopNameSlug}_${tailor._id.toString().slice(-6)}`;

        const pickupPayload = {
          pickup_location: pickupLocationName,
          name: user.name,
          email: user.email,
          phone: user.phoneNumber?.replace(/^\+91/, '') || '9999999999',
          address: tailor.location?.address || 'Address not provided',
          address_2: '',
          city: tailor.location?.city || '',
          state: tailor.location?.state || '',
          country: 'India',
          pin_code: tailor.location?.pincode || '',
        };

        const srResponse = await createPickupLocation(pickupPayload);

        // Save the pickup location name to tailor profile
        tailor.shiprocketPickupLocation = pickupLocationName;
        tailor.isShiprocketConfigured = true;
        await tailor.save();

        // Log success
        await ShiprocketLog.create({
          tailor: tailor._id,
          action: 'CREATE_PICKUP_LOCATION',
          requestPayload: pickupPayload,
          responseData: srResponse,
          status: 'SUCCESS',
        });

        console.log(`✅ Shiprocket pickup location created for tailor ${user.name}: ${pickupLocationName}`);
      } catch (srError) {
        // Do NOT block tailor approval — just log the failure
        shiprocketSetupFailed = true;
        shiprocketError = srError.message || 'Unknown Shiprocket error';

        await ShiprocketLog.create({
          tailor: tailor._id,
          action: 'CREATE_PICKUP_LOCATION',
          requestPayload: { tailorId: tailor._id, shopName: tailor.shopName },
          status: 'FAILED',
          errorMessage: shiprocketError,
        }).catch(logErr => console.error('Failed to save ShiprocketLog:', logErr));

        console.error(`⚠️ Shiprocket pickup location creation failed for tailor ${user.name}:`, shiprocketError);
      }
    }

    // Notify Tailor
    await sendNotification({
      recipient: user._id,
      type: "ACCOUNT_APPROVED",
      title: "Welcome to Silaiwala!",
      message: "Your tailor account has been approved. You can now start accepting orders and managing your shop.",
      data: { targetUrl: "/partner/dashboard" }
    });

    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");
    await invalidateCache("cache:tailors:*");

    const responseData = {
      success: true,
      message: shiprocketSetupFailed
        ? "Tailor approved and notified, but Shiprocket pickup location setup failed. Use the retry endpoint to try again."
        : "Tailor approved and notified",
      data: user,
      shiprocketSetupFailed,
    };
    if (shiprocketError) responseData.shiprocketError = shiprocketError;

    res.status(200).json(responseData);
  } catch (error) {
    console.error("Error in approveTailor:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.rejectTailor = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Update Tailor document
    const tailor = await Tailor.findOne({ user: id });
    if (tailor) {
      tailor.registrationStatus = 'rejected';
      tailor.rejectionReason = reason;

      await tailor.save();
    }

    user.isActive = false;
    user.isVerified = false;
    await user.save();
    
    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");
    await invalidateCache("cache:tailors:*");
    res.status(200).json({ success: true, message: "Tailor application rejected" });
  } catch (error) {
    console.error("Error in rejectTailor:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateTailorCommission = async (req, res) => {
  try {
    const { id } = req.params;
    const { commissionPercentage } = req.body;

    // null = remove the tailor's own rate and follow the global default
    const useDefault = commissionPercentage === null;
    if (!useDefault && (typeof commissionPercentage !== "number" || !(commissionPercentage >= 0 && commissionPercentage <= 100))) {
      return res.status(400).json({ success: false, message: "Invalid commission percentage" });
    }

    const tailor = await Tailor.findOneAndUpdate(
      { user: id },
      useDefault
        ? { $set: { commissionIsCustom: false }, $unset: { commissionPercentage: 1, planCommissionPercentage: 1 } }
        : { $set: { commissionPercentage, commissionIsCustom: true }, $unset: { planCommissionPercentage: 1 } },
      { new: true }
    );

    if (!tailor) {
      return res.status(404).json({ success: false, message: "Tailor profile not found" });
    }

    await invalidateCache("cache:tailors:*");
    res.status(200).json({ success: true, message: "Commission updated successfully", data: tailor, commission: require("../../../utils/earningsEngine.js").resolveTailorCommission(tailor, await Settings.getSettings()) });
  } catch (error) {
    console.error("Error in updateTailorCommission:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateTailorShiprocketLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const { shiprocketPickupLocation } = req.body;

    const tailor = await Tailor.findOneAndUpdate(
      { user: id },
      { shiprocketPickupLocation },
      { new: true }
    );

    if (!tailor) {
      return res.status(404).json({ success: false, message: "Tailor profile not found" });
    }

    res.status(200).json({ success: true, message: "Shiprocket location updated successfully", data: tailor });
  } catch (error) {
    console.error("Error in updateTailorShiprocketLocation:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Retry Shiprocket pickup location setup for a tailor
 * @route   POST /api/v1/admin/tailors/:id/shiprocket-setup
 * @access  Private (Admin)
 * @body    { city?, state?, pincode?, address? } — optional overrides saved to tailor profile
 */
exports.retryShiprocketSetup = async (req, res) => {
  try {
    const tailor = await Tailor.findOne({ user: req.params.id });
    if (!tailor) {
      return res.status(404).json({ success: false, message: "Tailor profile not found" });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Accept address overrides from request body and save to tailor profile
    const { address } = req.body;
    const city = typeof req.body.city === 'string' ? req.body.city.trim().replace(/\s+/g, ' ') : req.body.city;
    const state = typeof req.body.state === 'string' ? req.body.state.trim().replace(/\s+/g, ' ') : req.body.state;
    const pincode = typeof req.body.pincode === 'string' ? req.body.pincode.trim() : req.body.pincode;

    // Validate BEFORE saving, so a bad value never reaches the tailor's profile
    const placeName = /^[A-Za-z][A-Za-z\s.'-]{1,49}$/;
    if (city && !placeName.test(city)) {
      return res.status(400).json({ success: false, message: 'City can contain only letters (2 to 50 characters).' });
    }
    if (state && !placeName.test(state)) {
      return res.status(400).json({ success: false, message: 'State can contain only letters (2 to 50 characters).' });
    }
    if (pincode && !/^[1-9]\d{5}$/.test(String(pincode))) {
      return res.status(400).json({ success: false, message: 'Pincode must be 6 digits and cannot start with 0.' });
    }

    if (city) tailor.location.city = city;
    if (state) tailor.location.state = state;
    if (pincode) tailor.location.pincode = pincode;
    if (address) tailor.location.address = address;

    // Save any updated address fields first
    if (city || state || pincode || address) {
      await tailor.save();
    }

    // Validate required fields before calling Shiprocket
    const missingFields = [];
    if (!tailor.location?.city) missingFields.push('city');
    if (!tailor.location?.state) missingFields.push('state');
    if (!tailor.location?.pincode) missingFields.push('pincode');
    if (!tailor.location?.address) missingFields.push('address');

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Tailor profile is missing required address fields: ${missingFields.join(', ')}. Pass them in the request body: { city, state, pincode, address }`,
        missingFields,
      });
    }

    // Shiprocket requires address >= 10 chars and must include a house/flat/road number
    const addr = tailor.location.address;
    if (addr.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Address must be at least 10 characters long (Shiprocket requirement).',
      });
    }
    if (!/\d/.test(addr)) {
      return res.status(400).json({
        success: false,
        message: 'Address must include a House No / Flat No / Road No (Shiprocket requirement). Example: "12, Main Road, Sector 5"',
      });
    }

    const shopNameSlug = (tailor.shopName || user.name || 'Shop')
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .replace(/\s+/g, '_');
    const pickupLocationName = `${shopNameSlug}_${tailor._id.toString().slice(-6)}`;

    const pickupPayload = {
      pickup_location: pickupLocationName,
      name: user.name,
      email: user.email,
      phone: user.phoneNumber?.replace(/^\+91/, '') || '9999999999',
      address: tailor.location.address,
      address_2: '',
      city: tailor.location.city,
      state: tailor.location.state,
      country: 'India',
      pin_code: tailor.location.pincode,
    };

    const srResponse = await createPickupLocation(pickupPayload);

    // Update tailor profile
    tailor.shiprocketPickupLocation = pickupLocationName;
    tailor.isShiprocketConfigured = true;
    await tailor.save();

    // Log success
    await ShiprocketLog.create({
      tailor: tailor._id,
      action: 'CREATE_PICKUP_LOCATION',
      requestPayload: pickupPayload,
      responseData: srResponse,
      status: 'SUCCESS',
    });

    await invalidateCache("cache:tailors:*");

    res.status(200).json({
      success: true,
      message: `Shiprocket pickup location "${pickupLocationName}" created successfully`,
      data: {
        shiprocketPickupLocation: pickupLocationName,
        isShiprocketConfigured: true,
        shiprocketResponse: srResponse,
      }
    });
  } catch (error) {
    // Log the failure
    try {
      const tailor = await Tailor.findOne({ user: req.params.id });
      if (tailor) {
        await ShiprocketLog.create({
          tailor: tailor._id,
          action: 'CREATE_PICKUP_LOCATION',
          status: 'FAILED',
          errorMessage: error.message,
        });
      }
    } catch (logErr) {
      console.error('Failed to save ShiprocketLog:', logErr);
    }

    console.error("Error in retryShiprocketSetup:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- DELIVERY PARTNER APPROVALS ---

exports.getDeliveryStats = async (req, res) => {
  try {
    const Order = require("../../../models/Order.js");
    const Delivery = require("../../../models/Delivery.js");

    const pendingTasks = await Order.countDocuments({
      deliveryPartner: null,
      status: { $nin: ['delivered', 'cancelled', 'product-delivered', 'order-completed', 'failed-delivery'] }
    });

    const User = require("../../../models/User.js");

    const deliveryUsers = await User.find({ role: 'delivery' }).select('_id').lean();
    const deliveryUserIds = deliveryUsers.map(u => u._id);
    const activePartners = await Delivery.countDocuments({ 
        user: { $in: deliveryUserIds },
        isAvailable: true 
    });

    const deliveryAgg = await Delivery.aggregate([
      { $match: { user: { $in: deliveryUserIds } } },
      { $group: { _id: null, total: { $sum: '$totalDeliveries' } } }
    ]);
    const totalDelivered = deliveryAgg.length > 0 ? deliveryAgg[0].total : 0;

    res.status(200).json({
      success: true,
      data: {
        totalPending: pendingTasks,
        activePartners,
        totalDelivered
      }
    });
  } catch (error) {
    console.error("Error in getDeliveryStats:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPendingDeliveryPartners = async (req, res) => {
  try {
    const { limit = 50, page = 1 } = req.query;
    const skip = (page - 1) * limit;
    const filter = { role: "delivery", $or: [{ isActive: false }, { isVerified: false }] };
    const total = await User.countDocuments(filter);
    const users = await User.find(filter).select("-password").limit(Number(limit)).skip(skip).lean();
    const userIds = users.map(u => u._id);
    const profiles = await Delivery.find({ user: { $in: userIds } }).lean();

    const data = users.map(user => {
      const profile = profiles.find(p => p.user?.toString() === user._id.toString());
      return {
        ...user,
        profile: profile || null,
        documents: profile?.documents || []
      };
    });

    res.status(200).json({ success: true, count: data.length, total, pages: Math.ceil(total / limit), data });
  } catch (error) {
    console.error("Error in getPendingDeliveryPartners:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.approveDeliveryPartner = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { isActive: true, isVerified: true }, { new: true });
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Also update all documents in the Delivery profile to 'verified'
    const delivery = await Delivery.findOne({ user: user._id });
    if (delivery) {
      if (delivery.documents && delivery.documents.length > 0) {
        delivery.documents = delivery.documents.map(doc => ({
          ...doc,
          status: 'verified'
        }));
      }
      delivery.status = 'active';
      await delivery.save();
    }

    // Notify Delivery Partner
    await sendNotification({
      recipient: user._id,
      type: "ACCOUNT_APPROVED",
      title: "Account Approved!",
      message: "Your delivery partner account has been approved. You can now start accepting deliveries.",
      data: { targetUrl: "/delivery/dashboard" }
    });

    await invalidateCache("cache:admin:dashboard-stats");
    res.status(200).json({ success: true, message: "Delivery partner approved", data: user });
  } catch (error) {
    console.error("Error in approveDeliveryPartner:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.rejectDeliveryPartner = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    await User.findByIdAndDelete(id);
    
    res.status(200).json({ success: true, message: "Delivery partner application rejected" });
  } catch (error) {
    console.error("Error in rejectDeliveryPartner:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- ORDER MANAGEMENT ---

exports.getAllOrders = async (req, res) => {
  try {
    const { status, type, customer, tailor, deliveryPartner, deliveryMethod, search, createdByAdmin, limit = 50, page = 1 } = req.query;
    
    let query = {};
    if (deliveryMethod !== "manual") {
      query.isRework = { $ne: true };
    }
    if (status) query.status = status;
    if (customer) query.customer = customer;
    if (tailor) query.tailor = tailor;
    if (deliveryMethod) query.deliveryMethod = deliveryMethod;
    if (createdByAdmin !== undefined && createdByAdmin !== '') {
      query.createdByAdmin = createdByAdmin === 'true';
    }
    
    // Handle unassigned orders specifically
    if (deliveryPartner === 'unassigned') {
      query.deliveryPartner = null;
    } else if (deliveryPartner) {
      query.deliveryPartner = deliveryPartner;
    }
    
    if (type) {
      if (type === 'store') query['items.product'] = { $exists: true, $ne: null };
      if (type === 'stitching') query['items.service'] = { $exists: true, $ne: null };
    }

    if (search) {
      // Find users matching the search to filter by customer name
      const matchingUsers = await User.find({ name: { $regex: search, $options: 'i' } }).select('_id');
      const userIds = matchingUsers.map(u => u._id);
      
      query.$or = [
        { orderId: { $regex: search, $options: 'i' } },
        { customer: { $in: userIds } }
      ];
    }

    const skip = (page - 1) * limit;

    const orders = await Order.find(query)
      .populate("customer", "name email phoneNumber")
      .populate("tailor", "name shopName phoneNumber")
      .populate("deliveryPartner", "name phoneNumber")
      .populate("items.service", "title")
      .populate("items.product", "name")
      .populate("adminCreator", "name email phoneNumber role")
      .populate({
        path: "measurementRequest",
        populate: { path: "executive", select: "name phoneNumber" }
      })
      .sort("-createdAt")
      .limit(Number(limit))
      .skip(skip);
      
    const [total, totalStitching, totalStore] = await Promise.all([
      Order.countDocuments(query),
      Order.countDocuments({ ...query, 'items.service': { $exists: true, $ne: null } }),
      Order.countDocuments({ ...query, 'items.product': { $exists: true, $ne: null } })
    ]);

    const MeasurementReport = require("../../../models/MeasurementReport.js");
    const reports = await MeasurementReport.find({ order: { $in: orders.map(o => o._id) } }).lean();

    const ordersWithReports = orders.map(order => {
      const orderObj = order.toObject ? order.toObject() : order;
      if (orderObj.measurementRequest) {
        const report = reports.find(r => r.order.toString() === orderObj._id.toString());
        if (report) {
          orderObj.measurementRequest.report = report;
        }
      }
      return orderObj;
    });

    res.status(200).json({ 
      success: true, 
      count: orders.length, 
      total,
      totalStitching,
      totalStore,
      pages: Math.ceil(total / limit),
      data: ordersWithReports 
    });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate("customer", "name email phoneNumber")
      .populate("tailor", "name shopName phoneNumber")
      .populate("deliveryPartner", "name phoneNumber")
      .populate("pickupPartner", "name phoneNumber")
      .populate("dropoffPartner", "name phoneNumber")
      .populate("items.service", "title")
      .populate("items.product", "name")
      .populate({
        path: "measurementRequest",
        populate: { path: "executive", select: "name phoneNumber" }
      });
      
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    
    const MeasurementReport = require("../../../models/MeasurementReport.js");
    const orderObj = order.toObject ? order.toObject() : order;
    if (orderObj.measurementRequest) {
        const report = await MeasurementReport.findOne({ order: orderObj._id }).sort({ createdAt: -1 }).lean();
        if (report) {
            orderObj.measurementRequest.report = report;
        }
    }
    
    res.status(200).json({ success: true, data: orderObj });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, paymentStatus, tailor, deliveryPartner, deliveryFee, measurementExecutive } = req.body;
    
    const oldOrder = await Order.findById(id);
    if (!oldOrder) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    if (oldOrder.refund?.status === "done" && ((status && status !== "cancelled") || (paymentStatus && paymentStatus !== "refunded"))) {
      return res.status(400).json({ success: false, message: "This order was cancelled and refunded. It cannot be reopened." });
    }

    let updateData = {};
    let trackingMessage = "";

    if (status) {
      updateData.status = status;
      trackingMessage = `Order status updated to ${status.replace(/-/g, ' ')} by System Admin`;
    }
    if (paymentStatus) updateData.paymentStatus = paymentStatus;
    if (deliveryFee !== undefined) updateData.deliveryFee = deliveryFee;
    
    // Handle Tailor Assignment Logic
    if (tailor && tailor !== oldOrder.tailor?.toString()) {
      updateData.tailor = tailor;
      // New tailor, new commission rate; once anything is paid the original terms stay
      if (!oldOrder.isRework && oldOrder.paymentStatus !== "paid" && oldOrder.advancePaymentStatus !== "paid") {
        const { lockTailorCommission } = require("../../../utils/earningsEngine.js");
        const repriced = { tailor, items: oldOrder.items };
        await lockTailorCommission(repriced);
        updateData.tailorCommissionPercentage = repriced.tailorCommissionPercentage;
        updateData.tailorCommissionAmount = repriced.tailorCommissionAmount;
        updateData.tailorEarning = repriced.tailorEarning;
      }
      if (oldOrder.status === 'pending') {
          updateData.status = oldOrder.fabricPickupRequired ? 'fabric-ready-for-pickup' : 'accepted';
      }
      trackingMessage = trackingMessage || "New tailor assigned to order";
    }

    // Handle Delivery Assignment Logic
    if (deliveryPartner && deliveryPartner !== oldOrder.deliveryPartner?.toString()) {
      // Check if partner is online/available
      const partnerProfile = await Delivery.findOne({ user: deliveryPartner }).populate('user', 'name');
      if (!partnerProfile || !partnerProfile.isAvailable) {
        return res.status(400).json({ success: false, message: "Selected delivery partner is not online/available" });
      }

      console.log(`\n================================`);
      console.log(`🏍️  DELIVERY BOY ASSIGNED (ADMIN)!`);
      console.log(`Name: ${partnerProfile.user?.name || 'Unknown'}`);
      console.log(`Order ID: ${oldOrder.orderId}`);
      console.log(`================================\n`);

      updateData.deliveryPartner = deliveryPartner;

      const isDropoffPhase = ["ready", "ready-for-pickup", "ready-for-delivery", "out-for-delivery"].includes(
        oldOrder.status
      );
      const isPickupPhase =
        oldOrder.status === "fabric-ready-for-pickup" ||
        (oldOrder.fabricPickupRequired && ["pending", "accepted"].includes(oldOrder.status));
      if (isDropoffPhase) {
        updateData.dropoffPartner = deliveryPartner;
        updateData.dropoffDeliveryStatus = "assigned";
      }
      if (isPickupPhase) {
        updateData.pickupPartner = deliveryPartner;
        updateData.pickupDeliveryStatus = "assigned";
      }
      if (isDropoffPhase || isPickupPhase) {
        // Admin picked a partner → stop the automatic search / "admin is assigning" banner
        updateData["deliverySearch.state"] = "idle";
        updateData["deliverySearch.updatedAt"] = new Date();
      }
      
      // LOGIC: If we are assigning a delivery partner and the order was pending/accepted,
      // it might need to move to fabric-ready-for-pickup if fabric pickup is required
      if (oldOrder.status === 'pending' || oldOrder.status === 'accepted') {
          if (oldOrder.fabricPickupRequired) {
              updateData.status = 'fabric-ready-for-pickup';
          }
      }
      trackingMessage = trackingMessage || "Delivery partner assigned";
    }

    // Handle Measurement Executive Assignment
    if (measurementExecutive) {
      const MeasurementRequest = require("../../../models/MeasurementRequest.js");
      let mRequest = await MeasurementRequest.findOne({ order: oldOrder._id });
      
      if (!mRequest) {
        // Create if missing
        mRequest = await MeasurementRequest.create({
          requestId: `MR${Date.now()}`,
          order: oldOrder._id,
          customer: oldOrder.customer,
          tailor: oldOrder.tailor,
          executive: measurementExecutive,
          status: "assigned",
          scheduledDate: oldOrder.scheduledDate || null,
          scheduledTimeSlot: oldOrder.scheduledTimeSlot || null,
          scheduledTime: oldOrder.scheduledTime || null,
          customerAddress: oldOrder.deliveryAddress ? {
            street: oldOrder.deliveryAddress.street,
            city: oldOrder.deliveryAddress.city,
            state: oldOrder.deliveryAddress.state,
            zipCode: oldOrder.deliveryAddress.zipCode
          } : undefined,
          customerLocation: oldOrder.deliveryAddress?.location?.coordinates?.length === 2 ? oldOrder.deliveryAddress.location : undefined
        });
        updateData.measurementRequest = mRequest._id;
      } else {
        mRequest.executive = measurementExecutive;
        mRequest.status = "assigned";
        if (oldOrder.scheduledDate && !mRequest.scheduledDate) mRequest.scheduledDate = oldOrder.scheduledDate;
        if (oldOrder.scheduledTimeSlot && !mRequest.scheduledTimeSlot) mRequest.scheduledTimeSlot = oldOrder.scheduledTimeSlot;
        if (oldOrder.scheduledTime && !mRequest.scheduledTime) mRequest.scheduledTime = oldOrder.scheduledTime;
        await mRequest.save();
      }
      
      if (!trackingMessage) trackingMessage = "Measurement executive assigned";
    }
    
    if (status === 'delivered') updateData.deliveredAt = Date.now();
    if (status === 'accepted') updateData.acceptedAt = Date.now();

    const order = await Order.findByIdAndUpdate(
      id, 
      { 
        ...updateData,
        $push: { 
          trackingHistory: { 
            status: status || updateData.status || oldOrder.status, 
            message: trackingMessage || "Order details updated by Admin",
            timestamp: Date.now()
          } 
        } 
      }, 
      { new: true, runValidators: true }
    ).populate("customer tailor deliveryPartner items.service items.product");

    // Notifications AFTER Update (Prevent Race Conditions)
    if (tailor && tailor !== oldOrder.tailor?.toString()) {
      await sendNotification({
        recipient: tailor,
        type: "ORDER_ASSIGNED",
        title: "New Job Assigned! 🧵",
        message: `Job ${order.orderId || id} has been assigned to you.`,
        data: { orderId: id, targetUrl: "/partner/orders" }
      });
    }

    if (deliveryPartner && deliveryPartner !== oldOrder.deliveryPartner?.toString()) {
      const isPickup =
        order.status === "fabric-ready-for-pickup" ||
        (order.fabricPickupRequired && ["pending", "accepted"].includes(order.status));
      const taskType = isPickup ? "fabric-pickup" : "order-delivery";
      const notifyTitle = isPickup ? "Admin assigned fabric pickup 📍" : "Admin assigned delivery 📍";
      const notifyMessage = isPickup
        ? `Admin assigned order ${order.orderId || id} to you for fabric pickup. Open the app to accept.`
        : `Admin assigned order ${order.orderId || id} to you for final delivery. Open the app to accept.`;

      await sendNotification({
        recipient: deliveryPartner,
        type: "TASK_ASSIGNED",
        title: notifyTitle,
        message: notifyMessage,
        data: {
          orderId: order._id,
          orderId_str: order.orderId,
          type: order.status,
          taskType,
          assignedByAdmin: true,
          targetUrl: "/delivery/tasks",
        },
      });

      const { getIO } = require("../../../config/socket.js");
      const io = getIO();
      if (io) {
        io.to(`user_${deliveryPartner}`).emit("admin_task_assigned", {
          _id: order._id,
          orderId: order.orderId,
          taskType,
          message: notifyMessage,
          assignedByAdmin: true,
        });
        io.to("delivery_partners").emit("task_claimed", {
          orderId: order._id,
          assignedTo: deliveryPartner.toString(),
        });
      }
    }

    if (measurementExecutive) {
      const execProfile = await User.findById(measurementExecutive);
      const scheduleLabel = order.scheduledDate 
        ? `${order.scheduledDate}${order.scheduledTimeSlot ? ' (' + order.scheduledTimeSlot + ')' : ''}`
        : (order.scheduledTime ? new Date(order.scheduledTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'As soon as possible');

      await sendNotification({
        recipient: measurementExecutive,
        type: "NEW_MEASUREMENT_REQUEST",
        title: "New Measurement Request! 📐",
        message: `A measurement visit for order ${order.orderId} (${scheduleLabel}) has been assigned to you by admin.`,
        data: { 
          orderId: order._id,
          orderIdStr: order.orderId,
          scheduledDate: order.scheduledDate,
          scheduledTimeSlot: order.scheduledTimeSlot,
          scheduledTime: order.scheduledTime,
          targetUrl: "/executive/requests" 
        }
      });
      
      const { getIO } = require("../../../config/socket.js");
      const io = getIO();
      if (io) {
        io.to(`user_${measurementExecutive}`).emit("new_measurement_request", {
          orderId: order._id,
          orderIdStr: order.orderId,
          customerName: order.customer?.name || "Customer",
          customerPhone: order.customer?.phoneNumber || "",
          address: order.deliveryAddress,
          scheduledDate: order.scheduledDate,
          scheduledTimeSlot: order.scheduledTimeSlot,
          scheduledTime: order.scheduledTime,
          status: "assigned"
        });
      }
    }
    
    if (order && status === "cancelled" && oldOrder.status !== "cancelled") {
      await require("../../../utils/orderRefund.js").handleCancelledOrder(order._id, oldOrder.status);
    }

    if (order && status && status !== oldOrder.status) {
        // Earnings Distribution
        if (status === 'delivered') {
          const { distributeEarnings } = require("../../../utils/earningsEngine.js");
          try {
            await distributeEarnings(order._id);
          } catch (err) {
            console.error("Failed to distribute earnings via admin update:", err);
          }
        }

        // Notify Customer
        await sendNotification({
            recipient: order.customer?._id || order.customer,
            type: "ORDER_STATUS_UPDATED",
            title: "Order Status Changed!",
            message: `Admin has updated your order ${order.orderId} to: ${status.replace(/-/g, ' ')}`,
            data: { orderId: order._id, targetUrl: "/profile/orders" }
        });

        // Notify Tailor if not already notified by tailor change
        if (!tailor || tailor === oldOrder.tailor?.toString()) {
            await sendNotification({
                recipient: order.tailor?._id || order.tailor,
                type: "ORDER_STATUS_UPDATED",
                title: "Job Status Updated",
                message: `Admin updated order ${order.orderId} status to: ${status.replace(/-/g, ' ')}`,
                data: { orderId: order._id, targetUrl: "/partner/orders" }
            });
        }
    }

    // Invalidate admin/finance dashboard caches after order status change
    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:crm-dashboard");
    await invalidateCache("cache:admin:finance-dashboard");
    await invalidateCache("cache:admin:finance-stats");

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


/** Refund figures for a cancelled order: GET /admin/orders/:id/refund */
exports.getOrderRefund = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    const { getRefundSummary } = require("../../../utils/orderRefund.js");
    res.status(200).json({ success: true, data: await getRefundSummary(order) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** Admin decides the refund of a cancelled order: POST /admin/orders/:id/refund { amount, tailorDeduction, reason } */
exports.refundCancelledOrder = async (req, res) => {
  try {
    const { amount, tailorDeduction, reason } = req.body || {};
    const valid = (v) => v !== null && v !== "" && Number.isInteger(Number(v));
    if (!valid(amount) || !valid(tailorDeduction)) {
      return res.status(400).json({ success: false, message: "Enter the refund and tailor amounts in whole rupees" });
    }
    const { refundOrder, getRefundSummary } = require("../../../utils/orderRefund.js");
    const { order } = await refundOrder(req.params.id, {
      amount: Number(amount),
      tailorDeduction: Number(tailorDeduction),
      reason,
      by: req.user.id,
    });
    await invalidateCache("cache:admin:dashboard-stats");
    await invalidateCache("cache:admin:finance-dashboard");
    await invalidateCache("cache:admin:finance-stats");
    res.status(200).json({ success: true, data: await getRefundSummary(order) });
  } catch (error) {
    if (!error.statusCode) console.error("Refund failed:", error);
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Refund failed. No money was moved." });
  }
};

// --- CMS & MARKETING (BANNERS) ---

exports.createBanner = async (req, res) => {
  try {
    const { normalizeBannerPayload, validateBannerPayload } = require("../../../utils/bannerValidation.js");
    const payload = normalizeBannerPayload(req.body);
    const validationError = validateBannerPayload(payload);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }
    const banner = await Banner.create(payload);
    await invalidateCache("cache:public:banners*"); // also clears per-location keys
    res.status(201).json({ success: true, data: banner });
  } catch (error) {
    console.error("Error in createBanner:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllBanners = async (req, res) => {
  try {
    const banners = await Banner.find().sort("-createdAt");
    res.status(200).json({ success: true, data: banners });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateBanner = async (req, res) => {
  try {
    const existing = await Banner.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
    const { normalizeBannerPayload, validateBannerPayload } = require("../../../utils/bannerValidation.js");
    const payload = normalizeBannerPayload({ ...existing.toObject(), ...req.body });
    const validationError = validateBannerPayload(payload);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }
    const banner = await Banner.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    await invalidateCache("cache:public:banners*"); // also clears per-location keys
    res.status(200).json({ success: true, data: banner });
  } catch (error) {
    console.error("Error in updateBanner:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteBanner = async (req, res) => {
  try {
    const banner = await Banner.findByIdAndDelete(req.params.id);
    if (!banner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
    await invalidateCache("cache:public:banners*"); // also clears per-location keys
    res.status(200).json({ success: true, message: "Banner deleted" });
  } catch (error) {
    console.error("Error in getAllUsers:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- CMS NOTIFICATIONS ---

exports.sendBroadcastNotification = async (req, res) => {
  try {
    const { targetAudience, title, message } = req.body;
    
    const User = require("../../../models/User.js");
    const admin = require("../../../config/firebase.js");
    
    // Find all active users for the target role who have fcmToken or fcmTokenMobile
    const users = await User.find({ 
      role: targetAudience, 
      $or: [
        { fcmToken: { $exists: true, $not: {$size: 0} } },
        { fcmTokenMobile: { $exists: true, $not: {$size: 0} } }
      ]
    });
    
    const fcmTokens = users.flatMap(u => {
      const tokens = u.fcmToken ? [...u.fcmToken] : [];
      if (u.fcmTokenMobile) tokens.push(...u.fcmTokenMobile);
      return tokens;
    });
    
    // 1. Send via Socket.io (In-app realtime broadcast)
    const { getIO } = require("../../../config/socket.js");
    const io = getIO();
    if (io) {
      if (targetAudience === 'delivery') {
          io.to('delivery_partners').emit('new_notification', { type: 'BROADCAST', title, message });
      } else {
          io.emit('new_notification', { type: 'BROADCAST', role: targetAudience, title, message });
      }
    }
    
    if (fcmTokens.length > 0) {
      const payload = {
        notification: {
          title: title,
          body: message,
        },
        data: {
          type: 'BROADCAST',
        },
        tokens: fcmTokens
      };
      
      const { getMessaging } = require('firebase-admin/messaging');
      const response = await getMessaging().sendEachForMulticast(payload);
      console.log(`FCM Admin Broadcast Sent: ${response.successCount} successful, ${response.failureCount} failed.`);
      
      return res.status(200).json({ 
        success: true, 
        message: `Broadcast successfully sent via in-app & ${response.successCount} push devices.` 
      });
    } else {
      return res.status(200).json({ 
        success: true, 
        message: "Broadcast sent via in-app successfully (No active push tokens found)." 
      });
    }
  } catch (error) {
    console.error("Error in sendBroadcastNotification:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getNotificationLogs = async (req, res) => {
  try {
    const Notification = require("../../../models/Notification.js");
    
    // Fetch logs, sorted by most recent
    const logs = await Notification.find()
      .sort("-createdAt")
      .limit(100)
      .populate("recipient", "name email role")
      .lean();
      
    res.status(200).json({ success: true, data: logs });
  } catch (error) {
    console.error("Error in getNotificationLogs:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- CMS CONTENT (LEGAL & FAQ) ---

exports.getAllCMSContent = async (req, res) => {
  try {
    const { type } = req.query;
    let query = {};
    if (type) query.type = type;
    const contents = await CMSContent.find(query).sort("-createdAt");
    res.status(200).json({ success: true, data: contents });
  } catch (error) {
    console.error("Error in getAllCMSContent:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createCMSContent = async (req, res) => {
  try {
    if (req.body.slug) {
      const existing = await CMSContent.findOne({ slug: req.body.slug });
      if (existing) {
        const updated = await CMSContent.findByIdAndUpdate(existing._id, req.body, { new: true, runValidators: true });
        await invalidateCache("cache:public:cms-content:*");
        return res.status(200).json({ success: true, data: updated, message: "Content updated successfully" });
      }
    }
    const content = await CMSContent.create(req.body);
    await invalidateCache("cache:public:cms-content:*");
    res.status(201).json({ success: true, data: content });
  } catch (error) {
    console.error("Error in createCMSContent:", error);
    if (error.code === 11000 && req.body.slug) {
      try {
        const updated = await CMSContent.findOneAndUpdate({ slug: req.body.slug }, req.body, { new: true });
        await invalidateCache("cache:public:cms-content:*");
        return res.status(200).json({ success: true, data: updated });
      } catch (err2) {
        return res.status(400).json({ success: false, message: "A content page with this title/slug already exists." });
      }
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateCMSContent = async (req, res) => {
  try {
    const content = await CMSContent.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!content) return res.status(404).json({ success: false, message: "Content not found" });
    await invalidateCache("cache:public:cms-content:*");
    res.status(200).json({ success: true, data: content });
  } catch (error) {
    console.error("Error in updateCMSContent:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCMSContent = async (req, res) => {
  try {
    const content = await CMSContent.findByIdAndDelete(req.params.id);
    if (!content) return res.status(404).json({ success: false, message: "Content not found" });
    await invalidateCache("cache:public:cms-content:*");
    res.status(200).json({ success: true, message: "Content deleted" });
  } catch (error) {
    console.error("Error in deleteCMSContent:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllCategories = async (req, res) => {
  try {
    const { type } = req.query;
    let query = {};
    if (type) query.type = type;
    
    const categories = await Category.find(query).sort("-createdAt").lean();
    
    // Get product counts for each category
    const data = await Promise.all(categories.map(async (cat) => {
      const productCount = await Product.countDocuments({ category: cat._id });
      return { ...cat, productCount };
    }));
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("Error in getAllCategories:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createCategory = async (req, res) => {
  try {
    if (req.body.basePrice !== undefined && req.body.basePrice !== null && Number(req.body.basePrice) < 0) {
      return res.status(400).json({ success: false, message: "Base price cannot be negative" });
    }
    // Validate min/max price band for service categories
    const minP = req.body.minPrice != null ? Number(req.body.minPrice) : null;
    const maxP = req.body.maxPrice != null ? Number(req.body.maxPrice) : null;
    if (minP !== null && minP < 0) {
      return res.status(400).json({ success: false, message: "Minimum price cannot be negative" });
    }
    if (maxP !== null && maxP < 0) {
      return res.status(400).json({ success: false, message: "Maximum price cannot be negative" });
    }
    if (minP !== null && maxP !== null && maxP < minP) {
      return res.status(400).json({ success: false, message: "Maximum price must be greater than or equal to minimum price" });
    }
    const category = await Category.create(req.body);
    await invalidateCache("cache:categories:*");
    res.status(201).json({ success: true, data: category });
  } catch (error) {
    console.error("Error in createCategory:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (req.body.basePrice !== undefined && req.body.basePrice !== null && Number(req.body.basePrice) < 0) {
      return res.status(400).json({ success: false, message: "Base price cannot be negative" });
    }
    // Validate min/max price band
    const minP = req.body.minPrice != null ? Number(req.body.minPrice) : null;
    const maxP = req.body.maxPrice != null ? Number(req.body.maxPrice) : null;
    if (minP !== null && minP < 0) {
      return res.status(400).json({ success: false, message: "Minimum price cannot be negative" });
    }
    if (maxP !== null && maxP < 0) {
      return res.status(400).json({ success: false, message: "Maximum price cannot be negative" });
    }
    if (minP !== null && maxP !== null && maxP < minP) {
      return res.status(400).json({ success: false, message: "Maximum price must be greater than or equal to minimum price" });
    }
    const category = await Category.findByIdAndUpdate(id, req.body, { new: true, runValidators: true });
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });
    await invalidateCache("cache:categories:*");
    await invalidateCache("cache:services:*"); // services carry the category styles / photos
    res.status(200).json({ success: true, data: category });
  } catch (error) {
    console.error("Error in updateCategory:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- FILE UPLOADS ---

exports.uploadImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please upload a file" });
    }

    const fs = require("fs");
    const path = require("path");
    const uploadDir = path.join(__dirname, "../../../../uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    let filename = req.file.filename;
    if (!filename && req.file.buffer) {
      const ext = path.extname(req.file.originalname || "").toLowerCase() || ".jpg";
      const isVideo = (req.file.mimetype || "").startsWith("video/");
      const prefix = isVideo ? "video" : "image";
      filename = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
      await fs.promises.writeFile(path.join(uploadDir, filename), req.file.buffer);
    }

    const host = req.headers["x-forwarded-host"] || req.get("host");
    const protoHeader = req.headers["x-forwarded-proto"];
    const protocol = protoHeader ? protoHeader.split(",")[0].trim() : req.protocol;
    const imageUrl = `${protocol}://${host}/uploads/${filename}`;

    res.status(200).json({
      success: true,
      data: imageUrl,
    });
  } catch (error) {
    console.error("Error in uploadImage:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const category = await Category.findByIdAndDelete(id);
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });
    await invalidateCache("cache:categories:*");
    res.status(200).json({ success: true, message: "Category deleted" });
  } catch (error) {
    console.error("Error in deleteCategory:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- STORE MANAGEMENT (PRODUCTS) ---

exports.getAllProducts = async (req, res) => {
  try {
    const { category, search, stockStatus } = req.query;
    let query = {};
    
    if (category) query.category = category;
    if (search) query.name = { $regex: search, $options: "i" };
    
    if (stockStatus) {
      if (stockStatus === "out_of_stock") query.stock = 0;
      if (stockStatus === "low_stock") query.stock = { $gt: 0, $lte: 5 };
      if (stockStatus === "in_stock") query.stock = { $gt: 5 };
    }

    const products = await Product.find(query)
      .populate("category", "name")
      .populate("tailor", "name shopName")
      .sort("-createdAt");
      
    res.status(200).json({ success: true, count: products.length, data: products });
  } catch (error) {
    console.error("Error in getAllProducts:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const payload = { ...req.body };
    
    // If Admin is creating and no tailor is specified, assign Silaiwala Central Store tailor
    if (!payload.tailor) {
      const systemTailor = await Tailor.findOne({ shopName: /Silaiwala Central Store/i });
      if (systemTailor) {
        payload.tailor = systemTailor._id;
      } else {
        // Fallback to any existing tailor if system tailor isn't found
        const anyTailor = await Tailor.findOne();
        if (anyTailor) payload.tailor = anyTailor._id;
      }
    }

    if (!payload.tailor) {
      return res.status(400).json({ success: false, message: "A tailor ID is required to create a product. Please seed or create a tailor first." });
    }

    const product = await Product.create({
      ...payload,
      status: payload.status || "approved",
      isActive: payload.isActive !== undefined ? payload.isActive : true,
    });
    await invalidateCache("cache:products:*");
    res.status(201).json({ success: true, data: product });
  } catch (error) {
    console.error("Error in createProduct:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    await invalidateCache("cache:products:*");
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error("Error in updateProduct:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    await invalidateCache("cache:products:*");
    res.status(200).json({ success: true, message: "Product deleted" });
  } catch (error) {
    console.error("Error in deleteProduct:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- INVENTORY MANAGEMENT ---

exports.updateInventory = async (req, res) => {
  try {
    const { id } = req.params;
    const { stock, inStock } = req.body;
    
    const product = await Product.findByIdAndUpdate(
      id, 
      { 
        stock, 
        inStock: inStock !== undefined ? inStock : (stock > 0) 
      }, 
      { new: true }
    );
    
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    await invalidateCache("cache:products:*");
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error("Error in updateInventory:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- COUPON MANAGEMENT ---

const {
  normalizeCouponPayload,
  validateCouponPayload,
  normalizeCheckoutType,
  isPromoApplicableToCheckout,
} = require("../../../utils/promoDiscount.js");

exports.getAllCoupons = async (req, res) => {
  try {
    const coupons = await PromoCode.find().sort("-createdAt");
    res.status(200).json({ success: true, count: coupons.length, data: coupons });
  } catch (error) {
    console.error("Error in getAllCoupons:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createCoupon = async (req, res) => {
  try {
    const payload = normalizeCouponPayload(req.body);
    const validationError = validateCouponPayload(payload);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const existing = await PromoCode.findOne({ code: payload.code });
    if (existing) {
      return res.status(400).json({ success: false, message: "Coupon code already exists" });
    }

    const coupon = await PromoCode.create(payload);
    res.status(201).json({ success: true, data: coupon });
  } catch (error) {
    console.error("Error in createCoupon:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateCoupon = async (req, res) => {
  try {
    const existing = await PromoCode.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: "Coupon not found" });

    const payload = normalizeCouponPayload({ ...existing.toObject(), ...req.body });
    const validationError = validateCouponPayload(payload);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const duplicate = await PromoCode.findOne({
      code: payload.code,
      _id: { $ne: req.params.id },
    });
    if (duplicate) {
      return res.status(400).json({ success: false, message: "Coupon code already exists" });
    }

    const coupon = await PromoCode.findByIdAndUpdate(req.params.id, payload, {
      new: true,
      runValidators: true,
    });
    res.status(200).json({ success: true, data: coupon });
  } catch (error) {
    console.error("Error in updateCoupon:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCoupon = async (req, res) => {
  try {
    const coupon = await PromoCode.findByIdAndDelete(req.params.id);
    if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
    res.status(200).json({ success: true, message: "Coupon deleted" });
  } catch (error) {
    console.error("Error in deleteCoupon:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- FINANCE MANAGEMENT ---

exports.getFinancialStats = async (req, res) => {
  try {
    const orders = await Order.find({ paymentStatus: "paid" });
    
    const totalRevenue = orders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);
    const platformCommission = orders.reduce((acc, o) => acc + (o.platformFee || 0) + (o.tailorCommissionAmount || 0), 0);
    
    const pendingPayoutsDoc = await Payout.find({ status: "pending" });
    const pendingPayouts = pendingPayoutsDoc.reduce((acc, p) => acc + (p.amount || 0), 0);
    
    const refundedOrders = await Order.find({ paymentStatus: "refunded" });
    const refundsProcessed = refundedOrders.reduce((acc, o) => acc + (o.refund?.amount ?? o.totalAmount ?? 0), 0);

    // Weekly Revenue Trend (Last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const trendData = await Order.aggregate([
      { $match: { paymentStatus: "paid", createdAt: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          revenue: { $sum: "$totalAmount" }
        }
      },
      { $sort: { "_id": 1 } }
    ]);

    // Map to last 7 days names (Mon, Tue...)
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const formattedTrend = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const dayName = days[d.getDay()];
        const match = trendData.find(t => t._id === dateStr);
        formattedTrend.push({
            name: dayName,
            revenue: match ? match.revenue : 0
        });
    }

    res.status(200).json({
      success: true,
      data: {
        totalRevenue,
        platformCommission,
        pendingPayouts,
        refundsProcessed,
        revenueTrend: formattedTrend
      }
    });
  } catch (error) {
    console.error("Error in getFinancialStats:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getTransactions = async (req, res) => {
  try {
    const { search } = req.query;
    let query = { paymentStatus: { $in: ["paid", "refunded"] } };
    
    if (search) {
      query.$or = [
        { orderId: { $regex: search, $options: "i" } },
        { paymentId: { $regex: search, $options: "i" } }
      ];
    }

    const transactions = await Order.find(query)
      .populate("customer", "name")
      .sort("-createdAt")
      .limit(50);
      
    res.status(200).json({
      success: true,
      data: transactions.map(t => ({
        id: t.paymentId || 'TXN-' + t._id.toString().slice(-6),
        orderId: t.orderId,
        date: t.createdAt,
        customer: t.customer?.name || 'Guest',
        amount: t.totalAmount,
        type: t.paymentStatus === 'paid' ? 'Credit' : 'Debit',
        method: t.razorpayOrderId ? 'Online (Razorpay)' : 'Cash',
        status: t.paymentStatus === 'paid' ? 'Completed' : 'Refunded'
      }))
    });
  } catch (error) {
    console.error("Error in getTransactions:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllPayouts = async (req, res) => {
  try {
    const payouts = await Payout.find()
      .populate("user", "name role email")
      .sort("-createdAt");
    res.status(200).json({ success: true, data: payouts });
  } catch (error) {
    console.error("Error in getAllPayouts:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updatePayoutStatus = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { id } = req.params;
    const { status, transactionReference, notes } = req.body;
    
    const payout = await Payout.findById(id).session(session);
    if (!payout) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: "Payout not found" });
    }

    const oldStatus = payout.status;
    payout.status = status;
    if (transactionReference) payout.transactionReference = transactionReference;
    if (notes) payout.notes = notes;
    if (status === 'completed') payout.processedAt = Date.now();
    
    await payout.save({ session });

    // Handle Wallet Transaction Update
    const WalletTransaction = require("../../../models/WalletTransaction.js");
    const transaction = await WalletTransaction.findOne({ 
      user: payout.user, // Payout model uses 'user' for user ref
      amount: payout.amount,
      type: "debit",
      category: "withdrawal",
      status: "pending"
    }).session(session);

    if (transaction) {
      transaction.status = status === 'completed' ? 'completed' : (status === 'failed' ? 'failed' : 'pending');
      await transaction.save({ session });
    }

    // Refund logic if payout failed and it was previously pending/processing
    if (status === 'failed' && oldStatus !== 'failed' && oldStatus !== 'completed') {
      const User = require("../../../models/User.js");
      const user = await User.findById(payout.user);
      
      let profile;
      if (user.role === 'tailor') {
        const Tailor = require("../../../models/Tailor.js");
        profile = await Tailor.findOne({ user: user._id }).session(session);
      } else if (user.role === 'delivery') {
        const Delivery = require("../../../models/Delivery.js");
        profile = await Delivery.findOne({ user: user._id }).session(session);
      }

      if (profile) {
        profile.walletBalance += payout.amount;
        await profile.save({ session });

        // Create a credit transaction for the refund
        await WalletTransaction.create([{
          user: user._id,
          amount: payout.amount,
          type: "credit",
          category: "withdrawal", // Or maybe 'refund'
          status: "completed",
          description: `Refund for failed payout ${payout.payoutId}`
        }], { session });
      }
    }

    await session.commitTransaction();
    res.status(200).json({ success: true, data: payout });
  } catch (error) {
    await session.abortTransaction();
    console.error("Error in updatePayoutStatus:", error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

// --- SYSTEM SETTINGS ---

exports.getSettings = async (req, res) => {
  try {
    const settings = await Settings.getSettings();
    res.status(200).json({ success: true, data: settings });
  } catch (error) {
    console.error("Error in getSettings:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const settings = await Settings.getSettings();
    const updateData = req.body;
    
    // Deep merge or specific updates
    if (updateData.general) {
      if (updateData.general.appLogos) {
        updateData.general.appLogos = {
          ...(settings.general.appLogos?.toObject?.() ?? settings.general.appLogos ?? {}),
          ...updateData.general.appLogos,
        };
      }

      settings.general = {
        ...(settings.general.toObject?.() ?? settings.general),
        ...updateData.general,
      };
    }
    if (updateData.maintenanceMode) settings.maintenanceMode = updateData.maintenanceMode;
    if (updateData.notifications) settings.notifications = updateData.notifications;
    if (updateData.paymentGateways) settings.paymentGateways = updateData.paymentGateways;
    if (updateData.appConfig) settings.appConfig = updateData.appConfig;
    if (updateData.visitFee) settings.visitFee = updateData.visitFee;
    if (updateData.pricing) settings.pricing = updateData.pricing;
    if (updateData.commissions) settings.commissions = { ...settings.commissions, ...updateData.commissions };
    if (updateData.walletConfig) settings.walletConfig = { ...settings.walletConfig, ...updateData.walletConfig };
    if (updateData.codWalletConfig) settings.codWalletConfig = updateData.codWalletConfig;
    if (updateData.deliveryRates) settings.deliveryRates = { ...settings.deliveryRates, ...updateData.deliveryRates };
    if (updateData.executiveRates) settings.executiveRates = updateData.executiveRates;
    if (updateData.bridalConfig) {
      const bc = updateData.bridalConfig;
      const cur = settings.bridalConfig?.toObject?.() ?? settings.bridalConfig ?? {};
      const pct = Number(bc.advancePercentage);
      const fee = Number(bc.platformFee);
      settings.bridalConfig = {
        advancePercentage: Number.isFinite(pct) ? Math.min(Math.max(pct, 0), 100) : (cur.advancePercentage ?? 30),
        platformFee: Number.isFinite(fee) && fee >= 0 ? fee : (cur.platformFee ?? 0),
      };
    }
    if (updateData.loyaltyConfig) settings.loyaltyConfig = updateData.loyaltyConfig;
    if (updateData.executiveVisitConfig) {
      const charge = Number(updateData.executiveVisitConfig.visitCharge);
      settings.executiveVisitConfig = {
        visitCharge: Number.isFinite(charge) && charge >= 0 ? Math.round(charge) : (settings.executiveVisitConfig?.visitCharge ?? 0),
      };
    }
    if (updateData.referralConfig) settings.referralConfig = updateData.referralConfig;
    if (updateData.tailorSearch) settings.tailorSearch = updateData.tailorSearch;
    if (updateData.assignmentConfig) {
      const ac = updateData.assignmentConfig;
      const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min ? Math.min(n, max) : d; };
      settings.assignmentConfig = {
        deliveryRadiusKm: num(ac.deliveryRadiusKm, 15, 1, 100),
        measurementRadiusKm: num(ac.measurementRadiusKm, 25, 1, 100),
        adminEscalationMinutes: num(ac.adminEscalationMinutes, 10, 1, 180),
      };
    }
    if (updateData.landingCategories && Array.isArray(updateData.landingCategories)) {
      settings.landingCategories = updateData.landingCategories;
    }

    await settings.save();
    await invalidateCache("cache:public:settings");
    await invalidateCache("cache:public:landing-categories");
    res.status(200).json({ success: true, data: settings, message: "Settings updated successfully" });
  } catch (error) {
    console.error("Error in updateSettings:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- LANDING PAGE CATEGORIES MANAGEMENT ---

exports.getLandingCategories = async (req, res) => {
  try {
    const settings = await Settings.getSettings();
    const categories = settings.landingCategories && settings.landingCategories.length > 0
      ? settings.landingCategories
      : Settings.DEFAULT_LANDING_CATEGORIES;
    res.status(200).json({ success: true, data: categories });
  } catch (error) {
    console.error("Error in getLandingCategories:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateLandingCategories = async (req, res) => {
  try {
    const { categories } = req.body;
    if (!Array.isArray(categories)) {
      return res.status(400).json({ success: false, message: "categories must be an array" });
    }
    const settings = await Settings.getSettings();
    settings.landingCategories = categories;
    await settings.save();
    await invalidateCache("cache:public:landing-categories");
    await invalidateCache("cache:public:settings");
    res.status(200).json({ success: true, data: settings.landingCategories, message: "Landing categories updated successfully" });
  } catch (error) {
    console.error("Error in updateLandingCategories:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.resetLandingCategories = async (req, res) => {
  try {
    const settings = await Settings.getSettings();
    settings.landingCategories = Settings.DEFAULT_LANDING_CATEGORIES;
    await settings.save();
    await invalidateCache("cache:public:landing-categories");
    await invalidateCache("cache:public:settings");
    res.status(200).json({ success: true, data: settings.landingCategories, message: "Landing categories reset to defaults" });
  } catch (error) {
    console.error("Error in resetLandingCategories:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- REPORTS MANAGEMENT ---

exports.generateReport = async (req, res) => {
  try {
    const { type, range, format } = req.query;
    
    let startDate = new Date();
    if (range === 'this_month') startDate.setDate(1);
    else if (range === 'last_month') {
        startDate.setMonth(startDate.getMonth() - 1);
        startDate.setDate(1);
    } else {
        startDate.setDate(startDate.getDate() - 30); // Default 30 days
    }

    let reportData = [];
    let summary = {};

    switch (type) {
      case 'sales':
        const sales = await Order.find({ createdAt: { $gte: startDate }, paymentStatus: 'paid' });
        summary = {
            totalOrders: sales.length,
            totalRevenue: sales.reduce((acc, o) => acc + o.totalAmount, 0),
            commission: sales.reduce((acc, o) => acc + (o.platformFee || 0) + (o.tailorCommissionAmount || 0), 0),
        };
        reportData = sales.map(o => ({
            orderId: o.orderId,
            date: o.createdAt,
            amount: o.totalAmount,
            status: o.status
        }));
        break;

      case 'tailor':
        const tailorsCount = await User.countDocuments({ role: 'tailor' });
        const completedJobs = await Order.countDocuments({ status: 'delivered', createdAt: { $gte: startDate } });
        summary = {
            activeTailors: tailorsCount,
            jobsCompleted: completedJobs,
            avgCompletionRate: "85%" // Mocked metric
        };
        // Detailed tailor breakup
        const tailors = await User.find({ role: 'tailor' }).limit(20);
        reportData = tailors.map(t => ({
            name: t.name,
            totalEarnings: Math.floor(Math.random() * 50000), // Mock
            rating: 4.5
        }));
        break;

      case 'customer':
        const newUsers = await User.countDocuments({ role: 'customer', createdAt: { $gte: startDate } });
        const ordersPerUser = await Order.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            { $group: { _id: "$customer", count: { $sum: 1 }, total: { $sum: "$totalAmount" } } }
        ]);
        summary = {
            newCustomers: newUsers,
            returningCustomers: ordersPerUser.filter(u => u.count > 1).length,
            avgOrderValue: ordersPerUser.length > 0 ? (ordersPerUser.reduce((acc, u) => acc + u.total, 0) / ordersPerUser.length) : 0
        };
        reportData = ordersPerUser.slice(0, 20); // Top customers
        break;

      case 'delivery':
        const shipments = await Order.countDocuments({ status: 'delivered', createdAt: { $gte: startDate } });
        summary = {
            totalShipments: shipments,
            avgDeliveryTime: "4.2 Days",
            failedDeliveries: await Order.countDocuments({ status: 'cancelled', createdAt: { $gte: startDate } })
        };
        break;

      default:
        return res.status(400).json({ success: false, message: "Invalid report type" });
    }

    res.status(200).json({
      success: true,
      data: {
        type,
        generatedAt: new Date(),
        summary,
        details: reportData,
        downloadUrl: format === 'pdf' ? `/reports/sample_report.pdf` : `/reports/sample_report.csv`
      }
    });
  } catch (error) {
    console.error("Error in generateReport:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// 6. SERVICE APPROVAL MANAGEMENT
// ==========================================

const asyncHandler = require("../../../utils/asyncHandler.js");
const ErrorResponse = require("../../../utils/errorResponse.js");

/**
 * @desc    Get all pending services
 * @route   GET /api/v1/admin/services/pending
 * @access  Private/Admin
 */
exports.getPendingServices = asyncHandler(async (req, res, next) => {
  const pendingServices = await Service.find({ status: "pending" })
    .populate({
      path: "tailor",
      select: "shopName user rating location specializations",
      populate: { path: "user", select: "name email phone profileImage" }
    })
    .populate("category", "name minPrice maxPrice basePrice description image")
    .sort("-createdAt");

  res.status(200).json({
    success: true,
    count: pendingServices.length,
    data: pendingServices,
  });
});

/**
 * @desc    Approve a pending service
 * @route   PATCH /api/v1/admin/services/:id/approve
 * @access  Private/Admin
 */
exports.approveServiceStatus = asyncHandler(async (req, res, next) => {
  const service = await Service.findById(req.params.id);
  if (!service) {
    return next(new ErrorResponse("Service not found", 404));
  }

  service.status = "approved";
  service.isActive = true;
  service.rejectionReason = null;
  await service.save();

  const { invalidateCache } = require("../../../utils/cache.js");
  await invalidateCache("cache:services:*");

  const tailor = await Tailor.findById(service.tailor).populate("user");
  if (tailor?.user) {
    await sendNotification({
      recipient: tailor.user._id,
      type: "SYSTEM_NOTICE",
      title: "Service approved",
      message: `Your service "${service.title}" is now live for customers.`,
      data: { targetUrl: "/partner/products" },
    });
  }

  res.status(200).json({
    success: true,
    data: service,
  });
});

/**
 * @desc    Reject a pending service
 * @route   PATCH /api/v1/admin/services/:id/reject
 * @access  Private/Admin
 */
exports.rejectServiceStatus = asyncHandler(async (req, res, next) => {
  const { reason } = req.body;
  const service = await Service.findById(req.params.id);
  
  if (!service) {
    return next(new ErrorResponse("Service not found", 404));
  }

  service.status = "rejected";
  service.isActive = false;
  service.rejectionReason = reason || "Does not meet our guidelines";
  await service.save();

  const { invalidateCache } = require("../../../utils/cache.js");
  await invalidateCache("cache:services:*");

  const tailor = await Tailor.findById(service.tailor).populate("user");
  if (tailor?.user) {
    await sendNotification({
      recipient: tailor.user._id,
      type: "SYSTEM_NOTICE",
      title: "Service rejected",
      message: `Your service "${service.title}" was not approved. Reason: ${service.rejectionReason}`,
      data: { targetUrl: "/partner/products" },
    });
  }

  res.status(200).json({
    success: true,
    data: service,
  });
});

/**
 * @desc    Get tailor garments/fabrics pending admin approval
 * @route   GET /api/v1/admin/tailors/products/pending
 */
exports.getPendingProducts = asyncHandler(async (req, res, next) => {
  const pendingProducts = await Product.find({ status: "pending" })
    .populate({
      path: "tailor",
      select: "shopName user rating location",
      populate: { path: "user", select: "name email phone profileImage" }
    })
    .populate("category", "name description")
    .sort("-createdAt");

  res.status(200).json({
    success: true,
    count: pendingProducts.length,
    data: pendingProducts,
  });
});

exports.approveProductStatus = asyncHandler(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return next(new ErrorResponse("Product not found", 404));
  }

  product.status = "approved";
  product.isActive = true;
  product.rejectionReason = null;
  await product.save();

  const { invalidateCache } = require("../../../utils/cache.js");
  await invalidateCache("cache:products:*");

  const tailor = await Tailor.findById(product.tailor).populate("user");
  if (tailor?.user) {
    await sendNotification({
      recipient: tailor.user._id,
      type: "SYSTEM_NOTICE",
      title: "Product approved",
      message: `Your ${product.productType === "fabric" ? "fabric" : "garment"} "${product.name}" is now visible to customers.`,
      data: { targetUrl: "/partner/products" },
    });
  }

  res.status(200).json({ success: true, data: product });
});

exports.rejectProductStatus = asyncHandler(async (req, res, next) => {
  const { reason } = req.body;
  const product = await Product.findById(req.params.id);
  if (!product) {
    return next(new ErrorResponse("Product not found", 404));
  }

  product.status = "rejected";
  product.isActive = false;
  product.rejectionReason = reason || "Does not meet our guidelines";
  await product.save();

  const { invalidateCache } = require("../../../utils/cache.js");
  await invalidateCache("cache:products:*");

  const tailor = await Tailor.findById(product.tailor).populate("user");
  if (tailor?.user) {
    await sendNotification({
      recipient: tailor.user._id,
      type: "SYSTEM_NOTICE",
      title: "Product rejected",
      message: `Your product "${product.name}" was not approved. Reason: ${product.rejectionReason}`,
      data: { targetUrl: "/partner/products" },
    });
  }

  res.status(200).json({ success: true, data: product });
});

// ==========================================
// 7. SHIPROCKET SHIPMENTS DASHBOARD
// ==========================================

/**
 * @desc    Get all Shiprocket shipments for admin dashboard
 * @route   GET /api/v1/admin/shiprocket/shipments
 * @access  Private (Admin)
 * @query   page, limit, status (shiprocket currentStatus), tailorId, search (orderId/AWB)
 */
exports.getShiprocketShipments = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, tailorId, search } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    // Build query filter
    const query = { deliveryProvider: 'shiprocket' };

    if (tailorId) {
      query.tailor = tailorId;
    }

    if (status) {
      query['shiprocketDetails.currentStatus'] = status;
    }

    if (search) {
      query.$or = [
        { orderId: { $regex: search, $options: 'i' } },
        { 'shiprocketDetails.awbCode': { $regex: search, $options: 'i' } },
      ];
    }

    // Get paginated shipments
    const [shipments, total] = await Promise.all([
      Order.find(query)
        .populate('customer', 'name email phoneNumber')
        .populate('tailor', 'name email phoneNumber')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .lean(),
      Order.countDocuments(query),
    ]);

    // Get tailor profiles for shop name & pickup location
    const tailorUserIds = [...new Set(shipments.map(s => s.tailor?._id?.toString()).filter(Boolean))];
    const tailorProfiles = await Tailor.find({ user: { $in: tailorUserIds } }).lean();
    const tailorProfileMap = {};
    tailorProfiles.forEach(tp => {
      tailorProfileMap[tp.user.toString()] = tp;
    });

    // Format response
    const formattedShipments = shipments.map(order => {
      const tailorProfile = tailorProfileMap[order.tailor?._id?.toString()];
      return {
        _id: order._id,
        orderId: order.orderId,
        tailor: {
          _id: order.tailor?._id,
          name: order.tailor?.name || 'Unknown',
          shopName: tailorProfile?.shopName || '',
          pickupLocation: tailorProfile?.shiprocketPickupLocation || 'Not Set',
          isShiprocketConfigured: tailorProfile?.isShiprocketConfigured || false,
        },
        customer: {
          _id: order.customer?._id,
          name: order.customer?.name || 'Unknown',
          phone: order.customer?.phoneNumber || '',
        },
        shiprocket: {
          shipmentId: order.shiprocketDetails?.shipmentId || '',
          orderId: order.shiprocketDetails?.orderId || '',
          awbCode: order.shiprocketDetails?.awbCode || '',
          courierName: order.shiprocketDetails?.courierName || '',
          trackingUrl: order.shiprocketDetails?.trackingUrl || '',
          currentStatus: order.shiprocketDetails?.currentStatus || 'UNKNOWN',
          pickupScheduled: order.shiprocketDetails?.pickupScheduled || false,
        },
        totalAmount: order.totalAmount,
        paymentStatus: order.paymentStatus,
        orderStatus: order.status,
        updatedAt: order.updatedAt,
        createdAt: order.createdAt,
      };
    });

    // Summary aggregation (counts by Shiprocket status + total value)
    const summaryAgg = await Order.aggregate([
      { $match: { deliveryProvider: 'shiprocket' } },
      {
        $group: {
          _id: '$shiprocketDetails.currentStatus',
          count: { $sum: 1 },
          totalValue: { $sum: '$totalAmount' },
        },
      },
    ]);

    const summary = {
      total: 0,
      totalValue: 0,
      byStatus: {},
    };

    summaryAgg.forEach(item => {
      const statusKey = item._id || 'UNKNOWN';
      summary.byStatus[statusKey] = { count: item.count, totalValue: item.totalValue };
      summary.total += item.count;
      summary.totalValue += item.totalValue;
    });

    // Count tailors with failed/missing Shiprocket setup
    const failedSetupCount = await Tailor.countDocuments({
      registrationStatus: 'verified',
      $or: [
        { isShiprocketConfigured: false },
        { isShiprocketConfigured: { $exists: false } },
      ],
    });

    summary.failedPickupLocations = failedSetupCount;

    res.status(200).json({
      success: true,
      data: {
        shipments: formattedShipments,
        summary,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      },
    });
  } catch (error) {
    console.error("Error in getShiprocketShipments:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- SIDEBAR BADGE COUNTS ---
exports.getSidebarBadgeCounts = async (req, res) => {
  try {
    const OfflineOrder = require("../../../models/OfflineOrder.js");
    const BulkOrder = require("../../../models/BulkOrder.js");
    const CashDeposit = require("../../../models/CashDeposit.js");
    const Issue = require("../../../models/Issue.js");
    const SupportTicket = require("../../../models/SupportTicket.js");

    const [
      ordersCount,
      offlineOrdersCount,
      bulkOrdersCount,
      tailorsCount,
      measurementExecsCount,
      deliveryCount,
      servicesCount,
      productsCount,
      issuesCount,
      supportCount,
      financeCount
    ] = await Promise.all([
      // Orders needing admin action (pending/placed)
      Order.countDocuments({ status: { $in: ["pending", "placed"] } }),
      // Offline orders with pending status
      OfflineOrder ? OfflineOrder.countDocuments({ status: "pending" }).catch(() => 0) : 0,
      // Bulk orders needing admin quote/review
      BulkOrder ? BulkOrder.countDocuments({ status: { $in: ["pending", "reviewing"] } }).catch(() => 0) : 0,
      // Tailor registrations pending admin approval
      User.countDocuments({ role: "tailor", isActive: false }),
      // Measurement exec registrations pending approval
      User.countDocuments({ role: "measurement_executive", isActive: false }),
      // Delivery partners pending approval + pending COD cash deposits
      (async () => {
        const unapprovedDP = await User.countDocuments({ role: "delivery", isActive: false });
        const pendingDeposits = CashDeposit ? await CashDeposit.countDocuments({ status: "pending" }).catch(() => 0) : 0;
        return unapprovedDP + pendingDeposits;
      })(),
      // Custom services created by tailors pending admin approval
      Service ? Service.countDocuments({ isCustom: true, status: "pending" }).catch(() => 0) : 0,
      // Tailor store products pending approval
      Product ? Product.countDocuments({ isApproved: false, status: "pending" }).catch(() => 0) : 0,
      // Customer/tailor/partner issues needing admin resolution
      Issue ? Issue.countDocuments({ status: { $in: ["pending", "under_review", "open"] } }).catch(() => 0) : 0,
      // Open support tickets
      SupportTicket ? SupportTicket.countDocuments({ status: { $in: ["Pending", "In Progress"] } }).catch(() => 0) : 0,
      // Pending payouts
      Payout ? Payout.countDocuments({ status: { $in: ["pending", "processing"] } }).catch(() => 0) : 0
    ]);

    res.status(200).json({
      success: true,
      data: {
        orders: ordersCount,
        "offline-orders": offlineOrdersCount,
        "bulk-orders": bulkOrdersCount,
        tailors: tailorsCount,
        "measurement-executives": measurementExecsCount,
        delivery: deliveryCount,
        services: servicesCount,
        store: productsCount,
        issues: issuesCount,
        support: supportCount,
        finance: financeCount
      }
    });
  } catch (error) {
    console.error("Error in getSidebarBadgeCounts:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

