// Seed data for local dev and demos. Run with `npx prisma db seed`.
// Every row has a fixed ID and is upserted, so running this twice doesn't
// duplicate anything. #45 (DEV-1) owns the seed script overall; this covers
// the users the trips need plus the #3 tables (trips, posts, post_media,
// locations), follow relationships for #10, stories (#23), likes and saves
// (#49), comments (#50), place ratings (RATE-1), a dropped pin (LOC-2), and
// shared trips, buckets, saved places and notifications (#131 COLLAB-1).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { refreshLocationRatings } from '../src/locations/location-ratings';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] }),
});

const users = [
  {
    id: 'user_seed_maya',
    email: 'maya.chen@example.com',
    firstName: 'Maya',
    lastName: 'Chen',
    username: 'mayachen',
  },
  {
    id: 'user_seed_priya',
    email: 'priya.shah@example.com',
    firstName: 'Priya',
    lastName: 'Shah',
    username: 'priya.shah',
  },
  {
    id: 'user_seed_alex',
    email: 'alex.rivera@example.com',
    firstName: 'Alex',
    lastName: 'Rivera',
    username: 'alex_rivera',
  },
];

// Priya and Alex follow Maya; Maya follows Priya back; Alex follows Priya.
// Friends feeds this gives (#26 FEED-1): Alex sees three trips from two
// people, Maya two and Priya one. Nobody follows Alex, so his published
// Belém trip is in no one's feed, and drafts are in none.
const follows = [
  { followerId: 'user_seed_priya', followingId: 'user_seed_maya' },
  { followerId: 'user_seed_alex', followingId: 'user_seed_maya' },
  { followerId: 'user_seed_maya', followingId: 'user_seed_priya' },
  { followerId: 'user_seed_alex', followingId: 'user_seed_priya' },
];

