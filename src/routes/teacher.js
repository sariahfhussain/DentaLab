const bcrypt = require("bcrypt");
const express = require("express");
const { asyncHandler } = require("../middleware/async-handler");
const { requireAuthentication, requireRole } = require("../middleware/auth");
const {
  generateStudentId,
  generateTemporaryPassword,
  isUniqueViolationOn
} = require("../services/credentials");
const { BCRYPT_ROUNDS } = require("./auth");

function createTeacherRouter({ prisma, jwtSecret }) {
  const router = express.Router();

  router.use(requireAuthentication(jwtSecret), requireRole("teacher"));

  router.get("/students", asyncHandler(async (req, res) => {
    const students = await prisma.student.findMany({
      where: { teacherId: req.auth.id },
      select: { id: true, name: true, studentId: true, createdAt: true },
      orderBy: { createdAt: "desc" }
    });

    return res.json({ students });
  }));

  router.get("/students/progress", asyncHandler(async (req, res) => {
    const students = await prisma.student.findMany({
      where: { teacherId: req.auth.id },
      select: {
        id: true,
        name: true,
        studentId: true,
        simulationAttempts: {
          orderBy: { startedAt: "desc" },
          take: 10,
          select: {
            id: true,
            simulationKey: true,
            status: true,
            score: true,
            maxScore: true,
            startedAt: true,
            completedAt: true,
            events: {
              orderBy: { createdAt: "asc" },
              take: 200,
              select: { eventType: true, stepId: true, data: true, createdAt: true }
            }
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return res.json({ students });
  }));

  router.post("/students", asyncHandler(async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) {
      return res.status(400).json({ error: "Student name is required and must be 100 characters or fewer." });
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const student = await prisma.student.create({
          data: {
            name,
            studentId: generateStudentId(),
            passwordHash,
            teacherId: req.auth.id
          },
          select: { id: true, name: true, studentId: true, createdAt: true }
        });

        return res.status(201).json({
          message: "Student account created. Share the temporary password securely.",
          student: { ...student, temporaryPassword }
        });
      } catch (error) {
        if (isUniqueViolationOn(error, "studentId")) {
          if (attempt < 4) {
            continue;
          }

          return res.status(503).json({ error: "Could not generate a unique Student ID. Please try again." });
        }

        throw error;
      }
    }
  }));

  return router;
}

module.exports = { createTeacherRouter };
