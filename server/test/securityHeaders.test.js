import { describe, expect, test } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { buildCspDirectives } from '../utils/securityHeaders.js';

describe('Content Security Policy', () => {
  test('sends a strict CSP that still allows blob: previews and data: QR codes', async () => {
    const res = await request(createApp()).get('/api/health');
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/img-src 'self' data: blob:/);
    expect(csp).not.toContain('unsafe-eval');
  });

  test('only upgrades insecure requests when the client is served over HTTPS', () => {
    expect(buildCspDirectives({ CLIENT_URL: 'http://localhost:5173' }).upgradeInsecureRequests).toBeNull();
    expect(buildCspDirectives({ CLIENT_URL: 'https://parking.example.edu' }).upgradeInsecureRequests).toEqual([]);
  });

  test('accepts extra connect/img origins from the environment', () => {
    const directives = buildCspDirectives({ CSP_CONNECT_SRC: 'https://api.example.edu, wss://api.example.edu', CSP_IMG_SRC: 'https://cdn.example.edu' });
    expect(directives.connectSrc).toEqual(["'self'", 'https://api.example.edu', 'wss://api.example.edu']);
    expect(directives.imgSrc).toContain('https://cdn.example.edu');
  });
});
