# Smart Campus Parking Management System

[![CI](https://github.com/kpavith-dev/web-development-project/actions/workflows/ci.yml/badge.svg)](https://github.com/kpavith-dev/web-development-project/actions/workflows/ci.yml)

A React, Express, and MongoDB application for campus parking reservations, real-time availability, security verification, and administration.

## Quick start

Requires Node.js 20.19+ (22 LTS recommended) and a local MongoDB.

```sh
git clone https://github.com/kpavith-dev/web-development-project.git && cd web-development-project
cp server/.env.example server/.env          # then set MONGO_URI and JWT_SECRET
(cd server && npm ci && npm run seed && npm run dev)   # API on :5000 (seed prints the demo password)
(cd client && npm ci && npm run dev)                   # app on http://localhost:5173 (second terminal)
```

## Features

- JWT authentication with role-based server authorization for students, lecturers, staff, security officers, and administrators
- Vehicle registration, vehicle-type-aware slot availability, and verified/active vehicle checks
- Reservation creation, time-overlap prevention, operating-hours validation, QR passes, cancellation, and lifecycle handling
- Security check-in/check-out using a reservation reference or signed QR pass, with security logs
- Parking area and slot administration, maintenance states, deletion safeguards, notifications, Socket.IO updates, and live reports
- Admin user management with search, filters, pagination, role changes, activation controls, and user detail history

## Prerequisites

- Node.js 20.19 or newer (22 LTS recommended; required by mongoose 9 and Vite 8)
- MongoDB 6+ locally, MongoDB Atlas, or Docker Compose

## Setup

1. Create `server/.env` from `server/.env.example`.
2. Set `MONGO_URI` and a long, unique `JWT_SECRET` (32+ characters for production).
3. Install dependencies:

   ```powershell
   cd server; npm install
   cd ../client; npm install
   ```

4. Seed demo data (this clears the user, vehicle, reservation, area, and slot collections):

   ```powershell
   cd server
   npm run seed
   ```

   The seed script refuses to run when `NODE_ENV=production` or when `MONGO_URI` points at a non-local
   database (override with `ALLOW_REMOTE_SEED=true` only for disposable databases).

5. Run the backend and frontend in separate terminals:

   ```powershell
   cd server; npm run dev
   cd client; npm run dev
   ```

Open `http://localhost:5173`. The API health check is `http://localhost:5000/api/health`.

On Windows systems that block `npm.ps1`, use `npm.cmd` in place of `npm`.

## Local development accounts

For local offline development and testing only (never in production):

- `npm run seed` creates `admin@campus.com`, `security@campus.com`, and `student@campus.com`. There is no fixed default password: set `SEED_PASSWORD` (10+ characters with upper-case, lower-case, and a number), or leave it empty and the script generates a random password and prints it once.
- To safely provision accounts in non-development or production environments:
  1. Register a primary user through the web registration interface (`/register`).
  2. Provision or elevate roles (e.g. security officer, administrator, lecturer) strictly via the administrative dashboard (`/admin/users`) with strong, unique passwords.

## API documentation

Interactive API docs (Swagger UI) are served at **`/api/docs`**, e.g. `http://localhost:5000/api/docs` or, through the Vite proxy, `http://localhost:5173/api/docs`. The raw OpenAPI 3 spec is at `/api/docs/openapi.json`.

- Click **Authorize** and paste the `token` from `POST /auth/login` to try protected endpoints.
- The docs are enabled by default except when `NODE_ENV=production`. Set `API_DOCS_ENABLED=true` to force them on (e.g. on staging) or `false` to turn them off.
- The spec lives in [server/docs/openapi.js](server/docs/openapi.js). `server/test/apiDocs.test.js` fails if a route is added without documenting it, or if the spec stops being valid OpenAPI.

## Roles

- **Student, Lecturer, Staff:** profile, vehicles, reservations, QR pass
- **Security:** verification, check-in, check-out, today’s reservations
- **Admin:** all parking administration, reports, security view, and user management

## Reservation lifecycle and check-in timing

`pending → checked-in → checked-out`

Reservations may also become `cancelled` or `no-show` after the arrival grace period. The server validates date, time, area opening hours, active/maintenance state, slot and user overlap, and optional vehicle compatibility.

### Check-in demo workflow and arrival window

To maintain facility security and prevent parking squatting, check-in is strictly enforced by the server (`isWithinArrivalWindow`):
- The check-in date must match today's date in the campus time zone (`Asia/Colombo`).
- Check-in is permitted starting at the reserved `arrivalTime` and remains open until `arrivalTime + gracePeriodMinutes` (default 15 minutes), before `departureTime`.
- To demonstrate or manually test check-in without waiting:
  1. Create a reservation with **today's date** and set the **arrival time** to the current campus time (or within the last 10 minutes).
  2. Set departure time to a future hour within operating hours.
  3. Navigate to the Security check-in interface or scan the reservation QR code.
  4. The check-in will be confirmed and the slot updated in real time via Socket.IO.
  5. Attempting to check in before `arrivalTime` or after the 15-minute grace period will be rejected with `Check-in is only available during the reservation arrival window.`

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000` |
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret used for access tokens and signed QR passes |
| `JWT_EXPIRES_IN` | No | Session token lifetime; defaults to `1d`. Users can also revoke every session with **Sign out of all devices** on their profile, and a password reset revokes existing sessions. |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES` | No | Per-account lockout after repeated failed sign-ins (defaults `5` attempts, `15` minutes). Resetting the password unlocks the account. |
| `CSP_CONNECT_SRC`, `CSP_IMG_SRC` | No | Extra Content-Security-Policy origins, only needed when the API/Socket.IO or uploaded images live on another origin |
| `SEED_PASSWORD`, `ALLOW_REMOTE_SEED` | No | Demo seed password and remote-database override (see Setup) |
| `API_DOCS_ENABLED` | No | `true`/`false` to force Swagger UI at `/api/docs` on or off; by default it is on unless `NODE_ENV=production` |
| `CLIENT_URL` | No | Allowed frontend origin; defaults to `http://localhost:5173` |
| `NODE_ENV` | No | Runtime environment (`development`, `production`, `test`) |
| `TRUST_PROXY` | No | Set to `1`, `loopback`, or trusted proxy IP/subnet when deployed behind a reverse proxy (e.g. Nginx, Docker). Defaults to unset/`false` for direct connections to reject spoofed `X-Forwarded-For` headers. |
| `VITE_API_URL` | Frontend build | API URL. Use `/api` for the combined Docker deployment, or the public API URL for split hosting. |
| `VITE_SOCKET_URL` | Frontend build | Socket.IO URL. Leave empty for same-origin Docker hosting, or set the public API origin for split hosting. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | SMTP settings for password-reset email delivery |

## Deployment

The included Docker configuration uses one public application container plus a private MongoDB container. Express serves the compiled React single-page application, `/api`, `/uploads`, and Socket.IO from the same origin. This avoids a production dependency on the Vite development proxy.

```text
Browser ── HTTPS ──> Express + React static files ──> MongoDB (private Docker network)
   │                         │
   └──── Socket.IO ──────────┘
```

For full Docker and external-platform instructions, environment-variable examples, CORS/Socket.IO guidance, health checks, and troubleshooting, see [docs/deployment.md](docs/deployment.md).

## Validation

Lint both projects and run a frontend production build:

```powershell
cd server; npm run lint
cd ../client; npm run lint; npm run build
```

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs server lint + tests with coverage against a MongoDB replica set, client lint + build, and a production-dependency `npm audit` on every push to `main` and every pull request.

Database-backed tests require a reachable isolated MongoDB test database; application routes return a `503` when their database is unavailable while the health endpoint remains available.

## Testing

Backend tests use Vitest and Supertest with an isolated `MONGO_TEST_URI`; they never use the normal `MONGO_URI`. See [docs/testing.md](docs/testing.md) for setup, replica-set requirements, and commands.
