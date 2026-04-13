import { promises as fs } from 'node:fs';
import path from 'node:path';

import { config } from '../config.js';
import type { MixcloudEpisodeMetadata } from './mixcloud.js';

export type CatalogStatus = 'discovered' | 'downloaded' | 'prepared' | 'failed';

export interface CatalogEntry {
  artworkUrl: string | null;
  broadcastDate: string;
  createdAt: string;
  description: string | null;
  durationSeconds: number | null;
  errorMessage: string | null;
  fileHash: string | null;
  loudnessLufs: number | null;
  mixcloudUrl: string;
  preparedRelativePath: string | null;
  presenter: string;
  rawRelativePath: string | null;
  sizeBytes: number | null;
  slug: string;
  sourceTitle: string;
  status: CatalogStatus;
  title: string;
  updatedAt: string;
}

interface CatalogDocument {
  entries: CatalogEntry[];
  generatedAt: string;
}

export async function loadCatalog(catalogPath = config.CATALOG_PATH): Promise<CatalogEntry[]> {
  try {
    const raw = await fs.readFile(catalogPath, 'utf8');
    const document = JSON.parse(raw) as CatalogDocument;
    return document.entries ?? [];
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

export async function saveCatalog(
  entries: CatalogEntry[],
  catalogPath = config.CATALOG_PATH,
): Promise<void> {
  await fs.mkdir(path.dirname(catalogPath), { recursive: true });
  const nextDocument: CatalogDocument = {
    entries,
    generatedAt: new Date().toISOString(),
  };
  await fs.writeFile(`${catalogPath}.tmp`, JSON.stringify(nextDocument, null, 2));
  await fs.rename(`${catalogPath}.tmp`, catalogPath);
}

export function mergeCatalogEntries(
  existingEntries: CatalogEntry[],
  discoveredEntries: MixcloudEpisodeMetadata[],
  now = new Date().toISOString(),
): CatalogEntry[] {
  const merged = new Map(existingEntries.map((entry) => [entry.mixcloudUrl, entry]));

  for (const discovered of discoveredEntries) {
    const slug = buildEpisodeSlug(discovered.broadcastDate, discovered.title, discovered.presenter);
    const existing = merged.get(discovered.mixcloudUrl);
    const base: CatalogEntry = existing ?? {
      artworkUrl: discovered.artworkUrl,
      broadcastDate: discovered.broadcastDate,
      createdAt: now,
      description: discovered.description,
      durationSeconds: null,
      errorMessage: null,
      fileHash: null,
      loudnessLufs: null,
      mixcloudUrl: discovered.mixcloudUrl,
      preparedRelativePath: null,
      presenter: discovered.presenter,
      rawRelativePath: null,
      sizeBytes: null,
      slug,
      sourceTitle: discovered.sourceTitle,
      status: 'discovered',
      title: discovered.title,
      updatedAt: now,
    };

    merged.set(discovered.mixcloudUrl, {
      ...base,
      artworkUrl: discovered.artworkUrl,
      broadcastDate: discovered.broadcastDate,
      description: discovered.description,
      presenter: discovered.presenter,
      slug: existing?.slug ?? slug,
      sourceTitle: discovered.sourceTitle,
      title: discovered.title,
      updatedAt: now,
    });
  }

  return [...merged.values()].sort((left, right) => {
    return (
      right.broadcastDate.localeCompare(left.broadcastDate) ||
      left.title.localeCompare(right.title) ||
      left.presenter.localeCompare(right.presenter)
    );
  });
}

export function selectEntriesForPreparation(
  entries: CatalogEntry[],
  limit: number,
): CatalogEntry[] {
  const candidates = entries.filter(
    (entry) => entry.status !== 'prepared' && !entry.preparedRelativePath,
  );

  // Prioritise discovered entries over previously failed ones so that
  // repeated failures don't block the rest of the queue.
  candidates.sort((a, b) => {
    if (a.status === 'failed' && b.status !== 'failed') return 1;
    if (a.status !== 'failed' && b.status === 'failed') return -1;
    return 0;
  });

  return candidates.slice(0, limit);
}

export function buildEpisodeSlug(
  broadcastDate: string,
  title: string,
  presenter: string,
): string {
  return [broadcastDate, slugifySegment(title), slugifySegment(presenter)]
    .filter(Boolean)
    .join('-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function slugifySegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
