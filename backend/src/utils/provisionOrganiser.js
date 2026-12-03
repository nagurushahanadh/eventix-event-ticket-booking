require("dotenv").config();

const bcrypt = require("bcryptjs");
const { randomUUID } = require("crypto");
const { pool } = require("../config/db");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--") && i + 1 < argv.length) {
      args[token.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function provisionOrganiser() {
  const args = parseArgs(process.argv.slice(2));
  const email = (args.email || process.env.ORGANISER_EMAIL || "").trim().toLowerCase();
  const name = (args.name || process.env.ORGANISER_NAME || "CineVerse Organiser").trim();
  const password = args.password || process.env.ORGANISER_PASSWORD || "";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      "Provide a valid email via --email <email> or ORGANISER_EMAIL."
    );
  }

  const existing = await pool.query(
    `SELECT "id", "name", "email", "role" FROM "User" WHERE "email" = $1`,
    [email]
  );

  if (existing.rows.length > 0) {
    const updated = await pool.query(
      `UPDATE "User"
       SET "role" = 'ORGANISER', "updatedAt" = NOW()
       WHERE "id" = $1
       RETURNING "id", "name", "email", "role"`,
      [existing.rows[0].id]
    );
    console.log("Promoted existing user to ORGANISER:", updated.rows[0].email);
    return;
  }

  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error(
      "Provide a password (8–72 chars) via --password <password> or ORGANISER_PASSWORD when creating a new organiser."
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const inserted = await pool.query(
    `INSERT INTO "User"
     ("id", "name", "email", "passwordHash", "role", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, 'ORGANISER', NOW(), NOW())
     RETURNING "id", "name", "email", "role"`,
    [randomUUID(), name, email, passwordHash]
  );

  console.log("Provisioned new ORGANISER account:", inserted.rows[0].email);
}

provisionOrganiser()
  .catch((err) => {
    console.error("Organiser provisioning failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
