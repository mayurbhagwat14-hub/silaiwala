/**
 * Bridal booking test data.
 *
 *   node scripts/seedBridal.js            → seed (asks for --confirm on a non-local DB)
 *   node scripts/seedBridal.js --confirm  → seed on a remote DB
 *   node scripts/seedBridal.js --clean --confirm  → remove everything this script created
 *
 * Every document created here carries `seedTag: "bridal-test"` (written straight to the
 * collection, invisible to the app) so --clean removes only seeded data.
 * Test logins use phone + OTP 123456 (needs USE_DEFAULT_OTP=true on the server).
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");

const m = (name) => require(path.join(__dirname, "..", "src", "models", name));
const User = m("User.js");
const Customer = m("Customer.js");
const Tailor = m("Tailor.js");
const MeasurementExecutive = m("MeasurementExecutive.js");
const Delivery = m("Delivery.js");
const Product = m("Product.js");
const Category = m("Category.js");
const Settings = m("Settings.js");
const BridalOutfit = m("BridalOutfit.js");
const BridalBooking = m("BridalBooking.js");
const { computeBridalPricing } = require(path.join(__dirname, "..", "src", "modules", "bridal", "utils", "bridalPricing.js"));

const TAG = "bridal-test";
const args = process.argv.slice(2);
const CLEAN = args.includes("--clean");
const CONFIRM = args.includes("--confirm");

const SEEDED_MODELS = [BridalBooking, BridalOutfit, Product, Category, Customer, Tailor, MeasurementExecutive, Delivery, User];
const tag = (Model, id) => Model.collection.updateOne({ _id: id }, { $set: { seedTag: TAG } });

// ── Dates relative to today (IST) ──
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const plus = (n) => {
  const d = new Date(`${today()}T00:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
};

const IMG = {
  lehenga: "https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?w=800",
  sharara: "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=800",
  pheran: "https://images.unsplash.com/photo-1594736797933-d0501ba2fe65?w=800",
  gown: "https://images.unsplash.com/photo-1566174053879-31528523f8ae?w=800",
  silk: "https://images.unsplash.com/photo-1610419266710-d8e7c2e3640c?w=600",
  velvet: "https://images.unsplash.com/photo-1528459801416-a9e53bbf4e17?w=600",
};

const f = (key, label, placeholder, isRequired = true) => ({ type: "field", key, label, placeholder, isRequired });
const h = (key, label) => ({ type: "heading", key, label, placeholder: "", isRequired: false });

const OUTFITS = [
  {
    key: "lehenga",
    name: "Bridal Lehenga",
    price: 8000,
    deliveryTime: "20-25 days",
    description: "Heavy bridal lehenga with choli and can-can, hand embroidery on request.",
    images: [IMG.lehenga],
    measurementFields: [
      h("heading_choli", "Choli / Blouse"),
      f("bust", "Bust", "34"), f("underBust", "Under Bust", "30"), f("shoulder", "Shoulder", "14"),
      f("blouseLength", "Blouse Length", "15"), f("sleeveLength", "Sleeve Length", "12"),
      h("heading_skirt", "Lehenga Skirt"),
      f("waist", "Waist", "28"), f("hips", "Hips", "38"), f("skirtLength", "Skirt Length", "42"),
    ],
  },
  {
    key: "sharara",
    name: "Sharara Suit",
    price: 6000,
    deliveryTime: "12-15 days",
    description: "Festive sharara suit with kurta, flared sharara and dupatta.",
    images: [IMG.sharara],
    measurementFields: [
      f("bust", "Bust", "34"), f("waist", "Waist", "28"), f("hips", "Hips", "38"),
      f("kurtaLength", "Kurta Length", "32"), f("bottomLength", "Bottom Length", "40"),
    ],
  },
  {
    key: "pheran",
    name: "Bridal Pheran",
    price: 3000,
    deliveryTime: "10-12 days",
    description: "Kashmiri bridal pheran with tilla work.",
    images: [IMG.pheran],
    measurementFields: [
      f("bust", "Bust", "34"), f("shoulder", "Shoulder", "14"), f("fullLength", "Full Length", "48"),
      f("sleeveLength", "Sleeve Length", "20"), f("sleeveOpening", "Sleeve Opening", "10", false),
    ],
  },
  {
    key: "gown",
    name: "Reception Gown",
    price: 2500,
    deliveryTime: "10 days",
    description: "Floor-length reception gown with a fitted bodice.",
    images: [IMG.gown],
    measurementFields: [
      f("bust", "Bust", "34"), f("waist", "Waist", "28"), f("hips", "Hips", "38"), f("fullLength", "Full Length", "58"),
    ],
  },
];

const PEOPLE = {
  customer: { name: "Ayesha Mir (Test)", email: "bridal.customer@seedtest.com", phoneNumber: "9000000101", role: "customer" },
  tailor: { name: "Zeenat Bano (Test)", email: "bridal.tailor@seedtest.com", phoneNumber: "9000000102", role: "tailor" },
  tailor2: { name: "Imtiyaz Darzi (Test)", email: "bridal.tailor2@seedtest.com", phoneNumber: "9000000105", role: "tailor" },
  executive: { name: "Imran Bhat (Test)", email: "bridal.executive@seedtest.com", phoneNumber: "9000000103", role: "measurement_executive" },
  delivery: { name: "Adil Khan (Test)", email: "bridal.delivery@seedtest.com", phoneNumber: "9000000104", role: "delivery" },
};

const SRINAGAR = [74.7973, 34.0837]; // [lng, lat]

const hostOf = (uri = "") => (uri.match(/@([^/?]+)/) || uri.match(/\/\/([^/?]+)/) || [])[1] || "unknown";

async function clean() {
  for (const Model of SEEDED_MODELS) {
    const r = await Model.collection.deleteMany({ seedTag: TAG });
    if (r.deletedCount) console.log(`  removed ${r.deletedCount} ${Model.modelName}`);
  }
  // Notifications sent to seeded users are left alone (harmless, and not tagged)
}

async function upsertUser(p) {
  let user = await User.findOne({ email: p.email });
  if (!user) {
    const clash = await User.findOne({ phoneNumber: p.phoneNumber });
    if (clash) throw new Error(`Phone ${p.phoneNumber} already belongs to another account (${clash.email}). Change PEOPLE in the script.`);
    user = await User.create({ ...p, password: "Test@1234", isActive: true, isVerified: true });
    await tag(User, user._id);
  }
  return user;
}

async function seed() {
  // ── Settings ──
  const settings = await Settings.getSettings();
  settings.bridalConfig = { advancePercentage: 30, platformFee: 499 };
  await settings.save();
  console.log("  bridal settings: 30% advance, ₹499 platform fee");

  // ── Outfits ──
  const outfits = {};
  for (const [i, o] of OUTFITS.entries()) {
    let doc = await BridalOutfit.findOne({ name: o.name });
    if (!doc) {
      doc = await BridalOutfit.create({ ...o, sortOrder: i });
      await tag(BridalOutfit, doc._id);
    }
    outfits[o.key] = doc;
  }
  console.log(`  outfits: ${Object.values(outfits).map((o) => o.name).join(", ")}`);

  // ── People ──
  const users = {};
  for (const [k, p] of Object.entries(PEOPLE)) users[k] = await upsertUser(p);

  let customerProfile = await Customer.findOne({ user: users.customer._id });
  if (!customerProfile) {
    customerProfile = await Customer.create({ user: users.customer._id });
    await tag(Customer, customerProfile._id);
  }
  if (!customerProfile.addresses?.length) {
    customerProfile.addresses = [{
      type: "Home", receiverName: "Ayesha Mir", phone: PEOPLE.customer.phoneNumber,
      street: "House 12, Rajbagh", city: "Srinagar", state: "Jammu & Kashmir", zipCode: "190008", isDefault: true,
      location: { type: "Point", coordinates: SRINAGAR },
    }];
    await customerProfile.save();
  }
  const address = customerProfile.addresses[0].toObject();
  delete address._id;

  const tailorDocs = {};
  for (const [k, shopName] of [["tailor", "Zeenat Tailors (Test)"], ["tailor2", "Darzi Couture (Test)"]]) {
    let t = await Tailor.findOne({ user: users[k]._id });
    if (!t) {
      t = await Tailor.create({
        user: users[k]._id, shopName, registrationStatus: "verified", rating: 4.8,
        location: { type: "Point", coordinates: [74.8 + (k === "tailor2" ? 0.02 : 0), 34.07], address: "Lal Chowk", city: "Srinagar", state: "Jammu & Kashmir", pincode: "190001" },
      });
      await tag(Tailor, t._id);
    }
    tailorDocs[k] = t;
  }

  if (!(await MeasurementExecutive.findOne({ user: users.executive._id }))) {
    const e = await MeasurementExecutive.create({
      user: users.executive._id, verificationStatus: "verified", availabilityStatus: "online", rating: 4.7,
      address: "Srinagar", currentLocation: { type: "Point", coordinates: SRINAGAR },
    });
    await tag(MeasurementExecutive, e._id);
  }
  if (!(await Delivery.findOne({ user: users.delivery._id }))) {
    const d = await Delivery.create({
      user: users.delivery._id, vehicleType: "bike", vehicleNumber: "JK01AB1234", status: "active", isAvailable: true,
      currentLocation: { type: "Point", coordinates: SRINAGAR },
    });
    await tag(Delivery, d._id);
  }
  console.log("  people: customer, 2 tailors, executive, delivery partner");

  // ── Tailor fabrics (approved) ──
  let cat = await Category.findOne({ name: "Bridal Fabrics (Test)" });
  if (!cat) {
    cat = await Category.create({ name: "Bridal Fabrics (Test)", type: "product", isActive: false });
    await tag(Category, cat._id);
  }
  const fabrics = {};
  for (const fab of [
    { key: "silk", name: "Banarasi Silk (Test)", price: 1500, image: IMG.silk, fabric: "Silk" },
    { key: "velvet", name: "Royal Velvet (Test)", price: 2200, image: IMG.velvet, fabric: "Velvet" },
  ]) {
    let p = await Product.findOne({ name: fab.name, productType: "fabric" });
    if (!p) {
      p = await Product.create({
        name: fab.name, title: fab.name, description: `${fab.fabric} fabric for bridal outfits (seeded test data).`,
        price: fab.price, images: [fab.image], image: fab.image, fabric: fab.fabric,
        category: cat._id, tailor: tailorDocs.tailor._id, productType: "fabric",
        status: "approved", isActive: true, inStock: true, stock: 50,
      });
      await tag(Product, p._id);
    }
    fabrics[fab.key] = p;
  }
  console.log("  fabrics: Banarasi Silk ₹1500, Royal Velvet ₹2200 (by Zeenat Tailors)");

  // ── Bookings: one per status ──
  if (await BridalBooking.exists({ seedTag: TAG })) {
    console.log("  bookings already seeded — run with --clean first to recreate them");
    return users;
  }

  const sampleMeasurements = (outfit) =>
    Object.fromEntries(outfit.measurementFields.filter((x) => x.type !== "heading").map((x) => [x.key, x.placeholder || "30"]));

  const item = (key, { qty = 1, fabric = null, measured = true, tailor = null, progress = "pending", pending = null, trial = null } = {}) => {
    const o = outfits[key];
    const fab = fabric ? fabrics[fabric] : null;
    return {
      outfit: o._id, outfitName: o.name, outfitImage: o.images[0], unitPrice: o.price, quantity: qty,
      fabricSource: fab ? "tailor" : "customer",
      fabric: fab?._id || null, fabricName: fab?.name || "", fabricImage: fab?.images?.[0] || "", fabricPrice: fab?.price || 0,
      fabricTailor: fab ? tailorDocs.tailor._id : null,
      measurementFields: o.measurementFields, measurements: measured ? sampleMeasurements(o) : {},
      tailor: tailor ? users[tailor]._id : null,
      progress,
      pendingProgress: pending ? { status: pending, note: "All embroidery done, ready for trial", requestedAt: new Date() } : { status: null },
      trialDate: trial?.date || null, trialTimeSlot: trial?.slot || null,
    };
  };

  const team = { executive: users.executive._id, deliveryPartner: users.delivery._id };
  const paid = (n) => ({ status: "paid", razorpayOrderId: `order_TEST${n}`, paymentId: `pay_TEST${n}`, paidAt: new Date() });

  const specs = [
    {
      id: "T00001", status: "pending_review", mode: "self", delivery: 30,
      items: [item("lehenga"), item("sharara", { fabric: "silk", qty: 2 })],
      notes: "Maroon and gold colour scheme please.",
      timeline: [["pending_review", "Booking request submitted", "customer"]],
    },
    {
      id: "T00002", status: "pending_review", mode: "home_visit", delivery: 21, separateTrial: true,
      items: [item("lehenga", { measured: false, trial: { date: plus(12), slot: "12:00 PM" } }), item("pheran", { measured: false, fabric: "velvet", trial: { date: plus(14), slot: "4:00 PM" } }), item("gown", { measured: false, trial: { date: plus(14), slot: "4:00 PM" } })],
      timeline: [["pending_review", "Booking request submitted", "customer"]],
    },
    {
      id: "T00003", status: "date_proposed", mode: "self", delivery: 10,
      items: [item("lehenga", { fabric: "velvet" })],
      proposal: { deliveryDate: plus(25), message: "Heavy hand embroidery needs about 3 weeks." },
      timeline: [["pending_review", "Booking request submitted", "customer"], ["date_proposed", `Requested date not available. Admin proposed delivery by ${plus(25)}.`, "admin"]],
    },
    {
      id: "T00004", status: "awaiting_payment", mode: "home_visit", delivery: 28, visitCharge: 300,
      items: [item("sharara", { measured: false }), item("gown", { measured: false })],
      timeline: [["pending_review", "Booking request submitted", "customer"], ["awaiting_payment", "Request accepted. Pay the advance to confirm.", "admin"]],
    },
    {
      id: "T00005", status: "confirmed", mode: "self", delivery: 24, advance: paid(5),
      items: [item("lehenga", { fabric: "silk" }), item("pheran")],
      timeline: [["pending_review", "Booking request submitted", "customer"], ["awaiting_payment", "Request accepted.", "admin"], ["confirmed", "Advance paid. Admin will assign your team shortly.", "customer"]],
    },
    {
      id: "T00006", status: "team_assigned", mode: "home_visit", delivery: 26, visitCharge: 250, advance: paid(6), team: true, fabricStatus: "pending",
      items: [item("lehenga", { measured: false, tailor: "tailor" }), item("sharara", { measured: false, tailor: "tailor2" })],
      timeline: [["confirmed", "Advance paid.", "customer"], ["team_assigned", "Team assigned", "admin"]],
    },
    {
      id: "T00007", status: "in_progress", mode: "self", delivery: 15, advance: paid(7), team: true, fabricStatus: "delivered_to_tailor",
      items: [item("lehenga", { tailor: "tailor", progress: "in_progress", pending: "fitting" }), item("gown", { fabric: "silk", tailor: "tailor", progress: "pending" })],
      timeline: [["team_assigned", "Team assigned", "admin"], ["in_progress", "Bridal Lehenga: In Progress", "admin"]],
    },
    {
      id: "T00008", status: "ready", mode: "self", delivery: 4, advance: paid(8), team: true, fabricStatus: "delivered_to_tailor",
      items: [item("sharara", { tailor: "tailor", progress: "ready" }), item("pheran", { fabric: "velvet", tailor: "tailor", progress: "ready" })],
      timeline: [["fitting", "Sharara Suit: Fitting", "admin"], ["ready", "Pheran: Ready", "admin"]],
    },
    {
      id: "T00009", status: "out_for_delivery", mode: "self", delivery: 1, advance: paid(9), team: true,
      items: [item("gown", { fabric: "silk", tailor: "tailor2", progress: "ready" })],
      outForDelivery: true,
      timeline: [["ready", "Reception Gown: Ready", "admin"], ["out_for_delivery", "Outfits picked up from the tailor — out for delivery", "delivery"]],
    },
    {
      id: "T00010", status: "delivered", mode: "self", delivery: -3, advance: paid(10), team: true, fabricStatus: "delivered_to_tailor",
      items: [item("lehenga", { tailor: "tailor", progress: "ready" })],
      delivered: true,
      timeline: [["out_for_delivery", "Out for delivery", "delivery"], ["delivered", "Delivered. Balance collected via cash.", "delivery"]],
    },
    {
      id: "T00011", status: "rejected", mode: "self", delivery: 6,
      items: [item("pheran")],
      rejectionReason: "We can't take bridal orders for this week — please book with a later date.",
      timeline: [["pending_review", "Booking request submitted", "customer"], ["rejected", "Request rejected", "admin"]],
    },
  ];

  for (const s of specs) {
    const pricing = computeBridalPricing({ items: s.items, platformFee: 499, visitCharge: s.visitCharge || 0, advancePercentage: 30 });
    const requested = plus(s.delivery);
    const accepted = !["pending_review", "rejected", "date_proposed"].includes(s.status);
    const doc = {
      bookingId: `SZW-REQ-${s.id}`,
      customer: users.customer._id,
      items: s.items,
      measurementMode: s.mode,
      homeVisit: s.mode === "home_visit"
        ? { date: plus(Math.min(3, Math.max(1, s.delivery - 1))), timeSlot: "10:00 AM", status: "scheduled" }
        : { date: null, timeSlot: null, status: "scheduled" },
      trialSchedule: s.separateTrial ? "separate" : "common",
      trialDate: s.separateTrial ? null : plus(Math.max(1, Math.floor(s.delivery / 2))),
      trialTimeSlot: s.separateTrial ? null : "2:00 PM",
      requestedDeliveryDate: requested,
      confirmedDeliveryDate: accepted ? requested : null,
      address,
      notes: s.notes,
      pricing,
      status: s.status,
      adminProposal: s.proposal
        ? { ...s.proposal, proposedAt: new Date(), customerResponse: "pending" }
        : undefined,
      rejectionReason: s.rejectionReason || "",
      advancePayment: s.advance || { status: "pending" },
      remainingPayment: s.delivered ? { status: "paid", method: "cash", collectedBy: users.delivery._id, paidAt: new Date() } : { status: "pending" },
      executive: s.team && s.mode === "home_visit" ? team.executive : null,
      deliveryPartner: s.team ? team.deliveryPartner : null,
      fabricPickup: { status: s.fabricStatus || "pending" },
      outForDeliveryAt: s.outForDelivery || s.delivered ? new Date() : null,
      deliveredAt: s.delivered ? new Date() : null,
      timeline: s.timeline.map(([status, message, by]) => ({ status, message, by })),
    };
    const b = await BridalBooking.create(doc);
    await tag(BridalBooking, b._id);
    console.log(`  ${b.bookingId}  ${s.status.padEnd(17)} ₹${pricing.totalAmount}`);
  }
  return users;
}

(async () => {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set");
  const host = hostOf(uri);
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  console.log(`Target database host: ${host}`);
  if (!isLocal && !CONFIRM) {
    console.log("This is not a local database. Re-run with --confirm if you really want to write test data here.");
    process.exit(1);
  }

  await mongoose.connect(uri);
  try {
    if (CLEAN) {
      console.log("Removing seeded bridal test data…");
      await clean();
    } else {
      console.log("Seeding bridal test data…");
      await seed();
      console.log("\nTest logins (OTP 123456, or password Test@1234):");
      for (const p of Object.values(PEOPLE)) console.log(`  ${p.role.padEnd(22)} ${p.phoneNumber}  ${p.email}`);
    }
  } finally {
    await mongoose.disconnect();
  }
})().catch((e) => {
  console.error("Seed failed:", e.message);
  process.exit(1);
});
