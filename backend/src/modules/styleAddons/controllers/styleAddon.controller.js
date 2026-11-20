const StyleAddon = require("../../../models/StyleAddon.js");

// @desc    Create new style add-on (Admin)
// @route   POST /api/v1/style-addons
// @access  Admin
exports.createStyleAddon = async (req, res) => {
    try {
        const { name, description, price, image, category, referenceImages, addonType, customizationType } = req.body;
        
        const addon = await StyleAddon.create({
            name,
            description: description || '',
            price: price !== undefined ? Number(price) : 0,
            image: image || '',
            category: category || 'All',
            referenceImages,
            addonType: addonType || 'embellishment',
            customizationType: customizationType || 'neck'
        });

        res.status(201).json({
            success: true,
            data: addon
        });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// @desc    Get all style add-ons
// @route   GET /api/v1/style-addons
// @access  Public
exports.getStyleAddons = async (req, res) => {
    try {
        const { category, isActive, addonType, customizationType } = req.query;
        let query = {};
        
        if (category) query.category = category;
        if (isActive !== undefined) query.isActive = isActive === 'true';
        if (customizationType) query.customizationType = customizationType;

        if (addonType === 'embellishment') {
            query.$or = [
                { addonType: 'embellishment' },
                { addonType: { $exists: false } }
            ];
        } else if (addonType) {
            query.addonType = addonType;
        }

        const addons = await StyleAddon.find(query).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: addons.length,
            data: addons
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Update a style add-on
// @route   PUT /api/v1/style-addons/:id
// @access  Admin
exports.updateStyleAddon = async (req, res) => {
    try {
        let addon = await StyleAddon.findById(req.params.id);

        if (!addon) {
            return res.status(404).json({ success: false, message: 'Style addon not found' });
        }

        // Only allow known fields (partial updates like isActive toggle must not wipe required fields)
        const allowed = [
            'name',
            'description',
            'price',
            'image',
            'category',
            'referenceImages',
            'isActive',
            'addonType',
            'customizationType'
        ];
        const updates = {};
        for (const key of allowed) {
            if (Object.prototype.hasOwnProperty.call(req.body, key) && req.body[key] !== undefined) {
                updates[key] = req.body[key];
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, message: 'No valid fields to update' });
        }

        addon = await StyleAddon.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            {
                new: true,
                runValidators: true,
                context: 'query',
            }
        );

        res.status(200).json({
            success: true,
            data: addon
        });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// @desc    Delete a style add-on
// @route   DELETE /api/v1/style-addons/:id
// @access  Admin
exports.deleteStyleAddon = async (req, res) => {
    try {
        const addon = await StyleAddon.findById(req.params.id);

        if (!addon) {
            return res.status(404).json({ success: false, message: 'Style addon not found' });
        }

        await addon.deleteOne();

        res.status(200).json({
            success: true,
            data: {}
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
