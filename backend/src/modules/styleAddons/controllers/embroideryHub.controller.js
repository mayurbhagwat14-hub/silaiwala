const StyleAddon = require("../../../models/StyleAddon.js");
const EmbroideryCategory = require("../../../models/EmbroideryCategory.js");
const EmbroideryHubConfig = require("../../../models/EmbroideryHubConfig.js");

const EMBROIDERY = 'embroidery';
const FALLBACK_CATEGORY = 'General';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slugify = (name) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
const byOrderThenName = (a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name);

// Create a category document for every add-on category that has none yet
// (add-ons created before categories were managed separately).
const syncCategoriesFromAddons = async () => {
    const used = await StyleAddon.distinct('category', { addonType: EMBROIDERY });
    const existing = await EmbroideryCategory.find({}, 'name').lean();
    const known = new Set(existing.map(c => c.name.toLowerCase()));
    const missing = used.filter(n => n && n.trim() && !known.has(n.trim().toLowerCase()));
    for (const name of missing) {
        await EmbroideryCategory.updateOne(
            { name: name.trim() },
            { $setOnInsert: { name: name.trim(), description: '', sortOrder: 0, isActive: true } },
            { upsert: true }
        ).catch(() => { /* parallel insert of the same name: already there */ });
    }
};

// @desc    Everything the customer Embroidery Hub page shows: page text + active categories with their designs
// @route   GET /api/v1/style-addons/embroidery-hub
// @access  Public
exports.getEmbroideryHub = async (req, res) => {
    try {
        const [config, categoryDocs, addons] = await Promise.all([
            EmbroideryHubConfig.getConfig(),
            EmbroideryCategory.find().lean(),
            StyleAddon.find({ addonType: EMBROIDERY, isActive: true }).sort({ sortOrder: 1, createdAt: -1 }).lean()
        ]);

        const docsByName = new Map(categoryDocs.map(c => [c.name.toLowerCase(), c]));
        const sections = new Map();

        for (const addon of addons) {
            const name = (addon.category || '').trim() || FALLBACK_CATEGORY;
            const doc = docsByName.get(name.toLowerCase());
            if (doc && !doc.isActive) continue; // admin hid the whole category

            const key = name.toLowerCase();
            if (!sections.has(key)) {
                sections.set(key, {
                    id: slugify(doc?.name || name),
                    name: doc?.name || name,
                    description: doc?.description || '',
                    sortOrder: doc?.sortOrder ?? 0,
                    designs: []
                });
            }
            const section = sections.get(key);
            section.designs.push({
                id: addon._id,
                name: addon.name,
                price: addon.price,
                image: addon.image,
                description: addon.description,
                referenceImages: addon.referenceImages,
                categoryId: section.id,
                category: section.name
            });
        }

        res.status(200).json({
            success: true,
            data: {
                config,
                categories: [...sections.values()].sort(byOrderThenName)
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Update Embroidery Hub page text
// @route   PUT /api/v1/style-addons/embroidery-hub/config
// @access  Admin
exports.updateEmbroideryHubConfig = async (req, res) => {
    try {
        const allowed = ['title', 'subtitle', 'policyTitle', 'policySubtitle', 'policyText', 'showPolicy'];
        const config = await EmbroideryHubConfig.getConfig();
        for (const key of allowed) {
            if (req.body[key] !== undefined) config[key] = req.body[key];
        }
        await config.save();
        res.status(200).json({ success: true, data: config });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// @desc    List embroidery categories with add-on counts
// @route   GET /api/v1/style-addons/embroidery-categories
// @access  Admin
exports.getEmbroideryCategories = async (req, res) => {
    try {
        await syncCategoriesFromAddons();
        const [categories, counts] = await Promise.all([
            EmbroideryCategory.find().lean(),
            StyleAddon.aggregate([
                { $match: { addonType: EMBROIDERY } },
                { $group: { _id: { $toLower: { $trim: { input: { $ifNull: ['$category', ''] } } } }, count: { $sum: 1 } } }
            ])
        ]);
        const countMap = new Map(counts.map(c => [c._id, c.count]));
        const data = categories
            .map(c => ({ ...c, addonCount: countMap.get(c.name.toLowerCase()) || 0 }))
            .sort(byOrderThenName);
        res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Create embroidery category
// @route   POST /api/v1/style-addons/embroidery-categories
// @access  Admin
exports.createEmbroideryCategory = async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        if (!name) return res.status(400).json({ success: false, message: 'Category name is required' });

        const exists = await EmbroideryCategory.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') });
        if (exists) return res.status(400).json({ success: false, message: 'A category with this name already exists' });

        const category = await EmbroideryCategory.create({
            name,
            description: req.body.description || '',
            sortOrder: Number(req.body.sortOrder) || 0,
            isActive: req.body.isActive !== undefined ? !!req.body.isActive : true
        });
        res.status(201).json({ success: true, data: category });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// @desc    Update embroidery category (a rename moves its add-ons along)
// @route   PUT /api/v1/style-addons/embroidery-categories/:id
// @access  Admin
exports.updateEmbroideryCategory = async (req, res) => {
    try {
        const category = await EmbroideryCategory.findById(req.params.id);
        if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

        const oldName = category.name;
        if (req.body.name !== undefined) {
            const name = String(req.body.name).trim();
            if (!name) return res.status(400).json({ success: false, message: 'Category name is required' });
            const clash = await EmbroideryCategory.findOne({
                _id: { $ne: category._id },
                name: new RegExp(`^${escapeRegex(name)}$`, 'i')
            });
            if (clash) return res.status(400).json({ success: false, message: 'A category with this name already exists' });
            category.name = name;
        }
        if (req.body.description !== undefined) category.description = req.body.description;
        if (req.body.sortOrder !== undefined) category.sortOrder = Number(req.body.sortOrder) || 0;
        if (req.body.isActive !== undefined) category.isActive = !!req.body.isActive;
        await category.save();

        if (category.name !== oldName) {
            await StyleAddon.updateMany(
                { addonType: EMBROIDERY, category: new RegExp(`^\\s*${escapeRegex(oldName)}\\s*$`, 'i') },
                { $set: { category: category.name } }
            );
        }

        res.status(200).json({ success: true, data: category });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// @desc    Delete embroidery category (only when no add-on uses it)
// @route   DELETE /api/v1/style-addons/embroidery-categories/:id
// @access  Admin
exports.deleteEmbroideryCategory = async (req, res) => {
    try {
        const category = await EmbroideryCategory.findById(req.params.id);
        if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

        const inUse = await StyleAddon.countDocuments({
            addonType: EMBROIDERY,
            category: new RegExp(`^\\s*${escapeRegex(category.name)}\\s*$`, 'i')
        });
        if (inUse > 0) {
            return res.status(400).json({
                success: false,
                message: `${inUse} add-on(s) still use this category. Move or delete them first.`
            });
        }

        await category.deleteOne();
        res.status(200).json({ success: true, data: {} });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