// Real places with approximate coordinates. The provider place IDs are
// placeholders until #37 (LOC-1) seeds real Mapbox IDs.
const locations = [
  {
    id: '00000000-0000-4000-a000-000000000001',
    providerPlaceId: 'seed.belem-tower',
    category: 'sightseeing' as const,
    name: 'Belém Tower',
    address: 'Av. Brasília, 1400-038 Lisboa',
    latitude: 38.691584,
    longitude: -9.215977,
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000002',
    providerPlaceId: 'seed.pasteis-de-belem',
    category: 'food' as const,
    name: 'Pastéis de Belém',
    address: 'R. de Belém 84-92, 1300-085 Lisboa',
    latitude: 38.697464,
    longitude: -9.203213,
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000003',
    providerPlaceId: 'seed.miradouro-santa-luzia',
    category: 'sightseeing' as const,
    name: 'Miradouro de Santa Luzia',
    address: 'Largo Santa Luzia, 1100-487 Lisboa',
    latitude: 38.711804,
    longitude: -9.130146,
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000004',
    providerPlaceId: 'seed.lx-factory',
    category: 'activities' as const,
    name: 'LX Factory',
    address: 'R. Rodrigues de Faria 103, 1300-501 Lisboa',
    latitude: 38.703193,
    longitude: -9.178672,
    city: 'Lisbon',
    region: 'Lisbon',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000005',
    providerPlaceId: 'seed.pena-palace',
    category: 'sightseeing' as const,
    name: 'Pena Palace',
    address: 'Estrada da Pena, 2710-609 Sintra',
    latitude: 38.787573,
    longitude: -9.390569,
    city: 'Sintra',
    region: 'Lisbon',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000006',
    providerPlaceId: 'seed.nyhavn',
    category: 'sightseeing' as const,
    name: 'Nyhavn',
    address: 'Nyhavn, 1051 København',
    latitude: 55.679803,
    longitude: 12.590843,
    city: 'Copenhagen',
    region: 'Capital Region',
    countryCode: 'DK',
  },
  {
    id: '00000000-0000-4000-a000-000000000007',
    providerPlaceId: 'seed.tivoli-gardens',
    category: 'activities' as const,
    name: 'Tivoli Gardens',
    address: 'Vesterbrogade 3, 1630 København',
    latitude: 55.673684,
    longitude: 12.568147,
    city: 'Copenhagen',
    region: 'Capital Region',
    countryCode: 'DK',
  },
  {
    id: '00000000-0000-4000-a000-000000000008',
    providerPlaceId: 'seed.torvehallerne',
    category: 'food' as const,
    name: 'Torvehallerne',
    address: 'Frederiksborggade 21, 1360 København',
    latitude: 55.683882,
    longitude: 12.569859,
    city: 'Copenhagen',
    region: 'Capital Region',
    countryCode: 'DK',
  },
  // Porto and Tokyo (MAP-2): a second and third city for the map, from
  // people Maya doesn't follow (Alex) and does (Priya), so the friends filter
  // shows a difference
  {
    id: '00000000-0000-4000-a000-000000000010',
    providerPlaceId: 'seed.porto-ribeira',
    category: 'sightseeing' as const,
    name: 'Cais da Ribeira',
    address: 'Cais da Ribeira, 4050-510 Porto',
    latitude: 41.140594,
    longitude: -8.611838,
    city: 'Porto',
    region: 'Porto',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000011',
    providerPlaceId: 'seed.porto-livraria-lello',
    category: 'sightseeing' as const,
    name: 'Livraria Lello',
    address: 'R. das Carmelitas 144, 4050-161 Porto',
    latitude: 41.14694,
    longitude: -8.614889,
    city: 'Porto',
    region: 'Porto',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000012',
    providerPlaceId: 'seed.porto-cafe-santiago',
    category: 'food' as const,
    name: 'Café Santiago',
    address: 'R. de Passos Manuel 226, 4000-382 Porto',
    latitude: 41.147104,
    longitude: -8.605954,
    city: 'Porto',
    region: 'Porto',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000013',
    providerPlaceId: 'seed.porto-the-yeatman',
    category: 'hotels' as const,
    name: 'The Yeatman',
    address: 'R. do Choupelo, 4400-088 Vila Nova de Gaia',
    latitude: 41.135278,
    longitude: -8.613611,
    city: 'Vila Nova de Gaia',
    region: 'Porto',
    countryCode: 'PT',
  },
  {
    id: '00000000-0000-4000-a000-000000000014',
    providerPlaceId: 'seed.tokyo-senso-ji',
    category: 'sightseeing' as const,
    name: 'Sensō-ji',
    address: '2 Chome-3-1 Asakusa, Taito City, Tokyo',
    latitude: 35.714765,
    longitude: 139.796655,
    city: 'Tokyo',
    region: 'Tokyo',
    countryCode: 'JP',
  },
  {
    id: '00000000-0000-4000-a000-000000000015',
    providerPlaceId: 'seed.tokyo-tsukiji-outer-market',
    category: 'food' as const,
    name: 'Tsukiji Outer Market',
    address: '4 Chome-16-2 Tsukiji, Chuo City, Tokyo',
    latitude: 35.665498,
    longitude: 139.770688,
    city: 'Tokyo',
    region: 'Tokyo',
    countryCode: 'JP',
  },
  {
    id: '00000000-0000-4000-a000-000000000016',
    providerPlaceId: 'seed.tokyo-teamlab-planets',
    category: 'activities' as const,
    name: 'teamLab Planets',
    address: '6 Chome-1-16 Toyosu, Koto City, Tokyo',
    latitude: 35.649105,
    longitude: 139.789826,
    city: 'Tokyo',
    region: 'Tokyo',
    countryCode: 'JP',
  },
  {
    id: '00000000-0000-4000-a000-000000000017',
    providerPlaceId: 'seed.tokyo-park-hyatt',
    category: 'hotels' as const,
    name: 'Park Hyatt Tokyo',
    address: '3 Chome-7-1-2 Nishishinjuku, Shinjuku City, Tokyo',
    latitude: 35.685561,
    longitude: 139.690735,
    city: 'Tokyo',
    region: 'Tokyo',
    countryCode: 'JP',
  },
];

