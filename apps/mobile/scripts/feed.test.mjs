import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatAge } from '../src/utils/format-age.ts';
import { formatCount } from '../src/utils/format-count.ts';
import { formatShortDateRange } from '../src/utils/local-date.ts';

// The trip card's helpers (#27 FEED-2)

test('formatCount shortens thousands', () => {
  assert.equal(formatCount(950), '950');
  assert.equal(formatCount(1000), '1k');
  assert.equal(formatCount(1250), '1.3k');
  assert.equal(formatCount(12400), '12k');
});

test('formatAge counts up to weeks, then shows the date', () => {
  const now = new Date(2026, 10, 28, 12, 0).getTime();
  const ago = (ms) => new Date(now - ms).toISOString();
  const MIN = 60_000;
  const DAY = 24 * 60 * MIN;
  assert.equal(formatAge(ago(30_000), now), 'now');
  assert.equal(formatAge(ago(12 * MIN), now), '12m');
  assert.equal(formatAge(ago(5 * 60 * MIN), now), '5h');
  assert.equal(formatAge(ago(3 * DAY), now), '3d');
  assert.equal(formatAge(ago(15 * DAY), now), '2w');
  assert.equal(formatAge(ago(28 * DAY), now), '4w');
  assert.equal(formatAge(new Date(2026, 6, 4).toISOString(), now), 'Jul 4');
  assert.equal(formatAge(new Date(2025, 2, 3).toISOString(), now), 'Mar 3, 2025');
});

test('formatShortDateRange leaves out the year', () => {
  assert.equal(formatShortDateRange('2026-04-03', '2026-04-03'), 'Apr 3');
  assert.equal(formatShortDateRange('2026-04-03', '2026-04-09'), 'Apr 3 – 9');
  assert.equal(formatShortDateRange('2026-03-28', '2026-04-02'), 'Mar 28 – Apr 2');
  assert.equal(formatShortDateRange('2026-12-30', '2027-01-02'), 'Dec 30 – Jan 2');
});
