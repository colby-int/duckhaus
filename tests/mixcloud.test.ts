import { describe, expect, it } from 'vitest';

describe('mixcloud parsing', () => {
  it('parses canonical duck radio titles', async () => {
    const { parseMixcloudEpisodeTitle } = await import('../src/lib/mixcloud.js');
    expect(parseMixcloudEpisodeTitle("Pranzo | A$AP Gnocchi | 08.02.2026")).toEqual({
      broadcastDate: '2026-02-08',
      presenter: 'A$AP Gnocchi',
      sourceTitle: "Pranzo | A$AP Gnocchi | 08.02.2026",
      title: 'Pranzo',
    });
  });

  it('rejects titles without the expected triplet structure', async () => {
    const { parseMixcloudEpisodeTitle } = await import('../src/lib/mixcloud.js');
    expect(parseMixcloudEpisodeTitle('Not a real title')).toBeNull();
  });

  it('condenses metadata segments for fuzzy matching', async () => {
    const { condenseMetadataSegment } = await import('../src/lib/mixcloud.js');
    expect(condenseMetadataSegment("TK FM & Bad'm D")).toBe('tkfmbadmd');
  });
});
