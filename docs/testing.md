# Testing Guide

## Test stack

Backend integration tests use Vitest and Supertest. They run against an explicitly configured MongoDB test database, never the development or production database.

## Configuration

Create `server/.env.test` from the safe template `server/.env.test.example`:

```sh
# Copy safe test template
cp server/.env.test.example server/.env.test
```

Configure these values in `server/.env.test` before running backend or E2E tests:

```sh
NODE_ENV=test
PORT=5000
JWT_SECRET=a-test-only-secret-with-at-least-thirty-two-characters
MONGO_TEST_URI=mongodb://campus_test_admin:campus_test_password@127.0.0.1:27018/smart-campus-parking-test?authSource=admin&directConnection=true
CLIENT_URL=http://localhost:5173
```

The test suite enforces a strict database guard (`server/test/testDbGuard.js`) that refuses to run unless:
1. `MONGO_TEST_URI` is explicitly configured.
2. The database name ends with `-test` or `-testing`.
3. `MONGO_TEST_URI` does not match or collide with `MONGO_URI`.
4. The live driver connection is verified to match the safe test database name.

### Starting the Isolated Test Database (Docker)

To isolate test data from development and production environments, use the dedicated test Compose configuration:

```sh
# Start the dedicated test MongoDB replica set
docker compose -f docker-compose.test.yml up -d
```

The test container (`campus-parking-test-db`) runs on `127.0.0.1:27018` (avoiding port 27017 used by development instances), uses dedicated named volumes (`mongodb_test_data` for database files and `mongodb_test_config` for cluster internal keyfile storage), and automatically initializes the single-node replica set (`rs0`) required for multi-document transaction tests.

### Verifying Test Database Health and Replica Set Status

```sh
# 1. Check container health status (wait until status is "(healthy)")
docker compose -f docker-compose.test.yml ps

# 2. Inspect container logs
docker compose -f docker-compose.test.yml logs mongodb-test

# 3. Verify authenticated access and that rs0 elected a PRIMARY
docker compose -f docker-compose.test.yml exec -T mongodb-test mongosh --port 27018 -u campus_test_admin -p campus_test_password --authenticationDatabase admin --quiet --eval "rs.status().members[0].stateStr"
```

### Running Tests in PowerShell

PowerShell does not automatically inherit environment variables from `.env` or support inline `VAR=value` POSIX syntax. Set the environment variable before invoking npm:

```powershell
$env:MONGO_TEST_URI = "mongodb://campus_test_admin:campus_test_password@127.0.0.1:27018/smart-campus-parking-test?authSource=admin&directConnection=true"
cd server
npm test
```

### Running Tests in Bash / POSIX Shells

```sh
MONGO_TEST_URI="mongodb://campus_test_admin:campus_test_password@127.0.0.1:27018/smart-campus-parking-test?authSource=admin&directConnection=true" npm test --prefix server
```

### Stopping and Cleaning Up the Test Database

```sh
# Stop the test container while preserving test data and volumes:
docker compose -f docker-compose.test.yml down

# Or stop without removing the container:
docker compose -f docker-compose.test.yml stop
```

> **WARNING:** Deleting volumes destroys test data.
> Running `docker compose -f docker-compose.test.yml down -v` permanently deletes the dedicated test volumes (`mongodb_test_data` and `mongodb_test_config`), wiping all test database collections, users, and the generated replica set keyfile. Use this only when a complete, clean reset of test state is required.


## Commands

```sh
# 1. Backend unit and integration tests
cd server
npm test
npm run test:run
npm run test:coverage

# 2. Frontend production build
cd ../client
npm run build

# 3. Isolated browser Playwright E2E suite
# Starts backend via e2eHarness strictly against 127.0.0.1:27018 smart-campus-parking-test
cd ../client
npm run test:e2e
```

Current integration coverage includes authentication/JWT rejection, direct role authorization, vehicle verification field injection and review, area/slot validation, and signed-QR input rejection. Colombo date-helper unit tests run without MongoDB. Feedback, notification, report, reservation lifecycle, security action, concurrency, and password-reset integration cases require `MONGO_TEST_URI`; transaction cases also require a replica set. Skipped tests are not passed tests.

The Playwright suite also includes `client/e2e/theme.spec.js`, which checks that the theme follows the system setting before the app renders, that the navbar toggle overrides it and survives a reload, and runs the axe `color-contrast` rule (via `@axe-core/playwright`) on the public, student, and admin pages in both light and dark themes. A new contrast failure there usually means a colour that does not change between themes was used on a themed surface; see "Light and dark theme" in the README.

## Parking workflow regression tests

- `server/test/parkingWorkflow.test.js` runs the whole parking workflow through the API on the test database with a controlled campus clock: `vi.useFakeTimers({ toFake: ['Date'] })` fixes `Date` at 10 March 2027 in Asia/Colombo while MongoDB, timers, and HTTP keep real time. Each test creates its own synthetic users, area, slots, and vehicles. It covers booking, QR pass, check-in and check-out by the security role, the arrival window and grace period, the departure cutoff, invalid times and dates, closed hours, maintenance and inactive slots, cancelled passes, repeated check-in, adjacent and overlapping bookings, two users racing for one slot within the same millisecond, one user racing for two slots, role and ownership rules, Socket.IO broadcasts only after committed writes, the `503` when MongoDB cannot run transactions, and agreement between dashboard, area, and report figures.
- `server/test/mongoTransactions.test.js` unit-tests the replica-set check behind `npm run db:check` and the startup diagnostic.
- Tests that depend on the time of day pin the clock (see `pinCampusClock` in `critical.runtime.test.js`), so the suite gives the same result at any hour.
- `client/e2e/parking-workflow.spec.js` runs the same workflow in three browsers (student, security, and an admin watching the Slots page for live updates). Because the server clock is real, it books an arrival one or two minutes ahead and waits for it, so it takes about two minutes, and it skips itself in the last hour before campus midnight.
- `client/e2e/responsive-navigation.spec.js` checks the top bar and booking form at 360 px and the mobile menu's keyboard behaviour at 360, 768, and 1440 px.

## External services

No SMTP credentials are required for the current suite. `server/test/emailVerification.test.js` mocks `nodemailer` and reads the link from the captured message; other delivery tests should do the same or mock `services/email.js`. Do not send mail to real accounts. Server tests use the local storage driver (`server/uploads`); `server/test/storage.test.js` runs the S3 driver with the real AWS SDK against a local fake endpoint, so no cloud credentials are needed. The Playwright verification flow (`client/e2e/email-verification.spec.js`) stores a known token hash in the E2E database instead of reading email. Never point `MONGO_TEST_URI` at Atlas production or a shared development database.
