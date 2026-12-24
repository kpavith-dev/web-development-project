import { describe, expect, test } from 'vitest';
import { assertEmptyOrResetConfirmed, assertSafeToSeed, resolveSeedPassword } from '../utils/seedGuard.js';

describe('seed safety guard', () => {
  test('refuses to seed in production', () => {
    expect(() => assertSafeToSeed({ NODE_ENV: 'production', MONGO_URI: 'mongodb://127.0.0.1:27017/x' })).toThrow(/production/);
  });

  test('allows local databases (including the Docker service name)', () => {
    for (const uri of ['mongodb://127.0.0.1:27017/x', 'mongodb://user:pw@localhost/x', 'mongodb://mongodb:27017/x?replicaSet=rs0']) {
      expect(() => assertSafeToSeed({ NODE_ENV: 'development', MONGO_URI: uri })).not.toThrow();
    }
  });

  test('refuses remote/Atlas databases unless explicitly allowed', () => {
    const atlas = 'mongodb+srv://u:p@cluster0.abcde.mongodb.net/parking';
    expect(() => assertSafeToSeed({ NODE_ENV: 'development', MONGO_URI: atlas })).toThrow(/non-local/);
    expect(() => assertSafeToSeed({ NODE_ENV: 'development', MONGO_URI: 'mongodb://db.example.edu:27017/x' })).toThrow(/non-local/);
    expect(() => assertSafeToSeed({ NODE_ENV: 'development', MONGO_URI: atlas, ALLOW_REMOTE_SEED: 'true' })).not.toThrow();
  });

  test('refuses to wipe a database that already has data unless --reset is given', () => {
    expect(() => assertEmptyOrResetConfirmed({ existing: { users: 0, 'parking areas': 0, reservations: 0 }, reset: false })).not.toThrow();
    expect(() => assertEmptyOrResetConfirmed({ existing: { users: 3, 'parking areas': 0, reservations: 0 }, reset: false })).toThrow(/already holds 3 users.*npm run seed -- --reset/);
    expect(() => assertEmptyOrResetConfirmed({ existing: { users: 3, 'parking areas': 2, reservations: 5 }, reset: true })).not.toThrow();
  });

  test('uses a strong SEED_PASSWORD or generates a random one', () => {
    expect(resolveSeedPassword({ SEED_PASSWORD: 'StrongPass123' })).toEqual({ password: 'StrongPass123', generated: false });
    expect(() => resolveSeedPassword({ SEED_PASSWORD: 'Admin123!' })).toThrow(/at least 10/);
    const a = resolveSeedPassword({});
    const b = resolveSeedPassword({});
    expect(a.generated).toBe(true);
    expect(a.password).not.toBe(b.password);
    expect(a.password).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,}$/);
  });
});
