require("dotenv").config();

const { randomUUID } = require("crypto");
const { pool } = require("../config/db");
const {
  hasOmdbCredentials,
  fetchMovieFromOmdb,
} = require("../services/omdb.service");
const {
  hasTmdbCredentials,
  fetchMovieFromTmdb,
} = require("../services/tmdb.service");

const CLEANING_INTERVAL_MINUTES = 30;
const FALLBACK_DURATION_MINUTES = 180;
const TARGET_UPCOMING_SHOWS_PER_MOVIE = 4;
const SLOT_START_TIMES = [
  { hour: 9, minute: 30 },
  { hour: 13, minute: 30 },
  { hour: 17, minute: 30 },
  { hour: 21, minute: 30 },
];

const REAL_WORLD_CATALOG = [
  // Telugu
  {
    id: "tmdb-pushpa-2",
    title: "Pushpa 2: The Rule",
    searchTitle: "Pushpa: The Rule - Part 2",
    omdbQueries: ["Pushpa 2: The Rule", "Pushpa: The Rule - Part 2", "Pushpa 2"],
    language: "Telugu",
    year: 2024,
  },
  {
    id: "tmdb-kalki-2898-ad",
    title: "Kalki 2898 AD",
    searchTitle: "Kalki 2898 AD",
    omdbQueries: ["Kalki 2898-AD", "Kalki 2898 AD"],
    language: "Telugu",
    year: 2024,
  },
  {
    id: "tmdb-devara-part-1",
    title: "Devara: Part 1",
    searchTitle: "Devara: Part 1",
    omdbQueries: ["Devara Part 1", "Devara"],
    language: "Telugu",
    year: 2024,
  },
  {
    id: "tmdb-salaar-part-1",
    title: "Salaar: Part 1 – Ceasefire",
    searchTitle: "Salaar: Part 1 - Ceasefire",
    omdbQueries: ["Salaar: Part 1 - Ceasefire", "Salaar"],
    language: "Telugu",
    year: 2023,
  },
  // Hindi
  {
    id: "tmdb-jawan",
    title: "Jawan",
    searchTitle: "Jawan",
    language: "Hindi",
    year: 2023,
  },
  {
    id: "tmdb-animal",
    title: "Animal",
    searchTitle: "Animal",
    language: "Hindi",
    year: 2023,
  },
  {
    id: "tmdb-pathaan",
    title: "Pathaan",
    searchTitle: "Pathaan",
    language: "Hindi",
    year: 2023,
  },
  {
    id: "tmdb-stree-2",
    title: "Stree 2",
    searchTitle: "Stree 2",
    omdbQueries: ["Stree 2: Sarkate Ka Aatank", "Stree 2"],
    language: "Hindi",
    year: 2024,
  },
  // English
  {
    id: "tmdb-interstellar",
    title: "Interstellar",
    searchTitle: "Interstellar",
    language: "English",
    year: 2014,
  },
  {
    id: "tmdb-oppenheimer",
    title: "Oppenheimer",
    searchTitle: "Oppenheimer",
    language: "English",
    year: 2023,
  },
  {
    id: "tmdb-dune-part-two",
    title: "Dune: Part Two",
    searchTitle: "Dune: Part Two",
    language: "English",
    year: 2024,
  },
  {
    id: "tmdb-avengers-endgame",
    title: "Avengers: Endgame",
    searchTitle: "Avengers: Endgame",
    language: "English",
    year: 2019,
  },
];

