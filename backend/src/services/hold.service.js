const { randomUUID } = require("crypto");
const { pool } = require("../config/db");

function serviceError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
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

async function releaseExpiredHolds(client) {
  const result = await client.query(
    `UPDATE "Hold"
     SET "status" = 'EXPIRED'
     WHERE "status" = 'ACTIVE'
       AND "expiresAt" <= clock_timestamp()
     RETURNING "id"`
  );

  const holdIds = result.rows.map((row) => row.id);

  if (holdIds.length > 0) {
    await client.query(
      `UPDATE "ShowSeat"
       SET "status" = 'AVAILABLE',
           "holdId" = NULL
       WHERE "holdId" = ANY($1::text[])
         AND "status" = 'HELD'`,
      [holdIds]
    );
  }

  return holdIds.length;
}

async function expireHolds() {
  return transaction(releaseExpiredHolds);
}

async function createHold(userId, showId, seatIds) {
  await expireHolds();

  return transaction(async (client) => {
    const show = await client.query(
      `SELECT "id"
       FROM "Show"
       WHERE "id" = $1
         AND "startTime" > clock_timestamp()`,
      [showId]
    );

    if (!show.rows.length) {
      throw serviceError(404, "Show not found or already started");
    }

    const seats = await client.query(
      `SELECT "id", "price", "status"
       FROM "ShowSeat"
       WHERE "showId" = $1
         AND "id" = ANY($2::text[])
       ORDER BY "id"
       FOR UPDATE`,
      [showId, seatIds]
    );

    if (seats.rows.length !== seatIds.length) {
      throw serviceError(400, "Invalid seats selected");
    }

    if (seats.rows.some((seat) => seat.status !== "AVAILABLE")) {
      throw serviceError(409, "One or more seats are no longer available");
    }

    const holdId = randomUUID();

    const totalAmount = seats.rows.reduce(
      (total, seat) => total + seat.price,
      0
    );

    const hold = await client.query(
      `INSERT INTO "Hold"
       (
         "id", "userId", "showId",
         "status", "expiresAt", "createdAt"
       )
       VALUES (
         $1, $2, $3, 'ACTIVE',
         clock_timestamp() + INTERVAL '120 seconds',
         clock_timestamp()
       )
       RETURNING *,
         GREATEST(
           0,
           FLOOR(EXTRACT(EPOCH FROM ("expiresAt" - clock_timestamp())) * 1000)
         )::int AS "remainingMs"`,
      [holdId, userId, showId]
    );

    const updated = await client.query(
      `UPDATE "ShowSeat"
       SET "status" = 'HELD',
           "holdId" = $1
       WHERE "showId" = $2
         AND "id" = ANY($3::text[])
         AND "status" = 'AVAILABLE'`,
      [holdId, showId, seatIds]
    );

    if (updated.rowCount !== seatIds.length) {
      throw serviceError(409, "Unable to reserve all selected seats");
    }

    return {
      ...hold.rows[0],
      seatIds,
      totalAmount,
      expiresIn: 120,
    };
  });
}

async function listUserHolds(userId) {
  await expireHolds();

  const result = await pool.query(
    `SELECT
       h."id",
       h."userId",
       h."showId",
       h."status",
       h."expiresAt",
       h."createdAt",
       GREATEST(
         0,
         FLOOR(EXTRACT(EPOCH FROM (h."expiresAt" - clock_timestamp())) * 1000)
       )::int AS "remainingMs",
       m."id" AS "movieId",
       m."title" AS "movieTitle",
       m."posterUrl" AS "posterUrl",
       m."language" AS "language",
       m."genre" AS "genre",
       m."duration" AS "duration",
       sh."startTime",
       sh."endTime",
       sc."name" AS "screenName",
       th."name" AS "theatreName",
       th."city" AS "city",
       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'id', ss."id",
               'seatLabel', CONCAT(s."row", s."seatNumber"),
               'price', ss."price",
               'type', s."type"
             )
             ORDER BY s."row", s."seatNumber"
           )
           FROM "ShowSeat" ss
           JOIN "Seat" s ON s."id" = ss."seatId"
           WHERE ss."holdId" = h."id"
             AND ss."status" = 'HELD'
         ),
         '[]'::json
       ) AS "seats",
       COALESCE(
         (
           SELECT SUM(ss."price")::int
           FROM "ShowSeat" ss
           WHERE ss."holdId" = h."id"
             AND ss."status" = 'HELD'
         ),
         0
       ) AS "totalAmount"
     FROM "Hold" h
     JOIN "Show" sh ON sh."id" = h."showId"
     JOIN "Movie" m ON m."id" = sh."movieId"
     JOIN "Screen" sc ON sc."id" = sh."screenId"
     JOIN "Theatre" th ON th."id" = sc."theatreId"
     WHERE h."userId" = $1
       AND h."status" = 'ACTIVE'
       AND h."expiresAt" > clock_timestamp()
     ORDER BY h."expiresAt" ASC`,
    [userId]
  );

  return result.rows.map((row) => ({
    ...row,
    seatIds: (row.seats || []).map((s) => s.id),
    seatLabels: (row.seats || []).map((s) => s.seatLabel),
  }));
}

async function getHold(userId, holdId) {
  await expireHolds();

  const result = await pool.query(
    `SELECT
       h.*,
       GREATEST(
         0,
         FLOOR(EXTRACT(EPOCH FROM (h."expiresAt" - clock_timestamp())) * 1000)
       )::int AS "remainingMs",
       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'id', ss."id",
               'seatLabel', CONCAT(s."row", s."seatNumber"),
               'price', ss."price",
               'type', s."type"
             )
             ORDER BY s."row", s."seatNumber"
           )
           FROM "ShowSeat" ss
           JOIN "Seat" s ON s."id" = ss."seatId"
           WHERE ss."holdId" = h."id"
             AND ss."status" = 'HELD'
         ),
         '[]'::json
       ) AS "seats",
       COALESCE(
         (
           SELECT SUM(ss."price")::int
           FROM "ShowSeat" ss
           WHERE ss."holdId" = h."id"
             AND ss."status" = 'HELD'
         ),
         0
       ) AS "totalAmount"
     FROM "Hold" h
     WHERE h."id" = $1
       AND h."userId" = $2`,
    [holdId, userId]
  );

  if (!result.rows.length) {
    throw serviceError(404, "Hold not found");
  }

  const row = result.rows[0];
  return {
    ...row,
    seatIds: (row.seats || []).map((s) => s.id),
    seatLabels: (row.seats || []).map((s) => s.seatLabel),
  };
}

async function cancelHold(userId, holdId) {
  await expireHolds();

  return transaction(async (client) => {
    const result = await client.query(
      `UPDATE "Hold"
       SET "status" = 'CANCELLED'
       WHERE "id" = $1
         AND "userId" = $2
         AND "status" = 'ACTIVE'
         AND "expiresAt" > clock_timestamp()
       RETURNING *`,
      [holdId, userId]
    );

    if (!result.rows.length) {
      throw serviceError(409, "No active reservation found");
    }

    await client.query(
      `UPDATE "ShowSeat"
       SET "status" = 'AVAILABLE',
           "holdId" = NULL
       WHERE "holdId" = $1
         AND "status" = 'HELD'`,
      [holdId]
    );

    return result.rows[0];
  });
}

module.exports = {
  createHold,
  listUserHolds,
  getHold,
  cancelHold,
  expireHolds,
};
