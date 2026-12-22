const express = require("express");
const router = express.Router();
const propertyController = require("../controllers/property.controller");
const { propertyUpload } = require("../middleware/upload.middleware");
const verifyToken = require("../middleware/auth.middleware");
const { optionalAuth } = verifyToken;
const roleMiddleware = require("../middleware/role.middleware");
const { ROLE } = require("../config/constants");

// Public Lookups & Feeds
router.get("/", propertyController.browseProperties);
router.get("/amenities", propertyController.getAmenities);
router.get("/categories", propertyController.getCategories);
router.get("/featured", propertyController.getFeaturedProperties);
router.get("/latest", propertyController.getLatestProperties);
router.get("/search", propertyController.searchProperty);
router.get("/filter", propertyController.filterProperty);
router.get("/cities", propertyController.getCityStats);
router.get("/all", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B), propertyController.getProperties);
router.get("/details/:id", propertyController.getPropertyById);
router.get("/list", propertyController.propertyList);
router.get("/popular", propertyController.getPopularProperties);

// Amenities management (Super Admin only) — public GET /amenities above stays unchanged
router.get("/amenities/all", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.getAmenitiesAdmin);
router.post("/amenities", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.createAmenity);
router.put("/amenities/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.updateAmenity);
router.delete("/amenities/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.deleteAmenity);

// Protected Core Actions & User Dashboards
router.post("/create", optionalAuth, propertyUpload, propertyController.createProperty);
router.put("/update/:id", verifyToken, propertyUpload, propertyController.updateProperty);
router.delete("/delete/:id", verifyToken, propertyController.deleteProperty);
router.get("/my-properties", verifyToken, propertyController.getMyProperties);
router.get("/dashboard/stats", verifyToken, propertyController.dashboardStats);

// Wishlist Controls
router.post("/wishlist/add", verifyToken, propertyController.addWishlist);
router.delete("/wishlist/remove/:propertyId", verifyToken, propertyController.removeWishlist);
router.get("/wishlist", verifyToken, propertyController.getWishlist);

// Lead / Inquiries Tracking
router.post("/interested/:propertyId", optionalAuth, propertyController.interestedProperty);
router.get("/leads/interested", verifyToken, propertyController.getInterestedProperty);
router.delete("/inquiries/:id", verifyToken, propertyController.removeInquiry);
router.patch("/inquiries/:id/status", verifyToken, propertyController.updateInquiryStatus);

// Administrative Controls (Admin A, Admin B, Super Admin only)
router.get("/admin/top-views", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B), propertyController.getTopViews);
router.get("/admin/inquiries/:propertyId", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B), propertyController.getPropertyInquiries);
router.patch("/admin/approve/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B), propertyController.approveProperty);
router.patch("/admin/reject/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B), propertyController.rejectProperty);
router.patch("/admin/status/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.changeStatus);
router.patch("/admin/featured/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.makeFeatured);
router.patch("/admin/verify/:id", verifyToken, roleMiddleware(ROLE.SUPER_ADMIN), propertyController.verifyProperty);

module.exports = router;