function getIstDateString(offsetDays) {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function buildIstDate(istDate, hour, minute) {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${istDate}T${hh}:${mm}:00+05:30`);
}

function hasOverlap(existingIntervals, candidateStartMs, candidateEndMs) {
  const bufferMs = CLEANING_INTERVAL_MINUTES * 60000;
  for (const item of existingIntervals) {
    if (
      candidateStartMs < item.endMs + bufferMs &&
      candidateEndMs + bufferMs > item.startMs
    ) {
      return true;
    }
  }
  return false;
}

async function seedCatalog() {
  const omdbEnabled = hasOmdbCredentials();
  const tmdbEnabled = hasTmdbCredentials();

  console.log(
    omdbEnabled
      ? "OMDb primary provider active: syncing metadata and posters..."
      : "OMDB_API_KEY not configured."
  );

  if (tmdbEnabled) {
    console.log("TMDB secondary artwork provider detected.");
  }

  const resolvedMovies = [];
  const missingPosters = [];
  let omdbSuccessCount = 0;

  for (const spec of REAL_WORLD_CATALOG) {
    let omdbData = null;
    let tmdbData = null;

    if (omdbEnabled) {
      try {
        omdbData = await fetchMovieFromOmdb(spec);
        if (omdbData) {
          omdbSuccessCount += 1;
          console.log(
            `  [OMDb] Imported "${spec.title}" (runtime: ${omdbData.duration ?? "N/A"}m, rating: ${omdbData.rating ?? "NR"}, poster: ${omdbData.posterUrl ? "yes" : "no"})`
          );
        } else {
          console.warn(`  [OMDb] No match found for "${spec.title}"`);
        }
      } catch (err) {
        console.warn(`  [OMDb] Error for "${spec.title}": ${err.message}`);
      }
    }

    if (tmdbEnabled && (!omdbData || !omdbData.posterUrl || !omdbData.bannerUrl)) {
      try {
        tmdbData = await fetchMovieFromTmdb(spec);
      } catch (err) {
        console.warn(`  [TMDB] Secondary lookup failed for "${spec.title}": ${err.message}`);
      }
    }

    const primary = omdbData || tmdbData;
    const posterUrl = omdbData?.posterUrl || tmdbData?.posterUrl || null;
    const bannerUrl = tmdbData?.bannerUrl || null;

    if (!posterUrl) {
      missingPosters.push(spec.title);
    }

    resolvedMovies.push({
      id: spec.id,
      title: spec.title,
      language: spec.language,
      description:
        primary?.description ||
        "Metadata pending OMDb sync. Configure OMDB_API_KEY in backend/.env and run npm run seed:catalog.",
      genre: primary?.genre || "Awaiting Metadata Sync",
      duration: primary?.duration || FALLBACK_DURATION_MINUTES,
      posterUrl,
      bannerUrl,
      rating: primary?.rating ?? null,
      releaseDate:
        primary?.releaseDate || new Date(`${spec.year}-01-01T00:00:00Z`),
      syncedFromProvider: Boolean(primary),
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (const movie of resolvedMovies) {
      if (movie.syncedFromProvider) {
        await client.query(
          `INSERT INTO "Movie"
           (
             "id", "title", "description",
             "language", "genre", "duration",
             "posterUrl", "bannerUrl", "rating",
             "releaseDate", "createdAt"
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
           ON CONFLICT ("id") DO UPDATE SET
             "title" = EXCLUDED."title",
             "description" = EXCLUDED."description",
             "language" = EXCLUDED."language",
             "genre" = EXCLUDED."genre",
             "duration" = EXCLUDED."duration",
             "posterUrl" = COALESCE(EXCLUDED."posterUrl", "Movie"."posterUrl"),
             "bannerUrl" = COALESCE(EXCLUDED."bannerUrl", "Movie"."bannerUrl"),
             "rating" = COALESCE(EXCLUDED."rating", "Movie"."rating"),
             "releaseDate" = EXCLUDED."releaseDate"`,
          [
            movie.id,
            movie.title,
            movie.description,
            movie.language,
            movie.genre,
            movie.duration,
            movie.posterUrl,
            movie.bannerUrl,
            movie.rating,
            movie.releaseDate,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO "Movie"
           (
             "id", "title", "description",
             "language", "genre", "duration",
             "posterUrl", "bannerUrl", "rating",
             "releaseDate", "createdAt"
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
           ON CONFLICT ("id") DO NOTHING`,
          [
            movie.id,
            movie.title,
            movie.description,
            movie.language,
            movie.genre,
            movie.duration,
            movie.posterUrl,
            movie.bannerUrl,
            movie.rating,
            movie.releaseDate,
          ]
        );
      }
    }

    // Reconcile upcoming show endTimes with actual synced movie runtimes
    let updatedShowEndTimes = 0;
    for (const movie of resolvedMovies) {
      const updatedRes = await client.query(
        `UPDATE "Show"
         SET "endTime" = "startTime" + ($1 * INTERVAL '1 minute')
         WHERE "movieId" = $2
           AND "startTime" > NOW()
           AND "endTime" <> "startTime" + ($1 * INTERVAL '1 minute')`,
        [movie.duration, movie.id]
      );
      updatedShowEndTimes += updatedRes.rowCount || 0;
    }

    const screensRes = await client.query(
      `SELECT "id", "name" FROM "Screen" ORDER BY "id"`
    );
    const screens = screensRes.rows;

    if (!screens.length) {
      throw new Error(
        "No existing screens found. Run initial seed before seed:catalog."
      );
    }

    const existingShowsRes = await client.query(
      `SELECT "id", "movieId", "screenId", "startTime", "endTime"
       FROM "Show"`
    );

    const screenSchedules = new Map();
    for (const sc of screens) {
      screenSchedules.set(sc.id, []);
    }

    const upcomingCountByMovie = new Map();
    const nowMs = Date.now();

    for (const show of existingShowsRes.rows) {
      const startMs = new Date(show.startTime).getTime();
      const endMs = new Date(show.endTime).getTime();

      if (!screenSchedules.has(show.screenId)) {
        screenSchedules.set(show.screenId, []);
      }
      screenSchedules.get(show.screenId).push({ startMs, endMs });

      if (startMs > nowMs) {
        upcomingCountByMovie.set(
          show.movieId,
          (upcomingCountByMovie.get(show.movieId) || 0) + 1
        );
      }
    }

    let createdShows = 0;

    for (let mIdx = 0; mIdx < resolvedMovies.length; mIdx++) {
      const movie = resolvedMovies[mIdx];
      let existingUpcoming = upcomingCountByMovie.get(movie.id) || 0;

      if (existingUpcoming >= TARGET_UPCOMING_SHOWS_PER_MOVIE) {
        continue;
      }

      const durationMs = movie.duration * 60000;

      for (
        let dayOffset = 0;
        dayOffset <= 10 && existingUpcoming < TARGET_UPCOMING_SHOWS_PER_MOVIE;
        dayOffset++
      ) {
        const istDate = getIstDateString(dayOffset);

        for (
          let sOffset = 0;
          sOffset < screens.length &&
          existingUpcoming < TARGET_UPCOMING_SHOWS_PER_MOVIE;
          sOffset++
        ) {
          const screen = screens[(mIdx + dayOffset + sOffset) % screens.length];
          const intervals = screenSchedules.get(screen.id) || [];

          for (const slot of SLOT_START_TIMES) {
            const startTime = buildIstDate(istDate, slot.hour, slot.minute);
            const startMs = startTime.getTime();
            const endTime = new Date(startMs + durationMs);
            const endMs = endTime.getTime();

            if (startMs <= nowMs + 30 * 60000) {
              continue;
            }

            if (hasOverlap(intervals, startMs, endMs)) {
              continue;
            }

            const insertShow = await client.query(
              `INSERT INTO "Show"
               (
                 "id", "movieId", "screenId",
                 "startTime", "endTime",
                 "basePrice", "createdAt"
               )
               VALUES ($1,$2,$3,$4,$5,$6,NOW())
               ON CONFLICT ("screenId", "startTime") DO NOTHING
               RETURNING "id"`,
              [randomUUID(), movie.id, screen.id, startTime, endTime, 15000]
            );

            if (!insertShow.rows.length) {
              continue;
            }

            const showId = insertShow.rows[0].id;

            await client.query(
              `INSERT INTO "ShowSeat"
               ("id", "showId", "seatId", "price", "status")
               SELECT
                 gen_random_uuid()::text,
                 $1,
                 "id",
                 CASE
                   WHEN "type" = 'PREMIUM' THEN 25000
                   WHEN "type" = 'RECLINER' THEN 35000
                   ELSE 15000
                 END,
                 'AVAILABLE'
               FROM "Seat"
               WHERE "screenId" = $2
               ON CONFLICT ("showId", "seatId") DO NOTHING`,
              [showId, screen.id]
            );

            intervals.push({ startMs, endMs });
            screenSchedules.set(screen.id, intervals);
            existingUpcoming += 1;
            createdShows += 1;
            break;
          }
        }
      }
    }

    await client.query("COMMIT");

    console.log("==============================");
    console.log("CineVerse catalog sync completed");
    console.log(`OMDb matches synced: ${omdbSuccessCount} / ${REAL_WORLD_CATALOG.length}`);
    console.log(`Missing posters: ${missingPosters.length ? missingPosters.join(", ") : "None"}`);
    console.log(`Updated show endTimes for real runtimes: ${updatedShowEndTimes}`);
    console.log(`New non-overlapping shows created: ${createdShows}`);
    console.log("==============================");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Catalog sync failed:", error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seedCatalog().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
