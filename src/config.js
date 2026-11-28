function readConfig(env) {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set.");
  }

  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set and contain at least 32 characters.");
  }

  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid port number.");
  }

  return {
    jwtSecret: env.JWT_SECRET,
    nodeEnv: env.NODE_ENV || "development",
    port
  };
}

module.exports = { readConfig };
