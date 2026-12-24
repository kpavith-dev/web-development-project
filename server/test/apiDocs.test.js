import { afterEach, describe, expect, test } from 'vitest';
import request from 'supertest';
import SwaggerParser from '@apidevtools/swagger-parser';
import { apiRoutes, createApp } from '../app.js';
import { openApiSpec } from '../docs/openapi.js';
import { isApiDocsEnabled } from '../docs/apiDocs.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

// Every (method, path) Express actually serves under /api, in OpenAPI path syntax.
const expressOperations = () => {
  const operations = new Set(['get /health']);
  for (const [mountPath, router] of apiRoutes) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const routePath = layer.route.path === '/' ? '' : layer.route.path;
      const openApiPath = `${mountPath}${routePath}`.replace(/^\/api/, '').replace(/:(\w+)/g, '{$1}');
      for (const method of Object.keys(layer.route.methods)) operations.add(`${method} ${openApiPath}`);
    }
  }
  return operations;
};

const documentedOperations = () => new Set(Object.entries(openApiSpec.paths)
  .flatMap(([path, item]) => METHODS.filter((method) => item[method]).map((method) => `${method} ${path}`)));

describe('OpenAPI documentation', () => {
  const originalEnv = { NODE_ENV: process.env.NODE_ENV, API_DOCS_ENABLED: process.env.API_DOCS_ENABLED };
  afterEach(() => {
    process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.API_DOCS_ENABLED === undefined) delete process.env.API_DOCS_ENABLED;
    else process.env.API_DOCS_ENABLED = originalEnv.API_DOCS_ENABLED;
  });

  test('is a valid OpenAPI 3 document', async () => {
    await expect(SwaggerParser.validate(structuredClone(openApiSpec))).resolves.toBeTruthy();
  });

  test('documents exactly the routes the server exposes', () => {
    const served = expressOperations();
    const documented = documentedOperations();
    expect([...served].filter((op) => !documented.has(op)), 'routes missing from docs/openapi.js').toEqual([]);
    expect([...documented].filter((op) => !served.has(op)), 'documented routes that do not exist').toEqual([]);
  });

  test('every protected operation declares bearer auth and every operation has a 2xx response', () => {
    for (const [path, item] of Object.entries(openApiSpec.paths)) {
      for (const method of METHODS.filter((m) => item[m])) {
        const operation = item[method];
        expect(Object.keys(operation.responses).some((code) => code.startsWith('2')), `${method} ${path}`).toBe(true);
        if (operation.security?.length) expect(operation.responses['401'], `${method} ${path}`).toBeDefined();
      }
    }
  });

  test('serves Swagger UI and the raw spec outside production', async () => {
    process.env.NODE_ENV = 'test';
    const app = createApp();
    const page = await request(app).get('/api/docs/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('swagger-ui');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    const spec = await request(app).get('/api/docs/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.body.info.title).toBe('Smart Campus Parking API');
    expect((await request(app).get('/api')).body.docs).toBe('/api/docs');
  });

  test('is not mounted in production unless API_DOCS_ENABLED=true', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.API_DOCS_ENABLED;
    const res = await request(createApp()).get('/api/docs/openapi.json');
    expect([404, 503]).toContain(res.status); // 503 when no database is connected in this test
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.text).not.toContain('swagger');

    process.env.API_DOCS_ENABLED = 'true';
    expect((await request(createApp()).get('/api/docs/openapi.json')).status).toBe(200);
  });

  test('API_DOCS_ENABLED overrides the NODE_ENV default', () => {
    expect(isApiDocsEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isApiDocsEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(isApiDocsEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(isApiDocsEnabled({ NODE_ENV: 'production', API_DOCS_ENABLED: 'true' })).toBe(true);
    expect(isApiDocsEnabled({ NODE_ENV: 'development', API_DOCS_ENABLED: 'false' })).toBe(false);
  });
});
