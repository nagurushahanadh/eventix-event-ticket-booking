const { randomUUID, createHash } = require("crypto");
const { pool } = require("../config/db");

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function transaction(callback) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function confirmBooking(userId, holdId, key) {
  const requestHash = createHash("sha256")
    .update(holdId)
    .digest("hex");

  return transaction(async client => {

    await client.query(
      `SELECT pg_advisory_xact_lock(
        hashtextextended($1, 0)
      )`,
      [JSON.stringify([userId, key])]
    );

    const existing = await client.query(
      `SELECT
         b.*,
         i."requestHash"
       FROM "IdempotencyKey" i
       JOIN "Booking" b
         ON b."id" = i."bookingId"
       WHERE i."userId" = $1
         AND i."key" = $2`,
      [userId, key]
    );

    if (existing.rows.length) {
      const { requestHash: savedHash, ...booking } =
        existing.rows[0];

      if (savedHash !== requestHash) {
        fail(409, "Idempotency key already used");
      }

      return { booking, reused: true };
    }

    const holdResult = await client.query(
      `SELECT *
       FROM "Hold"
       WHERE "id" = $1
         AND "userId" = $2
       FOR UPDATE`,
      [holdId, userId]
    );

    if (!holdResult.rows.length) {
      fail(404, "Reservation not found");
    }

    const hold = holdResult.rows[0];

    if (hold.status !== "ACTIVE") {
      fail(409, "Reservation is no longer active");
    }

    const seats = await client.query(
      `SELECT
         ss."id",
         ss."price",
         CONCAT(s."row", s."seatNumber")
           AS "seatLabel"
       FROM "ShowSeat" ss
       JOIN "Seat" s
         ON ss."seatId" = s."id"
       WHERE ss."holdId" = $1
         AND ss."showId" = $2
         AND ss."status" = 'HELD'
       ORDER BY ss."id"
       FOR UPDATE OF ss`,
      [holdId, hold.showId]
    );

    if (!seats.rows.length) {
      fail(409, "No reserved seats found");
    }

    const valid = await client.query(
      `UPDATE "Hold"
       SET "status" = 'CONFIRMED'
       WHERE "id" = $1
         AND "status" = 'ACTIVE'
         AND "expiresAt" > clock_timestamp()
         AND EXISTS (
           SELECT 1 FROM "Show"
           WHERE "id" = $2
             AND "startTime" > clock_timestamp()
         )
       RETURNING "id"`,
      [holdId, hold.showId]
    );

    if (!valid.rowCount) {
      fail(409, "Reservation expired or show started");
    }

    const bookingId = randomUUID();

    const reference =
      "CV-" + randomUUID().replace(/-/g, "")
        .toUpperCase();

    const totalAmount = seats.rows.reduce(
      (total, seat) => total + seat.price,
      0
    );

    const result = await client.query(
      `INSERT INTO "Booking"
       (
         "id", "reference", "userId",
         "showId", "holdId", "totalAmount",
         "status", "createdAt"
       )
       VALUES (
         $1,$2,$3,$4,$5,$6,
         'CONFIRMED',NOW()
       )
       RETURNING *`,
      [
        bookingId,
        reference,
        userId,
        hold.showId,
        holdId,
        totalAmount
      ]
    );

    for (const seat of seats.rows) {
      await client.query(
        `INSERT INTO "BookingSeat"
         ("id","bookingId","seatLabel","price")
         VALUES ($1,$2,$3,$4)`,
        [
          randomUUID(),
          bookingId,
          seat.seatLabel,
          seat.price
        ]
      );
    }

    const updatedSeats = await client.query(
      `UPDATE "ShowSeat"
       SET "status" = 'BOOKED',
           "bookingId" = $1,
           "holdId" = NULL
       WHERE "holdId" = $2
         AND "status" = 'HELD'`,
      [bookingId, holdId]
    );

    if (updatedSeats.rowCount !== seats.rows.length) {
      fail(409, "Seat reservation state mismatch");
    }

    await client.query(
      `INSERT INTO "IdempotencyKey"
       (
         "id","key","userId",
         "requestHash","bookingId","createdAt"
       )
       VALUES ($1,$2,$3,$4,$5,NOW())`,
      [
        randomUUID(),
        key,
        userId,
        requestHash,
        bookingId
      ]
    );

    return {
      booking: result.rows[0],
      reused: false
    };
  });
}

async function getBookings(userId) {
  const result = await pool.query(
    `SELECT
       b.*,
       m."id" AS "movieId",
       m."title" AS "movieTitle",
       m."posterUrl" AS "posterUrl",
       m."bannerUrl" AS "bannerUrl",
       m."language" AS "language",
       m."genre" AS "genre",
       m."duration" AS "duration",
       sh."startTime",
       sc."name" AS "screenName",
       th."name" AS "theatreName",
       th."city" AS "city",
       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'seatLabel', bs."seatLabel",
               'price', bs."price"
             )
             ORDER BY bs."seatLabel"
           )
           FROM "BookingSeat" bs
           WHERE bs."bookingId" = b."id"
         ),
         '[]'::json
       ) AS "seats"
     FROM "Booking" b
     JOIN "Show" sh ON sh."id" = b."showId"
     JOIN "Movie" m ON m."id" = sh."movieId"
     JOIN "Screen" sc ON sc."id" = sh."screenId"
     JOIN "Theatre" th ON th."id" = sc."theatreId"
     WHERE b."userId" = $1
     ORDER BY b."createdAt" DESC`,
    [userId]
  );

  return result.rows;
}

async function cancelBooking(userId, bookingId) {
  return transaction(async client => {
    const result = await client.query(
      `UPDATE "Booking" b
       SET "status" = 'CANCELLED',
           "cancelledAt" = clock_timestamp()
       WHERE b."id" = $1
         AND b."userId" = $2
         AND b."status" = 'CONFIRMED'
         AND EXISTS (
           SELECT 1 FROM "Show" sh
           WHERE sh."id" = b."showId"
             AND sh."startTime" > clock_timestamp()
         )
       RETURNING b.*`,
      [bookingId, userId]
    );

    if (!result.rowCount) {
      fail(409, "Booking cannot be cancelled");
    }

    await client.query(
      `UPDATE "ShowSeat"
       SET "status" = 'AVAILABLE',
           "bookingId" = NULL,
           "holdId" = NULL
       WHERE "bookingId" = $1
         AND "status" = 'BOOKED'`,
      [bookingId]
    );

    return result.rows[0];
  });
}

module.exports = {
  confirmBooking,
  getBookings,
  cancelBooking
};