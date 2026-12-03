const express = require("express");

const {
  getShowSeats,
} = require("../controllers/seat.controller");

const router = express.Router();

router.get("/:id/seats", getShowSeats);

module.exports = router;