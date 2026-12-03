const { pool } = require("../config/db");
const { expireHolds } = require("../services/hold.service");

function enrichMovie(movie) {
  if (!movie) return movie;
  return {
    ...movie,
    isOrganiserEvent: Boolean(movie.createdBy),
    ratingSource:
      movie.id?.startsWith("tmdb-") && movie.rating !== null
        ? "OMDb"
        : null,
  };
}

async function getMovies(req, res) {
  try {
    const result = await pool.query(
      `SELECT *
       FROM "Movie"
       ORDER BY
         CASE
           WHEN "createdBy" IS NOT NULL THEN 0
           WHEN "id" LIKE 'tmdb-%' THEN 1
           ELSE 2
         END,
         "createdAt" DESC,
         "rating" DESC NULLS LAST,
         "title" ASC`
    );

    const movies = result.rows.map(enrichMovie);

    res.json({
      count: movies.length,
      movies,
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      message: "Unable to fetch movies",
    });
  }
}

async function getMovieById(req, res) {
  try {
    const result = await pool.query(
      `SELECT * FROM "Movie"
       WHERE "id" = $1`,
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: "Movie not found",
      });
    }

    res.json({
      movie: enrichMovie(result.rows[0]),
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      message: "Unable to fetch movie",
    });
  }
}

async function getMovieShows(req, res) {
  try {
    await expireHolds();

    const result = await pool.query(
      `SELECT
        sh."id",
        sh."movieId",
        sh."startTime",
        sh."endTime",
        sh."basePrice",
        sc."name" AS "screenName",
        th."name" AS "theatreName",
        th."city",
        COUNT(ss."id")::int AS "capacity",
        COUNT(ss."id") FILTER (
          WHERE ss."status" = 'AVAILABLE'
        )::int AS "availableSeats",
        COUNT(ss."id") FILTER (
          WHERE ss."status" = 'HELD'
        )::int AS "heldSeats",
        COUNT(ss."id") FILTER (
          WHERE ss."status" = 'BOOKED'
        )::int AS "bookedSeats"
      FROM "Show" sh
      JOIN "Screen" sc
        ON sh."screenId" = sc."id"
      JOIN "Theatre" th
        ON sc."theatreId" = th."id"
      LEFT JOIN "ShowSeat" ss
        ON sh."id" = ss."showId"
      WHERE sh."movieId" = $1
        AND sh."startTime" > NOW()
      GROUP BY
        sh."id", sc."name",
        th."name", th."city"
      ORDER BY sh."startTime"`,
      [req.params.id]
    );

    res.json({
      count: result.rows.length,
      shows: result.rows,
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      message: "Unable to fetch showtimes",
    });
  }
}

module.exports = {
  getMovies,
  getMovieById,
  getMovieShows,
};