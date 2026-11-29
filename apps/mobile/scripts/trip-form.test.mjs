import test from 'node:test';
import assert from 'node:assert/strict';
import {
  charCount,
  nextRange,
  toCreateTripRequest,
  toUpdateTripRequest,
  tripRangeSummary,
  tripRangeText,
  tripTextFromPlace,
  validateTripForm,
} from '../src/lib/trip-form.ts';
import { formatDateRange, tripDayCount, tripDays } from '../src/utils/local-date.ts';

const valid = {
  title: 'Lisbon weekend',
  destination: 'Lisbon, Portugal',
  locationId: null,
  startDate: '2026-10-03',
  endDate: '2026-10-06',
};

test('a filled-in trip has no errors, and a trip with no posts is fine', () => {
  assert.deepEqual(validateTripForm(valid), {});
  assert.deepEqual(validateTripForm(valid, []), {});
});

test('missing title and destination are flagged, including whitespace-only', () => {
  const errors = validateTripForm({ ...valid, title: '   ', destination: '' });
  assert.ok(errors.title);
  assert.ok(errors.destination);
});

test('end date before start date blocks saving; same day is allowed', () => {
  assert.ok(validateTripForm({ ...valid, endDate: '2026-10-02' }).endDate);
  assert.deepEqual(validateTripForm({ ...valid, endDate: valid.startDate }), {});
});

test('both dates are required', () => {
  const errors = validateTripForm({ ...valid, startDate: null, endDate: null });
  assert.ok(errors.startDate);
  assert.ok(errors.endDate);
});

test("new dates can't leave posts outside the trip", () => {
  const errors = validateTripForm({ ...valid, endDate: '2026-10-04' }, ['2026-10-03', '2026-10-05', '2026-10-06']);
  assert.match(errors.endDate, /^2 posts are outside/);
});

test('limits count code points like Postgres, so ❤️ is 2', () => {
  assert.equal(charCount('❤️'), 2);
  assert.ok(validateTripForm({ ...valid, title: '❤️'.repeat(51) }).title);
  assert.equal(validateTripForm({ ...valid, title: '❤️'.repeat(50) }).title, undefined);
});

test('create trims text, sends the picked place, and never a description', () => {
  assert.deepEqual(toCreateTripRequest({ ...valid, title: '  Lisbon weekend ' }), {
    title: 'Lisbon weekend',
    destination: 'Lisbon, Portugal',
    startDate: '2026-10-03',
    endDate: '2026-10-06',
  });
  assert.equal(toCreateTripRequest({ ...valid, locationId: 'loc-1' }).locationId, 'loc-1');
});

test('update only sends changed fields, including the place and the trip photo', () => {
  const initial = { ...valid, locationId: 'loc-1', coverMediaId: null };
  assert.deepEqual(toUpdateTripRequest(initial, initial), {});
  assert.deepEqual(
    toUpdateTripRequest(initial, { ...initial, locationId: 'loc-2', destination: 'Porto, Portugal', endDate: '2026-10-07' }),
    { destination: 'Porto, Portugal', locationId: 'loc-2', endDate: '2026-10-07' },
  );
  assert.deepEqual(toUpdateTripRequest(initial, { ...initial, coverMediaId: 'photo-1' }), { coverMediaId: 'photo-1' });
  assert.deepEqual(toUpdateTripRequest({ ...initial, coverMediaId: 'photo-1' }, initial), { coverMediaId: null });
});

test('a picked place becomes the trip name and destination', () => {
  assert.deepEqual(tripTextFromPlace({ name: 'Lisbon', description: 'Portugal' }), {
    title: 'Lisbon',
    destination: 'Lisbon, Portugal',
  });
  assert.deepEqual(tripTextFromPlace({ name: 'Portugal', description: null }), {
    title: 'Portugal',
    destination: 'Portugal',
  });
  assert.equal(charCount(tripTextFromPlace({ name: 'A'.repeat(90), description: 'B'.repeat(30) }).destination), 100);
});

test('calendar: one tap is a one-day trip, a later tap sets the end, anything else starts over', () => {
  const empty = { startDate: null, endDate: null };
  const oneDay = nextRange(empty, '2026-10-12');
  assert.deepEqual(oneDay, { startDate: '2026-10-12', endDate: '2026-10-12' });
  const range = nextRange(oneDay, '2026-10-18');
  assert.deepEqual(range, { startDate: '2026-10-12', endDate: '2026-10-18' });
  // An earlier day, or any tap once a range is set, starts a new one-day trip
  assert.deepEqual(nextRange(oneDay, '2026-10-10'), { startDate: '2026-10-10', endDate: '2026-10-10' });
  assert.deepEqual(nextRange(range, '2026-10-15'), { startDate: '2026-10-15', endDate: '2026-10-15' });
  // Past dates work
  assert.deepEqual(nextRange(empty, '2020-01-01'), { startDate: '2020-01-01', endDate: '2020-01-01' });
});

test('trip dates read like the frames, with the year only across years', () => {
  assert.equal(tripRangeSummary('2026-10-12', '2026-10-18'), 'Oct 12 – 18 · 7 days');
  assert.equal(tripRangeSummary('2026-10-12', '2026-10-12'), 'Oct 12 · 1 day');
  assert.equal(tripRangeText('2026-09-29', '2026-10-02'), 'Sep 29 – Oct 2');
  assert.equal(tripRangeText('2026-12-30', '2027-01-02'), 'Dec 30, 2026 – Jan 2, 2027');
});

test('trip day helpers count inclusively, across months and DST', () => {
  assert.equal(tripDayCount('2026-10-03', '2026-10-03'), 1);
  assert.equal(tripDayCount('2026-10-30', '2026-11-02'), 4);
  assert.deepEqual(tripDays('2026-03-07', '2026-03-09'), ['2026-03-07', '2026-03-08', '2026-03-09']);
  assert.equal(formatDateRange('2026-10-03', '2026-10-06'), 'Oct 3 – 6, 2026');
  assert.equal(formatDateRange('2026-09-29', '2026-10-02'), 'Sep 29 – Oct 2, 2026');
  assert.equal(formatDateRange('2026-12-30', '2027-01-02'), 'Dec 30, 2026 – Jan 2, 2027');
});
