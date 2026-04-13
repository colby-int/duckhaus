export interface MixcloudEpisodeMetadata {
  artworkUrl: string | null;
  broadcastDate: string;
  description: string | null;
  mixcloudUrl: string;
  presenter: string;
  sourceTitle: string;
  title: string;
}

interface MixcloudApiCloudcast {
  description?: string;
  name?: string;
  pictures?: Record<string, string>;
  url?: string;
}

interface MixcloudApiResponse {
  data?: MixcloudApiCloudcast[];
  paging?: { next?: string };
}

const PAGE_SIZE = 100;
const MAX_PAGES = 100;

export async function discoverMixcloudEpisodes(
  userUrl: string,
): Promise<MixcloudEpisodeMetadata[]> {
  const username = extractUsername(userUrl);
  if (!username) {
    return [];
  }

  const episodes: MixcloudEpisodeMetadata[] = [];
  let nextUrl:
    | string
    | undefined = `https://api.mixcloud.com/${username}/cloudcasts/?limit=${PAGE_SIZE}`;
  let pages = 0;

  while (nextUrl && pages < MAX_PAGES) {
    const response = await fetch(nextUrl);
    if (!response.ok) {
      break;
    }

    const body = (await response.json()) as MixcloudApiResponse;
    for (const item of body.data ?? []) {
      const parsed = cloudcastToMetadata(item);
      if (parsed) {
        episodes.push(parsed);
      }
    }

    if (!body.data?.length) {
      break;
    }

    nextUrl = body.paging?.next;
    pages += 1;
  }

  return episodes;
}

export function parseMixcloudEpisodeTitle(
  value: string,
): {
  broadcastDate: string;
  presenter: string;
  sourceTitle: string;
  title: string;
} | null {
  const sourceTitle = value.trim();
  if (!sourceTitle) return null;

  const parts = sourceTitle.split('|').map((part) => part.trim());
  if (parts.length !== 3 || parts.some((part) => !part)) {
    return null;
  }

  const [title, presenter, rawDate] = parts;
  const broadcastDate = parseLooseBroadcastDate(rawDate!);
  if (!broadcastDate) {
    return null;
  }

  return {
    broadcastDate,
    presenter: presenter!,
    sourceTitle,
    title: title!,
  };
}

export function condenseMetadataSegment(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function cloudcastToMetadata(item: MixcloudApiCloudcast): MixcloudEpisodeMetadata | null {
  const rawTitle = (item.name ?? '').trim();
  const titleMetadata = parseMixcloudEpisodeTitle(rawTitle);
  if (!titleMetadata) {
    return null;
  }

  return {
    artworkUrl:
      item.pictures?.['1024wx1024h'] ??
      item.pictures?.extra_large ??
      item.pictures?.large ??
      null,
    broadcastDate: titleMetadata.broadcastDate,
    description: (item.description ?? '').trim() || null,
    mixcloudUrl: item.url ?? '',
    presenter: titleMetadata.presenter,
    sourceTitle: titleMetadata.sourceTitle,
    title: titleMetadata.title,
  };
}

function extractUsername(userUrl: string): string | null {
  return userUrl.match(/mixcloud\.com\/([^/?#]+)/)?.[1] ?? null;
}

function parseLooseBroadcastDate(value: string): string | null {
  const parts = value
    .trim()
    .split(/[^0-9]+/g)
    .filter(Boolean);
  if (parts.length !== 3) {
    return null;
  }

  const [rawDay, rawMonth, rawYear] = parts;
  const day = rawDay!.padStart(2, '0');
  const month = rawMonth!.padStart(2, '0');
  const year = normalizeYear(rawYear!);
  return toIsoDate(day, month, year);
}

function normalizeYear(value: string): string {
  if (value.length === 4) {
    return value;
  }

  const parsed = Number.parseInt(value, 10);
  return String(parsed >= 70 ? 1900 + parsed : 2000 + parsed);
}

function toIsoDate(day: string, month: string, year: string): string | null {
  const isoDate = `${year}-${month}-${day}`;
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }

  return isoDate;
}
