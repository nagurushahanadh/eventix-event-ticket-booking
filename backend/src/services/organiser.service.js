const { randomUUID } = require("crypto");
const { pool } = require("../config/db");
const { expireHolds } = require("./hold.service");

const CLEANING_BUFFER_MINUTES = 30;
const SEATS_PER_ROW = 10;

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

function defaultSeatTypeForRow(rowLetter) {
  if (["D", "E"].includes(rowLetter)) return "PREMIUM";
  if (rowLetter === "F") return "RECLINER";
  return "REGULAR";
}

async function ensureScreenSeats(client, screenId, requiredCapacity) {
  const existing = await client.query(
    `SELECT "id", "row", "seatNumber", "type"
     FROM "Seat"
     WHERE "screenId" = $1
     ORDER BY "row", "seatNumber"`,
    [screenId]
  );

  if (existing.rows.length < requiredCapacity) {
    const existingKeys = new Set(
      existing.rows.map((s) => `${s.row}:${s.seatNumber}`)
    );
    const totalRowsNeeded = Math.ceil(requiredCapacity / SEATS_PER_ROW);

    for (let r = 0; r < totalRowsNeeded; r++) {
      const rowLetter = String.fromCharCode(65 + r);
      const seatType = defaultSeatTypeForRow(rowLetter);

      for (let num = 1; num <= SEATS_PER_ROW; num++) {
        const key = `${rowLetter}:${num}`;
        if (existingKeys.has(key)) continue;

        await client.query(
          `INSERT INTO "Seat" ("id", "screenId", "row", "seatNumber", "type")
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT ("screenId", "row", "seatNumber") DO NOTHING`,
          [randomUUID(), screenId, rowLetter, num, seatType]
        );
      }
    }
  }

  const finalSeats = await client.query(
    `SELECT "id", "row", "seatNumber", "type"
     FROM "Seat"
     WHERE "screenId" = $1
     ORDER BY "row", "seatNumber"
     LIMIT $2`,
    [screenId, requiredCapacity]
  );

  if (finalSeats.rows.length !== requiredCapacity) {
    throw serviceError(500, "Failed to allocate exact seat inventory");
  }

  return finalSeats.rows;
}

async function getOrganiserContext(userId, userRole) {
  await expireHolds();

  const [screensRes, moviesRes, events] = await Promise.all([
    pool.query(
      `SELECT
         sc."id",
         sc."name",
         sc."theatreId",
         th."name" AS "theatreName",
         th."city",
         th."address",
         COUNT(se."id")::int AS "defaultCapacity"
       FROM "Screen" sc
       JOIN "Theatre" th ON th."id" = sc."theatreId"
       LEFT JOIN "Seat" se ON se."screenId" = sc."id"
       GROUP BY sc."id", th."id"
       ORDER BY th."name", sc."name"`
    ),
    pool.query(
      `SELECT "id", "title", "language", "genre", "duration", "posterUrl", "rating"
       FROM "Movie"
       ORDER BY "title" ASC`
    ),
    listOrganiserEvents(userId, userRole),
  ]);

  return {
    screens: screensRes.rows,
    movies: moviesRes.rows,
    events,
  };
}

async function listOrganiserEvents(userId, userRole) {
  await expireHolds();

  const isAdmin = userRole === "ADMIN";
  const result = await pool.query(
    `SELECT
       sh."id",
       sh."movieId",
       sh."screenId",
       sh."startTime",
       sh."endTime",
       sh."basePrice",
       sh."createdBy",
       sh."createdAt",
       m."title" AS "movieTitle",
       m."language",
       m."genre",
       m."duration",
       m."posterUrl",
       sc."name" AS "screenName",
       th."name" AS "theatreName",
       th."city",
       COUNT(ss."id")::int AS "capacity",
       COUNT(ss."id") FILTER (WHERE ss."status" = 'AVAILABLE')::int AS "availableSeats",
       COUNT(ss."id") FILTER (WHERE ss."status" = 'HELD')::int AS "heldSeats",
       COUNT(ss."id") FILTER (WHERE ss."status" = 'BOOKED')::int AS "bookedSeats",
       COALESCE(
         (
           SELECT SUM(b."totalAmount")::int
           FROM "Booking" b
           WHERE b."showId" = sh."id"
             AND b."status" = 'CONFIRMED'
         ),
         0
       ) AS "confirmedRevenue"
     FROM "Show" sh
     JOIN "Movie" m ON m."id" = sh."movieId"
     JOIN "Screen" sc ON sc."id" = sh."screenId"
     JOIN "Theatre" th ON th."id" = sc."theatreId"
     LEFT JOIN "ShowSeat" ss ON ss."showId" = sh."id"
     WHERE ($1::boolean OR sh."createdBy" = $2)
     GROUP BY sh."id", m."id", sc."id", th."id"
     ORDER BY sh."startTime" ASC`,
    [isAdmin, userId]
  );

  return result.rows;
}

