require("dotenv").config();

const app = require("./app");

const {
  connectDatabase,
  pool,
} = require("./config/db");

const {
  startExpiryWorker,
} = require("./services/expiry.service");

const PORT = process.env.PORT || 5001;

async function startServer() {
  try {
    await connectDatabase();

    let stopWorker = () => {};

    const server = app.listen(PORT, () => {
      stopWorker = startExpiryWorker();

      console.log("==============================");
      console.log("CineVerse Backend Running");
      console.log(`URL: http://localhost:${PORT}`);
      console.log("Seat hold duration: 120 seconds");
      console.log("==============================");
    });

    server.on("error", async error => {
      stopWorker();
      console.error(error.message);
      await pool.end();
      process.exit(1);
    });

    function shutdown() {
      stopWorker();

      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    }

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);

  } catch (error) {
    console.error("Startup failed:", error.message);
    await pool.end();
    process.exit(1);
  }
}

startServer();