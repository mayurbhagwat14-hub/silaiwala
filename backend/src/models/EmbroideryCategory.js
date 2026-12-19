const mongoose = require('mongoose');

// A section on the customer Embroidery Hub (e.g. "Bead / Decorative Work").
// Embroidery add-ons (StyleAddon with addonType 'embroidery') link to it by name via `category`.
const embroideryCategorySchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Please add a category name'],
        trim: true,
        unique: true
    },
    description: {
        type: String,
        default: '',
        trim: true
    },
    sortOrder: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    }
}, { timestamps: true });

module.exports = mongoose.model('EmbroideryCategory', embroideryCategorySchema);