async function createEvent(organiserId, payload) {
  return transaction(async (client) => {
    const screenRes = await client.query(
      `SELECT sc."id", sc."name", th."name" AS "theatreName", th."city"
       FROM "Screen" sc
       JOIN "Theatre" th ON th."id" = sc."theatreId"
       WHERE sc."id" = $1
       FOR UPDATE OF sc`,
      [payload.screenId]
    );

    if (!screenRes.rows.length) {
      throw serviceError(404, "Selected screen not found");
    }

    let movie;
    if (payload.movieId) {
      const existingMovie = await client.query(
        `SELECT * FROM "Movie" WHERE "id" = $1`,
        [payload.movieId]
      );
      if (!existingMovie.rows.length) {
        throw serviceError(404, "Selected movie not found");
      }
      movie = existingMovie.rows[0];
    } else {
      const movieId = `evt-${randomUUID()}`;
      const insertedMovie = await client.query(
        `INSERT INTO "Movie"
         (
           "id", "title", "description",
           "language", "genre", "duration",
           "posterUrl", "bannerUrl", "rating",
           "releaseDate", "createdBy", "createdAt"
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,NULL,$8,$9,NOW())
         RETURNING *`,
        [
          movieId,
          payload.movieTitle,
          payload.description ||
            `Special organiser screening presentation of ${payload.movieTitle}.`,
          payload.language || "English",
          payload.genre || "Special Screening",
          payload.duration,
          payload.posterUrl || null,
          new Date(),
          organiserId,
        ]
      );
      movie = insertedMovie.rows[0];
    }

    const durationMinutes = Number(movie.duration);
    const startTime = new Date(payload.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw serviceError(400, "Invalid start time");
    }

    const futureCheck = await client.query(
      `SELECT ($1::timestamptz > clock_timestamp()) AS is_future`,
      [startTime]
    );
    if (!futureCheck.rows[0]?.is_future) {
      throw serviceError(400, "Screening start time must be in the future");
    }

    const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

    const overlapRes = await client.query(
      `SELECT "id", "startTime", "endTime"
       FROM "Show"
       WHERE "screenId" = $1
         AND "startTime" < ($3::timestamp + ($4 * INTERVAL '1 minute'))
         AND ("endTime" + ($4 * INTERVAL '1 minute')) > $2::timestamp
       LIMIT 1`,
      [payload.screenId, startTime, endTime, CLEANING_BUFFER_MINUTES]
    );

    if (overlapRes.rows.length > 0) {
      throw serviceError(
        409,
        "Overlapping screening on this screen (30-minute cleaning interval required)"
      );
    }

    const showId = randomUUID();
    const showInsert = await client.query(
      `INSERT INTO "Show"
       (
         "id", "movieId", "screenId",
         "startTime", "endTime", "basePrice",
         "createdBy", "createdAt"
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
       RETURNING *`,
      [
        showId,
        movie.id,
        payload.screenId,
        startTime,
        endTime,
        payload.basePrice,
        organiserId,
      ]
    );

    const seats = await ensureScreenSeats(
      client,
      payload.screenId,
      payload.capacity
    );

    const regularPrice = payload.basePrice;
    const premiumPrice = payload.premiumPrice ?? payload.basePrice;
    const reclinerPrice = payload.reclinerPrice ?? payload.basePrice;

    const seatIds = seats.map((s) => s.id);
    const seatPrices = seats.map((s) => {
      if (s.type === "RECLINER") return reclinerPrice;
      if (s.type === "PREMIUM") return premiumPrice;
      return regularPrice;
    });

    const insertSeats = await client.query(
      `INSERT INTO "ShowSeat" ("id", "showId", "seatId", "price", "status")
       SELECT gen_random_uuid()::text, $1, u.seat_id, u.seat_price, 'AVAILABLE'
       FROM UNNEST($2::text[], $3::int[]) AS u(seat_id, seat_price)`,
      [showId, seatIds, seatPrices]
    );

    if (insertSeats.rowCount !== payload.capacity) {
      throw serviceError(500, "Failed to generate exact seat inventory");
    }

    return {
      movie,
      show: {
        ...showInsert.rows[0],
        movieTitle: movie.title,
        screenName: screenRes.rows[0].name,
        theatreName: screenRes.rows[0].theatreName,
        city: screenRes.rows[0].city,
        capacity: payload.capacity,
        availableSeats: payload.capacity,
        heldSeats: 0,
        bookedSeats: 0,
      },
    };
  });
}

async function deleteEvent(userId, userRole, showId) {
  await expireHolds();

  return transaction(async (client) => {
    const showRes = await client.query(
      `SELECT * FROM "Show" WHERE "id" = $1 FOR UPDATE`,
      [showId]
    );

    if (!showRes.rows.length) {
      throw serviceError(404, "Event not found");
    }

    const show = showRes.rows[0];
    if (userRole !== "ADMIN" && show.createdBy !== userId) {
      throw serviceError(403, "You are not authorised to modify this event");
    }

    const activeOrBooked = await client.query(
      `SELECT
         EXISTS(
           SELECT 1 FROM "Booking"
           WHERE "showId" = $1 AND "status" = 'CONFIRMED'
         ) AS has_bookings,
         EXISTS(
           SELECT 1 FROM "Hold"
           WHERE "showId" = $1 AND "status" = 'ACTIVE'
         ) AS has_holds`,
      [showId]
    );

    if (
      activeOrBooked.rows[0]?.has_bookings ||
      activeOrBooked.rows[0]?.has_holds
    ) {
      throw serviceError(
        409,
        "Cannot remove an event with active holds or confirmed bookings"
      );
    }

    await client.query(`DELETE FROM "ShowSeat" WHERE "showId" = $1`, [showId]);
    await client.query(`DELETE FROM "Hold" WHERE "showId" = $1`, [showId]);
    await client.query(`DELETE FROM "Show" WHERE "id" = $1`, [showId]);

    return { id: showId };
  });
}

module.exports = {
  getOrganiserContext,
  listOrganiserEvents,
  createEvent,
  deleteEvent,
};
