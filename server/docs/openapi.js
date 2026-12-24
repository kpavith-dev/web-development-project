// OpenAPI 3.0 description of the Smart Campus Parking REST API.
// Served by Swagger UI at /api/docs (see server/docs/apiDocs.js).
// test/apiDocs.test.js fails if a route is added to an Express router without being documented here.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const arrayOf = (schema) => ({ type: 'array', items: schema });

// Every response uses the { success, message, data, pagination? } envelope from utils/response.js.
const envelope = (data, { paginated = false } = {}) => ({
  type: 'object',
  required: ['success', 'message'],
  properties: {
    success: { type: 'boolean', example: true },
    message: { type: 'string' },
    ...(data ? { data } : {}),
    ...(paginated ? { pagination: ref('Pagination') } : {})
  }
});

const ok = (data, description = 'OK', options) => ({ description, content: json(envelope(data, options)) });
const errorResponse = (name) => ({ $ref: `#/components/responses/${name}` });

const idParam = (description = 'MongoDB ObjectId') => ({
  name: 'id', in: 'path', required: true, description, schema: { type: 'string', pattern: '^[a-f0-9]{24}$' }
});
const queryParam = (name, schema, description) => ({ name, in: 'query', required: false, schema, ...(description ? { description } : {}) });
const pageParams = [
  queryParam('page', { type: 'integer', minimum: 1, default: 1 }),
  queryParam('limit', { type: 'integer', minimum: 1, maximum: 100 })
];

const time = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', example: '09:30' };
const objectId = { type: 'string', pattern: '^[a-f0-9]{24}$', example: '665f1c2e8b3e4a0012345678' };

/**
 * Builds an operation. `auth` adds the bearer requirement and 401; `roles` documents
 * role restrictions and adds 403.
 */
const op = ({ tag, summary, description, auth = true, roles, params = [], body, responses }) => {
  const roleNote = roles ? `Requires role: ${roles.join(' or ')}.` : '';
  const operation = {
    tags: [tag],
    summary,
    ...(description || roleNote ? { description: [description, roleNote].filter(Boolean).join('\n\n') } : {}),
    ...(auth ? { security: [{ bearerAuth: [] }] } : { security: [] }),
    ...(params.length ? { parameters: params } : {}),
    ...(body ? { requestBody: { required: true, content: body.content || json(body) } } : {}),
    responses: { ...responses }
  };
  if (auth) operation.responses['401'] ||= errorResponse('Unauthorized');
  if (roles) operation.responses['403'] ||= errorResponse('Forbidden');
  operation.responses['500'] ||= errorResponse('ServerError');
  return operation;
};

const parkingAreaInputProps = {
  name: { type: 'string', minLength: 2, maxLength: 100 },
  description: { type: 'string', maxLength: 500 },
  totalSlots: { type: 'integer', minimum: 1 },
  openingTime: time,
  closingTime: time,
  isActive: { type: 'boolean' }
};

const reservationInputProps = {
  slot: objectId,
  vehicle: objectId,
  bookingDate: { type: 'string', format: 'date', example: '2026-12-24' },
  arrivalTime: time,
  departureTime: { ...time, example: '11:00', description: 'Must be after arrivalTime' }
};

