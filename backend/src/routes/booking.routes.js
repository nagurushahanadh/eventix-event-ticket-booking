const express = require("express");

const {
  authenticate
} = require("../middleware/auth.middleware");

const {
  confirm,
  list,
  cancel
} = require("../controllers/booking.controller");

const router = express.Router();

router.use(authenticate);

router.post("/confirm", confirm);
router.get("/", list);
router.delete("/:id", cancel);

module.exports = router;