const mongoose = require('mongoose');

// Single document holding the text shown on the customer Embroidery Hub page.
const embroideryHubConfigSchema = new mongoose.Schema({
    title: { type: String, default: 'Embroidery Hub', trim: true },
    subtitle: { type: String, default: 'Custom Art for your outfits', trim: true },
    policyTitle: { type: String, default: 'Pricing Policy', trim: true },
    policySubtitle: { type: String, default: 'Standard rates per outfit', trim: true },
    policyText: {
        type: String,
        default: 'Embellishment prices are indicative and may vary based on the length and density of the work. Our master will provide a final quote upon fabric inspection.',
        trim: true
    },
    showPolicy: { type: Boolean, default: true }
}, { timestamps: true });

embroideryHubConfigSchema.statics.getConfig = async function () {
    return (await this.findOne()) || this.create({});
};

module.exports = mongoose.model('EmbroideryHubConfig', embroideryHubConfigSchema);
