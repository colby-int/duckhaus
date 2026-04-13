import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../src/lib/catalog.js';

beforeEach(() => {
  process.env.API_TOKEN = 'test-token';
});

describe('catalog merge', () => {
  it('preserves prepared state when rediscovering an existing episode', async () => {
    const { mergeCatalogEntries } = await import('../src/lib/catalog.js');
    const existing: CatalogEntry[] = [
      {
        artworkUrl: 'https://images.example/original.jpg',
        broadcastDate: '2026-02-08',
        createdAt: '2026-04-12T00:00:00.000Z',
        description: 'Old description',
        durationSeconds: 3600,
        errorMessage: null,
        fileHash: 'abc123',
        loudnessLufs: -18.2,
        mixcloudUrl: 'https://www.mixcloud.com/duckradio/pranzo-08022026/',
        preparedRelativePath: 'prepared/2026-02-08-pranzo-aap-gnocchi.mp3',
        presenter: 'A$AP Gnocchi',
        rawRelativePath: 'raw/pranzo-08022026.mp3',
        sizeBytes: 123456,
        slug: '2026-02-08-pranzo-aap-gnocchi',
        sourceTitle: 'Pranzo | A$AP Gnocchi | 08.02.2026',
        status: 'prepared',
        title: 'Pranzo',
        updatedAt: '2026-04-12T00:00:00.000Z',
      },
    ];

    const merged = mergeCatalogEntries(
      existing,
      [
        {
          artworkUrl: 'https://images.example/new.jpg',
          broadcastDate: '2026-02-08',
          description: 'Fresh description',
          mixcloudUrl: 'https://www.mixcloud.com/duckradio/pranzo-08022026/',
          presenter: 'A$AP Gnocchi',
          sourceTitle: 'Pranzo | A$AP Gnocchi | 08.02.2026',
          title: 'Pranzo',
        },
      ],
      '2026-04-12T01:00:00.000Z',
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      artworkUrl: 'https://images.example/new.jpg',
      description: 'Fresh description',
      preparedRelativePath: 'prepared/2026-02-08-pranzo-aap-gnocchi.mp3',
      rawRelativePath: 'raw/pranzo-08022026.mp3',
      status: 'prepared',
    });
  });

  it('adds new discovered entries as pending download work', async () => {
    const { mergeCatalogEntries } = await import('../src/lib/catalog.js');
    const merged = mergeCatalogEntries(
      [],
      [
        {
          artworkUrl: null,
          broadcastDate: '2026-02-15',
          description: null,
          mixcloudUrl: 'https://www.mixcloud.com/duckradio/hardcore-nerds-15022026/',
          presenter: "TK FM & Bad'm D",
          sourceTitle: "Hardcore Nerds | TK FM & Bad'm D | 15.02.2026",
          title: 'Hardcore Nerds',
        },
      ],
      '2026-04-12T02:00:00.000Z',
    );

    expect(merged[0]).toMatchObject({
      slug: '2026-02-15-hardcore-nerds-tk-fm-and-bad-m-d',
      status: 'discovered',
    });
  });
});

describe('catalog work selection', () => {
  it('returns only unprepared entries for the worker pass', async () => {
    const { selectEntriesForPreparation } = await import('../src/lib/catalog.js');
    const entries: CatalogEntry[] = [
      {
        artworkUrl: null,
        broadcastDate: '2026-02-08',
        createdAt: '2026-04-12T00:00:00.000Z',
        description: null,
        durationSeconds: null,
        errorMessage: null,
        fileHash: null,
        loudnessLufs: null,
        mixcloudUrl: 'https://www.mixcloud.com/duckradio/pranzo-08022026/',
        preparedRelativePath: null,
        presenter: 'A$AP Gnocchi',
        rawRelativePath: null,
        sizeBytes: null,
        slug: '2026-02-08-pranzo-aap-gnocchi',
        sourceTitle: 'Pranzo | A$AP Gnocchi | 08.02.2026',
        status: 'discovered',
        title: 'Pranzo',
        updatedAt: '2026-04-12T00:00:00.000Z',
      },
      {
        artworkUrl: null,
        broadcastDate: '2026-02-15',
        createdAt: '2026-04-12T00:00:00.000Z',
        description: null,
        durationSeconds: 3600,
        errorMessage: null,
        fileHash: 'hash',
        loudnessLufs: -16,
        mixcloudUrl: 'https://www.mixcloud.com/duckradio/hardcore-nerds-15022026/',
        preparedRelativePath: 'prepared/2026-02-15-hardcore-nerds-tk-fm-bad-m-d.mp3',
        presenter: "TK FM & Bad'm D",
        rawRelativePath: 'raw/hardcore-nerds-15022026.mp3',
        sizeBytes: 123,
        slug: '2026-02-15-hardcore-nerds-tk-fm-bad-m-d',
        sourceTitle: "Hardcore Nerds | TK FM & Bad'm D | 15.02.2026",
        status: 'prepared',
        title: 'Hardcore Nerds',
        updatedAt: '2026-04-12T00:00:00.000Z',
      },
    ];

    expect(selectEntriesForPreparation(entries, 10).map((entry) => entry.slug)).toEqual([
      '2026-02-08-pranzo-aap-gnocchi',
    ]);
  });
});
