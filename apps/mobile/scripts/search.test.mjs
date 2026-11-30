import assert from 'node:assert/strict';
import test from 'node:test';

import { isSearchable, search } from '../src/api/search.ts';
import { setAuthTokenGetter } from '../src/lib/auth.ts';
import { isRefinement, normalizeSearchText } from '../src/utils/search-text.ts';
import { createSearchFixtures } from '../src/api/search-fixtures.ts';
import { createSearchMock } from '../src/api/search-mock.ts';
import {
  activeFilterCount,
  buildSearchRequest,
  clearFilters,
  datesLabel,
  defaultSearchFilters,
  filterError,
  hasActiveFilters,
  minRatingOf,
  ratingChoice,
  resultCountLabel,
  searchControls,
} from '../src/lib/search/filters.ts';
import { placeAreaLine } from '../src/lib/search/place-line.ts';

test('filter selections survive scope changes, but only applicable filters are counted and sent', () => {
  const filters = { ...defaultSearchFilters(), from: '2026-06-01', to: '2026-06-30', minRating: 4, sort: 'newest', category: 'food' };
  // The Filters badge counts the sheet's rows: dates and rating
  assert.equal(activeFilterCount(filters, 'all'), 2);
  assert.equal(activeFilterCount(filters, 'posts'), 2);
  assert.equal(activeFilterCount(filters, 'places'), 1);
  assert.equal(activeFilterCount(filters, 'people'), 0);
  assert.deepEqual(buildSearchRequest('  Maya\t Chen  ', 'people', filters), { q: 'Maya Chen', type: 'people', sort: 'newest' });
  assert.deepEqual(buildSearchRequest('Lisbon', 'posts', filters), {
    q: 'Lisbon', type: 'posts', sort: 'newest', from: '2026-06-01', to: '2026-06-30', minRating: 4,
  });
  // Category is a place filter: on All (its places) and Places only
  assert.deepEqual(buildSearchRequest('Lisbon', 'places', filters), {
    q: 'Lisbon', type: 'places', sort: 'newest', minRating: 4, category: 'food',
  });
  assert.equal(buildSearchRequest('Lisbon', 'all', filters).category, 'food');
  assert.equal(buildSearchRequest('Lisbon', 'trips', filters).category, undefined);
  assert.equal(activeFilterCount(defaultSearchFilters(), 'all'), 0);
});

test('each scope shows its own controls, with one Filters entry point', () => {
  assert.deepEqual(searchControls('all'), { sort: true, filtersButton: true, ratingMenu: false, datesButton: false, categories: true });
  assert.deepEqual(searchControls('posts'), { sort: true, filtersButton: true, ratingMenu: false, datesButton: false, categories: false });
  assert.deepEqual(searchControls('places'), { sort: true, filtersButton: false, ratingMenu: true, datesButton: false, categories: true });
  assert.deepEqual(searchControls('trips'), { sort: true, filtersButton: false, ratingMenu: false, datesButton: true, categories: false });
  assert.deepEqual(searchControls('people'), { sort: false, filtersButton: false, ratingMenu: false, datesButton: false, categories: false });
});

test('Clear filters clears the dates, rating and category but keeps the sort', () => {
  const filters = { ...defaultSearchFilters(), from: '2026-12-04', to: '2026-12-06', minRating: 4.5, sort: 'newest', category: 'hotels' };
  assert.equal(hasActiveFilters(filters, 'trips'), true);
  assert.equal(hasActiveFilters({ ...defaultSearchFilters(), category: 'food' }, 'places'), true);
  assert.equal(hasActiveFilters({ ...defaultSearchFilters(), category: 'food' }, 'trips'), false);
  assert.deepEqual(clearFilters(filters), { ...defaultSearchFilters(), sort: 'newest' });
});

test('the rating menu, dates and count read like the frames', () => {
  assert.equal(ratingChoice(null), 'any');
  assert.equal(ratingChoice(4.5), '4.5');
  assert.equal(minRatingOf('4'), 4);
  assert.equal(minRatingOf('any'), null);
  assert.equal(datesLabel({ from: '2026-12-04', to: '2026-12-06' }), 'Dec 4 – 6');
  assert.equal(datesLabel({ from: null, to: null }), null);
  assert.equal(resultCountLabel('places', 7, false), '7 places');
  assert.equal(resultCountLabel('people', 1, false), '1 person');
  assert.equal(resultCountLabel('all', 11, false), '11 results');
  assert.equal(resultCountLabel('trips', 20, true), '20+ trips');
  assert.equal(resultCountLabel('posts', 1, true), '1+ posts');
});

