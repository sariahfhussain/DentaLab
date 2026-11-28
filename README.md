# Denta Lab

Denta Lab is a small Express and PostgreSQL prototype. Express serves the existing `index.html`; Prisma manages accounts; bcrypt hashes passwords; signed JWTs are stored in HTTP-only cookies. No dashboard UI is included.

## Folder structure

```text
.
├── .env.example                Environment variable template
├── package.json                App scripts and dependencies
├── index.html                 Existing homepage and login modals
├── server.js                  Server startup and Prisma connection
├── src/
│   ├── app.js                 Express app and API route mounting
│   ├── config.js              Required environment configuration
│   ├── middleware/
│   │   ├── async-handler.js
│   │   └── auth.js            JWT cookie and role checks
│   ├── routes/
│   │   ├── auth.js            Student, teacher, admin login and logout
│   │   ├── student.js         Student-only profile route
│   │   ├── teacher.js         Teacher-only student management
│   │   └── admin.js           Admin-only teacher provisioning
│   └── services/credentials.js
├── prisma/
│   ├── migrations/             Initial PostgreSQL migration
│   ├── schema.prisma          PostgreSQL models and relationships
│   └── seed.js                Creates the first platform admin
└── test/auth.test.js          Auth and role-access API tests
```

## Local setup

Requirements: Node.js 20+, npm, and a running PostgreSQL server.

1. Install packages and prepare environment variables:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

2. Create a PostgreSQL database named `denta_lab` (or choose another name and update `DATABASE_URL` in `.env`). For example, from `psql`:

   ```sql
   CREATE DATABASE denta_lab;
   ```

3. Edit `.env`:
   - Set `DATABASE_URL` to your PostgreSQL username, password, host, port, and database.
   - Replace `JWT_SECRET` with a random value of at least 32 characters. Generate one with:

     ```powershell
     node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
     ```

   - Set a private `ADMIN_EMAIL` and strong `ADMIN_PASSWORD` for the first platform admin. The seed password must be no more than 72 UTF-8 bytes.

4. Create the tables, generate the initial admin, and start the app:

   ```powershell
   npx prisma migrate dev
   npm run db:seed
   npm run dev
   ```

5. Open `http://localhost:3000`. To inspect the database, run `npm run db:studio`.

The admin seed is idempotent: if that admin email already exists it makes no changes. Do not commit `.env`. In production, set `NODE_ENV=production` and serve the app over HTTPS; the auth cookie is marked `Secure` in production.

## Authentication API

All login requests accept JSON `{ "identifier": "...", "password": "...", "rememberMe": false }`. Successful logins set the `denta_lab_session` HTTP-only cookie; credentials and JWTs are not returned.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /api/auth/student/login` | Public | Student ID and password login |
| `POST /api/auth/teacher/login` | Public | Teacher ID or email and password login |
| `POST /api/auth/admin/login` | Public | Platform admin email and password login |
| `POST /api/auth/logout` | Public | Clears the session cookie |
| `GET /api/student/me` | Student | Returns the signed-in student's profile |
| `GET /api/teacher/students` | Teacher | Lists only that teacher's students |
| `POST /api/teacher/students` | Teacher | Creates a student from `{ "name": "..." }`; returns the generated Student ID and temporary password once |
| `POST /api/admin/teachers` | Admin | Creates a teacher from `{ "name": "...", "email": "..." }`; returns generated teacher credentials once |

There is no public student registration endpoint. Share generated temporary passwords securely. Authentication success is shown in the existing modal; dashboards and password-reset flows are not implemented.

## Tests

Run `npm test`. The API tests use an in-memory Prisma-shaped test double, so they do not require a running PostgreSQL server. The first database run still requires the migration and admin seed commands above.
