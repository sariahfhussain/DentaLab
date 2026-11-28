require("dotenv").config();

const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");
const { BCRYPT_ROUNDS } = require("../src/routes/auth");

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of 12 or more characters (up to 72 UTF-8 bytes) before seeding.");
  }

  const prisma = new PrismaClient();
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingAdmin = await prisma.admin.findUnique({ where: { email: normalizedEmail } });
    if (existingAdmin) {
      console.log(`Platform admin ${normalizedEmail} already exists; no changes made.`);
      return;
    }

    await prisma.admin.create({
      data: {
        email: normalizedEmail,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS)
      }
    });

    console.log(`Created platform admin ${normalizedEmail}.`);
  } finally {
    await prisma.$disconnect();
  }
}

seedAdmin().catch((error) => {
  console.error("Unable to seed platform admin:", error.message);
  process.exitCode = 1;
});
