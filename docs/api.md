# API Documentation

Interactive, always-up-to-date docs are served by the API at `/api/docs` (Swagger UI) with the raw OpenAPI spec at `/api/docs/openapi.json`; see the README's "API documentation" section. The list below is a quick overview.

## Authentication
- POST /api/auth/register
- POST /api/auth/login
- POST /api/auth/logout
- POST /api/auth/logout-all (authenticated; revokes every session token issued to the current user)
- POST /api/auth/forgot-password
- POST /api/auth/reset-password
- GET /api/auth/verify-email/:token
- POST /api/auth/resend-verification

Registration does not sign the user in: it emails a verification link (valid 24 hours). Login returns `401` for wrong credentials, `403` with `code: "EMAIL_NOT_VERIFIED"` for a correct password on an unverified account, and `423` while an account is temporarily locked after repeated failures. Session tokens expire after `JWT_EXPIRES_IN` (default `1d`).

## Users
- GET /api/users/profile
- PUT /api/users/profile

## Parking Areas
- GET /api/areas
- POST /api/areas
- PUT /api/areas/:id
- DELETE /api/areas/:id

## Parking Slots
- GET /api/slots
- GET /api/slots/:id
- POST /api/slots
- PUT /api/slots/:id
- DELETE /api/slots/:id

## Reservations
- POST /api/reservations
- GET /api/reservations
- PUT /api/reservations/:id
- DELETE /api/reservations/:id

## Security
- POST /api/security/check-in
- POST /api/security/check-out

## Dashboard
- GET /api/dashboard
