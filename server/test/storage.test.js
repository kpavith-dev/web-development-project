import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { createLocalStorage } from '../services/storage/localStorage.js';
import { createS3Storage, readS3Config } from '../services/storage/s3Storage.js';
import { buildObjectKey, createStorage, resolveStorageDriver } from '../services/storage/index.js';
import { buildCspDirectives } from '../utils/securityHeaders.js';

const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 7)]);

describe('Storage driver selection', () => {
  test('defaults to the local driver and accepts s3, case-insensitively', () => {
    expect(resolveStorageDriver({})).toBe('local');
    expect(resolveStorageDriver({ STORAGE_DRIVER: '' })).toBe('local');
    expect(resolveStorageDriver({ STORAGE_DRIVER: ' S3 ' })).toBe('s3');
    expect(() => resolveStorageDriver({ STORAGE_DRIVER: 'gcs' })).toThrow(/STORAGE_DRIVER must be one of: local, s3/);
  });

  test('creates the matching driver and rejects an incomplete S3 configuration', () => {
    expect(createStorage({}).driver).toBe('local');
    expect(createStorage({ STORAGE_DRIVER: 's3', S3_BUCKET: 'photos' }).driver).toBe('s3');
    expect(() => createStorage({ STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET is required/);
  });

  test('object keys are server-generated and unique', () => {
    const a = buildObjectKey('vehicles', '.png');
    expect(a).toMatch(/^vehicles\/\d+-[0-9a-f]{16}\.png$/);
    expect(buildObjectKey('vehicles', '.png')).not.toBe(a);
  });
});

describe('S3 configuration', () => {
  test('derives the public URL for AWS, path-style, and virtual-hosted endpoints', () => {
    expect(readS3Config({ S3_BUCKET: 'photos', S3_REGION: 'eu-west-2' }).publicUrl).toBe('https://photos.s3.eu-west-2.amazonaws.com');
    expect(readS3Config({ S3_BUCKET: 'photos' }).region).toBe('us-east-1');
    expect(readS3Config({ S3_BUCKET: 'photos', S3_ENDPOINT: 'http://minio:9000/', S3_FORCE_PATH_STYLE: 'true' }).publicUrl).toBe('http://minio:9000/photos');
    expect(readS3Config({ S3_BUCKET: 'photos', S3_ENDPOINT: 'https://ams3.digitaloceanspaces.com' }).publicUrl).toBe('https://photos.ams3.digitaloceanspaces.com');
    expect(readS3Config({ S3_BUCKET: 'photos', S3_PUBLIC_URL: 'https://cdn.example.edu/media/' }).publicUrl).toBe('https://cdn.example.edu/media');
  });

  test('normalises the key prefix', () => {
    expect(readS3Config({ S3_BUCKET: 'b' }).keyPrefix).toBe('');
    expect(readS3Config({ S3_BUCKET: 'b', S3_KEY_PREFIX: 'uploads' }).keyPrefix).toBe('uploads/');
    expect(readS3Config({ S3_BUCKET: 'b', S3_KEY_PREFIX: '/campus/parking/' }).keyPrefix).toBe('campus/parking/');
  });

  test('reports every problem at once', () => {
    let message = '';
    try {
      readS3Config({ S3_ACCESS_KEY_ID: 'only-half', S3_ENDPOINT: 'minio:9000', S3_PUBLIC_URL: 'cdn.example.edu' });
    } catch (error) {
      ({ message } = error);
    }
    expect(message).toMatch(/S3_BUCKET is required/);
    expect(message).toMatch(/both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY/);
    expect(message).toMatch(/S3_ENDPOINT must be an http\(s\) URL/);
    expect(message).toMatch(/S3_PUBLIC_URL must be an http\(s\) URL/);
  });

  test('adds the bucket origin to the CSP img-src only for the s3 driver', () => {
    const s3 = buildCspDirectives({ STORAGE_DRIVER: 's3', S3_BUCKET: 'photos', S3_PUBLIC_URL: 'https://cdn.example.edu/media' });
    expect(s3.imgSrc).toContain('https://cdn.example.edu');
    expect(buildCspDirectives({}).imgSrc).toEqual(["'self'", 'data:', 'blob:']);
    // A broken S3 config must not crash header construction; startup validation reports it.
    expect(buildCspDirectives({ STORAGE_DRIVER: 's3' }).imgSrc).toEqual(["'self'", 'data:', 'blob:']);
  });
});

describe('Local storage driver', () => {
  let root;
  let storage;
  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'parking-storage-'));
    storage = createLocalStorage({ rootDir: root, publicPath: '/uploads' });
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  test('saves under the root, returns a /uploads URL, and removes idempotently', async () => {
    const { key, url } = await storage.save({ key: 'vehicles/a.png', body: PNG_BYTES, contentType: 'image/png' });
    expect(url).toBe('/uploads/vehicles/a.png');
    expect(fs.readFileSync(path.join(root, 'vehicles', 'a.png')).equals(PNG_BYTES)).toBe(true);
    expect(storage.keyFromUrl(url)).toBe(key);

    await storage.remove(key);
    expect(fs.existsSync(path.join(root, 'vehicles', 'a.png'))).toBe(false);
    await expect(storage.remove(key)).resolves.toBeUndefined();
  });

  test('never overwrites and never escapes the upload root', async () => {
    await storage.save({ key: 'vehicles/b.png', body: PNG_BYTES });
    await expect(storage.save({ key: 'vehicles/b.png', body: PNG_BYTES })).rejects.toThrow();
    await expect(storage.save({ key: '../escape.png', body: PNG_BYTES })).rejects.toThrow(/Invalid storage key/);
    await expect(storage.remove('../../etc/passwd')).rejects.toThrow(/Invalid storage key/);
    expect(storage.keyFromUrl('https://elsewhere.example/x.png')).toBeNull();
  });
});

