const express = require("express");
const rateLimit = require("express-rate-limit");

const {
  register,
  login,
  getProfile,
  getOrganiserProvisionStatus,
  registerOrganiser,
} = require("../controllers/auth.controller");

const {
  authenticate,
} = require("../middleware/auth.middleware");

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many attempts. Please try again later.",
  },
});

router.post("/register", authLimiter, register);
router.post("/organiser/register", authLimiter, registerOrganiser);
router.get("/organiser/status", getOrganiserProvisionStatus);
router.post("/login", authLimiter, login);
router.get("/me", authenticate, getProfile);

module.exports = router;