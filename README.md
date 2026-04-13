# **duckhaus**

### self-hosted Mixcloud archiver and audio preparation service

designed to use in conjunction with (but not exclusively for) <a href="https://github.com/colby-int/duckfeed" > duckfeed</a>. 

## Overview

**duckhaus** keeps CPU-heavy and storage-heavy work off the production **duckfeed** host. It is responsible for:

1. **Discovering and downloading** Mixcloud episodes
2. **Pre-processing audio** into stream-ready MP3s
3. **Maintaining a long-lived archive** on a mounted data disk
4. **Serving a catalog API** to trusted internal consumers
5. **Shipping metrics** for monitoring

**duckhaus** was built as the upstream archive and preparation layer for **duckfeed**, but the worker and API are configurable enough to reuse in similar internal ingest pipelines. Production consumers should treat **duckhaus** as a hot cache source, not the only copy of the archive.

## Quick Start

1. Copy `.env.example` to `.env`.
2. Set `API_TOKEN`, `MIXCLOUD_USER_URL`, and `PUBLIC_BASE_URL` for your environment.
3. Optionally set `HOST_ARCHIVE_ROOT` if you do not want Docker Compose to bind-mount `./data`.
4. Run `docker compose up --build`.

`PUBLIC_BASE_URL` must be reachable by API consumers. `http://localhost:3010` only makes sense for local development.

## Architecture

**duckhaus** consists of two independent processes:

### API Server (`src/index.ts`)

A Fastify HTTP server that:
- Serves the catalog JSON API
- Streams prepared audio files
- Provides health check endpoint
- Requires Bearer token authentication

### Worker (`src/worker.ts`)

A long-lived background process that:
- Discovers new Mixcloud episodes
- Downloads raw audio
- Processes audio with loudness normalization
- Updates the on-disk catalog

Both run as separate containers in Docker Compose with identical environment and volume access.

## Data Flow

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Mixcloud API   │────>│  Worker          │────>│  Archive Disk   │
│  (external)    │     │  (download+prep) │     │  (raw +prepared)│
└─────────────────┘     └──────────────────┘     └─────────────────┘
                                                        │
                                                        v
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Client        │<────│  API Server     │<────│  Catalog JSON   │
│  (consumer)   │     │  (serves files) │     │  (metadata)    │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

1. Worker polls Mixcloud API to discover episodes
2. New episodes are added to catalog with status `discovered`
3. Worker downloads raw MP3 via yt-dlp to `raw/` directory
4. Worker runs FFmpeg loudness normalization, outputs to `prepared/`
5. API server exposes catalog and streams prepared files

## Title Convention

**duckhaus** parses Mixcloud episode titles expecting a specific pipe-delimited format:

```
<title> | <presenter> | <dd.mm.yyyy>
```

Examples:
- `Pranzo | A$AP Gnocchi | 08.02.2026`
- `Hardcore Nerds | TK FM & Bad'm D | 15.02.2026`
- `Evening Show | Duck Radio | 31.12.2025`

Episodes not matching this format are ignored during discovery.

## Catalog

The catalog is a JSON file stored at `CATALOG_PATH` (default: `/var/lib/duckhaus/catalog/catalog.json`).

### CatalogEntry Schema

```typescript
interface CatalogEntry {
  artworkUrl: string | null;      // Mixcloud artwork URL
  broadcastDate: string;             // ISO date (YYYY-MM-DD)
  createdAt: string;               // ISO timestamp
  description: string | null;       // Mixcloud description
  durationSeconds: number | null;    // Audio duration
  errorMessage: string | null;        // Error from failed preparation
  fileHash: string | null;       // SHA-256 of prepared file
  loudnessLufs: number | null;    // Integrated loudness (LUFS)
  mixcloudUrl: string;            // Original Mixcloud URL
  preparedRelativePath: string | null;  // Path in prepared/ dir
  presenter: string;             // Presenter name
  rawRelativePath: string | null;        // Path in raw/ dir
  sizeBytes: number | null;       // Prepared file size
  slug: string;                 // Generated unique slug
  sourceTitle: string;           // Original Mixcloud title
  status: CatalogStatus;       // discovered | downloaded | prepared | failed
  title: string;               // Episode title
  updatedAt: string;            // Last update timestamp
}

type CatalogStatus = 'discovered' | 'downloaded' | 'prepared' | 'failed';
```

### Slug Format

Slugs are generated from broadcast date, title, and presenter:

```
<YYYY-MM-DD>-<slugified-title>-<slugified-presenter>
```

Example: `2026-02-08-pranzo-aap-gnocchi`

### Preserving State

When rediscovering episodes, **duckhaus** preserves all file paths and metadata from previously prepared entries. Only text fields (title, description, artwork) are updated. This ensures that re-scraping Mixcloud cannot break existing prepared files.

## Key Components

### `src/config.ts`

Central configuration - all environment variables. Required:
- `API_TOKEN` - Bearer token for API authentication

Defaults (can be overridden):
- `ARCHIVE_ROOT` - Root archive directory (`/var/lib/**duckhaus**`)
- `CATALOG_PATH` - Catalog JSON path
- `DOWNLOAD_LIMIT_PER_PASS` - Episodes to process per sync (2)
- `LOG_LEVEL` - Pino log level (`info`)
- `MIXCLOUD_SYNC_INTERVAL_MS` - Sync interval (3600000 = 1 hour)
- `MIXCLOUD_USER_URL` - Mixcloud user URL (for example `https://www.mixcloud.com/your-account/`)
- `PORT` - API server port (3010)
- `PREPARED_DIR` - Prepared audio directory
- `PUBLIC_BASE_URL` - Base URL for download URLs (for local development `http://localhost:3010`)
- `RAW_DIR` - Raw downloads directory

