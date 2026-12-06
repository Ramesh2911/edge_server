const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/auth.middleware");
const roleMiddleware = require("../middleware/role.middleware");
const { ROLE } = require("../config/constants");
const userController = require("../controllers/user.controller");

// Admin-only: these lists include phone/email (contact privacy — point 8).
const adminOnly = roleMiddleware(ROLE.SUPER_ADMIN, ROLE.ADMIN_A, ROLE.ADMIN_B);
router.get("/owners", verifyToken, adminOnly, userController.getOwners);
router.get("/buyers", verifyToken, adminOnly, userController.getBuyers);
router.get("/developers", verifyToken, adminOnly, userController.getDevelopers);
router.get("/brokers", verifyToken, adminOnly, userController.getBrokers);

module.exports = router;