test('a place row reads city, then country', () => {
  assert.equal(placeAreaLine({ city: 'Lisbon', region: 'Lisbon', countryCode: 'PT' }), 'Lisbon, Portugal');
  assert.equal(placeAreaLine({ city: null, region: 'Kyoto', countryCode: 'jp' }), 'Japan');
  assert.equal(placeAreaLine({ city: 'Lisbon', region: 'Lisbon', countryCode: null }), 'Lisbon');
  assert.equal(placeAreaLine({ city: null, region: null, countryCode: null }), '');
});

test('a country is named without Intl.DisplayNames (Hermes)', async () => {
  const real = Intl.DisplayNames;
  Intl.DisplayNames = undefined;
  try {
    const { countryName } = await import('../src/lib/search/place-line.ts?hermes');
    assert.equal(countryName('pt'), 'Portugal');
    assert.equal(countryName('ZZ'), null);
  } finally {
    Intl.DisplayNames = real;
  }
});

test('invalid dates cannot silently produce an unfiltered request', () => {
  assert.match(filterError({ ...defaultSearchFilters(), from: '2026-02-30' }, 'posts'), /valid dates/);
  assert.match(filterError({ ...defaultSearchFilters(), from: '2026-06-30', to: '2026-06-01' }, 'trips'), /End date/);
  assert.throws(() => buildSearchRequest('Lisbon', 'trips', { ...defaultSearchFilters(), from: '2026-06-30', to: '2026-06-01' }), /End date/);
  // People ignores dates, so they can't block it
  assert.equal(filterError({ ...defaultSearchFilters(), from: '2026-06-30', to: '2026-06-01' }, 'people'), null);
});

test('mock preview caps all four sections and single-type pages have no repeats', async () => {
  const mock = createSearchMock(undefined, 0);
  const preview = await mock({ q: 'Lisbon' });
  for (const type of ['people', 'places', 'trips', 'posts']) {
    assert.equal(preview[type].length, 3);
    const ids = [];
    let cursor;
    do {
      const result = await mock({ q: 'Lisbon', type, cursor, limit: 7 });
      ids.push(...result.items.map(item => item.id));
      cursor = result.nextCursor;
    } while (cursor);
    assert.equal(ids.length, 36);
    assert.equal(new Set(ids).size, 36);
  }
  const empty = await mock({ q: '' });
  assert.ok(Object.values(empty).every(items => items.length === 0));
});

test('mock combines date, place-average rating and radius like SRCH-3', async () => {
  const data = createSearchFixtures();
  const mock = createSearchMock(data, 0);
  const request = { q: 'Lisbon', type: 'posts', from: '2026-06-01', to: '2026-06-30', minRating: 4, lat: 38.707, lng: -9.136, radiusKm: 10 };
  const filtered = await mock(request);
  assert.ok(filtered.items.length > 0 && filtered.items.length < 18);
  for (const post of filtered.items) {
    assert.ok(post.visitedOn.startsWith('2026-06'));
    assert.ok(data.places.find(place => place.id === post.location.id).rating.average >= 4);
  }
  const nearby = await mock({ ...request, radiusKm: 1 });
  assert.equal(nearby.items.length, 2);
  assert.ok(nearby.items.length < filtered.items.length);
  assert.ok(nearby.items.every(post => post.location.latitude === 38.707 && post.location.longitude === -9.136));
  assert.ok((await mock({ ...request, minRating: 3, radiusKm: 50 })).items.length > filtered.items.length);
  assert.equal((await mock({ q: 'Lisbon', type: 'trips', from: '2026-06-14', to: '2026-06-14', limit: 50 })).items.length, 18);
  assert.equal((await mock({ q: 'Lisbon', type: 'trips', from: '2026-06-15', to: '2026-06-15' })).items.length, 0);
});

test('mock excludes private posts/trips and filters using place averages rather than per-post stars', async () => {
  const data = createSearchFixtures();
  data.trips[0].status = 'draft';
  data.places[1].rating = { average: 4.5, count: 2 };
  const mock = createSearchMock(data, 0);
  const posts = await mock({ q: 'Lisbon', type: 'posts', minRating: 4.5, limit: 50 });
  assert.ok(posts.items.some(post => post.id === data.posts[1].id));
  assert.ok(!posts.items.some(post => post.id === data.posts[0].id));
  assert.ok(!(await mock({ q: 'Lisbon', type: 'trips', limit: 50 })).items.some(trip => trip.id === data.trips[0].id));
});

