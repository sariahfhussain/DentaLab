const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");
const request = require("supertest");
const { createApp } = require("../src/app");

const JWT_SECRET = randomBytes(48).toString("base64url");
const password = "test-student-password";
const teacherPassword = "test-teacher-password";
const adminPassword = "test-admin-password";

function uniqueError(field) {
  const error = new Error("Unique constraint failed.");
  error.code = "P2002";
  error.meta = { target: [field] };
  return error;
}

async function createTestApp() {
  const studentHash = await bcrypt.hash(password, 4);
  const teacherHash = await bcrypt.hash(teacherPassword, 4);
  const adminHash = await bcrypt.hash(adminPassword, 4);
  const students = new Map();
  const teachers = new Map();
  const admins = new Map();

  const teacher = {
    id: "teacher-1",
    teacherId: "DL-TCH-0000000001",
    name: "Test Teacher",
    email: "teacher@example.com",
    passwordHash: teacherHash
  };
  const admin = {
    id: "admin-1",
    email: "admin@example.com",
    name: "Test Admin",
    passwordHash: adminHash
  };
  const student = {
    id: "student-1",
    studentId: "DL-STU-0000000001",
    name: "Test Student",
    passwordHash: studentHash,
    teacherId: teacher.id,
    createdAt: new Date("2026-01-01T00:00:00Z")
  };
  teachers.set(teacher.email, teacher);
  admins.set(admin.email, admin);
  students.set(student.studentId, student);
  students.set(student.id, student);

  const prisma = {
    student: {
      findUnique: async ({ where }) => students.get(where.studentId || where.id) || null,
      findMany: async ({ where }) => [...new Set(students.values())]
        .filter((record) => record.teacherId === where.teacherId),
      create: async ({ data, select }) => {
        if (students.has(data.studentId)) {
          throw uniqueError("studentId");
        }
        const record = { ...data, id: `student-${students.size}`, createdAt: new Date() };
        students.set(record.studentId, record);
        students.set(record.id, record);
        const selected = {};
        Object.keys(select).forEach((key) => { selected[key] = record[key]; });
        return selected;
      }
    },
    teacher: {
      findUnique: async ({ where }) => teachers.get(where.email) || null,
      findFirst: async ({ where }) => {
        const conditions = where.OR || [];
        return [...teachers.values()].find((record) =>
          conditions.some((condition) =>
            Object.entries(condition).every(([key, value]) => record[key] === value)
          )
        ) || null;
      },
      create: async ({ data, select }) => {
        if (teachers.has(data.email)) {
          throw uniqueError("email");
        }
        const record = { ...data, id: `teacher-${teachers.size}` };
        teachers.set(record.email, record);
        const selected = {};
        Object.keys(select).forEach((key) => { selected[key] = record[key]; });
        return selected;
      }
    },
    admin: {
      findUnique: async ({ where }) => admins.get(where.email) || null
    }
  };

  return {
    app: createApp({ prisma, jwtSecret: JWT_SECRET }),
    teacher,
    student
  };
}

function sessionCookie(response) {
  return response.headers["set-cookie"][0].split(";")[0];
}

test("students authenticate with an HTTP-only cookie and cannot access teacher routes", async () => {
  const { app, student } = await createTestApp();
  const login = await request(app)
    .post("/api/auth/student/login")
    .send({ identifier: student.studentId, password });

  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, "student");
  assert.equal(login.body.user.studentId, student.studentId);
  assert.match(login.headers["set-cookie"][0], /HttpOnly/i);

  const ownProfile = await request(app)
    .get("/api/student/me")
    .set("Cookie", sessionCookie(login));
  assert.equal(ownProfile.status, 200);

  const denied = await request(app)
    .get("/api/teacher/students")
    .set("Cookie", sessionCookie(login));
  assert.equal(denied.status, 403);
});

test("teachers cannot access student routes and can create usable student credentials", async () => {
  const { app, teacher } = await createTestApp();
  const login = await request(app)
    .post("/api/auth/teacher/login")
    .send({ identifier: teacher.email, password: teacherPassword });

  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, "teacher");

  const denied = await request(app)
    .get("/api/student/me")
    .set("Cookie", sessionCookie(login));
  assert.equal(denied.status, 403);

  const created = await request(app)
    .post("/api/teacher/students")
    .set("Cookie", sessionCookie(login))
    .send({ name: "New Student" });

  assert.equal(created.status, 201);
  assert.match(created.body.student.studentId, /^DL-STU-[A-F0-9]{10}$/);
  assert.ok(created.body.student.temporaryPassword);

  const studentLogin = await request(app)
    .post("/api/auth/student/login")
    .send({
      identifier: created.body.student.studentId,
      password: created.body.student.temporaryPassword
    });
  assert.equal(studentLogin.status, 200);
  assert.equal(studentLogin.body.user.role, "student");
});

test("only an authenticated admin can create teacher accounts", async () => {
  const { app } = await createTestApp();
  const unauthenticated = await request(app)
    .post("/api/admin/teachers")
    .send({ name: "New Teacher", email: "new@example.com" });
  assert.equal(unauthenticated.status, 401);

  const adminLogin = await request(app)
    .post("/api/auth/admin/login")
    .send({ identifier: "admin@example.com", password: adminPassword });
  assert.equal(adminLogin.status, 200);

  const created = await request(app)
    .post("/api/admin/teachers")
    .set("Cookie", sessionCookie(adminLogin))
    .send({ name: "New Teacher", email: "new@example.com" });

  assert.equal(created.status, 201);
  assert.match(created.body.teacher.teacherId, /^DL-TCH-[A-F0-9]{10}$/);
  assert.ok(created.body.teacher.temporaryPassword);
});

test("bad credentials are rejected and student self-registration is unavailable", async () => {
  const { app, student } = await createTestApp();
  const badLogin = await request(app)
    .post("/api/auth/student/login")
    .send({ identifier: student.studentId, password: "wrong-password" });
  assert.equal(badLogin.status, 401);

  const selfRegistration = await request(app).post("/api/auth/student/register").send({});
  assert.equal(selfRegistration.status, 404);
});

test("Express serves the existing login page from the same origin as the APIs", async () => {
  const { app } = await createTestApp();
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /text\/html/);
  assert.match(response.text, /\/api\/auth\/student\/login/);
  assert.match(response.text, /\/api\/auth\/teacher\/login/);
  assert.match(response.text, /\/api\/auth\/admin\/login/);
  assert.match(response.text, /data-login-role="admin"/);
});
