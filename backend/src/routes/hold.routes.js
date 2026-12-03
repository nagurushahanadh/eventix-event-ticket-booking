const express = require("express");

const {
  authenticate,
} = require("../middleware/auth.middleware");

const {
  createHold,
  listHolds,
  getHold,
  cancelHold,
} = require("../controllers/hold.controller");

const router = express.Router();

router.use(authenticate);

router.get("/", listHolds);
router.post("/", createHold);
router.get("/:id", getHold);
router.delete("/:id", cancelHold);

module.exports = router;