const dns = require("dns");
const { Pool } = require("pg");
require("dotenv").config();

dns.setDefaultResultOrder("ipv4first");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000,
  keepAlive: true,
});

pool.on("error", (error) => {
  console.error("Database pool error:", error.message);
});

async function connectDatabase() {
  const client = await pool.connect();

  try {
    await client.query("SELECT 1");
    console.log("CineVerse database connected successfully");
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  connectDatabase,
};