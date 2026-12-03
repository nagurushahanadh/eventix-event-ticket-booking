const { z } = require("zod");
const holdService = require("../services/hold.service");

const holdSchema = z.object({
  showId: z.string().min(1).max(100),
  seatIds: z.array(
    z.string().min(1).max(100)
  ).min(1).max(10),
});

function handleError(error, res) {
  if (error.status) {
    return res.status(error.status).json({
      message: error.message,
    });
  }

  console.error("Hold error:", error.message);

  return res.status(500).json({
    message: "Reservation operation failed",
  });
}

async function createHold(req, res) {
  try {
    const parsed = holdSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid reservation details",
        errors: parsed.error.issues,
      });
    }

    const { showId, seatIds } = parsed.data;

    if (new Set(seatIds).size !== seatIds.length) {
      return res.status(400).json({
        message: "Duplicate seats are not allowed",
      });
    }

    const hold = await holdService.createHold(
      req.user.id,
      showId,
      seatIds
    );

    return res.status(201).json({
      message: "Seats reserved for 2 minutes",
      hold,
    });
  } catch (error) {
    return handleError(error, res);
  }
}

async function listHolds(req, res) {
  try {
    const holds = await holdService.listUserHolds(req.user.id);
    return res.json({
      count: holds.length,
      holds,
    });
  } catch (error) {
    return handleError(error, res);
  }
}

async function getHold(req, res) {
  try {
    const hold = await holdService.getHold(
      req.user.id,
      req.params.id
    );

    return res.json({ hold });
  } catch (error) {
    return handleError(error, res);
  }
}

async function cancelHold(req, res) {
  try {
    const hold = await holdService.cancelHold(
      req.user.id,
      req.params.id
    );

    return res.json({
      message: "Reservation cancelled",
      hold,
    });
  } catch (error) {
    return handleError(error, res);
  }
}

module.exports = {
  createHold,
  listHolds,
  getHold,
  cancelHold,
};