// A pin Maya dropped (#94 LOC-2): a beach Mapbox doesn't list, so it's a
// custom locations row that only her post uses. It shows on the map and in
// radius search, and her rating is its rating.
const pins = [
  {
    id: '00000000-0000-4000-a000-000000000009',
    providerPlaceId: 'seed.pin.praia-da-ursa-cove',
    category: 'sightseeing' as const,
    name: 'Hidden cove below Praia da Ursa',
    latitude: 38.789811,
    longitude: -9.499287,
    createdBy: 'user_seed_maya',
  },
];

// UTC midnight, `offset` days from today. Used for the active trip so it
// stays active whenever the seed is run.
function daysFromToday(offset: number) {
  const now = new Date();
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + offset,
    ),
  );
}

const trips = [
  {
    // Published, shows up in Priya's and Alex's Friends feeds
    id: '00000000-0000-4000-b000-000000000001',
    ownerId: 'user_seed_maya',
    title: '5 Days in Lisbon',
    destination: 'Lisbon, Portugal',
    description:
      'Sunset viewpoints, custard tarts, tram rides and a day trip to Sintra.',
    startDate: new Date('2026-09-12'),
    endDate: new Date('2026-09-16'),
    status: 'published' as const,
    publishedAt: new Date('2026-09-18T15:00:00Z'),
  },
  {
    // Draft whose dates are in the past, so it's not active
    id: '00000000-0000-4000-b000-000000000002',
    ownerId: 'user_seed_maya',
    title: 'Porto long weekend',
    destination: 'Porto, Portugal',
    description: null,
    startDate: new Date('2026-08-21'),
    endDate: new Date('2026-08-24'),
    status: 'draft' as const,
    publishedAt: null,
  },
  {
    id: '00000000-0000-4000-b000-000000000003',
    ownerId: 'user_seed_priya',
    title: 'Weekend in Copenhagen',
    destination: 'Copenhagen, Denmark',
    description: 'Canals, open-faced sandwiches, Nyhavn and a night at Tivoli.',
    startDate: new Date('2026-09-25'),
    endDate: new Date('2026-09-27'),
    status: 'published' as const,
    publishedAt: new Date('2026-09-28T10:30:00Z'),
  },
  {
    // Active trip (draft, today within its dates) for the story composer
    id: '00000000-0000-4000-b000-000000000004',
    ownerId: 'user_seed_alex',
    title: 'Sintra and the coast',
    destination: 'Sintra, Portugal',
    description: null,
    startDate: daysFromToday(-1),
    endDate: daysFromToday(3),
    status: 'draft' as const,
    publishedAt: null,
  },
  {
    // Published; adds a second and third rating to places in Maya's Lisbon trip
    id: '00000000-0000-4000-b000-000000000005',
    ownerId: 'user_seed_priya',
    title: 'Lisbon layover',
    destination: 'Lisbon, Portugal',
    description: 'Two days between flights, spent mostly in Belém.',
    startDate: new Date('2026-10-02'),
    endDate: new Date('2026-10-03'),
    status: 'published' as const,
    publishedAt: new Date('2026-10-04T09:00:00Z'),
  },
  {
    id: '00000000-0000-4000-b000-000000000006',
    ownerId: 'user_seed_alex',
    title: 'A day in Belém',
    destination: 'Lisbon, Portugal',
    description: null,
    startDate: new Date('2026-10-10'),
    endDate: new Date('2026-10-10'),
    status: 'published' as const,
    publishedAt: new Date('2026-10-11T08:00:00Z'),
  },
  {
    // Porto, for the map (MAP-2). Maya doesn't follow Alex.
    id: '00000000-0000-4000-b000-000000000007',
    ownerId: 'user_seed_alex',
    title: 'Three days in Porto',
    destination: 'Porto, Portugal',
    description: 'Port lodges, bookshops and a francesinha a day.',
    startDate: new Date('2026-10-17'),
    endDate: new Date('2026-10-19'),
    status: 'published' as const,
    publishedAt: new Date('2026-10-20T12:00:00Z'),
  },
  {
    // Tokyo, for the map (MAP-2). Maya follows Priya.
    id: '00000000-0000-4000-b000-000000000008',
    ownerId: 'user_seed_priya',
    title: 'Tokyo in autumn',
    destination: 'Tokyo, Japan',
    description: 'Temples, markets and one very fancy hotel night.',
    startDate: new Date('2026-11-01'),
    endDate: new Date('2026-11-06'),
    status: 'published' as const,
    publishedAt: new Date('2026-11-08T03:00:00Z'),
  },
];

