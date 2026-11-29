const path = require("node:path");
const express = require("express");
const cookieParser = require("cookie-parser");
const { createAuthRouter } = require("./routes/auth");
const { createStudentRouter } = require("./routes/student");
const { createTeacherRouter } = require("./routes/teacher");
const { createAdminRouter } = require("./routes/admin");

function createApp({ prisma, jwtSecret, cookieSecure = false }) {
  const app = express();
  const dependencies = { prisma, jwtSecret, cookieSecure };
  const projectRoot = path.join(__dirname, "..");

  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));
  app.use(express.urlencoded({ extended: false, limit: "10kb" }));
  app.use(cookieParser());
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const publicPages = new Map([
    ["/", "index.html"],
    ["/index.html", "index.html"],
    ["/denta_lab_rct_intro.html", "denta_lab_rct_intro.html"],
    ["/denta_lab_step1_video.html", "denta_lab_step1_video.html"],
    ["/cleaning-shaping-v2.html", "cleaning-shaping-v2.html"]
  ]);
  for (const [route, file] of publicPages) {
    app.get(route, (req, res) => {
      res.sendFile(path.join(projectRoot, file));
    });
  }
  app.use("/assets", express.static(path.join(projectRoot, "assets")));

  app.use("/api/auth", createAuthRouter(dependencies));
  app.use("/api/student", createStudentRouter(dependencies));
  app.use("/api/teacher", createTeacherRouter(dependencies));
  app.use("/api/admin", createAdminRouter(dependencies));

  app.use("/api", (req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must contain valid JSON or form data." });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large." });
    }

    console.error(error.message);
    return res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return app;
}

module.exports = { createApp };
