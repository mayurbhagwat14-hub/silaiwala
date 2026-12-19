const express = require('express');
const {
    createStyleAddon,
    getStyleAddons,
    updateStyleAddon,
    deleteStyleAddon
} = require("../controllers/styleAddon.controller.js");
const {
    getEmbroideryHub,
    updateEmbroideryHubConfig,
    getEmbroideryCategories,
    createEmbroideryCategory,
    updateEmbroideryCategory,
    deleteEmbroideryCategory
} = require("../controllers/embroideryHub.controller.js");
const { protect, authorize } = require("../../../middlewares/auth.middleware.js");

const router = express.Router();
const adminOnly = [protect, authorize("admin", "super_admin", "content_manager")];

// Embroidery Hub (customer page content + category management).
// Declared before '/:id' so these paths are not read as an add-on id.
router.get('/embroidery-hub', getEmbroideryHub);
router.put('/embroidery-hub/config', ...adminOnly, updateEmbroideryHubConfig);

router.route('/embroidery-categories')
    .get(...adminOnly, getEmbroideryCategories)
    .post(...adminOnly, createEmbroideryCategory);

router.route('/embroidery-categories/:id')
    .put(...adminOnly, updateEmbroideryCategory)
    .delete(...adminOnly, deleteEmbroideryCategory);

router.route('/')
    .post(...adminOnly, createStyleAddon)
    .get(getStyleAddons);

router.route('/:id')
    .put(...adminOnly, updateStyleAddon)
    .delete(...adminOnly, deleteStyleAddon);

module.exports = router;
