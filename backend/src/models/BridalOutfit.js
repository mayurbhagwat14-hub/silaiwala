const mongoose = require("mongoose");

/**
 * Admin-managed bridal outfit catalog (Bridal Lehenga, Pheran, Sharara Suit…).
 * Price is the admin-fixed stitching price; when the customer picks a tailor's
 * fabric, that fabric's price is added on top at booking time.
 */
const bridalOutfitSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please add an outfit name"],
      trim: true,
      maxlength: [100, "Name cannot be more than 100 characters"],
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: [1000, "Description cannot be more than 1000 characters"],
    },
    images: [{ type: String }],
    price: {
      type: Number,
      required: [true, "Please add a price"],
      min: [0, "Price cannot be negative"],
    },
    // Estimated stitching time shown to the customer, e.g. "15-20 days"
    deliveryTime: {
      type: String,
      default: "",
      trim: true,
    },
    // Admin-defined measurement form for this outfit (same shape as Category.measurementFields)
    measurementFields: [
      {
        type: {
          type: String,
          enum: ["field", "heading"],
          default: "field",
        },
        key: { type: String, required: true, trim: true },
        label: { type: String, required: true, trim: true },
        placeholder: { type: String, default: "" },
        isRequired: { type: Boolean, default: true },
      },
    ],
    sortOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

bridalOutfitSchema.index({ isActive: 1, sortOrder: 1 });

module.exports = mongoose.model("BridalOutfit", bridalOutfitSchema);
