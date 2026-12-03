require("dotenv").config();

const { randomUUID } = require("crypto");
const { pool } = require("../config/db");

const movies = [
  {
    id: "movie-001",
    title: "Beyond the Stars",
    description: "An extraordinary journey across the universe.",
    language: "English",
    genre: "Science Fiction",
    duration: 165,
    rating: 8.9,
  },
  {
    id: "movie-002",
    title: "The Last Warrior",
    description: "A warrior fights to protect his kingdom.",
    language: "Telugu",
    genre: "Action",
    duration: 155,
    rating: 8.7,
  },
  {
    id: "movie-003",
    title: "Midnight Mystery",
    description: "A detective uncovers a dangerous secret.",
    language: "Hindi",
    genre: "Thriller",
    duration: 140,
    rating: 8.5,
  },
  {
    id: "movie-004",
    title: "Forever Together",
    description: "A beautiful story of love and friendship.",
    language: "Telugu",
    genre: "Romance",
    duration: 145,
    rating: 8.2,
  },
];

async function seed() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (const movie of movies) {
      await client.query(
        `INSERT INTO "Movie"
        (
          "id", "title", "description",
          "language", "genre", "duration",
          "rating", "releaseDate", "createdAt"
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),NOW())
        ON CONFLICT ("id") DO NOTHING`,
        [
          movie.id,
          movie.title,
          movie.description,
          movie.language,
          movie.genre,
          movie.duration,
          movie.rating,
        ]
      );
    }

    await client.query(
      `INSERT INTO "Theatre"
      ("id","name","city","address","createdAt")
      VALUES ($1,$2,$3,$4,NOW())
      ON CONFLICT ("id") DO NOTHING`,
      [
        "theatre-001",
        "CineVerse Multiplex",
        "Kadapa",
        "Demo Cinema Location",
      ]
    );

    for (let s = 1; s <= 4; s++) {
      const screenId = `screen-00${s}`;

      await client.query(
        `INSERT INTO "Screen"
        ("id","name","theatreId")
        VALUES ($1,$2,$3)
        ON CONFLICT ("id") DO NOTHING`,
        [
          screenId,
          `Screen ${s}`,
          "theatre-001",
        ]
      );

      const rows = ["A", "B", "C", "D", "E", "F"];

      for (const row of rows) {
        for (let number = 1; number <= 10; number++) {
          let type = "REGULAR";

          if (["D", "E"].includes(row)) {
            type = "PREMIUM";
          }

          if (row === "F") {
            type = "RECLINER";
          }

          await client.query(
            `INSERT INTO "Seat"
            ("id","screenId","row","seatNumber","type")
            VALUES ($1,$2,$3,$4,$5)
            ON CONFLICT
            ("screenId","row","seatNumber")
            DO NOTHING`,
            [
              randomUUID(),
              screenId,
              row,
              number,
              type,
            ]
          );
        }
      }

      const movie = movies[s - 1];

      for (let day = 1; day <= 3; day++) {
        for (const hour of [10, 14, 18, 22]) {
          const date = new Date(
            Date.now() + day * 86400000
          );

          const istDate = new Intl.DateTimeFormat(
            "en-CA",
            {
              timeZone: "Asia/Kolkata",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }
          ).format(date);

          const startTime = new Date(
            `${istDate}T${String(hour).padStart(2, "0")}:00:00+05:30`
          );

          const endTime = new Date(
            startTime.getTime() +
            movie.duration * 60000
          );

          const result = await client.query(
            `INSERT INTO "Show"
            (
              "id","movieId","screenId",
              "startTime","endTime",
              "basePrice","createdAt"
            )
            VALUES ($1,$2,$3,$4,$5,$6,NOW())
            ON CONFLICT ("screenId","startTime")
            DO NOTHING
            RETURNING "id"`,
            [
              randomUUID(),
              movie.id,
              screenId,
              startTime,
              endTime,
              15000,
            ]
          );

          if (!result.rows.length) {
            continue;
          }

          const showId = result.rows[0].id;

          await client.query(
            `INSERT INTO "ShowSeat"
            ("id","showId","seatId","price","status")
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
            ON CONFLICT ("showId","seatId")
            DO NOTHING`,
            [showId, screenId]
          );
        }
      }
    }

    await client.query("COMMIT");

    console.log("==============================");
    console.log("CineVerse seed completed");
    console.log("4 sample movies");
    console.log("1 theatre");
    console.log("4 cinema screens");
    console.log("60 seats per screen");
    console.log("Showtimes and seat inventory ready");
    console.log("==============================");

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});