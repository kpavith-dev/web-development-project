# Smart Campus Parking Management System

[![CI](https://github.com/kpavith-dev/web-development-project/actions/workflows/ci.yml/badge.svg)](https://github.com/kpavith-dev/web-development-project/actions/workflows/ci.yml)

A React, Express, and MongoDB application for campus parking reservations, real-time availability, security verification, and administration.

## Quick start

Prerequisites:

- Node.js 20.19 or newer (CI uses Node 22; mongoose 9 and Vite 8 need 20.19+)
- Docker Desktop or Docker Engine with Docker Compose, for the local MongoDB replica set. Without Docker, use your own MongoDB 6+ replica set or MongoDB Atlas (see [Database](#database-mongodb-must-be-a-replica-set)).
- Free local ports 5000 (API), 5173 (app), and 27020 (MongoDB)

From a terminal (Git Bash, macOS, or Linux; PowerShell notes below):

```sh
git clone https://github.com/kpavith-dev/web-development-project.git
cd web-development-project
docker compose -f docker-compose.dev.yml up -d --wait   # MongoDB replica set on 127.0.0.1:27020
cp server/.env.example server/.env                       # then set JWT_SECRET, see below
cd server
npm ci
npm run db:check   # must print "OK: ... replica set "rs0" with a writable primary"
npm run seed       # demo accounts; prints a generated password once (or set SEED_PASSWORD)
npm run dev        # API on http://localhost:5000
```

In a second terminal, from the repository root:

```sh
cd client
npm ci
npm run dev        # app on http://localhost:5173
```

- `server/.env.example` already points `MONGO_URI` at the Docker database. Replace the `JWT_SECRET` placeholder with a random value, for example the output of `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
- PowerShell: the same commands work. If `npm` is blocked by the script execution policy, use `npm.cmd`. `cp` is an alias of `Copy-Item`.
- Stop with Ctrl+C in both terminals. `docker compose -f docker-compose.dev.yml stop` keeps the demo database; `docker compose -f docker-compose.dev.yml down -v` deletes it.

Open `http://localhost:5173` and sign in with a [demo account](#demo-accounts-and-safe-demo-data). The API health check is `http://localhost:5000/api/health`, and the API docs are at `http://localhost:5000/api/docs`.

## Features

- JWT authentication with email verification and role-based server authorization for students, lecturers, staff, security officers, and administrators
- Vehicle registration, vehicle-type-aware slot availability, and verified/active vehicle checks
- Reservation creation, time-overlap prevention, operating-hours validation, QR passes, cancellation, and lifecycle handling
- Security check-in/check-out using a reservation reference or signed QR pass, with security logs
- Parking area and slot administration, maintenance states, deletion safeguards, notifications, Socket.IO updates, and live reports
- Admin user management with search, filters, pagination, role changes, activation controls, and user detail history
- Light and dark themes that follow the system setting until the user picks one, checked for WCAG AA text contrast

Some of these were added after the UI shown in the demonstration video; see [Changes since the recorded UI](#changes-since-the-recorded-ui).

## Database: MongoDB must be a replica set

Creating or editing a reservation and approving check-in or check-out run inside MongoDB multi-document transactions. Inside each transaction the API locks the slot and the user, which is what stops two people from booking the same slot at the same time. A standalone `mongod` cannot run transactions. The API does not fall back to writes without a transaction: it answers `503` with `MongoDB transactions are unavailable: the database must run as a replica set` and writes nothing.

Pick one:

| Option | `MONGO_URI` in `server/.env` |
| --- | --- |
| **Docker (recommended for local use):** `docker compose -f docker-compose.dev.yml up -d --wait` starts a single-node replica set `rs0` that initialises itself and reports healthy only once it has a writable primary. It listens on 127.0.0.1 only, has no authentication, and keeps data in the `campus-parking-dev_mongodb_dev_data` volume. To use another port, set `MONGO_DEV_PORT` when running Compose and change the port in `MONGO_URI` to match. | `mongodb://127.0.0.1:27020/smart-campus-parking?replicaSet=rs0` |
| **An existing local MongoDB service:** set `replSetName: rs0` under `replication:` in `mongod.cfg` (or start `mongod --replSet rs0`), restart the service, then run `rs.initiate()` once in `mongosh`. | `mongodb://127.0.0.1:27017/smart-campus-parking?replicaSet=rs0` |
| **MongoDB Atlas:** every Atlas cluster is a replica set. | Your `mongodb+srv://...` URI |

Check the database before starting the API:

```sh
cd server
npm run db:check
```

It prints `OK` and exits 0 when transactions are available. Otherwise it explains what is wrong (standalone server, no primary yet, or unreachable), prints the fix, and exits 1. It only reads, never writes, and never prints credentials. The API runs the same check at startup and prints the same instructions, and `GET /api/health` reports `"transactions": "supported" | "unavailable" | "unknown"`.

Development, test, and production data stay separate:

- Development uses database `smart-campus-parking` on the `MONGO_URI` server.
- Automated tests use only `MONGO_TEST_URI`, a database whose name must end in `-test` (default port 27018). The guard in `server/test/testDbGuard.js` refuses anything else.
- The production Compose file (`docker-compose.yml`) runs its own private, authenticated replica set that is not published to the host.

## Demo accounts and safe demo data

`npm run seed` creates synthetic demo data in the `MONGO_URI` database:

- Accounts `admin@campus.com`, `security@campus.com`, and `student@campus.com`, already email-verified. All three use the same password: the value of `SEED_PASSWORD` (10+ characters with upper-case, lower-case, and a number), or, if `SEED_PASSWORD` is empty, a random password printed once by the seed script. No password is stored in the repository.
- Zone A with car slots A01–A06 and Zone B with EV slots B01–B04, both open 08:00–18:00 campus time (Asia/Colombo). All slots start available.
- The student's verified car `CAA-1234`.

The seed script deletes the application's collections before it writes, so it refuses to run:

- when `NODE_ENV=production`
- against a non-local database, unless `ALLOW_REMOTE_SEED=true` is set for a disposable one
- when the database already holds users, parking areas, or reservations. Run `npm run seed -- --reset` only for a disposable database.

Email verification stays on for every account that is not seeded. In local development without SMTP settings, the API prints each new account's verification link in its console, so you can register and verify a new account without a mail server.

For a real deployment, register through `/register`, verify the email, and assign roles from the admin Users page (`/users`), with strong, unique passwords.

## Examiner walkthrough

About ten minutes. Use three separate browser sessions, such as a normal window, a private window, and a second browser: each tab of one browser profile shares a single sign-in. Do it between 08:00 and 17:00 Colombo time, when Zone A is open; otherwise sign in as admin first and widen Zone A's hours on the Areas page.

1. **Student:** sign in as `student@campus.com` and open **Reservations**. Click **New reservation** and choose today, an arrival time one or two minutes from now, a departure an hour later, vehicle `CAA-1234`, and a Zone A slot. Click **Confirm reservation**. The reservation card shows the reference (`RES-...`), the times, and a QR pass.
2. **Admin:** sign in as `admin@campus.com` and open **Slots**. The booked slot still shows **Available**: a reservation that has not started yet does not count as occupied.
3. **Security:** sign in as `security@campus.com` and open **Security**. Paste the reservation reference (or the QR pass data) and click **Verify pass**. Before the arrival time, **Approve entry** is refused with "Check-in is only available during the reservation arrival window." From the arrival time until 15 minutes after it, it succeeds. The admin's Slots page changes to **Occupied** without a reload.
4. **Security:** click **Approve exit**. The slot returns to **Available** on the admin's screen, and after a refresh the student's reservation shows `checked-out`. Verifying the same pass again is refused with "Invalid or expired parking pass."
5. **Admin:** open **Dashboard** and **Reports**. Today's figures include the completed reservation.
6. Try the rules as the student: book a second slot for a time that overlaps an existing booking ("You already have an active reservation during that time"), book a time outside 08:00–18:00 ("Parking area is closed at the selected time"), or cancel a booking and verify its reference at the Security page ("Invalid or expired parking pass."). Two users racing for one slot are covered by the automated tests below.
7. Browse the API at `http://localhost:5000/api/docs`. Click **Authorize** and paste a `token` from `POST /api/auth/login`.

The demonstration video shows the dark theme. The app follows the operating system's light or dark setting until a theme is chosen with the sun/moon button in the top bar.

## Architecture

```mermaid
flowchart LR
  SPA["React 18 SPA<br/>Vite dev server :5173"]
  subgraph API["Express 4 API :5000"]
    direction TB
    MW["Helmet CSP, CORS, rate limits,<br/>JWT auth, role checks, validation"]
    CTRL["Controllers: auth, users, vehicles,<br/>areas, slots, reservations,<br/>security, dashboard, reports"]
    JOB["Lifecycle job every minute:<br/>no-shows, overdue check-outs,<br/>slot status"]
    IO["Socket.IO: room parking-live,<br/>event slot:updated"]
    MW --> CTRL
  end
  DB[("MongoDB replica set rs0<br/>via Mongoose 9")]
  EXT["SMTP mail and photo storage<br/>(server/uploads or S3)"]

  SPA -->|"HTTP /api"| MW
  CTRL -->|"transactions with<br/>slot and user locks"| DB
  JOB --> DB
  CTRL -->|"after commit"| IO
  JOB --> IO
  IO -->|"WebSocket"| SPA
  CTRL --> EXT
```

In production, Express also serves the built React app, so the browser uses one origin for the app, `/api`, `/uploads`, and Socket.IO (see [Deployment](#deployment)).

## Data model

Built from the Mongoose schemas in [server/models](server/models).

```mermaid
erDiagram
  USER ||--o{ VEHICLE : "owns (Vehicle.user)"
  USER |o--o{ VEHICLE : "verifies (Vehicle.verifiedBy)"
  USER ||--o{ RESERVATION : "books (Reservation.user)"
  VEHICLE ||--o{ RESERVATION : "is parked by (Reservation.vehicle)"
  PARKING_AREA ||--o{ PARKING_SLOT : "contains (ParkingSlot.parkingArea)"
  PARKING_SLOT ||--o{ RESERVATION : "is reserved by (Reservation.slot)"
  RESERVATION ||--o| FEEDBACK : "rated once (Feedback.reservation)"
  USER ||--o{ FEEDBACK : "writes (Feedback.user)"
  USER ||--o{ NOTIFICATION : "receives (Notification.user)"
  USER |o--o{ SECURITY_LOG : "officer (SecurityLog.officer)"
  VEHICLE |o--o{ SECURITY_LOG : "SecurityLog.vehicle"
  PARKING_SLOT |o--o{ SECURITY_LOG : "SecurityLog.slot"
  RESERVATION ||..o{ SECURITY_LOG : "reservationId string, not a ref"
  USER |o--o{ REPORT : "generatedBy"

  USER {
    string email UK "stored lower-case"
    string role "student, lecturer, staff, security, admin"
    boolean isVerified
    boolean isActive
  }
  VEHICLE {
    string vehicleNumber "unique per owner"
    string vehicleType "car, motorcycle, bicycle, ev"
    string verificationStatus "pending, verified, rejected"
    boolean isActive
  }
  PARKING_AREA {
    string name
    string openingTime "HH:MM"
    string closingTime "HH:MM"
    boolean isActive
  }
  PARKING_SLOT {
    string slotNumber UK
    string status "available, reserved, occupied, maintenance"
    string vehicleTypeAllowed
    boolean isActive
  }
  RESERVATION {
    string reservationId UK
    date bookingDate "campus date"
    string arrivalTime "HH:MM"
    string departureTime "HH:MM"
    string status "pending, confirmed, cancelled, expired, no-show, checked-in, checked-out"
    date expiresAt "arrival plus grace period"
  }
  FEEDBACK {
    ObjectId reservation UK
    number rating "1 to 5"
  }
  SECURITY_LOG {
    string reservationId
    string action "check-in, check-out, approved-entry, approved-exit"
  }
```

What the database enforces and what only the application enforces:

| Rule | Enforced by |
| --- | --- |
| Unique `User.email`, `ParkingSlot.slotNumber` (across all areas), `Reservation.reservationId`, and one `Feedback` per reservation | MongoDB unique indexes, created by Mongoose at startup |
| A user cannot register the same vehicle number twice | MongoDB compound unique index `{ user, vehicleNumber }`. Two different users can register the same number. |
| Required fields, enums, rating 1–5, `HH:MM` opening and closing times | Mongoose schema validation when the application saves a document. There is no MongoDB-side schema validator. |
| References between collections (`ObjectId` refs) | Not enforced by MongoDB: there are no foreign keys. The controllers check that referenced documents exist and refuse to delete an area or slot that still has active reservations (`409`). |
| No two active reservations overlap on a slot, and a user has at most one active reservation at any time | Application code only (`validateBooking` in [reservationController.js](server/controllers/reservationController.js)), run inside a transaction that first updates a lock counter on the slot and the user, so concurrent requests conflict instead of both succeeding. No database index enforces it. |
| Check-in only from arrival time to 15 minutes after it (and before departure); check-out only after check-in | [securityController.js](server/controllers/securityController.js), inside a transaction |
| Slot status (`reserved`, `occupied`, `available`) | Derived from reservations by [services/slotStatus.js](server/services/slotStatus.js) after each change and every minute. `maintenance` is set by an admin. |

## Requirements and evidence

Results are from a local run on 24 December 2026 (Windows 11, Node 24.12.0). Backend tests used a disposable single-node replica set; browser tests used the isolated E2E database. Coverage was not measured in this run.

| Requirement | Main source | Tests or check | Result |
| --- | --- | --- | --- |
| Fresh setup works: database, seed, sign-in for all roles, real booking | [docker-compose.dev.yml](docker-compose.dev.yml), [checkDatabase.js](server/scripts/checkDatabase.js), [seed.js](server/seed.js) | Manual clean start from a copy without `.env` or `node_modules`, following [Quick start](#quick-start) | Passed. Replica set healthy in 11 s; `db:check` OK; seed OK; a second seed refused (exit 1); `seed -- --reset` OK; all three roles signed in through the UI and every page for their role loaded without HTTP errors; booking through the UI returned 201 with a QR pass; check-in before arrival 400, at arrival 200 (slot occupied), repeat 400, check-out 200 (slot available) |
| Transactions required; clear diagnostic, no silent fallback | [mongoTransactions.js](server/utils/mongoTransactions.js), [server.js](server/server.js) | `mongoTransactions.test.js`; `parkingWorkflow.test.js` "answers 503 ..."; manual run against a standalone `mongod` | Passed. Against a standalone `mongod`: `db:check` exit 1 with instructions, startup diagnostic printed, health `"transactions": "unavailable"`, booking `503`, no reservation written |
| Book, QR pass, check-in, check-out, slot freed, status after refresh | [reservationController.js](server/controllers/reservationController.js), [securityController.js](server/controllers/securityController.js) | `parkingWorkflow.test.js`; [parking-workflow.spec.js](client/e2e/parking-workflow.spec.js) (student, security, and admin browsers) | Passed (API and browser) |
| Concurrent bookings of one slot: one succeeds, one conflicts, one stored | `lockSlot` in reservationController.js | `parkingWorkflow.test.js` same-millisecond race; `critical.runtime.test.js` | Passed: each round `[201, 409]` and one stored booking; the race tests also passed 10 repeated runs |
| One user cannot hold overlapping bookings on different slots; adjacent bookings allowed | `lockUser` and `validateBooking` in reservationController.js | `parkingWorkflow.test.js` | Passed |
| Arrival window, grace period, departure cutoff, invalid times, closed hours, maintenance and inactive slots, cancelled passes, repeated check-in | reservationController.js, securityController.js | `parkingWorkflow.test.js`, `critical.runtime.test.js` | Passed |
| Roles and ownership | [authMiddleware.js](server/middleware/authMiddleware.js), controllers | `parkingWorkflow.test.js`, `api.integration.test.js` | Passed |
| Other clients see availability changes after committed writes only | [socket.js](server/socket.js), controllers | `parkingWorkflow.test.js` "broadcasts ..."; parking-workflow.spec.js (admin's Slots page updates without reload) | Passed (API and browser) |
| Dashboard, area, and report figures agree; future bookings are not occupied now | [dashboardController.js](server/controllers/dashboardController.js), [reportController.js](server/controllers/reportController.js), [areaController.js](server/controllers/areaController.js) | `parkingWorkflow.test.js` "dashboard, areas, and reports agree ..." | Passed |
| Usable at 360, 768, and 1440 px; keyboard access; labels; colour contrast | [Navbar.jsx](client/src/components/layout/Navbar.jsx), [Sidebar.jsx](client/src/components/layout/Sidebar.jsx), [ReservationsPage.jsx](client/src/pages/ReservationsPage.jsx) | [responsive-navigation.spec.js](client/e2e/responsive-navigation.spec.js), [theme.spec.js](client/e2e/theme.spec.js) (axe) | Passed. A one-off audit at 360, 768, and 1440 px found no page-level horizontal scrolling and no axe violations on the audited pages after the fixes. The Users and Vehicles tables scroll inside their own frame on narrow screens |
| Rate limits that a demo does not trip, with readable errors | [rateLimitMiddleware.js](server/middleware/rateLimitMiddleware.js) | `rateLimit.test.js` | Passed. A walkthrough of every page for all three roles made 93 API requests, which the old fixed limit of 100 would not survive |

Overall, from the final run of all checks: server and client lint passed; backend tests 207 passed, 0 failed, 0 skipped (17 files); client production build passed; Playwright 45 passed, 0 failed, 0 skipped (2.8 min, one worker, Chromium). GitHub Actions has not run these changes yet.

## Changes since the recorded UI

The demonstration video shows the interface from the 1 November 2026 redesign. The following were added later, so they may not appear in the video.

Merged on 24 December 2026 (pull requests #1 and #2):

- Email verification before first sign-in (seeded demo accounts are already verified)
- Light theme and the sun/moon theme button in the top bar
- Swagger UI at `/api/docs`
- Optional S3-compatible storage for vehicle photos
- **Sign out of all devices** on the profile page, account lock after repeated failed sign-ins, 1-day sessions
- Lint, CI, and additional tests

Reliability changes on the `improvements/examiner-reliability` branch:

- Local MongoDB replica set (`docker-compose.dev.yml`), `npm run db:check`, a startup diagnostic, and `transactions` in `/api/health`
- Fixes for two double-booking races: two users booking one slot within the same millisecond, and one user booking two slots for the same time at once
- Dashboard monthly figures limited to the current campus month, matching the monthly report, and area slot counts limited to active slots
- Seed refuses databases that already hold data unless `--reset` is given; seeded slots start available
- Production Docker fixes: MongoDB image tag, replica-set keyfile, and the app health check
- At 360 px the top bar keeps every control on screen; the closed mobile menu can no longer take keyboard focus, and Escape closes it; the booking form shows an error for a departure before arrival and blocks double submission; missing labels added on several filters
- Rate-limit responses carry a readable message, and the general API limit is higher with `NODE_ENV=development`

## Setup details

The [Quick start](#quick-start) is the tested path. Notes for other setups:

- `MONGO_URI` must point at a replica set (see [Database](#database-mongodb-must-be-a-replica-set)). `JWT_SECRET` should be 32+ random characters.
- `npm ci` installs the exact versions in `package-lock.json`. `npm install` also works but may update the lock file.
- The API listens on `PORT` (default 5000). The Vite dev server proxies `/api` to `http://127.0.0.1:5000`, and the browser connects to Socket.IO at `http://localhost:5000` in development.

## Email verification

New accounts must confirm their email address before they can sign in.

- Registering emails a single-use link to `CLIENT_URL/verify-email/<token>` that is valid for 24 hours. Only a SHA-256 hash of the token is stored. Registration no longer signs the user in; the app shows a "Check your email" screen with a **Resend verification email** button.
- Signing in with the correct password before verifying returns `403` with `code: "EMAIL_NOT_VERIFIED"`, and the sign-in page offers to resend the link. A wrong password still gets the usual `401`, so the verification state is only revealed to the account owner.
- `POST /api/auth/resend-verification` issues a fresh link (earlier links stop working). It gives the same answer for every address, sends at most one email per account per minute, and is rate limited to 5 requests per IP per 15 minutes.
- Seeded demo accounts are already verified.
- **Configure SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, and `SMTP_USER`/`SMTP_PASS` if your server needs them) anywhere people register. Without it nobody can verify a new account, and the server logs a warning at startup in production. In local development (`NODE_ENV=development`) without SMTP, the server prints the verification link to its console instead.
- **Upgrading an existing database:** accounts created before this feature were never sent a link and would be locked out. After deploying, mark them as verified once:

  ```sh
  cd server
  npm run migrate:verify-existing-users -- --dry-run   # report how many accounts would change
  npm run migrate:verify-existing-users
  ```

  It only changes unverified accounts that have no pending verification link, so it is safe to re-run.

## File storage

Vehicle photos go through a small storage interface ([server/services/storage](server/services/storage/index.js)) with two drivers, chosen by `STORAGE_DRIVER`:

| Driver | Use it for | Where files go | URL saved on the vehicle |
| --- | --- | --- | --- |
| `local` (default) | Development and single-server deployments | `server/uploads/vehicles/` (the `app_uploads` volume in Docker Compose) | `/uploads/vehicles/<name>` |
| `s3` | Several app instances, short-lived containers, a CDN, or a frontend hosted on a different origin from the API (photo URLs are absolute) | Any S3-compatible bucket: AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2 | `<S3_PUBLIC_URL>/<S3_KEY_PREFIX>vehicles/<name>` |

Both drivers get the same checks first: the declared type must be JPEG, PNG, or WebP, the file must be 5 MB or smaller, and its actual bytes must match the declared type. Files get a random server-chosen name, and nothing is stored if the rest of the request is invalid. Replacing a photo deletes the old one, and deleting a vehicle deletes its photo. If the storage backend is unavailable, the API answers `503` and no vehicle is saved.

Settings for `STORAGE_DRIVER=s3`:

| Variable | Required | Purpose |
| --- | --- | --- |
| `S3_BUCKET` | Yes | Bucket name |
| `S3_REGION` | No | Bucket region; defaults to `us-east-1` (Cloudflare R2 uses `auto`) |
| `S3_ENDPOINT` | For non-AWS providers | Endpoint URL, e.g. `https://<account-id>.r2.cloudflarestorage.com` or `http://minio:9000` |
| `S3_FORCE_PATH_STYLE` | No | `true` for MinIO and other providers that need `<endpoint>/<bucket>/<key>` URLs |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | No | Static credentials. Leave both empty to use the AWS default credential chain (IAM role, `AWS_*` variables, and so on) |
| `S3_PUBLIC_URL` | No | Base URL browsers load photos from (a CDN or the public bucket URL). Defaults to the bucket URL derived from the settings above |
| `S3_KEY_PREFIX` | No | Folder inside the bucket, e.g. `parking/` |

- Photos must be publicly readable at `S3_PUBLIC_URL` (bucket policy or CDN), just as local uploads are public at `/uploads`. Names are long and random, and objects are uploaded with `Cache-Control: public, max-age=31536000, immutable`.
- The server checks these settings at startup and refuses to start if they are incomplete. The `S3_PUBLIC_URL` origin is added to the CSP `img-src` automatically.
- Moving an existing deployment to S3: photos already on disk keep their `/uploads/...` URLs and are still served from there. Keep the volume until those photos are replaced, or copy them into the bucket and update the stored URLs.
- Tests always use the local driver. The S3 driver is tested with the real AWS SDK against a local fake endpoint, so no cloud credentials are needed.

## Light and dark theme

The app has a light and a dark theme. Until the user chooses one, it follows the operating system setting and switches live when that changes. The sun/moon button in the top bar (and in the corner of the sign-in pages) switches theme, and the choice is saved in `localStorage` under `parking_theme`. Clearing that key goes back to following the system.

- [client/public/theme-init.js](client/public/theme-init.js) sets the theme before the first paint, so pages never flash the wrong colours. It is a file rather than an inline script because the production CSP only allows same-origin scripts. [ThemeContext](client/src/context/ThemeContext.jsx) keeps it in sync afterwards and also updates other open tabs.
- Tailwind uses `darkMode: 'class'` and colours are CSS variables, so most classes work in both themes without `dark:` variants. Design tokens (`canvas`, `card`, `panel`, `secondary`, `text-main`, `text-secondary`, `text-muted`, `contrast`) have light and dark values in [client/src/index.css](client/src/index.css). The colour palettes were designed for the dark theme and are remapped in light mode, so `text-emerald-300` renders as emerald-800 and `border-slate-800` as slate-200. See the comment at the top of [client/tailwind.config.js](client/tailwind.config.js).
- When adding UI, use `contrast` instead of `white` for borders and overlays on surfaces (`border-contrast/10`, `hover:bg-contrast/5`). Keep `text-white` for text on coloured fills, and put it on a brand gradient or a `bg-solid-*` colour, which do not change between themes.
- [client/e2e/theme.spec.js](client/e2e/theme.spec.js) runs axe's `color-contrast` check (WCAG AA) on the public, student, and admin pages in both themes, and checks the system default, the toggle, and that the choice survives a reload.

## API documentation

Interactive API docs (Swagger UI) are served at **`/api/docs`**, e.g. `http://localhost:5000/api/docs` or, through the Vite proxy, `http://localhost:5173/api/docs`. The raw OpenAPI 3 spec is at `/api/docs/openapi.json`. A summary of the routes is in [docs/api.md](docs/api.md).

- Click **Authorize** and paste the `token` from `POST /auth/login` to try protected endpoints.
- The docs are enabled by default except when `NODE_ENV=production`. Set `API_DOCS_ENABLED=true` to force them on (e.g. on staging) or `false` to turn them off.
- The spec lives in [server/docs/openapi.js](server/docs/openapi.js). `server/test/apiDocs.test.js` fails if a route is added without documenting it, or if the spec stops being valid OpenAPI.

## Roles

- **Student, Lecturer, Staff:** profile, vehicles, reservations, QR pass
- **Security:** verification, check-in, check-out, today’s reservations
- **Admin:** all parking administration, reports, security view, and user management

## Reservation lifecycle and check-in timing

`pending → checked-in → checked-out`

Reservations may also become `cancelled`, `no-show` (not checked in within the arrival grace period), or `expired` (checked in but not checked out by the departure time). The lifecycle job applies these every minute. The server validates date, time, area opening hours, active/maintenance state, slot and user overlap, and optional vehicle compatibility. All times are campus time (`Asia/Colombo`).

### Check-in demo workflow and arrival window

Check-in is enforced by the server (`isWithinArrivalWindow` in [securityController.js](server/controllers/securityController.js)):

- The reservation must be for today in the campus time zone (`Asia/Colombo`).
- Check-in opens at the reserved `arrivalTime` and stays open until `arrivalTime + gracePeriodMinutes` (default 15 minutes), and never after `departureTime`.
- Cancelled, no-show, expired, already checked-in, and checked-out reservations are refused.
- To demonstrate check-in without waiting, book today with an arrival time one or two minutes ahead, then follow the [Examiner walkthrough](#examiner-walkthrough). Attempts before `arrivalTime` or after the grace period are rejected with `Check-in is only available during the reservation arrival window.`

## Environment variables

Names only; see [server/.env.example](server/.env.example) and, for Docker deployments, [.env.example](.env.example). Never commit real values.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000` |
| `MONGO_URI` | Yes | MongoDB connection string. Must be a replica set (see [Database](#database-mongodb-must-be-a-replica-set)). |
| `MONGO_TEST_URI` | For tests | Disposable test database; its name must end in `-test`. Tests never use `MONGO_URI`. |
| `MONGO_DEV_PORT` | No | Host port for `docker-compose.dev.yml` (Compose variable, default `27020`) |
| `JWT_SECRET` | Yes | Secret used for access tokens and signed QR passes |
| `JWT_EXPIRES_IN` | No | Session token lifetime; defaults to `1d`. Users can also revoke every session with **Sign out of all devices** on their profile, and a password reset revokes existing sessions. |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES` | No | Per-account lockout after repeated failed sign-ins (defaults `5` attempts, `15` minutes). Resetting the password unlocks the account. |
| `API_RATE_LIMIT_MAX` | No | General API requests per IP per 15 minutes. Defaults to `1000` with `NODE_ENV=development` (every local browser window shares 127.0.0.1) and `100` otherwise. Sign-in failures and reservation creation have their own limits. |
| `CSP_CONNECT_SRC`, `CSP_IMG_SRC` | No | Extra Content-Security-Policy origins, only needed when the API/Socket.IO or uploaded images live on another origin |
| `SEED_PASSWORD`, `ALLOW_REMOTE_SEED` | No | Demo seed password and remote-database override (see [Demo accounts](#demo-accounts-and-safe-demo-data)) |
| `API_DOCS_ENABLED` | No | `true`/`false` to force Swagger UI at `/api/docs` on or off; by default it is on unless `NODE_ENV=production` |
| `CLIENT_URL` | Production | Allowed frontend origin and the base URL for links in emails; defaults to `http://localhost:5173` outside production |
| `NODE_ENV` | No | Runtime environment (`development`, `production`, `test`) |
| `TRUST_PROXY` | No | Set to `1`, `loopback`, or trusted proxy IP/subnet when deployed behind a reverse proxy (e.g. Nginx, Docker). Defaults to unset/`false` for direct connections to reject spoofed `X-Forwarded-For` headers. |
| `VITE_API_URL` | Frontend build | API URL. Use `/api` for the combined Docker deployment, or the public API URL for split hosting. |
| `VITE_SOCKET_URL` | Frontend build | Socket.IO URL. Leave empty for same-origin Docker hosting, or set the public API origin for split hosting. |
| `STORAGE_DRIVER`, `S3_*` | No | Where vehicle photos are stored: `local` (default) or `s3`. See [File storage](#file-storage). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Wherever users register | SMTP settings for email verification and password-reset emails. Without them new accounts cannot be verified (see [Email verification](#email-verification)). |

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

```sh
cd server && npm run lint
cd ../client && npm run lint && npm run build
```

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs server lint + tests with coverage against a MongoDB replica set, client lint + build, and a production-dependency `npm audit` on every push to `main` and every pull request. CI does not run the Playwright suite.

Database-backed tests require a reachable isolated MongoDB test database; application routes return a `503` when their database is unavailable while the health endpoint remains available.

## Testing

Backend tests use Vitest and Supertest with an isolated `MONGO_TEST_URI`; they never use the normal `MONGO_URI`. Browser tests use Playwright against a separate E2E database. See [docs/testing.md](docs/testing.md) for setup, replica-set requirements, and commands.
