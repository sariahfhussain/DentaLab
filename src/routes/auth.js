const bcrypt = require("bcrypt");
const express = require("express");
const { asyncHandler } = require("../middleware/async-handler");
const {
  clearAuthCookie,
  createToken,
  setAuthCookie
} = require("../middleware/auth");

const BCRYPT_ROUNDS = 12;

function readCredentials(req, res) {
  const { identifier, password } = req.body || {};
  if (
    typeof identifier !== "string" ||
    !identifier.trim() ||
    typeof password !== "string" ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    res.status(400).json({ error: "Enter a valid ID or email and password." });
    return null;
  }

  return { identifier: identifier.trim(), password };
}

function publicUser(record, role) {
  return {
    id: record.id,
    name: record.name,
    role,
    ...(record.studentId ? { studentId: record.studentId } : {}),
    ...(record.teacherId ? { teacherId: record.teacherId } : {}),
    ...(record.email ? { email: record.email } : {})
  };
}

function createAuthRouter({ prisma, jwtSecret, cookieSecure }) {
  const router = express.Router();

  async function login(req, res, findRecord, role, lookup) {
    const credentials = readCredentials(req, res);
    if (!credentials) {
      return;
    }

    const record = await findRecord(lookup(credentials.identifier));
    const passwordMatches = record
      ? await bcrypt.compare(credentials.password, record.passwordHash)
      : false;

    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid ID, email, or password." });
    }

    const rememberMe = req.body.rememberMe === true;
    const token = createToken(record.id, role, jwtSecret, rememberMe);
    setAuthCookie(res, token, cookieSecure, rememberMe);

    return res.json({
      message: "Login successful.",
      user: publicUser(record, role)
    });
  }

  router.post("/student/login", asyncHandler((req, res) =>
    login(
      req,
      res,
      (where) => prisma.student.findUnique({ where }),
      "student",
      (studentId) => ({ studentId })
    )
  ));

  router.post("/teacher/login", asyncHandler((req, res) =>
    login(
      req,
      res,
      (where) => prisma.teacher.findFirst({ where }),
      "teacher",
      (identifier) => ({
        OR: [
          { teacherId: identifier.toUpperCase() },
          { email: identifier.toLowerCase() }
        ]
      })
    )
  ));

  router.post("/admin/login", asyncHandler((req, res) =>
    login(
      req,
      res,
      (where) => prisma.admin.findUnique({ where }),
      "admin",
      (email) => ({ email: email.toLowerCase() })
    )
  ));

  router.post("/logout", (req, res) => {
    clearAuthCookie(res, cookieSecure);
    return res.json({ message: "You have been logged out." });
  });

  return router;
}

module.exports = { BCRYPT_ROUNDS, createAuthRouter };
