const jwt = require("jsonwebtoken");

const COOKIE_NAME = "denta_lab_session";

function createToken(userId, role, jwtSecret, rememberMe) {
  return jwt.sign({ role }, jwtSecret, {
    subject: userId,
    expiresIn: rememberMe ? "30d" : "1d"
  });
}

function setAuthCookie(res, token, cookieSecure, rememberMe) {
  const options = {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: "lax",
    path: "/"
  };

  if (rememberMe) {
    options.maxAge = 30 * 24 * 60 * 60 * 1000;
  }

  res.cookie(COOKIE_NAME, token, options);
}

function clearAuthCookie(res, cookieSecure) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: "lax",
    path: "/"
  });
}

function requireAuthentication(jwtSecret) {
  return (req, res, next) => {
    const token = req.cookies[COOKIE_NAME];
    if (!token) {
      return res.status(401).json({ error: "Authentication is required." });
    }

    let payload;
    try {
      payload = jwt.verify(token, jwtSecret);
    } catch (error) {
      return res.status(401).json({ error: "Your session is invalid or has expired." });
    }

    if (
      typeof payload !== "object" ||
      typeof payload.sub !== "string" ||
      !["student", "teacher", "admin"].includes(payload.role)
    ) {
      return res.status(401).json({ error: "Your session is invalid or has expired." });
    }

    req.auth = { id: payload.sub, role: payload.role };
    return next();
  };
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.auth || req.auth.role !== role) {
      return res.status(403).json({ error: "You do not have permission to access this resource." });
    }

    return next();
  };
}

module.exports = {
  COOKIE_NAME,
  clearAuthCookie,
  createToken,
  requireAuthentication,
  requireRole,
  setAuthCookie
};
