import fs from 'fs/promises';
import path from 'path';

/**
 * Local-disk driver: files live under `rootDir` and Express serves that folder at `publicPath`.
 * Suitable for a single server with a persistent volume (the Docker Compose default).
 */
export const createLocalStorage = ({ rootDir, publicPath = '/uploads' }) => {
  const root = path.resolve(rootDir);
  const urlPrefix = `${publicPath.replace(/\/+$/, '')}/`;

  // Keys are server-generated, but refuse anything that would escape the upload root regardless.
  const pathFor = (key) => {
    const target = path.resolve(root, key);
    if (!target.startsWith(root + path.sep)) throw new Error(`Invalid storage key: ${key}`);
    return target;
  };

  return {
    driver: 'local',

    async save({ key, body }) {
      const target = pathFor(key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      // 'wx' never overwrites: keys are unique, so an existing file means something is wrong.
      await fs.writeFile(target, body, { flag: 'wx' });
      return { key, url: `${urlPrefix}${key}` };
    },

    async remove(key) {
      await fs.rm(pathFor(key), { force: true });
    },

    keyFromUrl(url) {
      return typeof url === 'string' && url.startsWith(urlPrefix) ? url.slice(urlPrefix.length) : null;
    }
  };
};
