require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { createApp } = require("./src/app");
const { readConfig } = require("./src/config");

const config = readConfig(process.env);
const prisma = new PrismaClient();
const app = createApp({
  prisma,
  jwtSecret: config.jwtSecret,
  cookieSecure: config.nodeEnv === "production"
});

async function startServer() {
  await prisma.$connect();

  const server = app.listen(config.port, () => {
    console.log(`Denta Lab is listening on port ${config.port}`);
  });

  async function shutdown() {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Unable to start Denta Lab:", error.message);
    process.exitCode = 1;
  });
}

module.exports = app;
module.exports.startServer = startServer;