type SeedPost = {
  id: string;
  tripId: string;
  ownerId: string;
  visitedOn: Date;
  caption: string | null;
  locationId?: string;
  customLocationName?: string;
  // 1-5 stars, only with a locationId
  rating?: number;
  mediaCount: number;
};

// Place ratings this gives, counting only published trips:
// Pastéis de Belém 4.3 (3), Belém Tower 4.0 (2), Pena Palace 4.0 (1; Alex's
// draft rating doesn't count), Miradouro de Santa Luzia, Nyhavn and Tivoli
// one each, LX Factory and Torvehallerne none, and Maya's pin 5.0 (1). The
// Porto and Tokyo places have one rating each.
const posts: SeedPost[] = [
  {
    id: '00000000-0000-4000-9000-000000000001',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-12'),
    caption: 'Got here right at opening and still had to queue. Worth it.',
    locationId: locations[0].id,
    rating: 5,
    mediaCount: 3,
  },
  {
    id: '00000000-0000-4000-9000-000000000002',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-12'),
    caption: 'Six pastéis between the two of us. No regrets.',
    locationId: locations[1].id,
    rating: 5,
    mediaCount: 2,
  },
  {
    id: '00000000-0000-4000-9000-000000000003',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-13'),
    caption: 'Sunset, right on schedule.',
    locationId: locations[2].id,
    rating: 5,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000004',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-14'),
    caption: null,
    locationId: locations[3].id,
    mediaCount: 4,
  },
  {
    id: '00000000-0000-4000-9000-000000000005',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-15'),
    caption: 'Took the early train out to Sintra to beat the crowds.',
    locationId: locations[4].id,
    rating: 4,
    mediaCount: 3,
  },
  {
    // Custom name only (no pin), so it shows on the post but not the map
    id: '00000000-0000-4000-9000-000000000006',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-16'),
    caption: 'Last dinner at the tiny place around the corner from our Airbnb.',
    customLocationName: "Tia Rosa's kitchen",
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000007',
    tripId: trips[1].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-08-22'),
    caption: 'Port tasting by the river',
    customLocationName: 'Vila Nova de Gaia riverside',
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000008',
    tripId: trips[2].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-09-25'),
    caption: 'Obligatory Nyhavn photo.',
    locationId: locations[5].id,
    rating: 3,
    mediaCount: 2,
  },
  {
    id: '00000000-0000-4000-9000-000000000009',
    tripId: trips[2].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-09-26'),
    caption: 'Smørrebrød for lunch, every day.',
    locationId: locations[7].id,
    mediaCount: 3,
  },
  {
    id: '00000000-0000-4000-9000-000000000010',
    tripId: trips[2].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-09-26'),
    caption: 'Tivoli at night is something else.',
    locationId: locations[6].id,
    rating: 5,
    mediaCount: 2,
  },
  {
    id: '00000000-0000-4000-9000-000000000011',
    tripId: trips[3].id,
    ownerId: 'user_seed_alex',
    visitedOn: daysFromToday(-1),
    caption: 'Made it up the hill before the fog rolled in.',
    locationId: locations[4].id,
    rating: 5,
    mediaCount: 2,
  },
  {
    id: '00000000-0000-4000-9000-000000000012',
    tripId: trips[4].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-10-02'),
    caption: 'Everyone said to come here. Everyone was right.',
    locationId: locations[1].id,
    rating: 4,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000013',
    tripId: trips[4].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-10-03'),
    caption: 'Smaller than I expected, but the river views are great.',
    locationId: locations[0].id,
    rating: 3,
    mediaCount: 2,
  },
  {
    id: '00000000-0000-4000-9000-000000000014',
    tripId: trips[5].id,
    ownerId: 'user_seed_alex',
    visitedOn: new Date('2026-10-10'),
    caption: 'Ate three standing at the counter.',
    locationId: locations[1].id,
    rating: 4,
    mediaCount: 1,
  },
  {
    // On the pin above
    id: '00000000-0000-4000-9000-000000000015',
    tripId: trips[0].id,
    ownerId: 'user_seed_maya',
    visitedOn: new Date('2026-09-15'),
    caption: 'Scrambled down from Praia da Ursa. Had the cove to ourselves.',
    locationId: pins[0].id,
    rating: 5,
    mediaCount: 2,
  },
  // Porto (Alex) and Tokyo (Priya), for the map (MAP-2)
  {
    id: '00000000-0000-4000-9000-000000000016',
    tripId: trips[6].id,
    ownerId: 'user_seed_alex',
    visitedOn: new Date('2026-10-17'),
    caption: 'Sunset on the river. Every table on the quay was full.',
    locationId: '00000000-0000-4000-a000-000000000010',
    rating: 5,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000017',
    tripId: trips[6].id,
    ownerId: 'user_seed_alex',
    visitedOn: new Date('2026-10-17'),
    caption: 'The staircase is as good as everyone says. Book a slot.',
    locationId: '00000000-0000-4000-a000-000000000011',
    rating: 4,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000018',
    tripId: trips[6].id,
    ownerId: 'user_seed_alex',
    visitedOn: new Date('2026-10-18'),
    caption: 'Francesinha number one. Not the last.',
    locationId: '00000000-0000-4000-a000-000000000012',
    rating: 5,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000019',
    tripId: trips[6].id,
    ownerId: 'user_seed_alex',
    visitedOn: new Date('2026-10-19'),
    caption: 'Splurged on one night across the river.',
    locationId: '00000000-0000-4000-a000-000000000013',
    rating: 4,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000020',
    tripId: trips[7].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-11-01'),
    caption: 'Early morning before the crowds.',
    locationId: '00000000-0000-4000-a000-000000000014',
    rating: 5,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000021',
    tripId: trips[7].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-11-02'),
    caption: 'Tamagoyaki and tuna at 8am.',
    locationId: '00000000-0000-4000-a000-000000000015',
    rating: 5,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000022',
    tripId: trips[7].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-11-03'),
    caption: 'Wading through the water rooms.',
    locationId: '00000000-0000-4000-a000-000000000016',
    rating: 4,
    mediaCount: 1,
  },
  {
    id: '00000000-0000-4000-9000-000000000023',
    tripId: trips[7].id,
    ownerId: 'user_seed_priya',
    visitedOn: new Date('2026-11-05'),
    caption: 'The bar from the movie. Worth one drink.',
    locationId: '00000000-0000-4000-a000-000000000017',
    rating: 3,
    mediaCount: 1,
  },
];

