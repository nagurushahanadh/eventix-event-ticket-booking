const express = require("express");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const {
  getContext,
  listEvents,
  createEvent,
  deleteEvent,
} = require("../controllers/organiser.controller");

const router = express.Router();

router.use(authenticate, authorize("ORGANISER", "ADMIN"));

router.get("/context", getContext);
router.get("/events", listEvents);
router.post("/events", createEvent);
router.delete("/events/:id", deleteEvent);

module.exports = router;
