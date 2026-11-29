const express = require("express");
const { asyncHandler } = require("../middleware/async-handler");
const { requireAuthentication, requireRole } = require("../middleware/auth");

const EVENT_TYPES = new Set([
  "step_completed",
  "mcq_answered",
  "mistake",
  "score_updated",
  "completed"
]);
const SIMULATION_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,59}$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validScoreData(data, required) {
  const hasScore = typeof data.score === "number" && Number.isFinite(data.score) && data.score >= 0;
  const hasMaxScore = typeof data.maxScore === "number" && Number.isFinite(data.maxScore) && data.maxScore > 0;
  if (
    (required && (!hasScore || !hasMaxScore)) ||
    (data.score !== undefined && data.score !== null && !hasScore) ||
    (data.maxScore !== undefined && data.maxScore !== null && !hasMaxScore) ||
    (hasScore && hasMaxScore && data.score > data.maxScore)
  ) {
    return false;
  }
  return true;
}

function readEvent(req, res) {
  const body = req.body;
  if (!isRecord(body) || !EVENT_TYPES.has(body.eventType)) {
    res.status(400).json({ error: "Provide a supported simulation event." });
    return null;
  }

  const stepId = body.stepId;
  if (
    body.eventType !== "completed" &&
    (typeof stepId !== "string" || !stepId.trim() || stepId.length > 80)
  ) {
    res.status(400).json({ error: "A valid step ID is required for this event." });
    return null;
  }

  const data = body.data === undefined ? {} : body.data;
  if (!isRecord(data) || Buffer.byteLength(JSON.stringify(data), "utf8") > 6000) {
    res.status(400).json({ error: "Simulation event data must be an object under 6 KB." });
    return null;
  }

  if (
    body.eventType === "mcq_answered" &&
    (
      typeof data.correct !== "boolean" ||
      (data.optionChosen !== null && data.optionChosen !== undefined &&
        (typeof data.optionChosen !== "string" || data.optionChosen.length > 20)) ||
      !Number.isInteger(data.timeTakenMs) || data.timeTakenMs < 0 ||
      !Number.isInteger(data.changedAnswerCount) || data.changedAnswerCount < 0
    )
  ) {
    res.status(400).json({ error: "MCQ answer details are invalid." });
    return null;
  }

  if (
    body.eventType === "mistake" &&
    (
      typeof data.category !== "string" || !data.category.trim() || data.category.length > 80 ||
      typeof data.detail !== "string" || data.detail.length > 1000
    )
  ) {
    res.status(400).json({ error: "Mistake details are invalid." });
    return null;
  }

  if (
    (body.eventType === "score_updated" || body.eventType === "completed") &&
    !validScoreData(data, body.eventType === "score_updated")
  ) {
    res.status(400).json({ error: "Simulation score details are invalid." });
    return null;
  }

  return { eventType: body.eventType, stepId: stepId || null, data };
}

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

  router.post("/simulations/:simulationKey/attempts", asyncHandler(async (req, res) => {
    const { simulationKey } = req.params;
    if (!SIMULATION_KEY_PATTERN.test(simulationKey)) {
      return res.status(400).json({ error: "Simulation ID is invalid." });
    }

    const attempt = await prisma.simulationAttempt.create({
      data: { studentId: req.auth.id, simulationKey },
      select: { id: true, simulationKey: true, status: true, startedAt: true }
    });

    return res.status(201).json({ attempt });
  }));

  router.post("/simulations/attempts/:attemptId/events", asyncHandler(async (req, res) => {
    const event = readEvent(req, res);
    if (!event) {
      return;
    }

    const attempt = await prisma.simulationAttempt.findFirst({
      where: { id: req.params.attemptId, studentId: req.auth.id },
      select: { id: true, status: true }
    });
    if (!attempt) {
      return res.status(404).json({ error: "Simulation attempt was not found." });
    }
    if (attempt.status === "completed") {
      return res.status(409).json({ error: "This simulation attempt is already complete." });
    }

    const update = {};
    if (event.eventType === "completed") {
      if (event.data.score !== undefined && event.data.score !== null) {
        update.score = event.data.score;
      }
      if (event.data.maxScore !== undefined && event.data.maxScore !== null) {
        update.maxScore = event.data.maxScore;
      }
    }
    if (event.eventType === "completed") {
      update.status = "completed";
      update.completedAt = new Date();
    }

    const createEvent = prisma.simulationEvent.create({
      data: {
        attemptId: attempt.id,
        eventType: event.eventType,
        stepId: event.stepId,
        data: event.data
      },
      select: { id: true, eventType: true, stepId: true, createdAt: true }
    });
    let savedEvent;
    if (Object.keys(update).length) {
      [savedEvent] = await prisma.$transaction([
        createEvent,
        prisma.simulationAttempt.update({
          where: { id: attempt.id },
          data: update
        })
      ]);
    } else {
      savedEvent = await createEvent;
    }

    return res.status(201).json({ event: savedEvent });
  }));

  return router;
}

module.exports = { createStudentRouter };
