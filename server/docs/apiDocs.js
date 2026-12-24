import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from './openapi.js';

/**
 * Interactive docs are on by default everywhere except production.
 * API_DOCS_ENABLED=true forces them on (e.g. a staging server running NODE_ENV=production);
 * API_DOCS_ENABLED=false forces them off.
 */
export const isApiDocsEnabled = (env = process.env) => {
  const flag = env.API_DOCS_ENABLED?.trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return env.NODE_ENV !== 'production';
};

export const createApiDocsRouter = () => {
  const router = express.Router();
  router.get('/openapi.json', (_req, res) => res.json(openApiSpec));
  router.use('/', swaggerUi.serve, swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'Smart Campus Parking API',
    // validatorUrl: null stops Swagger UI calling validator.swagger.io (also blocked by our CSP).
    swaggerOptions: { persistAuthorization: true, validatorUrl: null }
  }));
  return router;
};