// Runs the real AWS SDK against a local HTTP server that records what an S3 endpoint would receive.
describe('S3 storage driver (real SDK, fake endpoint)', () => {
  const requests = [];
  let server;
  let endpoint;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        requests.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
        if (req.method === 'PUT') res.writeHead(200, { ETag: '"0123456789abcdef"' });
        else if (req.method === 'DELETE') res.writeHead(204);
        else res.writeHead(405);
        res.end();
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    endpoint = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  test('uploads with the right bucket, key, type, and caching, and deletes by key', async () => {
    const config = readS3Config({
      S3_BUCKET: 'campus-photos',
      S3_ENDPOINT: endpoint,
      S3_FORCE_PATH_STYLE: 'true',
      S3_ACCESS_KEY_ID: 'TESTACCESSKEY',
      S3_SECRET_ACCESS_KEY: 'test-secret-key',
      S3_KEY_PREFIX: 'parking'
    });
    const storage = createS3Storage(config);
    expect(storage.publicOrigin).toBe(endpoint);

    const { key, url } = await storage.save({ key: 'vehicles/123-abc.png', body: PNG_BYTES, contentType: 'image/png' });
    expect(key).toBe('vehicles/123-abc.png');
    expect(url).toBe(`${endpoint}/campus-photos/parking/vehicles/123-abc.png`);

    const put = requests.find((r) => r.method === 'PUT');
    expect(put.url.split('?')[0]).toBe('/campus-photos/parking/vehicles/123-abc.png');
    expect(put.headers['content-type']).toBe('image/png');
    expect(put.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(put.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=TESTACCESSKEY\//);
    expect(put.body.equals(PNG_BYTES)).toBe(true);

    expect(storage.keyFromUrl(url)).toBe(key);
    expect(storage.keyFromUrl('/uploads/vehicles/123-abc.png')).toBeNull();

    await storage.remove(key);
    const del = requests.find((r) => r.method === 'DELETE');
    expect(del.url.split('?')[0]).toBe('/campus-photos/parking/vehicles/123-abc.png');
  });

  test('surfaces endpoint failures so callers can answer 503', async () => {
    const storage = createS3Storage(readS3Config({
      S3_BUCKET: 'campus-photos',
      S3_ENDPOINT: 'http://127.0.0.1:9', // nothing listens on the discard port
      S3_FORCE_PATH_STYLE: 'true',
      S3_ACCESS_KEY_ID: 'TESTACCESSKEY',
      S3_SECRET_ACCESS_KEY: 'test-secret-key'
    }));
    await expect(storage.save({ key: 'vehicles/x.png', body: PNG_BYTES, contentType: 'image/png' })).rejects.toThrow();
  });
});
