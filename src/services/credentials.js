const { randomBytes } = require("node:crypto");

function generateStudentId() {
  return `DL-STU-${randomBytes(5).toString("hex").toUpperCase()}`;
}

function generateTeacherId() {
  return `DL-TCH-${randomBytes(5).toString("hex").toUpperCase()}`;
}

function generateTemporaryPassword() {
  return randomBytes(16).toString("base64url");
}

function isUniqueViolationOn(error, field) {
  if (!error || error.code !== "P2002") {
    return false;
  }

  const target = error.meta && error.meta.target;
  if (!target) {
    return true;
  }

  const fields = Array.isArray(target) ? target : [target];
  return fields.some((value) => String(value).includes(field));
}

module.exports = {
  generateStudentId,
  generateTeacherId,
  generateTemporaryPassword,
  isUniqueViolationOn
};