const vehicleFormFields = {
  vehicleNumber: { type: 'string', example: 'CAA-1234' },
  vehicleType: { type: 'string', enum: ['car', 'motorcycle', 'bicycle', 'ev'], default: 'car' },
  vehicleBrand: { type: 'string', maxLength: 100 },
  model: { type: 'string', maxLength: 100 },
  color: { type: 'string', maxLength: 50 },
  registrationNumber: { type: 'string', maxLength: 50 },
  isPrimary: { type: 'boolean' },
  image: { type: 'string', format: 'binary', description: 'Optional JPEG, PNG, or WebP photo, max 5 MB. The file content is checked, not just its declared type. Stored through STORAGE_DRIVER (local disk or S3) only after the rest of the request is valid; a replaced photo is deleted.' }
};

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Campus Parking API',
    version: '1.0.0',
    description: [
      'REST API for campus parking reservations, live slot availability, QR check-in/check-out, and administration.',
      '',
      'Authenticate with **POST /auth/login**, then click **Authorize** and paste the returned `token`.',
      'Every response uses the envelope `{ success, message, data, pagination? }`; validation failures add `errors[]`.'
    ].join('\n')
  },
  servers: [{ url: '/api', description: 'This server' }],
  tags: [
    { name: 'Auth', description: 'Registration, email verification, sessions, and password reset' },
    { name: 'Users', description: 'Profile and admin user management' },
    { name: 'Areas', description: 'Parking areas' },
    { name: 'Slots', description: 'Parking slots and availability' },
    { name: 'Reservations', description: 'Bookings and QR passes' },
    { name: 'Security', description: 'Gate verification, check-in, and check-out' },
    { name: 'Vehicles', description: 'Vehicle registration and admin verification' },
    { name: 'Dashboard', description: 'Live counters' },
    { name: 'Reports', description: 'Admin reports' },
    { name: 'Feedback', description: 'Post-visit feedback' },
    { name: 'Notifications', description: 'In-app notifications' },
    { name: 'System', description: 'Health and discovery' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Session token from POST /auth/login' }
    },
    responses: {
      Unauthorized: { description: 'Missing, invalid, expired, or revoked token', content: json(ref('Error')) },
      Forbidden: { description: 'Authenticated but not allowed', content: json(ref('Error')) },
      NotFound: { description: 'Resource not found', content: json(ref('Error')) },
      ValidationFailed: { description: 'Request failed validation', content: json(ref('ValidationError')) },
      BadRequest: { description: 'Invalid request', content: json(ref('Error')) },
      Conflict: { description: 'Conflicts with existing data', content: json(ref('Error')) },
      TooManyRequests: { description: 'Rate limit exceeded', content: { 'text/plain': { schema: { type: 'string' } } } },
      ServerError: { description: 'Unexpected server error', content: json(ref('Error')) },
      ServiceUnavailable: { description: 'Database or required infrastructure unavailable', content: json(ref('Error')) }
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['success', 'message'],
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          code: { type: 'string', description: 'Machine-readable reason, when the client can act on it', example: 'EMAIL_NOT_VERIFIED' }
        }
      },
      ValidationError: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validation failed' },
          errors: arrayOf({ type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } })
        }
      },
      Pagination: {
        type: 'object',
        properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' } }
      },
      Role: { type: 'string', enum: ['student', 'lecturer', 'staff', 'security', 'admin'] },
      PublicUser: {
        type: 'object',
        properties: { id: objectId, name: { type: 'string' }, email: { type: 'string', format: 'email' }, role: ref('Role') }
      },
      Registration: {
        type: 'object',
        properties: {
          user: ref('PublicUser'),
          verificationRequired: { type: 'boolean', example: true, description: 'Always true: sign-in is blocked until the emailed link is opened' },
          verificationEmailSent: { type: 'boolean', description: 'False if SMTP is not configured or delivery failed; the user can request another link' }
        }
      },
      AuthSession: {
        type: 'object',
        properties: { token: { type: 'string', description: 'JWT; send as `Authorization: Bearer <token>`' }, user: ref('PublicUser') }
      },
      User: {
        type: 'object',
        properties: {
          _id: objectId,
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          role: ref('Role'),
          registrationNumber: { type: 'string' },
          faculty: { type: 'string' },
          department: { type: 'string' },
          phoneNumber: { type: 'string' },
          isActive: { type: 'boolean' },
          isVerified: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      },
      ParkingArea: {
        type: 'object',
        properties: {
          _id: objectId,
          name: { type: 'string' },
          description: { type: 'string' },
          totalSlots: { type: 'integer', minimum: 1 },
          openingTime: time,
          closingTime: time,
          availableSlots: { type: 'integer' },
          reservedSlots: { type: 'integer' },
          occupiedSlots: { type: 'integer' },
          maintenanceSlots: { type: 'integer' },
          isActive: { type: 'boolean' }
        }
      },
      ParkingAreaInput: {
        type: 'object',
        required: ['name', 'totalSlots', 'openingTime', 'closingTime'],
        properties: parkingAreaInputProps
      },
      SlotStatus: { type: 'string', enum: ['available', 'reserved', 'occupied', 'maintenance'] },
      VehicleType: { type: 'string', enum: ['car', 'motorcycle', 'bicycle', 'ev'] },
      ParkingSlot: {
        type: 'object',
        properties: {
          _id: objectId,
          slotNumber: { type: 'string', example: 'A-01' },
          parkingArea: { oneOf: [objectId, ref('ParkingArea')] },
          status: ref('SlotStatus'),
          vehicleTypeAllowed: ref('VehicleType'),
          isActive: { type: 'boolean' }
        }
      },
      ParkingSlotInput: {
        type: 'object',
        required: ['slotNumber', 'parkingArea', 'vehicleTypeAllowed'],
        properties: {
          slotNumber: { type: 'string' },
          parkingArea: objectId,
          vehicleTypeAllowed: ref('VehicleType'),
          status: ref('SlotStatus'),
          isActive: { type: 'boolean' }
        }
      },
      Vehicle: {
        type: 'object',
        properties: {
          _id: objectId,
          user: { oneOf: [objectId, ref('User')] },
          vehicleNumber: { type: 'string' },
          vehicleType: ref('VehicleType'),
          vehicleBrand: { type: 'string' },
          model: { type: 'string' },
          color: { type: 'string' },
          registrationNumber: { type: 'string' },
          imageUrl: { type: 'string', description: 'Public URL of the uploaded photo (local /uploads path or object-storage URL)' },
          isPrimary: { type: 'boolean' },
          isActive: { type: 'boolean' },
          verificationStatus: { type: 'string', enum: ['pending', 'verified', 'rejected'] },
          rejectionReason: { type: 'string' }
        }
      },
      ReservationStatus: { type: 'string', enum: ['pending', 'confirmed', 'cancelled', 'expired', 'no-show', 'checked-in', 'checked-out'] },
      Reservation: {
        type: 'object',
        properties: {
          _id: objectId,
          reservationId: { type: 'string', example: 'RES-1735000000000-AB12' },
          user: { oneOf: [objectId, ref('User')] },
          slot: { oneOf: [objectId, ref('ParkingSlot')] },
          vehicle: { oneOf: [objectId, ref('Vehicle')] },
          bookingDate: { type: 'string', format: 'date-time' },
          arrivalTime: time,
          departureTime: time,
          status: ref('ReservationStatus'),
          qrCode: { type: 'string', description: 'QR pass image as a data: URL' },
          checkedInAt: { type: 'string', format: 'date-time' },
          checkedOutAt: { type: 'string', format: 'date-time' },
          gracePeriodMinutes: { type: 'integer' },
          expiresAt: { type: 'string', format: 'date-time' }
        }
      },
      ReservationInput: {
        type: 'object',
        required: ['slot', 'vehicle', 'bookingDate', 'arrivalTime', 'departureTime'],
        properties: reservationInputProps
      },
      SecurityPassRequest: {
        type: 'object',
        description: 'Provide exactly one of `qrData` (signed QR pass) or `reservationId` (e.g. RES-...).',
        properties: { qrData: { type: 'string' }, reservationId: { type: 'string', pattern: '^RES-[a-zA-Z0-9-]{1,120}$' } }
      },
      Dashboard: {
        type: 'object',
        properties: Object.fromEntries([
          'totalUsers', 'totalAreas', 'totalSlots', 'activeSlots', 'availableSlots', 'occupiedSlots',
          'reservedSlots', 'maintenanceSlots', 'todaysReservations', 'monthlyReservations'
        ].map((key) => [key, { type: 'integer' }]).concat([['peakParkingHours', arrayOf(time)]]))
      },
      Report: {
        type: 'object',
        properties: {
          _id: objectId,
          type: { type: 'string', enum: ['daily', 'weekly', 'monthly'] },
          startDate: { type: 'string', format: 'date-time' },
          endDate: { type: 'string', format: 'date-time' },
          summary: { type: 'object', additionalProperties: true },
          data: { type: 'object', additionalProperties: true },
          generatedAt: { type: 'string', format: 'date-time' }
        }
      },
      Feedback: {
        type: 'object',
        properties: { _id: objectId, reservation: objectId, user: objectId, rating: { type: 'integer', minimum: 1, maximum: 5 }, comment: { type: 'string', maxLength: 500 } }
      },
      Notification: {
        type: 'object',
        properties: {
          _id: objectId,
          title: { type: 'string' },
          message: { type: 'string' },
          type: { type: 'string' },
          isRead: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' }
        }
      }
    }
  },
  paths: {
    '/health': {
      get: op({ tag: 'System', summary: 'Health check (works without a database)', auth: false, responses: {
        200: { description: 'Service status', content: json({ type: 'object', properties: { success: { type: 'boolean' }, service: { type: 'string' }, database: { type: 'string', enum: ['connected', 'unavailable'] }, transactions: { type: 'string', enum: ['supported', 'unavailable', 'unknown'], description: 'Whether MongoDB can run the transactions that bookings and check-in/check-out need (checked at startup). unavailable means it is not a replica set or has no writable primary.' } } }) }
      } })
    },

    // ---------------------------------------------------------------- Auth
    '/auth/register': {
      post: op({ tag: 'Auth', summary: 'Register a student, lecturer, or staff account', auth: false,
        description: 'Privileged roles (security, admin) can only be granted by an administrator. No session is returned: a verification link (valid 24 hours) is emailed and sign-in is blocked until it is opened. Rate limited.',
        body: {
          type: 'object', required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 6, description: 'Must include upper-case, lower-case, and a number' },
            role: { type: 'string', enum: ['student', 'lecturer', 'staff'], default: 'student' }
          }
        },
        responses: { 201: ok(ref('Registration'), 'Registered; verification email sent'), 400: errorResponse('ValidationFailed'), 403: errorResponse('Forbidden'), 409: errorResponse('Conflict'), 429: errorResponse('TooManyRequests') } })
    },
    '/auth/login': {
      post: op({ tag: 'Auth', summary: 'Sign in and receive a session token', auth: false,
        description: 'Tokens expire after JWT_EXPIRES_IN (default 1 day). Repeated failures lock the account temporarily (423). Rate limited.',
        body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } } },
        responses: {
          200: ok(ref('AuthSession'), 'Signed in'),
          400: errorResponse('ValidationFailed'),
          401: { description: 'Invalid credentials', content: json(ref('Error')) },
          403: { description: 'Account deactivated, or email not verified yet (`code: EMAIL_NOT_VERIFIED`, only after a correct password)', content: json(ref('Error')) },
          423: { description: 'Account temporarily locked after repeated failed sign-ins', content: json(ref('Error')) },
          429: errorResponse('TooManyRequests')
        } })
    },
    '/auth/verify-email/{token}': {
      get: op({ tag: 'Auth', summary: 'Verify an email address using the emailed link', auth: false,
        description: 'The client page /verify-email/:token calls this. Each link works once and expires after 24 hours.',
        params: [{ name: 'token', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-f0-9]{64}$' } }],
        responses: {
          200: ok({ type: 'object', properties: { email: { type: 'string', format: 'email' } } }, 'Email verified'),
          400: { description: 'Link is invalid, already used, or expired', content: json(ref('Error')) }
        } })
    },
    '/auth/resend-verification': {
      post: op({ tag: 'Auth', summary: 'Email a new verification link', auth: false,
        description: 'Replaces any earlier link. Always returns the same response so it cannot be used to discover accounts. At most one email per account per minute; rate limited to 5 requests per 15 minutes per IP.',
        body: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } },
        responses: {
          200: ok(null, 'Generic confirmation'),
          400: errorResponse('ValidationFailed'),
          429: { description: 'Rate limit exceeded', content: json(ref('Error')) }
        } })
    },
    '/auth/logout': {
      post: op({ tag: 'Auth', summary: 'Sign out on this device (client discards its token)', auth: false, responses: { 200: ok(null, 'Signed out') } })
    },
    '/auth/logout-all': {
      post: op({ tag: 'Auth', summary: 'Revoke every session token issued to the current user', responses: { 200: ok(null, 'All sessions revoked') } })
    },
    '/auth/forgot-password': {
      post: op({ tag: 'Auth', summary: 'Email a password-reset link', auth: false,
        description: 'Always returns the same response so it cannot be used to discover registered emails. Rate limited.',
        body: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } },
        responses: { 200: ok(null, 'Generic confirmation'), 429: errorResponse('TooManyRequests') } })
    },
    '/auth/reset-password': {
      post: op({ tag: 'Auth', summary: 'Set a new password using a reset token', auth: false,
        description: 'Also revokes existing sessions and clears any login lockout. Rate limited.',
        body: { type: 'object', required: ['token', 'password'], properties: { token: { type: 'string' }, password: { type: 'string', minLength: 6 } } },
        responses: { 200: ok(null, 'Password reset'), 400: errorResponse('BadRequest'), 429: errorResponse('TooManyRequests') } })
    },

    // ---------------------------------------------------------------- Users
    '/users/profile': {
      get: op({ tag: 'Users', summary: 'Get the current user\'s profile', responses: { 200: ok(ref('User')) } }),
      put: op({ tag: 'Users', summary: 'Update the current user\'s profile',
        description: 'Only name, phoneNumber, faculty, department, and registrationNumber can be changed here.',
        body: { type: 'object', properties: { name: { type: 'string' }, phoneNumber: { type: 'string' }, faculty: { type: 'string' }, department: { type: 'string' }, registrationNumber: { type: 'string' } } },
        responses: { 200: ok(ref('User'), 'Profile updated'), 400: errorResponse('ValidationFailed') } })
    },
    '/users': {
      get: op({ tag: 'Users', summary: 'List users', roles: ['admin'],
        params: [...pageParams, queryParam('role', ref('Role')), queryParam('active', { type: 'string', enum: ['true', 'false'] }), queryParam('search', { type: 'string' }, 'Matches name, email, or registration number')],
        responses: { 200: ok(arrayOf(ref('User')), 'Users', { paginated: true }), 400: errorResponse('ValidationFailed') } })
    },
    '/users/{id}': {
      get: op({ tag: 'Users', summary: 'Get a user with their vehicles and recent reservations', roles: ['admin'], params: [idParam()],
        responses: { 200: ok({ type: 'object', properties: { user: ref('User'), vehicles: arrayOf(ref('Vehicle')), reservations: arrayOf(ref('Reservation')) } }), 404: errorResponse('NotFound') } }),
      patch: op({ tag: 'Users', summary: 'Change a user\'s role or activation', roles: ['admin'], params: [idParam()],
        description: 'Administrators cannot remove their own admin access or deactivate themselves.',
        body: { type: 'object', properties: { role: ref('Role'), isActive: { type: 'boolean' } } },
        responses: { 200: ok(ref('User'), 'User updated'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },

    // ---------------------------------------------------------------- Areas
    '/areas': {
      get: op({ tag: 'Areas', summary: 'List parking areas with live slot counts', auth: false, responses: { 200: ok(arrayOf(ref('ParkingArea'))) } }),
      post: op({ tag: 'Areas', summary: 'Create a parking area', roles: ['admin'], body: ref('ParkingAreaInput'),
        responses: { 201: ok(ref('ParkingArea'), 'Created'), 400: errorResponse('ValidationFailed') } })
    },
    '/areas/{id}': {
      put: op({ tag: 'Areas', summary: 'Update a parking area', roles: ['admin'], params: [idParam()],
        description: 'Capacity cannot be reduced below the number of existing slots.',
        body: { type: 'object', properties: parkingAreaInputProps },
        responses: { 200: ok(ref('ParkingArea'), 'Updated'), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound') } }),
      delete: op({ tag: 'Areas', summary: 'Delete an empty parking area', roles: ['admin'], params: [idParam()],
        responses: { 200: ok(null, 'Deleted'), 404: errorResponse('NotFound'), 409: { description: 'Area still has slots or active reservations', content: json(ref('Error')) } } })
    },

    // ---------------------------------------------------------------- Slots
    '/slots': {
      get: op({ tag: 'Slots', summary: 'List bookable slots, optionally filtered by availability', auth: false,
        description: 'When any of date/arrivalTime/departureTime is given, all three are required and slots with overlapping reservations are excluded.',
        params: [
          queryParam('date', { type: 'string', format: 'date' }, 'Campus date (YYYY-MM-DD)'),
          queryParam('arrivalTime', time),
          queryParam('departureTime', time),
          queryParam('vehicleType', ref('VehicleType'))
        ],
        responses: { 200: ok(arrayOf(ref('ParkingSlot'))), 400: errorResponse('BadRequest') } }),
      post: op({ tag: 'Slots', summary: 'Create a slot', roles: ['admin'], body: ref('ParkingSlotInput'),
        responses: { 201: ok(ref('ParkingSlot'), 'Created'), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound'), 409: { description: 'Area is at capacity', content: json(ref('Error')) } } })
    },
    '/slots/{id}': {
      get: op({ tag: 'Slots', summary: 'Get a slot', auth: false, params: [idParam()], responses: { 200: ok(ref('ParkingSlot')), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound') } }),
      put: op({ tag: 'Slots', summary: 'Update a slot', roles: ['admin'], params: [idParam()], body: ref('ParkingSlotInput'),
        responses: { 200: ok(ref('ParkingSlot'), 'Updated'), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound'), 409: { description: 'Destination area is at capacity', content: json(ref('Error')) } } }),
      delete: op({ tag: 'Slots', summary: 'Delete a slot without active reservations', roles: ['admin'], params: [idParam()],
        responses: { 200: ok(null, 'Deleted'), 404: errorResponse('NotFound'), 409: { description: 'Slot has active reservations', content: json(ref('Error')) } } })
    },

    // ---------------------------------------------------------------- Reservations
    '/reservations': {
      get: op({ tag: 'Reservations', summary: 'List reservations (own for members; all for security/admin)',
        params: [...pageParams, queryParam('date', { type: 'string' }, 'YYYY-MM-DD or "today"')],
        responses: { 200: ok(arrayOf(ref('Reservation')), 'Reservations', { paginated: true }), 400: errorResponse('ValidationFailed') } }),
      post: op({ tag: 'Reservations', summary: 'Book a slot and receive a QR pass',
        description: 'Validates operating hours, slot/vehicle compatibility, verified vehicle, and overlaps. Rate limited.',
        body: ref('ReservationInput'),
        responses: { 201: ok(ref('Reservation'), 'Reserved'), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound'), 409: { description: 'Overlapping reservation', content: json(ref('Error')) }, 429: errorResponse('TooManyRequests') } })
    },
    '/reservations/{id}': {
      put: op({ tag: 'Reservations', summary: 'Change a pending or confirmed reservation', params: [idParam()],
        body: { type: 'object', properties: reservationInputProps },
        responses: { 200: ok(ref('Reservation'), 'Updated'), 400: errorResponse('BadRequest'), 403: errorResponse('Forbidden'), 404: errorResponse('NotFound'), 409: errorResponse('Conflict') } }),
      delete: op({ tag: 'Reservations', summary: 'Cancel a pending or confirmed reservation', params: [idParam()],
        description: 'Owners and administrators may cancel.',
        responses: { 200: ok(ref('Reservation'), 'Cancelled'), 400: errorResponse('BadRequest'), 403: errorResponse('Forbidden'), 404: errorResponse('NotFound') } })
    },
    '/reservations/{id}/check-in': {
      post: op({ tag: 'Reservations', summary: 'Check in a reservation by database id', roles: ['security', 'admin'], params: [idParam()],
        description: 'Only allowed on the booking date, from arrival time until the grace period ends.',
        responses: { 200: ok(ref('Reservation'), 'Checked in'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound'), 503: errorResponse('ServiceUnavailable') } })
    },
    '/reservations/{id}/check-out': {
      post: op({ tag: 'Reservations', summary: 'Check out a reservation by database id', roles: ['security', 'admin'], params: [idParam()],
        responses: { 200: ok(ref('Reservation'), 'Checked out'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound'), 503: errorResponse('ServiceUnavailable') } })
    },

    // ---------------------------------------------------------------- Security
    '/security/verify': {
      post: op({ tag: 'Security', summary: 'Verify a QR pass or reservation reference', roles: ['security', 'admin'], body: ref('SecurityPassRequest'),
        responses: { 200: ok(ref('Reservation'), 'Pass verified'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },
    '/security/check-in': {
      post: op({ tag: 'Security', summary: 'Approve entry', roles: ['security', 'admin'], body: ref('SecurityPassRequest'),
        description: 'Runs in a MongoDB transaction; requires a replica set.',
        responses: { 200: ok(ref('Reservation'), 'Check-in approved'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound'), 503: errorResponse('ServiceUnavailable') } })
    },
    '/security/check-out': {
      post: op({ tag: 'Security', summary: 'Approve exit', roles: ['security', 'admin'], body: ref('SecurityPassRequest'),
        description: 'Runs in a MongoDB transaction; requires a replica set.',
        responses: { 200: ok(ref('Reservation'), 'Check-out approved'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound'), 503: errorResponse('ServiceUnavailable') } })
    },

    // ---------------------------------------------------------------- Vehicles
    '/vehicles': {
      get: op({ tag: 'Vehicles', summary: 'List the current user\'s vehicles', responses: { 200: ok(arrayOf(ref('Vehicle'))) } }),
      post: op({ tag: 'Vehicles', summary: 'Register a vehicle (starts as pending verification)',
        body: { content: { 'multipart/form-data': { schema: { type: 'object', required: ['vehicleNumber', 'registrationNumber'], properties: vehicleFormFields } } } },
        responses: { 201: ok(ref('Vehicle'), 'Registered'), 400: errorResponse('BadRequest'), 409: errorResponse('Conflict'), 503: { description: 'The photo could not be stored (storage backend unavailable)', content: json(ref('Error')) } } })
    },
    '/vehicles/admin': {
      get: op({ tag: 'Vehicles', summary: 'List all vehicles for review', roles: ['admin'],
        params: [...pageParams, queryParam('status', { type: 'string', enum: ['pending', 'verified', 'rejected'] }), queryParam('type', ref('VehicleType')), queryParam('search', { type: 'string' })],
        responses: { 200: ok(arrayOf(ref('Vehicle')), 'Vehicles', { paginated: true }), 400: errorResponse('BadRequest') } })
    },
    '/vehicles/{id}': {
      put: op({ tag: 'Vehicles', summary: 'Update one of your vehicles (identity changes reset verification)', params: [idParam()],
        body: { content: { 'multipart/form-data': { schema: { type: 'object', properties: vehicleFormFields } } } },
        responses: { 200: ok(ref('Vehicle'), 'Updated'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound'), 409: errorResponse('Conflict'), 503: { description: 'The photo could not be stored (storage backend unavailable)', content: json(ref('Error')) } } }),
      delete: op({ tag: 'Vehicles', summary: 'Delete one of your vehicles (and its stored photo)', params: [idParam()],
        responses: { 200: ok(null, 'Deleted'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },
    '/vehicles/{id}/verify': {
      patch: op({ tag: 'Vehicles', summary: 'Approve a vehicle', roles: ['admin'], params: [idParam()],
        responses: { 200: ok(ref('Vehicle'), 'Verified'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },
    '/vehicles/{id}/reject': {
      patch: op({ tag: 'Vehicles', summary: 'Reject a vehicle with a reason', roles: ['admin'], params: [idParam()],
        body: { type: 'object', required: ['rejectionReason'], properties: { rejectionReason: { type: 'string', maxLength: 500 } } },
        responses: { 200: ok(ref('Vehicle'), 'Rejected'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },
    '/vehicles/{id}/active': {
      patch: op({ tag: 'Vehicles', summary: 'Activate or deactivate a vehicle', roles: ['admin'], params: [idParam()],
        body: { type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } } },
        responses: { 200: ok(ref('Vehicle'), 'Updated'), 400: errorResponse('BadRequest'), 404: errorResponse('NotFound') } })
    },

    // ---------------------------------------------------------------- Dashboard
    '/dashboard': {
      get: op({ tag: 'Dashboard', summary: 'Live parking counters', responses: { 200: ok(ref('Dashboard')) } })
    },

    // ---------------------------------------------------------------- Reports
    '/reports': {
      get: op({ tag: 'Reports', summary: 'List generated reports', roles: ['admin'], params: pageParams,
        responses: { 200: ok(arrayOf(ref('Report')), 'Reports', { paginated: true }) } }),
      post: op({ tag: 'Reports', summary: 'Generate a report from live data', roles: ['admin'],
        body: { type: 'object', properties: { type: { type: 'string', enum: ['daily', 'weekly', 'monthly'], default: 'daily' }, startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' } } },
        responses: { 201: ok(ref('Report'), 'Generated'), 400: errorResponse('BadRequest'), 503: errorResponse('ServiceUnavailable') } })
    },
    '/reports/{id}': {
      get: op({ tag: 'Reports', summary: 'Get a report', roles: ['admin'], params: [idParam()], responses: { 200: ok(ref('Report')), 404: errorResponse('NotFound') } })
    },

    // ---------------------------------------------------------------- Feedback
    '/feedback': {
      post: op({ tag: 'Feedback', summary: 'Rate a completed (checked-out) reservation',
        body: { type: 'object', required: ['reservation', 'rating'], properties: { reservation: objectId, rating: { type: 'integer', minimum: 1, maximum: 5 }, comment: { type: 'string', maxLength: 500 } } },
        responses: { 201: ok(ref('Feedback'), 'Submitted'), 400: errorResponse('BadRequest'), 403: errorResponse('Forbidden'), 409: errorResponse('Conflict') } })
    },
    '/feedback/mine': {
      get: op({ tag: 'Feedback', summary: 'List your feedback', responses: { 200: ok(arrayOf(ref('Feedback'))) } })
    },
    '/feedback/summary': {
      get: op({ tag: 'Feedback', summary: 'Average rating and feedback count', responses: { 200: ok({ type: 'object', properties: { average: { type: 'number' }, count: { type: 'integer' } } }) } })
    },

    // ---------------------------------------------------------------- Notifications
    '/notifications': {
      get: op({ tag: 'Notifications', summary: 'List your notifications', responses: { 200: ok(arrayOf(ref('Notification'))) } })
    },
    '/notifications/read-all': {
      patch: op({ tag: 'Notifications', summary: 'Mark all notifications read', responses: { 200: ok(null, 'Updated') } })
    },
    '/notifications/{id}/read': {
      patch: op({ tag: 'Notifications', summary: 'Mark one notification read', params: [idParam()],
        responses: { 200: ok(ref('Notification'), 'Updated'), 400: errorResponse('ValidationFailed'), 404: errorResponse('NotFound') } })
    }
  }
};

export default openApiSpec;
