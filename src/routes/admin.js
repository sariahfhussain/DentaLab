const bcrypt = require("bcrypt");
const express = require("express");
const { asyncHandler } = require("../middleware/async-handler");
const { requireAuthentication, requireRole } = require("../middleware/auth");
const {
  generateTeacherId,
  generateTemporaryPassword,
  isUniqueViolationOn
} = require("../services/credentials");
const { BCRYPT_ROUNDS } = require("./auth");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createAdminRouter({ prisma, jwtSecret }) {
  const router = express.Router();

  router.use(requireAuthentication(jwtSecret), requireRole("admin"));

  router.post("/teachers", asyncHandler(async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!name || name.length > 100 || !EMAIL_PATTERN.test(email) || email.length > 254) {
      return res.status(400).json({ error: "Provide a valid teacher name and email address." });
    }

    const existingTeacher = await prisma.teacher.findUnique({ where: { email } });
    if (existingTeacher) {
      return res.status(409).json({ error: "A teacher account with that email already exists." });
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const teacher = await prisma.teacher.create({
          data: {
            name,
            email,
            teacherId: generateTeacherId(),
            passwordHash
          },
          select: { id: true, name: true, email: true, teacherId: true, createdAt: true }
        });

        return res.status(201).json({
          message: "Teacher account created. Share the temporary password securely.",
          teacher: { ...teacher, temporaryPassword }
        });
      } catch (error) {
        if (isUniqueViolationOn(error, "teacherId") && attempt < 4) {
          continue;
        }
        if (isUniqueViolationOn(error, "email")) {
          return res.status(409).json({ error: "A teacher account with that email already exists." });
        }
        if (isUniqueViolationOn(error, "teacherId")) {
          return res.status(503).json({ error: "Could not generate a unique Teacher ID. Please try again." });
        }

        throw error;
      }
    }
  }));

  return router;
}

module.exports = { createAdminRouter };
