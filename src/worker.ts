import { promises as fs } from 'node:fs';
import path from 'node:path';

import { config } from './config.js';
import {
  loadCatalog,
  mergeCatalogEntries,
  saveCatalog,
  selectEntriesForPreparation,
} from './lib/catalog.js';
import { downloadMixcloudAudio, prepareAudio } from './lib/audio.js';
import { logger } from './lib/logger.js';
import { discoverMixcloudEpisodes } from './lib/mixcloud.js';

async function runOnce(): Promise<void> {
  const [existingEntries, discoveredEntries] = await Promise.all([
    loadCatalog(),
    discoverMixcloudEpisodes(config.MIXCLOUD_USER_URL),
  ]);

  const merged = mergeCatalogEntries(existingEntries, discoveredEntries);
  await saveCatalog(merged);

  for (const entry of selectEntriesForPreparation(merged, config.DOWNLOAD_LIMIT_PER_PASS)) {
    await prepareCatalogEntry(merged, entry.slug);
    await saveCatalog(merged);
  }

  logger.info(
    { discovered: discoveredEntries.length, catalogEntries: merged.length },
    'duckhaus: catalog sync complete',
  );
}

async function prepareCatalogEntry(
  entries: Awaited<ReturnType<typeof loadCatalog>>,
  slug: string,
): Promise<void> {
  const entry = entries.find((candidate) => candidate.slug === slug);
  if (!entry) {
    return;
  }

  const rawRelativePath = entry.rawRelativePath ?? path.posix.join('raw', `${entry.slug}.mp3`);
  const preparedRelativePath =
    entry.preparedRelativePath ?? path.posix.join('prepared', `${entry.slug}.mp3`);
  const rawPath = path.join(config.ARCHIVE_ROOT, rawRelativePath);
  const preparedPath = path.join(config.ARCHIVE_ROOT, preparedRelativePath);

  try {
    if (!(await fileExists(rawPath))) {
      logger.info({ slug: entry.slug }, 'duckhaus: downloading raw Mixcloud audio');
      await downloadMixcloudAudio(entry.mixcloudUrl, rawPath);
    }

    logger.info({ slug: entry.slug }, 'duckhaus: preparing stream-ready audio');
    const prepared = await prepareAudio(rawPath, preparedPath, {
      artist: entry.presenter,
      title: entry.sourceTitle,
    });

    entry.rawRelativePath = rawRelativePath;
    entry.preparedRelativePath = preparedRelativePath;
    entry.durationSeconds = prepared.durationSeconds;
    entry.fileHash = prepared.fileHash;
    entry.loudnessLufs = prepared.loudnessLufs;
    entry.sizeBytes = prepared.sizeBytes;
    entry.status = 'prepared';
    entry.errorMessage = null;
    entry.updatedAt = new Date().toISOString();
  } catch (error) {
    entry.status = 'failed';
    entry.errorMessage = error instanceof Error ? error.message : String(error);
    entry.updatedAt = new Date().toISOString();
    logger.error({ err: error, slug: entry.slug }, 'duckhaus: failed to prepare entry');
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  await fs.mkdir(config.ARCHIVE_ROOT, { recursive: true });
  await fs.mkdir(config.RAW_DIR, { recursive: true });
  await fs.mkdir(config.PREPARED_DIR, { recursive: true });

  await runOnce();
  setInterval(() => {
    void runOnce().catch((error) => {
      logger.error({ err: error }, 'duckhaus: worker pass failed');
    });
  }, config.MIXCLOUD_SYNC_INTERVAL_MS);
}

void main().catch((error) => {
  logger.error({ err: error }, 'duckhaus: worker failed during startup');
  process.exitCode = 1;
});