// `hours` hours before now. Stories are timed from when the seed runs, so the
// active ones are always active and the expired one always expired.
function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

const DAY_HOURS = 24;

type SeedStory = {
  id: string;
  ownerId: string;
  tripId: string | null;
  text: string | null;
  locationId?: string;
  customLocationName?: string;
  keepOnTrip: boolean;
  createdAt: Date;
  // The day the story is from. Defaults to the day it was created.
  storyDate?: Date;
};

const stories: SeedStory[] = [
  {
    // On Alex's active trip, kept with "Add to trip". Photo from yesterday,
    // the trip's first day.
    id: '00000000-0000-4000-c000-000000000001',
    ownerId: 'user_seed_alex',
    tripId: trips[3].id,
    text: 'Pena Palace in the fog',
    locationId: locations[4].id,
    keepOnTrip: true,
    createdAt: hoursAgo(3),
    storyDate: daysFromToday(-1),
  },
  {
    // On Alex's active trip, not kept, so it goes after 24 hours
    id: '00000000-0000-4000-c000-000000000002',
    ownerId: 'user_seed_alex',
    tripId: trips[3].id,
    text: 'Coffee before the next hill',
    keepOnTrip: false,
    createdAt: hoursAgo(1),
  },
  {
    // No trip
    id: '00000000-0000-4000-c000-000000000003',
    ownerId: 'user_seed_priya',
    tripId: null,
    text: null,
    customLocationName: 'Back home',
    keepOnTrip: false,
    createdAt: hoursAgo(5),
  },
  {
    // Created 25 hours ago and not kept: expired, so it never shows in the
    // stories bar, and the cleanup job deletes it
    id: '00000000-0000-4000-c000-000000000004',
    ownerId: 'user_seed_maya',
    tripId: null,
    text: 'This one has expired',
    keepOnTrip: false,
    createdAt: hoursAgo(25),
  },
];