test('mock sort changes order and rejects cursors from a different filter or type', async () => {
  const mock = createSearchMock(undefined, 0);
  const first = await mock({ q: 'Lisbon', type: 'posts', limit: 3 });
  const newest = await mock({ q: 'Lisbon', type: 'posts', sort: 'newest', limit: 3 });
  assert.notDeepEqual(first.items.map(item => item.id), newest.items.map(item => item.id));
  await assert.rejects(mock({ q: 'Lisbon', type: 'posts', minRating: 4, cursor: first.nextCursor }), /cursor/);
  await assert.rejects(mock({ q: 'Lisbon', type: 'people', cursor: first.nextCursor }), /cursor/);
});

test('mock and real requests both support AbortSignal', async () => {
  const controller = new AbortController();
  const pending = createSearchMock(undefined, 1000)({ q: 'Lisbon' }, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(createSearchMock(undefined, 0)({ q: 'Lisbon' }, controller.signal), { name: 'AbortError' });
  const previousMode = process.env.EXPO_PUBLIC_API_MOCKS;
  const originalFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_MOCKS = 'none';
  globalThis.fetch = async (url, options) => {
    assert.equal(options.signal, controller.signal);
    assert.match(String(url), /\/api\/search\?q=Lisbon/);
    throw new DOMException('Aborted', 'AbortError');
  };
  try { await assert.rejects(search({ q: 'Lisbon' }, controller.signal), { name: 'AbortError' }); }
  finally {
    globalThis.fetch = originalFetch;
    if (previousMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = previousMode;
  }
});

test('mock matches the live flat-coordinate and discriminator-free page contract', async () => {
  const mock = createSearchMock(undefined, 0);
  const result = await mock({ q: 'Lisbon', type: 'places', limit: 1 });
  assert.equal('type' in result, false);
  assert.equal(typeof result.items[0].latitude, 'number');
  assert.equal(typeof result.items[0].longitude, 'number');
  assert.equal('coordinate' in result.items[0], false);
});

test('search follows share mock state with profiles', async () => {
  const { followUser, unfollowUser, getFollowStatus } = await import('../src/api/profiles.ts');
  const previousMode = process.env.EXPO_PUBLIC_API_MOCKS;
  process.env.EXPO_PUBLIC_API_MOCKS = 'all';
  try {
    const before = await search({ q: 'maya', type: 'people' });
    const person = before.items[0];
    assert.ok(person);
    if (person.isFollowing) await unfollowUser(person.id);
    else await followUser(person.id);
    try {
      assert.equal((await getFollowStatus(person.id)).isFollowing, !person.isFollowing);
      const after = await search({ q: 'maya', type: 'people' });
      assert.equal(after.items.find(item => item.id === person.id).isFollowing, !person.isFollowing);
    } finally {
      if (person.isFollowing) await followUser(person.id);
      else await unfollowUser(person.id);
    }
  } finally {
    if (previousMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = previousMode;
  }
});

test('normalizeSearchText ignores accents, case and outer spaces', () => {
  assert.equal(normalizeSearchText('  Castelo de São Jorge '), 'castelo de sao jorge');
  assert.equal(normalizeSearchText('Sensō-ji'), 'senso-ji');
  // Already-decomposed text: "e" followed by a combining acute accent
  assert.equal(normalizeSearchText(`Caf${'e'}${String.fromCharCode(0x301)}`), 'cafe');
});

test('isRefinement is true only while typing or deleting within the same query', () => {
  assert.equal(isRefinement('lis', 'lisbon'), true);
  assert.equal(isRefinement('Lisbon', 'lisbo'), true);
  assert.equal(isRefinement('joao', 'João'), true);
  assert.equal(isRefinement('maya', 'lisbon'), false);
  assert.equal(isRefinement('maya', 'may a'), false);
  assert.equal(isRefinement(undefined, 'lisbon'), false);
});

test('isSearchable needs 2 characters after trimming, counting characters not UTF-16 units', () => {
  assert.equal(isSearchable(''), false);
  assert.equal(isSearchable(' m  '), false);
  assert.equal(isSearchable('é'), false);
  // One emoji is two UTF-16 units but one character
  assert.equal(isSearchable(String.fromCodePoint(0x1f30d)), false);
  assert.equal(isSearchable('ma'), true);
});

test('the real endpoint sends the request as query params to GET /api/search', async () => {
  const previousMode = process.env.EXPO_PUBLIC_API_MOCKS;
  const previousFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_MOCKS = 'none';
  setAuthTokenGetter(async () => null);
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return new Response(JSON.stringify({ items: [], nextCursor: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    assert.deepEqual(await search({ q: 'maya', type: 'people', sort: 'relevance', cursor: 'abc' }), {
      items: [],
      nextCursor: null,
    });
    const { url, init } = calls[0];
    assert.equal(init.method, 'GET');
    assert.equal(url.pathname, '/api/search');
    assert.deepEqual(Object.fromEntries(url.searchParams), { q: 'maya', type: 'people', sort: 'relevance', cursor: 'abc' });

    // The first page and the "All" preview leave out what isn't set
    await search({ q: 'lisbon', sort: 'newest', cursor: undefined });
    assert.deepEqual(Object.fromEntries(calls[1].url.searchParams), { q: 'lisbon', sort: 'newest' });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousMode === undefined) delete process.env.EXPO_PUBLIC_API_MOCKS;
    else process.env.EXPO_PUBLIC_API_MOCKS = previousMode;
  }
});

test('All sends every applicable filter with no type, and no request carries a distance', () => {
  const filters = { ...defaultSearchFilters(), from: '2026-06-01', to: '2026-06-30', minRating: 4.5, category: 'food' };
  assert.deepEqual(buildSearchRequest('Lisbon', 'all', filters), {
    q: 'Lisbon', sort: 'relevance', from: '2026-06-01', to: '2026-06-30', minRating: 4.5, category: 'food',
  });
  // People has no rating
  assert.equal(buildSearchRequest('Lisbon', 'people', filters).minRating, undefined);
  for (const tab of ['all', 'people', 'places', 'trips', 'posts']) {
    const request = buildSearchRequest('Lisbon', tab, filters);
    for (const key of ['lat', 'lng', 'radiusKm']) assert.equal(key in request, false, `${tab} sent ${key}`);
  }
});

test('a half-picked date range is valid and sends only its start; places ignore dates', () => {
  const half = { ...defaultSearchFilters(), from: '2026-06-01', to: null };
  assert.equal(filterError(half, 'trips'), null);
  const request = buildSearchRequest('Lisbon', 'trips', half);
  assert.equal(request.from, '2026-06-01');
  assert.equal('to' in request, false);
  assert.equal(filterError({ ...defaultSearchFilters(), from: '2026-02-30' }, 'places'), null);
});

test('filter labels: singular and zero counts, rating round-trips, partial and cross-year dates', () => {
  assert.equal(resultCountLabel('all', 1, false), '1 result');
  assert.equal(resultCountLabel('people', 0, false), '0 people');
  for (const value of [null, 4, 4.5]) assert.equal(minRatingOf(ratingChoice(value)), value);
  assert.equal(datesLabel({ from: '2026-12-04', to: null }), null);
  assert.equal(datesLabel({ from: '2026-12-30', to: '2027-01-02' }), 'Dec 30, 2026 – Jan 2, 2027');
  // Category isn't one of the Filters sheet's rows, so it doesn't add to the badge
  assert.equal(activeFilterCount({ ...defaultSearchFilters(), category: 'food' }, 'places'), 0);
  assert.equal(activeFilterCount({ ...defaultSearchFilters(), from: '2026-06-01', to: '2026-06-02' }, 'trips'), 1);
  assert.equal(hasActiveFilters({ ...defaultSearchFilters(), minRating: 4 }, 'people'), false);
  assert.equal(hasActiveFilters({ ...defaultSearchFilters(), category: 'food' }, 'all'), true);
});

test('unknown country codes are null with or without Intl', async () => {
  const { countryName } = await import('../src/lib/search/place-line.ts');
  assert.equal(countryName('ZZ'), null);
  assert.equal(countryName(''), null);
  assert.equal(countryName(null), null);
  // An unknown code falls back to the region
  assert.equal(placeAreaLine({ city: 'Pristina', region: 'Pristina District', countryCode: 'QQ' }), 'Pristina, Pristina District');
  assert.equal(placeAreaLine({ city: null, region: 'Kyoto', countryCode: null }), 'Kyoto');
});

test('mock search narrows places to the category chip, like the API', async () => {
  const mock = createSearchMock(createSearchFixtures(), 0);
  const all = await mock({ q: 'lisbon', type: 'places', limit: 50 });
  const food = await mock({ q: 'lisbon', type: 'places', category: 'food', limit: 50 });
  assert.ok(food.items.length > 0);
  assert.ok(food.items.every((place) => place.category === 'food'));
  assert.ok(food.items.length < all.items.length);
  // The All preview's places are narrowed too
  const preview = await mock({ q: 'lisbon', category: 'food' });
  assert.ok(preview.places.every((place) => place.category === 'food'));
});
