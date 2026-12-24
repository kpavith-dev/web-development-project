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

- JWT authentication with email verification and role-based server authorization for students, lecturers, staff, security officers, and administrators
- Vehicle registration, vehicle-type-aware slot availability, and verified/active vehicle checks
- Reservation creation, time-overlap prevention, operating-hours validation, QR passes, cancellation, and lifecycle handling
- Security check-in/check-out using a reservation reference or signed QR pass, with security logs
- Parking area and slot administration, maintenance states, deletion safeguards, notifications, Socket.IO updates, and live reports
- Admin user management with search, filters, pagination, role changes, activation controls, and user detail history
- Light and dark themes that follow the system setting until the user picks one, checked for WCAG AA text contrast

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
  1. Register a primary user through the web registration interface (`/register`) and open the emailed verification link (see [Email verification](#email-verification)).
  2. Provision or elevate roles (e.g. security officer, administrator, lecturer) strictly via the administrative dashboard (`/admin/users`) with strong, unique passwords.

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

```powershell
cd server; npm run lint
cd ../client; npm run lint; npm run build
```

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs server lint + tests with coverage against a MongoDB replica set, client lint + build, and a production-dependency `npm audit` on every push to `main` and every pull request.

Database-backed tests require a reachable isolated MongoDB test database; application routes return a `503` when their database is unavailable while the health endpoint remains available.

## Testing

Backend tests use Vitest and Supertest with an isolated `MONGO_TEST_URI`; they never use the normal `MONGO_URI`. See [docs/testing.md](docs/testing.md) for setup, replica-set requirements, and commands.
