// S3-compatible driver (AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2, ...).
// Objects must be publicly readable at S3_PUBLIC_URL (bucket policy or CDN), just as local
// uploads are publicly served at /uploads. Keys are long random names, never user input.

const isHttpUrl = (value) => /^https?:\/\/[^/]/i.test(value);
const trimTrailingSlashes = (value) => value.replace(/\/+$/, '');

// "uploads", "/uploads/" -> "uploads/"; empty -> "".
const normalizePrefix = (value = '') => {
  const trimmed = value.trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `${trimmed}/` : '';
};

const defaultPublicUrl = ({ bucket, region, endpoint, forcePathStyle }) => {
  if (!endpoint) return `https://${bucket}.s3.${region}.amazonaws.com`;
  if (forcePathStyle) return `${trimTrailingSlashes(endpoint)}/${bucket}`;
  const url = new URL(endpoint);
  url.hostname = `${bucket}.${url.hostname}`;
  return trimTrailingSlashes(url.toString());
};

const encodeKey = (key) => key.split('/').map(encodeURIComponent).join('/');

/**
 * Reads and validates the S3_* variables. Throws one error listing every problem.
 */
export const readS3Config = (env = process.env) => {
  const value = (name) => env[name]?.trim() || undefined;
  const config = {
    bucket: value('S3_BUCKET'),
    region: value('S3_REGION') || 'us-east-1',
    endpoint: value('S3_ENDPOINT'),
    forcePathStyle: value('S3_FORCE_PATH_STYLE')?.toLowerCase() === 'true',
    accessKeyId: value('S3_ACCESS_KEY_ID'),
    secretAccessKey: value('S3_SECRET_ACCESS_KEY'),
    keyPrefix: normalizePrefix(env.S3_KEY_PREFIX),
    publicUrl: value('S3_PUBLIC_URL') && trimTrailingSlashes(value('S3_PUBLIC_URL'))
  };

  const problems = [];
  if (!config.bucket) problems.push('S3_BUCKET is required');
  if (Boolean(config.accessKeyId) !== Boolean(config.secretAccessKey)) {
    problems.push('set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither to use the default AWS credential chain');
  }
  if (config.endpoint && !isHttpUrl(config.endpoint)) problems.push('S3_ENDPOINT must be an http(s) URL');
  if (config.publicUrl && !isHttpUrl(config.publicUrl)) problems.push('S3_PUBLIC_URL must be an http(s) URL');
  if (problems.length) throw new Error(`Invalid S3 storage configuration: ${problems.join('; ')}`);

  return { ...config, publicUrl: config.publicUrl || defaultPublicUrl(config) };
};

export const createS3Storage = (config) => {
  // The SDK is only loaded when this driver is actually used.
  const loadSdk = () => import('@aws-sdk/client-s3');
  let clientPromise;
  const getClient = () => {
    clientPromise ??= loadSdk().then(({ S3Client }) => new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
      credentials: config.accessKeyId ? { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } : undefined
    }));
    return clientPromise;
  };

  const objectKey = (key) => `${config.keyPrefix}${key}`;
  const urlPrefix = `${config.publicUrl}/`;

  return {
    driver: 's3',
    publicOrigin: new URL(config.publicUrl).origin,

    async save({ key, body, contentType }) {
      const [client, { PutObjectCommand }] = await Promise.all([getClient(), loadSdk()]);
      await client.send(new PutObjectCommand({
        Bucket: config.bucket,
        Key: objectKey(key),
        Body: body,
        ContentType: contentType,
        // Keys are never reused, so browsers and CDNs can cache forever.
        CacheControl: 'public, max-age=31536000, immutable'
      }));
      return { key, url: `${urlPrefix}${encodeKey(objectKey(key))}` };
    },

    async remove(key) {
      const [client, { DeleteObjectCommand }] = await Promise.all([getClient(), loadSdk()]);
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
    },

    keyFromUrl(url) {
      if (typeof url !== 'string' || !url.startsWith(urlPrefix)) return null;
      const fullKey = decodeURIComponent(url.slice(urlPrefix.length));
      return fullKey.startsWith(config.keyPrefix) ? fullKey.slice(config.keyPrefix.length) : null;
    }
  };
};