// Likes and saves (#49 INT-1). Only on published trips, since nobody else can
// see a draft. Maya's Lisbon posts get likes from both followers, and Priya's
// Copenhagen trip gets a couple back. Maya saves her own post too, which is
// allowed.
const postLikes = [
  { userId: 'user_seed_priya', postId: posts[0].id },
  { userId: 'user_seed_alex', postId: posts[0].id },
  { userId: 'user_seed_priya', postId: posts[1].id },
  { userId: 'user_seed_alex', postId: posts[2].id },
  { userId: 'user_seed_priya', postId: posts[4].id },
  { userId: 'user_seed_maya', postId: posts[7].id },
  { userId: 'user_seed_maya', postId: posts[9].id },
  { userId: 'user_seed_alex', postId: posts[9].id },
];

const tripSaves = [
  { userId: 'user_seed_priya', tripId: trips[0].id },
  { userId: 'user_seed_alex', tripId: trips[0].id },
  { userId: 'user_seed_maya', tripId: trips[2].id },
];

const postSaves = [
  { userId: 'user_seed_alex', postId: posts[1].id },
  { userId: 'user_seed_alex', postId: posts[4].id },
  { userId: 'user_seed_priya', postId: posts[2].id },
  { userId: 'user_seed_maya', postId: posts[8].id },
  { userId: 'user_seed_maya', postId: posts[5].id },
];

// Comments (#50 INT-2), on published trips. The first is a reply thread:
// Priya comments, Maya replies, and Alex replies to Maya's reply, which the
// API stores under Priya's comment with an @mention of Maya.
type SeedComment = {
  id: string;
  postId: string;
  authorId: string;
  body: string;
  parentCommentId?: string;
  replyToUserId?: string;
  createdAt: Date;
};

const comments: SeedComment[] = [
  {
    id: '00000000-0000-4000-d000-000000000001',
    postId: posts[0].id,
    authorId: 'user_seed_priya',
    body: 'How long was the queue? Thinking of going in December.',
    createdAt: new Date('2026-09-18T16:00:00Z'),
  },
  {
    id: '00000000-0000-4000-d000-000000000002',
    postId: posts[0].id,
    authorId: 'user_seed_maya',
    body: 'About 40 minutes at opening. Get there 15 minutes early!',
    parentCommentId: '00000000-0000-4000-d000-000000000001',
    createdAt: new Date('2026-09-18T16:20:00Z'),
  },
  {
    id: '00000000-0000-4000-d000-000000000003',
    postId: posts[0].id,
    authorId: 'user_seed_alex',
    body: 'Good tip, adding it to my list.',
    parentCommentId: '00000000-0000-4000-d000-000000000001',
    replyToUserId: 'user_seed_maya',
    createdAt: new Date('2026-09-18T17:05:00Z'),
  },
  {
    id: '00000000-0000-4000-d000-000000000004',
    postId: posts[1].id,
    authorId: 'user_seed_alex',
    body: 'Six is the correct number.',
    createdAt: new Date('2026-09-18T18:00:00Z'),
  },
  {
    id: '00000000-0000-4000-d000-000000000005',
    postId: posts[9].id,
    authorId: 'user_seed_maya',
    body: 'Tivoli at night is on my list now.',
    createdAt: new Date('2026-09-28T12:00:00Z'),
  },
];

