import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';

import { logger } from './logger.js';
import { runCommand } from './run-command.js';

const TARGET_I = -16;
const TARGET_TP = -1.5;
const TARGET_LRA = 11;
const LONG_TIMEOUT_MS = 90 * 60 * 1000;

interface LoudnormMeasurement {
  inputI: string;
  inputLra: string;
  inputThresh: string;
  inputTp: string;
  targetOffset: string;
}

export interface PreparedAudioMetadata {
  artist?: string;
  title?: string;
}

export interface PreparedAudioResult {
  durationSeconds: number;
  fileHash: string;
  loudnessLufs: number;
  sizeBytes: number;
}

export async function downloadMixcloudAudio(
  mixcloudUrl: string,
  outputPath: string,
): Promise<void> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  await runCommand(
    'yt-dlp',
    [
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--no-playlist',
      '--no-part',
      '--retries',
      '10',
      '--retry-sleep',
      'exp=1:60',
      '--output',
      outputPath,
      mixcloudUrl,
    ],
    { timeoutMs: LONG_TIMEOUT_MS },
  );
}

export async function prepareAudio(
  inputPath: string,
  outputPath: string,
  metadata: PreparedAudioMetadata,
): Promise<PreparedAudioResult> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  logger.info({ inputPath }, 'duckhaus: measuring loudness');
  const measurement = await measureLoudness(inputPath);

  logger.info({ inputPath, outputPath }, 'duckhaus: applying loudnorm');
  await applyLoudness(inputPath, outputPath, measurement, metadata);

  const [durationSeconds, fileHash, stat] = await Promise.all([
    probeDurationSeconds(outputPath),
    sha256File(outputPath),
    fs.stat(outputPath),
  ]);

  return {
    durationSeconds,
    fileHash,
    loudnessLufs: Number.parseFloat(measurement.inputI),
    sizeBytes: stat.size,
  };
}

function buildMetadataArgs(metadata: PreparedAudioMetadata): string[] {
  const args: string[] = [];
  for (const [key, value] of Object.entries(metadata)) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    args.push('-metadata', `${key}=${trimmed}`);
  }
  return args;
}

async function measureLoudness(inputPath: string): Promise<LoudnormMeasurement> {
  const { stderr } = await runCommand(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-i',
      inputPath,
      '-af',
      `loudnorm=I=${TARGET_I}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:print_format=json`,
      '-f',
      'null',
      '-',
    ],
    { timeoutMs: LONG_TIMEOUT_MS },
  );

  const match = stderr.match(/\{[\s\S]*"target_offset"[\s\S]*?\}/);
  if (!match) {
    throw new Error('duckhaus: failed to parse loudnorm measurement output');
  }

  const parsed = JSON.parse(match[0]) as Record<string, string>;
  return {
    inputI: parsed.input_i,
    inputLra: parsed.input_lra,
    inputThresh: parsed.input_thresh,
    inputTp: parsed.input_tp,
    targetOffset: parsed.target_offset,
  };
}

async function applyLoudness(
  inputPath: string,
  outputPath: string,
  measurement: LoudnormMeasurement,
  metadata: PreparedAudioMetadata,
): Promise<void> {
  const filter =
    `loudnorm=I=${TARGET_I}:TP=${TARGET_TP}:LRA=${TARGET_LRA}` +
    `:measured_I=${measurement.inputI}:measured_TP=${measurement.inputTp}` +
    `:measured_LRA=${measurement.inputLra}:measured_thresh=${measurement.inputThresh}` +
    `:offset=${measurement.targetOffset}:linear=true:print_format=summary`;

  await runCommand(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-y',
      '-i',
      inputPath,
      '-af',
      filter,
      '-ar',
      '44100',
      '-ac',
      '2',
      '-b:a',
      '192k',
      '-codec:a',
      'libmp3lame',
      ...buildMetadataArgs(metadata),
      outputPath,
    ],
    { timeoutMs: LONG_TIMEOUT_MS },
  );
}

async function probeDurationSeconds(filePath: string): Promise<number> {
  const { stdout } = await runCommand(
    'ffprobe',
    [
      '-v',
      'quiet',
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      filePath,
    ],
    { timeoutMs: 60_000 },
  );

  const parsed = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`duckhaus: invalid ffprobe duration for ${filePath}`);
  }

  return Math.round(parsed);
}

async function sha256File(filePath: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);

    stream.on('data', (chunk) => {
      hash.update(chunk);
    });
    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });
    stream.on('error', reject);
  });
}