### `src/lib/catalog.ts`

Catalog management:
- `loadCatalog()` - Load entries from JSON file
- `saveCatalog()` - Save entries atomically (write-then-rename)
- `mergeCatalogEntries()` - Merge discovered with existing
- `selectEntriesForPreparation()` - Prioritize entries needing work
- `buildEpisodeSlug()` - Generate slugs

### `src/lib/mixcloud.ts`

Mixcloud API integration:
- `discoverMixcloudEpisodes()` - Paginated discovery via Mixcloud API
- `parseMixcloudEpisodeTitle()` - Parse title into metadata

### `src/lib/audio.ts`

Audio processing:
- `downloadMixcloudAudio()` - Download via yt-dlp
- `prepareAudio()` - FFmpeg loudness normalization

Loudness targets:
- Integrated loudness (I): -16 LUFS
- True peak (TP): -1.5 dBTP
- Loudness range (LRA): 11 LUFS

Output format: 192kbps MP3, 44.1kHz, stereo

### `src/lib/run-command.ts`

Command execution with timeout support and error handling.

### `src/lib/logger.ts`

Pino structured logging.

## API Endpoints

All endpoints require `Authorization: Bearer <API_TOKEN>` header except `/api/health`.

### GET /api/health

Health check.

```json
{
  "data": { "ok": true, "checkedAt": "2026-04-12T00:00:00.000Z" },
  "error": null,
  "meta": null
}
```

### GET /api/catalog

Full catalog.

```json
{
  "data": [
    {
      "slug": "2026-02-08-pranzo-aap-gnocchi",
      "title": "Pranzo",
      "presenter": "A$AP Gnocchi",
      "broadcastDate": "2026-02-08",
      "status": "prepared",
      "durationSeconds": 3600,
      "preparedRelativePath": "prepared/2026-02-08-pranzo-aap-gnocchi.mp3",
      "downloadUrl": "http://localhost:3010/api/catalog/2026-02-08-pranzo-aap-gnocchi/file",
      ...
    }
  ],
  "error": null,
  "meta": null
}
```

### GET /api/catalog/:slug

Single catalog entry.

### GET /api/catalog/:slug/file

Stream prepared audio file. Returns `audio/mpeg` with inline Content-Disposition.

## Deployment

### Docker Compose

```yaml
services:
  api:
    build: .
    command: ["node", "dist/src/index.js"]
    environment:
      API_TOKEN: ${API_TOKEN}
      ARCHIVE_ROOT: /var/lib/duckhaus
      # ... other vars
    volumes:
      - ${HOST_ARCHIVE_ROOT:-./data}:/var/lib/duckhaus
    ports:
      - "3010:3010"

  worker:
    build: .
    command: ["node", "dist/src/worker.js"]
    # ... same environment and volumes
```

Copy `.env.example` to `.env` before first boot, then adjust values for your Mixcloud account, token, and reachable API base URL.

### Storage Setup

Run `ops/setup-storage.sh` to bootstrap a mounted data disk:

```bash
./ops/setup-storage.sh /dev/sdb /srv/duckhaus-data duckhaus-data
```

This:
1. Formats the device if empty
2. Adds entry to /etc/fstab
3. Mounts at specified path
4. Creates catalog/, prepared/, raw/ directories

### Monitoring

Run `ops/setup-monitoring.sh` for node-exporter metrics.

If you import `grafana/duckhaus-overview.json`, remap the Prometheus datasource UID to one that exists in your Grafana instance.

## Development

### Install

```bash
npm ci
```

### Build

```bash
npm run build
```

### Run

```bash
# API server
npm start

# Worker
npm run start:worker
```

### Test

```bash
npm test
```

### TypeCheck

```bash
npm run typecheck
```

## Operational Constraints

1. **duckhaus** is upstream, not the live stream. Production playback should not depend on **duckhaus** being available at track change time.
2. Keep raw downloads and prepared outputs in separate directories.
3. Never delete prepared files because metadata changed - preserve archive state.
4. Work is sequential/bounded-concurrency to protect the VM.
5. The mounted archive disk holds the canonical archive.

## Files

```
**duckhaus**/
├── .env.example
├── .github/
│   └── workflows/
│       └── ci.yml
├── grafana/
│   └── duckhaus-overview.json
├── LICENSE
├── Dockerfile
├── src/
│   ├── index.ts          # API server entry
│   ├── worker.ts        # Worker entry
│   ├── config.ts       # Configuration
│   └── lib/
│       ├── audio.ts          # Audio download/prep
│       ├── catalog.ts        # Catalog management
│       ├── logger.ts         # Pino logger
│       ├── mixcloud.ts       # Mixcloud API client
│       └── run-command.ts  # Command executor
├── tests/
│   ├── catalog.test.ts
│   └── mixcloud.test.ts
├── ops/
│   ├── setup-storage.sh
│   └── setup-monitoring.sh
├── docker-compose.yml
├── package.json
└── tsconfig.json
```