// Shared trips (#131 COLLAB-1). Alex's Sintra draft is shared: Maya joined,
// Priya's invite is still pending, and both of them have added places to its
// bucket. Maya invited Alex to Porto, and he declined.
const SINTRA = '00000000-0000-4000-b000-000000000004';
const PORTO = '00000000-0000-4000-b000-000000000002';

const tripMembers = [
  { tripId: SINTRA, userId: 'user_seed_maya', joinedAt: hoursAgo(30) },
];

const tripInvites = [
  {
    id: '00000000-0000-4000-e000-000000000001',
    tripId: SINTRA,
    inviterId: 'user_seed_alex',
    inviteeId: 'user_seed_maya',
    status: 'accepted' as const,
    createdAt: hoursAgo(32),
    respondedAt: hoursAgo(30),
  },
  {
    id: '00000000-0000-4000-e000-000000000002',
    tripId: SINTRA,
    inviterId: 'user_seed_alex',
    inviteeId: 'user_seed_priya',
    status: 'pending' as const,
    createdAt: hoursAgo(5),
    respondedAt: null,
  },
  {
    id: '00000000-0000-4000-e000-000000000003',
    tripId: PORTO,
    inviterId: 'user_seed_maya',
    inviteeId: 'user_seed_alex',
    status: 'declined' as const,
    createdAt: hoursAgo(72),
    respondedAt: hoursAgo(70),
  },
];

const notifications = [
  {
    id: '00000000-0000-4000-f000-000000000001',
    recipientId: 'user_seed_maya',
    actorId: 'user_seed_alex',
    type: 'trip_invite' as const,
    tripId: SINTRA,
    inviteId: tripInvites[0].id,
    readAt: hoursAgo(30),
    createdAt: hoursAgo(32),
  },
  {
    id: '00000000-0000-4000-f000-000000000002',
    recipientId: 'user_seed_alex',
    actorId: 'user_seed_maya',
    type: 'trip_invite_accepted' as const,
    tripId: SINTRA,
    inviteId: null,
    readAt: null,
    createdAt: hoursAgo(30),
  },
  {
    id: '00000000-0000-4000-f000-000000000003',
    recipientId: 'user_seed_priya',
    actorId: 'user_seed_alex',
    type: 'trip_invite' as const,
    tripId: SINTRA,
    inviteId: tripInvites[1].id,
    readAt: null,
    createdAt: hoursAgo(5),
  },
  {
    id: '00000000-0000-4000-f000-000000000004',
    recipientId: 'user_seed_alex',
    actorId: 'user_seed_maya',
    type: 'trip_invite' as const,
    tripId: PORTO,
    inviteId: tripInvites[2].id,
    readAt: hoursAgo(70),
    createdAt: hoursAgo(72),
  },
];

const bucketItems = [
  {
    id: '00000000-0000-4000-6000-000000000001',
    tripId: SINTRA,
    // Pena Palace
    locationId: '00000000-0000-4000-a000-000000000005',
    addedById: 'user_seed_alex',
    note: 'Book the first entry slot, it gets packed by 11',
    createdAt: hoursAgo(31),
  },
  {
    id: '00000000-0000-4000-6000-000000000002',
    tripId: SINTRA,
    // Belém Tower, on the way back to Lisbon
    locationId: '00000000-0000-4000-a000-000000000001',
    addedById: 'user_seed_maya',
    note: null,
    createdAt: hoursAgo(29),
  },
];

const placeSaves = [
  // Nyhavn and Torvehallerne
  {
    userId: 'user_seed_maya',
    locationId: '00000000-0000-4000-a000-000000000006',
    createdAt: hoursAgo(48),
  },
  {
    userId: 'user_seed_maya',
    locationId: '00000000-0000-4000-a000-000000000008',
    createdAt: hoursAgo(20),
  },
  // LX Factory
  {
    userId: 'user_seed_priya',
    locationId: '00000000-0000-4000-a000-000000000004',
    createdAt: hoursAgo(10),
  },
];

