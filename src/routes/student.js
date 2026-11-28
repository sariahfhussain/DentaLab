const express = require("express");
const { asyncHandler } = require("../middleware/async-handler");
const { requireAuthentication, requireRole } = require("../middleware/auth");

function createStudentRouter({ prisma, jwtSecret }) {
  const router = express.Router();

  router.use(requireAuthentication(jwtSecret), requireRole("student"));

  router.get("/me", asyncHandler(async (req, res) => {
    const student = await prisma.student.findUnique({
      where: { id: req.auth.id },
      select: {
        id: true,
        name: true,
        studentId: true,
        teacher: { select: { name: true } }
      }
    });

    if (!student) {
      return res.status(404).json({ error: "Student account was not found." });
    }

    return res.json({
      user: {
        id: student.id,
        name: student.name,
        studentId: student.studentId,
        role: "student"
      },
      teacher: student.teacher
    });
  }));

  return router;
}

module.exports = { createStudentRouter };
