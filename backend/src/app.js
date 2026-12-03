require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const { pool } = require("./config/db");

const authRoutes = require("./routes/auth.routes");
const movieRoutes = require("./routes/movie.routes");
const showRoutes = require("./routes/show.routes");
const holdRoutes = require("./routes/hold.routes");
const bookingRoutes = require("./routes/booking.routes");
const organiserRoutes = require("./routes/organiser.routes");

if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET ===
    "replace_with_a_secure_random_secret"
) {
  throw new Error("Configure a secure JWT_SECRET");
}

const app = express();

app.use(helmet());

app.use(cors({
  origin:
    process.env.FRONTEND_URL ||
    "http://localhost:5173",
  credentials: true
}));

app.use(express.json({ limit: "1mb" }));

app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false
}));

app.get("/", (req, res) => {
  res.json({
    name: "CineVerse API",
    version: "1.0.0",
    message: "Welcome to CineVerse"
  });
});

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      project: "CineVerse",
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error(error.message);

    res.status(503).json({
      project: "CineVerse",
      status: "error",
      database: "disconnected"
    });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/movies", movieRoutes);
app.use("/api/shows", showRoutes);
app.use("/api/holds", holdRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/organiser", organiserRoutes);

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

app.use((error, req, res, next) => {
  console.error(error.message);

  if (error.status === 400) {
    return res.status(400).json({
      message: "Invalid request"
    });
  }

  res.status(500).json({
    message: "Internal server error"
  });
});

module.exports = app;