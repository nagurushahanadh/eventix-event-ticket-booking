const jwt = require("jsonwebtoken");
const { pool } = require("../config/db");

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication required",
    });
  }

  const token = authHeader.slice(7);

  let decoded;

  try {
    decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ["HS256"],
      }
    );
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }

  try {
    const result = await pool.query(
      `SELECT "id", "name", "email", "role"
       FROM "User"
       WHERE "id" = $1`,
      [decoded.sub]
    );

    if (!result.rows.length) {
      return res.status(401).json({
        message: "User account not found",
      });
    }

    req.user = result.rows[0];

    next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return res.status(500).json({
      message: "Authentication service unavailable",
    });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Access denied",
      });
    }

    next();
  };
}

module.exports = {
  authenticate,
  authorize,
};