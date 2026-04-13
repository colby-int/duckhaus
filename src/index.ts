import { createReadStream } from 'node:fs';
import path from 'node:path';

import Fastify from 'fastify';

import { config } from './config.js';
import { loadCatalog } from './lib/catalog.js';

async function buildServer() {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
    },
  });

  app.addHook('preHandler', async (request, reply) => {
    if (request.url === '/api/health') {
      return;
    }

    const header = request.headers.authorization ?? '';
    if (header !== `Bearer ${config.API_TOKEN}`) {
      reply.code(401);
      return {
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Invalid API token' },
        meta: null,
      };
    }
  });

  app.get('/api/health', async () => ({
    data: { ok: true, checkedAt: new Date().toISOString() },
    error: null,
    meta: null,
  }));

  app.get('/api/catalog', async () => ({
    data: (await loadCatalog()).map((entry) => ({
      ...entry,
      downloadUrl: entry.preparedRelativePath
        ? `${config.PUBLIC_BASE_URL}/api/catalog/${entry.slug}/file`
        : null,
    })),
    error: null,
    meta: null,
  }));

  app.get('/api/catalog/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const entry = (await loadCatalog()).find((candidate) => candidate.slug === slug);
    if (!entry) {
      reply.code(404);
      return {
        data: null,
        error: { code: 'NOT_FOUND', message: 'Catalog entry not found' },
        meta: null,
      };
    }

    return {
      data: {
        ...entry,
        downloadUrl: entry.preparedRelativePath
          ? `${config.PUBLIC_BASE_URL}/api/catalog/${entry.slug}/file`
          : null,
      },
      error: null,
      meta: null,
    };
  });

  app.get('/api/catalog/:slug/file', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const entry = (await loadCatalog()).find((candidate) => candidate.slug === slug);
    if (!entry?.preparedRelativePath) {
      reply.code(404);
      return {
        data: null,
        error: { code: 'NOT_FOUND', message: 'Prepared audio not found' },
        meta: null,
      };
    }

    const absolutePath = path.join(config.ARCHIVE_ROOT, entry.preparedRelativePath);
    reply.header('Content-Type', 'audio/mpeg');
    reply.header(
      'Content-Disposition',
      `inline; filename="${path.basename(entry.preparedRelativePath)}"`,
    );
    return reply.send(createReadStream(absolutePath));
  });

  return app;
}

const app = await buildServer();
await app.listen({ host: '0.0.0.0', port: config.PORT });
