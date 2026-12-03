const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID, timingSafeEqual } = require("crypto");
const { z } = require("zod");
const { pool } = require("../config/db");

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
});

const organiserRegisterSchema = registerSchema.extend({
  inviteCode: z.string().trim().min(1).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(72),
});

function generateToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "1d",
    }
  );
}

async function register(req, res) {
  try {
    const result = registerSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: "Invalid registration details",
        errors: result.error.issues,
      });
    }

    const { name, email, password } = result.data;
    const normalizedEmail = email.toLowerCase();

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        message: "Password exceeds maximum byte length",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const userResult = await pool.query(
      `INSERT INTO "User"
      (
        "id",
        "name",
        "email",
        "passwordHash",
        "role",
        "createdAt",
        "updatedAt"
      )
      VALUES ($1, $2, $3, $4, 'CUSTOMER', NOW(), NOW())
      RETURNING "id", "name", "email", "role", "createdAt"`,
      [
        randomUUID(),
        name,
        normalizedEmail,
        passwordHash,
      ]
    );

    const user = userResult.rows[0];

    return res.status(201).json({
      message: "Registration successful",
      token: generateToken(user),
      user,
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    console.error("Registration error:", error.message);

    return res.status(500).json({
      message: "Registration failed",
    });
  }
}

async function login(req, res) {
  try {
    const result = loginSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: "Invalid login details",
      });
    }

    const { email, password } = result.data;

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        message: "Invalid login details",
      });
    }

    const userResult = await pool.query(
      `SELECT * FROM "User"
       WHERE "email" = $1`,
      [email.toLowerCase()]
    );

    const user = userResult.rows[0];

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const validPassword = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!validPassword) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    return res.json({
      message: "Login successful",
      token: generateToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      message: "Login failed",
    });
  }
}

async function getProfile(req, res) {
  return res.json({
    user: req.user,
  });
}

function constantTimeMatch(provided, expected) {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function getOrganiserProvisionStatus(req, res) {
  return res.json({
    inviteRegistrationEnabled: Boolean(
      process.env.ORGANISER_INVITE_CODE &&
        process.env.ORGANISER_INVITE_CODE.trim()
    ),
  });
}

async function registerOrganiser(req, res) {
  try {
    const expectedCode = process.env.ORGANISER_INVITE_CODE?.trim();
    if (!expectedCode) {
      return res.status(403).json({
        message: "Organiser invite registration is not enabled on this server",
      });
    }

    const parsed = organiserRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid organiser registration details",
        errors: parsed.error.issues,
      });
    }

    const { name, email, password, inviteCode } = parsed.data;

    if (!constantTimeMatch(inviteCode, expectedCode)) {
      return res.status(403).json({
        message: "Invalid organiser invite code",
      });
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        message: "Password exceeds maximum byte length",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userResult = await pool.query(
      `INSERT INTO "User"
       ("id", "name", "email", "passwordHash", "role", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'ORGANISER', NOW(), NOW())
       RETURNING "id", "name", "email", "role", "createdAt"`,
      [randomUUID(), name, email.toLowerCase(), passwordHash]
    );

    const user = userResult.rows[0];
    return res.status(201).json({
      message: "Organiser registration successful",
      token: generateToken(user),
      user,
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    console.error("Organiser registration error:", error.message);
    return res.status(500).json({
      message: "Organiser registration failed",
    });
  }
}

module.exports = {
  register,
  login,
  getProfile,
  getOrganiserProvisionStatus,
  registerOrganiser,
};