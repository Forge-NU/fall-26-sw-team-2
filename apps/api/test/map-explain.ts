// EXPLAIN for the map's pins queries (MAP-2 #46).
// Run with MAP_EXPLAIN_DATABASE_URL=... npx ts-node test/map-explain.ts against
// a migrated, seeded database. It adds 5,000 places in Lisbon, each with a
// published post, inside a transaction that's rolled back. There's no
// fallback to DATABASE_URL, so it can't run against production by accident.
import { Pool } from 'pg';
import type { MapBounds } from 'shared-types';
import { MapFilter } from '../src/map/map-filter';
import { buildClustersSql, buildPlacesSql } from '../src/map/map-query';
import { gridFor } from '../src/map/map-viewport';

const FIXTURES = 5000;

async function main() {
  const url = process.env.MAP_EXPLAIN_DATABASE_URL;
  if (!url) {
    throw new Error(
      'Set MAP_EXPLAIN_DATABASE_URL to a migrated, seeded database',
    );
  }
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // A 0.2 x 0.2 degree square over Lisbon, spread on a grid
    await client.query(
      `INSERT INTO locations (id, provider, provider_place_id, name, latitude, longitude, updated_at)
      SELECT ('20000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid, 'geoapify', 'map_fixture_' || n,
        'Fixture ' || n, 38.65 + (n % 71) * 0.0028, -9.25 + (n / 71) * 0.0028, now()
      FROM generate_series(1, $1::int) n`,
      [FIXTURES],
    );
    await client.query(
      `INSERT INTO trips (id, owner_id, title, destination, start_date, end_date, status, published_at, updated_at)
      VALUES ('20000000-0000-4000-b000-000000000001', 'user_seed_alex', 'Fixture trip', 'Lisbon',
        '2020-01-01', '2020-01-02', 'published', now(), now())`,
    );
    await client.query(
      `INSERT INTO posts (id, trip_id, location_id, visited_on, rating, updated_at)
      SELECT ('20000000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid, '20000000-0000-4000-b000-000000000001',
        ('20000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid, '2020-01-01', 1 + n % 5, now()
      FROM generate_series(1, $1::int) n`,
      [FIXTURES],
    );
    for (const table of ['locations', 'trips', 'posts', 'follows']) {
      await client.query(`ANALYZE ${table}`);
    }

    const everyone: MapFilter = { audience: 'everyone' };
    const cases: { name: string; bounds: MapBounds; filter: MapFilter }[] = [
      {
        name: 'A few streets (zoomed in, place pins)',
        bounds: { north: 38.715, south: 38.705, east: -9.13, west: -9.145 },
        filter: everyone,
      },
      {
        name: 'All of Lisbon (over the cap, clusters)',
        bounds: { north: 38.9, south: 38.6, east: -9.0, west: -9.3 },
        filter: everyone,
      },
      {
        name: 'All of Lisbon, friends only',
        bounds: { north: 38.9, south: 38.6, east: -9.0, west: -9.3 },
        filter: { audience: 'friends' },
      },
      {
        name: 'The whole world',
        bounds: { north: 85, south: -85, east: 180, west: -180 },
        filter: everyone,
      },
      {
        name: 'Across the antimeridian',
        bounds: { north: -10, south: -20, east: -170, west: 175 },
        filter: everyone,
      },
    ];

    for (const { name, bounds, filter } of cases) {
      const places = buildPlacesSql('user_seed_maya', filter, bounds);
      const clusters = buildClustersSql(
        'user_seed_maya',
        filter,
        bounds,
        gridFor(bounds).cell,
      );
      for (const [label, sql] of [
        ['places', places],
        ['clusters', clusters],
      ] as const) {
        const plan = await client.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN (ANALYZE, BUFFERS) ${sql.text}`,
          sql.values,
        );
        console.log(
          `\n== ${name}: ${label}\n${plan.rows.map((row) => row['QUERY PLAN']).join('\n')}`,
        );
      }
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
