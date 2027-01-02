const propertyService = require("../services/property.service");
const response = require("../helpers/response");
const { propertyCode } = require("../helpers/common");

class PropertyController {
    // Basic Lookups
    async getAmenities(req, res) {
        try {
            const data = await propertyService.getAllAmenities();
            return response.success(res, "Amenities loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getCategories(req, res) {
        try {
            const data = await propertyService.getAllCategories();
            return response.success(res, "Categories loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getCityStats(req, res) {
        try {
            const data = await propertyService.getCityStats();
            return response.success(res, "City stats loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // Amenities admin management (Super Admin)
    async getAmenitiesAdmin(req, res) {
        try {
            const data = await propertyService.getAllAmenitiesAdmin();
            return response.success(res, "Amenities loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async createAmenity(req, res) {
        try {
            const name = req.body && req.body.amenity_name ? String(req.body.amenity_name).trim() : "";
            if (!name) return response.error(res, "Amenity name is required", 400);
            const id = await propertyService.createAmenity(name);
            return response.success(res, "Amenity created successfully", { id }, 201);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async updateAmenity(req, res) {
        try {
            const name = req.body && req.body.amenity_name ? String(req.body.amenity_name).trim() : "";
            if (!name) return response.error(res, "Amenity name is required", 400);
            const status = Number(req.body.status) === 0 ? 0 : 1;
            const result = await propertyService.updateAmenity(req.params.id, { amenity_name: name, status });
            if (!result.affectedRows) return response.error(res, "Amenity not found", 404);
            return response.success(res, "Amenity updated successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async deleteAmenity(req, res) {
        try {
            const usage = await propertyService.countAmenityUsage(req.params.id);
            if (usage > 0) {
                return response.error(res, "Amenity is used by properties — disable it instead", 409);
            }
            const result = await propertyService.deleteAmenity(req.params.id);
            if (!result.affectedRows) return response.error(res, "Amenity not found", 404);
            return response.success(res, "Amenity deleted successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // CRUD Handlers
    async createProperty(req, res) {
        try {
            const propertyId = await propertyService.createProperty(req.body, req.user?.id ?? null, req.files, req.user?.role_id ?? null);
            return response.success(res, "Property created successfully", { propertyId, propertyCode: propertyCode(propertyId) }, 201);
        } catch (err) {
            console.error("property.create:", err);
            return response.error(res, err.message, 500);
        }
    }

    async updateProperty(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const result = await propertyService.updateProperty(req.params.id, req.body, req.user, req.files);
            if (!result || !result.affectedRows) {
                return response.error(res, "Property not found or not authorized", 404);
            }
            return response.success(res, "Property updated successfully");
        } catch (err) {
            const status = err.status || 500;
            return response.error(res, err.message, status);
        }
    }

    async deleteProperty(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            await propertyService.deleteProperty(req.params.id, req.user.id);
            return response.success(res, "Property deleted successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getProperties(req, res) {
        try {
            const data = await propertyService.getProperties(req.query);
            return response.success(res, "Properties fetched", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getPropertyById(req, res) {
        try {
            const data = await propertyService.getPropertyById(req.params.id);
            if (!data) return response.error(res, "Not Found", 404);
            try { await propertyService.incrementViews(req.params.id); } catch { /* view count is best-effort */ }
            return response.success(res, "Property details fetched", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getPropertyInquiries(req, res) {
        try {
            const data = await propertyService.getInquiriesForProperty(req.params.propertyId);
            return response.success(res, "Property inquiries fetched", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getMyProperties(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.getMyProperties(req.user.id);
            return response.success(res, "User properties fetched", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // Queries & Discoveries
    async searchProperty(req, res) {
        try {
            const data = await propertyService.searchProperty(req.query.keyword);
            return response.success(res, "Search complete", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async filterProperty(req, res) {
        try {
            const data = await propertyService.filterProperty(req.query);
            return response.success(res, "Filters applied", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getFeaturedProperties(req, res) {
        try {
            const data = await propertyService.getFeaturedProperties();
            return response.success(res, "Featured properties loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getLatestProperties(req, res) {
        try {
            const data = await propertyService.getLatestProperties();
            return response.success(res, "Latest properties loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async dashboardStats(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.getDashboardStats(req.user.id);
            return response.success(res, "Dashboard telemetry gathered", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // Wishlist Methods
    async addWishlist(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            await propertyService.addWishlist(req.user.id, req.body.propertyId);
            return response.success(res, "Added to wishlist");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async removeWishlist(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            await propertyService.removeWishlist(req.user.id, req.params.propertyId);
            return response.success(res, "Removed from wishlist");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getWishlist(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.getWishlist(req.user.id);
            return response.success(res, "Wishlist loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // Customer Inquiries — guests allowed (optionalAuth; user_id NULL when logged out)
    async interestedProperty(req, res) {
        try {
            const { name, email, phone, message } = req.body || {};
            // Point 15 — name, phone and email are all mandatory.
            if (!name || !String(name).trim()) {
                return response.error(res, "Name is required", 400);
            }
            const digits = String(phone || "").replace(/\D/g, "");
            if (digits.length < 10 || digits.length > 15) {
                return response.error(res, "A valid Phone number is required", 400);
            }
            const trimmedEmail = email ? String(email).trim() : "";
            if (!trimmedEmail) {
                return response.error(res, "Email is required", 400);
            }
            if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
                return response.error(res, "Email is invalid", 400);
            }
            await propertyService.addInterest(req.user?.id ?? null, req.params.propertyId, message || null, {
                name: String(name).trim(),
                email: trimmedEmail || null,
                phone: digits,
            });
            return response.success(res, "Interest logged successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getInterestedProperty(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.getInterestsForUser(req.user.id);
            return response.success(res, "Leads tracking array loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async removeInquiry(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.removeInquiry(req.params.id, req.user.id);
            return response.success(res, "Inquiry removed", data);
        } catch (err) {
            const code = /not found/i.test(err.message) ? 404 : /cannot/i.test(err.message) ? 403 : 500;
            return response.error(res, err.message, code);
        }
    }

    async updateInquiryStatus(req, res) {
        if (!req.user) return response.error(res, "Unauthorized", 401);
        try {
            const data = await propertyService.updateInquiryStatus(
                req.params.id,
                req.user.id,
                req.body.status,
                req.user.role_id
            );
            return response.success(res, "Inquiry status updated", data);
        } catch (err) {
            const code = /not found/i.test(err.message) ? 404 : /invalid/i.test(err.message) ? 400 : /only the property owner/i.test(err.message) ? 403 : 500;
            return response.error(res, err.message, code);
        }
    }

    // Administration Actions
    async approveProperty(req, res) {
        try {
            const result = await propertyService.updateVerificationStatus(
                req.params.id,
                'Approved',
                req.body.comments || req.body.comment,
                req.user // Decoded user payload from verifyToken middleware
            );
            return response.success(res, "Property validation processed", result);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }

    async rejectProperty(req, res) {
        try {
            const result = await propertyService.updateVerificationStatus(
                req.params.id,
                'Rejected',
                req.body.comments || req.body.comment,
                req.user
            );
            return response.success(res, "Property rejection processed", result);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }

    async changeStatus(req, res) {
        try {
            await propertyService.changeStatus(req.params.id, req.body.status);
            return response.success(res, "Status column adjusted");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async makeFeatured(req, res) {
        try {
            await propertyService.setFeatured(req.params.id, req.body.featured);
            return response.success(res, "Featured configuration saved");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async verifyProperty(req, res) {
        try {
            const verified = req.body.verified === undefined ? 1 : Number(req.body.verified) ? 1 : 0;
            const result = await propertyService.setPropertyVerified(req.params.id, verified, req.user);
            return response.success(
                res,
                verified ? "Property marked as verified" : "Verification removed",
                result
            );
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async propertyList(req, res) {
        try {
            const data = await propertyService.getPropertyList();
            return response.success(res, "Approved properties retrieved successfully", data);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }

    async getPopularProperties(req, res) {
        try {
            const data = await propertyService.getPopularProperties();
            return response.success(res, "Popular properties retrieved successfully", data);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }

    // Note 19 — admin top-15 properties ranked by views
    async getTopViews(req, res) {
        try {
            const data = await propertyService.getTopPropertiesByViews();
            return response.success(res, "Top properties by views loaded", data);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }

    // Public browse feed — top-level { listings, total, page, totalPages, limit }
    async browseProperties(req, res) {
        try {
            const data = await propertyService.browseProperties(req.query);
            return res.status(200).json(data);
        } catch (err) {
            return response.error(res, err.message, 500);
        }
    }
}

module.exports = new PropertyController();