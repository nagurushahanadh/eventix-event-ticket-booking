const { pool } = require("../config/db");
const { expireHolds } = require("../services/hold.service");

async function getShowSeats(req, res) {
  try {
    await expireHolds();
    const showId = req.params.id;

    const showResult = await pool.query(
      `SELECT
        sh.*,
        m."title" AS "movieTitle",
        m."posterUrl" AS "posterUrl",
        m."bannerUrl" AS "bannerUrl",
        m."language" AS "language",
        m."genre" AS "genre",
        m."duration" AS "duration",
        m."rating" AS "rating",
        sc."name" AS "screenName",
        th."name" AS "theatreName",
        th."city" AS "city"
       FROM "Show" sh
       JOIN "Movie" m
         ON sh."movieId" = m."id"
       JOIN "Screen" sc
         ON sh."screenId" = sc."id"
       JOIN "Theatre" th
         ON sc."theatreId" = th."id"
       WHERE sh."id" = $1`,
      [showId]
    );

    if (!showResult.rows.length) {
      return res.status(404).json({
        message: "Show not found",
      });
    }

    const result = await pool.query(
      `SELECT
        ss."id",
        ss."status",
        ss."price",
        s."row",
        s."seatNumber",
        s."type",
        CONCAT(
          s."row",
          s."seatNumber"
        ) AS "seatLabel"
      FROM "ShowSeat" ss
      JOIN "Seat" s
        ON ss."seatId" = s."id"
      WHERE ss."showId" = $1
      ORDER BY s."row", s."seatNumber"`,
      [showId]
    );

    const seats = result.rows;

    res.json({
      show: showResult.rows[0],
      capacity: seats.length,
      available: seats.filter(
        s => s.status === "AVAILABLE"
      ).length,
      held: seats.filter(
        s => s.status === "HELD"
      ).length,
      booked: seats.filter(
        s => s.status === "BOOKED"
      ).length,
      seats,
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      message: "Unable to fetch seats",
    });
  }
}

module.exports = {
  getShowSeats,
};