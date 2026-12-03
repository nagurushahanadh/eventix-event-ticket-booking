const { z } = require("zod");
const service = require("../services/booking.service");

function handleError(error, res) {
  if (error.status) {
    return res.status(error.status).json({
      message: error.message
    });
  }

  console.error("Booking error:", error.message);

  return res.status(500).json({
    message: "Booking operation failed"
  });
}

async function confirm(req, res) {
  try {
    const schema = z.object({
      holdId: z.string().uuid()
    });

    const parsed = schema.safeParse(req.body);

    const key = req.get("Idempotency-Key");

    if (
      !parsed.success ||
      !key ||
      !key.trim() ||
      key.length > 128
    ) {
      return res.status(400).json({
        message: "Valid hold ID and idempotency key required"
      });
    }

    const result = await service.confirmBooking(
      req.user.id,
      parsed.data.holdId,
      key
    );

    return res.status(result.reused ? 200 : 201).json({
      message: result.reused
        ? "Existing booking returned"
        : "Booking confirmed successfully",
      ...result
    });

  } catch (error) {
    return handleError(error, res);
  }
}

async function list(req, res) {
  try {
    const bookings = await service.getBookings(
      req.user.id
    );

    return res.json({
      count: bookings.length,
      bookings
    });
  } catch (error) {
    return handleError(error, res);
  }
}

async function cancel(req, res) {
  try {
    const booking = await service.cancelBooking(
      req.user.id,
      req.params.id
    );

    return res.json({
      message: "Booking cancelled successfully",
      booking
    });
  } catch (error) {
    return handleError(error, res);
  }
}

module.exports = {
  confirm,
  list,
  cancel
};