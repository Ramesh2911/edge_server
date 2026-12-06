const leadService = require("../services/lead.service");
const activityService = require("../services/activity.service");
const notificationService = require("../services/notification.service");
const response = require("../helpers/response");
const { ROLE } = require("../config/constants");

class LeadController {
    async createRequirement(req, res) {
        try {
            const data = { ...req.body, user_id: req.user ? req.user.id : null };
            const id = await leadService.createRequirement(data);
            if (req.user) {
                await activityService.logActivity(req.user.id, "BUYER_REQUIREMENT_CREATED", "buyer_requirement", id, `New buyer requirement submitted`, req.ip);
            }
            return response.success(res, "Buyer requirement submitted successfully", { id }, 201);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getRequirements(req, res) {
        try {
            const adminRoles = [ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B];
            const userId = adminRoles.includes(req.user.role_id) ? null : req.user.id;
            const data = await leadService.getRequirements(userId);
            return response.success(res, "Buyer requirements loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getRequirementById(req, res) {
        try {
            const adminRoles = [ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B];
            const isAdmin = adminRoles.includes(req.user.role_id);
            const data = await leadService.getRequirementById(req.params.id);
            if (!data) return response.error(res, "Requirement not found", 404);
            // Ownership: non-admins may only read their own requirement (contact privacy).
            if (!isAdmin && Number(data.user_id) !== Number(req.user.id)) {
                return response.error(res, "Not authorized to view this requirement", 403);
            }
            return response.success(res, "Requirement details loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async updateRequirement(req, res) {
        try {
            const userId = req.user.role_id === 1 ? null : req.user.id;
            await leadService.updateRequirement(req.params.id, req.body, userId);
            return response.success(res, "Requirement updated successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async deleteRequirement(req, res) {
        try {
            const userId = req.user.role_id === 1 ? null : req.user.id;
            await leadService.deleteRequirement(req.params.id, userId);
            return response.success(res, "Requirement deleted successfully");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getAllInterests(req, res) {
        try {
            const data = await leadService.getAllInterests();
            return response.success(res, "All interests/pokes loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // ---------- Newsletter subscribers (point 17) ----------

    async subscribeNewsletter(req, res) {
        try {
            const email = String((req.body && req.body.email) || "").trim();
            if (!/^\S+@\S+\.\S+$/.test(email)) {
                return response.error(res, "A valid Email is required", 400);
            }
            const source = req.body && req.body.source ? String(req.body.source) : "website";
            await leadService.subscribeNewsletter(email, source);
            return response.success(res, "Subscribed successfully!", { email }, 201);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async getNewsletterSubscribers(req, res) {
        try {
            const data = await leadService.getNewsletterSubscribers();
            return response.success(res, "Newsletter subscribers loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }

    async deleteNewsletterSubscriber(req, res) {
        try {
            await leadService.deleteNewsletterSubscriber(req.params.id);
            return response.success(res, "Subscriber removed");
        } catch (err) { return response.error(res, err.message, 500); }
    }

    // ---------- All leads — property-wise / account-wise (point 17) ----------

    async getAllLeads(req, res) {
        try {
            const view = req.query.view === "property" ? "property" : "account";
            const data = await leadService.getAllLeads(view);
            return response.success(res, "All leads loaded", data);
        } catch (err) { return response.error(res, err.message, 500); }
    }
}

module.exports = new LeadController();
