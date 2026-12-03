const { expireHolds } = require("./hold.service");

function startExpiryWorker() {
  let running = false;

  async function run() {
    if (running) return;

    running = true;

    try {
      const count = await expireHolds();

      if (count > 0) {
        console.log(
          `Expired ${count} reservation(s)`
        );
      }
    } catch (error) {
      console.error(
        "Expiry worker error:",
        error.message
      );
    } finally {
      running = false;
    }
  }

  run();

  const timer = setInterval(run, 5000);

  console.log("Seat expiry worker started");

  return () => clearInterval(timer);
}

module.exports = {
  startExpiryWorker,
};