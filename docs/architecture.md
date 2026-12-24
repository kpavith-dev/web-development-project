# Architecture Documentation

## System and data model

The component diagram, the full data model (built from the Mongoose schemas), and the list of rules the database enforces versus rules only the application enforces are in the README: [Architecture](../README.md#architecture) and [Data model](../README.md#data-model).

## Use Case Diagram
```mermaid
flowchart TD
  A[Student] --> B[Reserve Slot]
  C[Security Officer] --> D[Verify QR]
  E[Administrator] --> F[Manage Areas and Slots]
```

## Booking sequence

From `createReservation` in [server/controllers/reservationController.js](../server/controllers/reservationController.js). Check-in and check-out in [securityController.js](../server/controllers/securityController.js) follow the same pattern: change the reservation and slot in one transaction, then broadcast.

```mermaid
sequenceDiagram
  participant S as Student browser
  participant API as Express API
  participant DB as MongoDB replica set
  participant O as Other browsers
  S->>API: POST /api/reservations
  API->>API: check input, sign the QR pass
  API->>DB: start transaction
  API->>DB: increment lock counters on the slot and the user
  API->>DB: check slot, opening hours, vehicle, and overlaps
  alt rule broken
    API->>DB: end transaction (only the lock counters changed)
    API-->>S: 400, 404, or 409 with the reason
  else valid
    API->>DB: insert reservation and notification, commit
    API->>DB: recompute the slot status
    API-->>O: Socket.IO slot:updated
    API-->>S: 201 with the QR pass
  end
```

Two requests that lock the same slot or user at the same moment get a write conflict. MongoDB retries the loser after the winner commits, and the retry then finds the overlap and answers `409`. A standalone MongoDB cannot start the transaction, so the API answers `503` and writes nothing.