async function main() {
  for (const user of users) {
    await prisma.user.upsert({
      where: { id: user.id },
      update: user,
      create: user,
    });
  }

  for (const follow of follows) {
    await prisma.follow.upsert({
      where: { followerId_followingId: follow },
      update: {},
      create: follow,
    });
  }

  for (const { id, ...location } of locations) {
    const data = { ...location, provider: 'mapbox' };
    await prisma.location.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  for (const { id, ...pin } of pins) {
    const data = { ...pin, provider: 'custom' };
    await prisma.location.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  for (const { id, ...trip } of trips) {
    await prisma.trip.upsert({
      where: { id },
      update: trip,
      create: { id, ...trip },
    });
  }

  for (const [index, { id, ownerId, mediaCount, ...post }] of posts.entries()) {
    const data = {
      ...post,
      locationId: post.locationId ?? null,
      customLocationName: post.customLocationName ?? null,
      rating: post.rating ?? null,
    };
    await prisma.post.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });

    // Media IDs are 8<post number>-<position>, e.g. ...-8001-000000000002
    const postNumber = String(index + 1).padStart(3, '0');
    for (let position = 0; position < mediaCount; position++) {
      const mediaId = `00000000-0000-4000-8${postNumber}-${String(position).padStart(12, '0')}`;
      const media = {
        postId: id,
        s3Key: `users/${ownerId}/posts/${mediaId}.jpg`,
        mediaType: 'image' as const,
        position,
        width: 1080,
        height: 1350,
      };
      await prisma.postMedia.upsert({
        where: { id: mediaId },
        update: media,
        create: { id: mediaId, ...media },
      });
    }
  }

  for (const { id, ...story } of stories) {
    const data = {
      ...story,
      s3Key: `users/${story.ownerId}/stories/${id}.jpg`,
      locationId: story.locationId ?? null,
      customLocationName: story.customLocationName ?? null,
      storyDate:
        story.storyDate ?? new Date(story.createdAt.toISOString().slice(0, 10)),
      // Set explicitly (normally the database default) to match createdAt
      expiresAt: new Date(
        story.createdAt.getTime() + DAY_HOURS * 60 * 60 * 1000,
      ),
    };
    await prisma.story.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  // Keyed by (user, post) or (user, trip), so rerunning skips existing rows
  await prisma.postLike.createMany({ data: postLikes, skipDuplicates: true });
  await prisma.tripSave.createMany({ data: tripSaves, skipDuplicates: true });
  await prisma.postSave.createMany({ data: postSaves, skipDuplicates: true });

  // In order, so each reply's parent is already there
  for (const { id, ...comment } of comments) {
    const data = {
      ...comment,
      parentCommentId: comment.parentCommentId ?? null,
      replyToUserId: comment.replyToUserId ?? null,
    };
    await prisma.comment.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  // Shared trips. Keyed rows skip duplicates; rows with an id are upserted.
  await prisma.tripMember.createMany({
    data: tripMembers,
    skipDuplicates: true,
  });
  for (const { id, ...invite } of tripInvites) {
    await prisma.tripInvite.upsert({
      where: { id },
      update: invite,
      create: { id, ...invite },
    });
  }
  for (const { id, ...notification } of notifications) {
    await prisma.notification.upsert({
      where: { id },
      update: notification,
      create: { id, ...notification },
    });
  }
  for (const { id, ...item } of bucketItems) {
    await prisma.tripBucketItem.upsert({
      where: { id },
      update: item,
      create: { id, ...item },
    });
  }
  await prisma.placeSave.createMany({ data: placeSaves, skipDuplicates: true });

  // The place totals are derived from the posts, so recompute them for every
  // seeded place rather than seeding them
  await prisma.$transaction((tx) =>
    refreshLocationRatings(
      tx,
      [...locations, ...pins].map((l) => l.id),
    ),
  );

  console.log(
    `Seeded ${users.length} users, ${follows.length} follows, ${locations.length} locations, ${pins.length} pins, ${trips.length} trips, ${posts.length} posts, ${stories.length} stories, ${postLikes.length} likes, ${tripSaves.length + postSaves.length} saves, ${comments.length} comments, ${tripMembers.length} trip members, ${tripInvites.length} invites, ${notifications.length} notifications, ${bucketItems.length} bucket places, ${placeSaves.length} saved places`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
