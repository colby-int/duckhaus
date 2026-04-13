interface Config {
  API_TOKEN: string;
  ARCHIVE_ROOT: string;
  CATALOG_PATH: string;
  DOWNLOAD_LIMIT_PER_PASS: number;
  LOG_LEVEL: string;
  MIXCLOUD_SYNC_INTERVAL_MS: number;
  MIXCLOUD_USER_URL: string;
  PORT: number;
  PREPARED_DIR: string;
  PUBLIC_BASE_URL: string;
  RAW_DIR: string;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid integer environment variable ${name}: ${raw}`);
  }
  return parsed;
}

function positiveIntEnv(name: string, fallback: number): number {
  const parsed = intEnv(name, fallback);
  if (parsed < 1) {
    throw new Error(`Expected positive integer for ${name}, received ${parsed}`);
  }
  return parsed;
}

export const config: Config = {
  API_TOKEN: required('API_TOKEN'),
  ARCHIVE_ROOT: optional('ARCHIVE_ROOT', '/var/lib/duckhaus'),
  CATALOG_PATH: optional('CATALOG_PATH', '/var/lib/duckhaus/catalog/catalog.json'),
  DOWNLOAD_LIMIT_PER_PASS: positiveIntEnv('DOWNLOAD_LIMIT_PER_PASS', 2),
  LOG_LEVEL: optional('LOG_LEVEL', 'info'),
  MIXCLOUD_SYNC_INTERVAL_MS: positiveIntEnv('MIXCLOUD_SYNC_INTERVAL_MS', 3_600_000),
  MIXCLOUD_USER_URL: optional('MIXCLOUD_USER_URL', 'https://www.mixcloud.com/your-account/'),
  PORT: intEnv('PORT', 3010),
  PREPARED_DIR: optional('PREPARED_DIR', '/var/lib/duckhaus/prepared'),
  PUBLIC_BASE_URL: optional('PUBLIC_BASE_URL', 'http://localhost:3010'),
  RAW_DIR: optional('RAW_DIR', '/var/lib/duckhaus/raw'),
};
