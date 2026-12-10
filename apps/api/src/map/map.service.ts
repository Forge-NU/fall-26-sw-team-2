import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Location } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toUserSummary, userSummarySelect } from '../common/user-summary';
import { PostsService } from '../posts/posts.service';
import { TripsService } from '../trips/trips.service';
import {
  LocationSaveRelations,
  locationSaveInclude,
  placeKey,
  toLocation,
} from '../locations/locations.service';
import { toLocationRating } from '../locations/location-ratings';
import { CUSTOM_PROVIDER } from '../locations/custom-locations';
import { PaginationQueryDto } from '../common/pagination';
import type {
  PinnedLocation,
  LocationDetailResponse,
  LocationPeopleResponse,
  LocationPhotosResponse,
  MapClusterPin,
  MapPinsResponse,
  MapPlacePin,
  PaginatedResponse,
  PostResponse,
  TripResponse,
} from 'shared-types';
import { MapFilter, mapFilterSql, mapTripWhere } from './map-filter';
import { MAX_MAP_PINS, gridFor } from './map-viewport';
import {
  CellRow,
  PersonRow,
  PlaceRow,
  buildClustersSql,
  buildPeopleSql,
  buildPlacesSql,
} from './map-query';
import {
  LocationFilterQueryDto,
  LocationListQueryDto,
  LocationPeopleQueryDto,
  MapPinsQueryDto,
} from './dto/map-query.dto';

// The place sheet shows the first few of each (MAP-3 #47)
const TOP_PHOTOS = 10;
const TOP_PEOPLE = 20;

const ratingOf = (row: { rated: number; rating_sum: number }) =>
  toLocationRating({ ratingCount: row.rated, ratingSum: row.rating_sum });

// The map (MAP-2 #46). Rules: docs/architecture/map.md. The rules for which
// posts count are in map-filter.ts, and the viewport and grid in
// map-viewport.ts.
@Injectable()
export class MapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posts: PostsService,
    private readonly trips: TripsService,
    private readonly storage: StorageService,
  ) {}

  /**
   * The pins in a viewport: one per place with matching posts, or grid
   * clusters once there are more places than MAX_MAP_PINS. Either way at
   * most MAX_MAP_PINS pins, and the counting and clustering happen in SQL.
   */
  async pins(
    viewerId: string,
    query: MapPinsQueryDto,
  ): Promise<MapPinsResponse> {
    if (query.north < query.south) {
      throw new BadRequestException("north can't be below south");
    }
    const filter = toFilter(query);
    const bounds = {
      north: query.north,
      south: query.south,
      east: query.east,
      west: query.west,
    };
    // One more than the cap, to tell whether it's over
    const places = await this.prisma.$queryRaw<PlaceRow[]>(
      buildPlacesSql(viewerId, filter, bounds),
    );

    if (places.length <= MAX_MAP_PINS) {
      return {
        pins: await this.placePins(viewerId, places),
        clustered: false,
        totals: {
          locationCount: places.length,
          postCount: places.reduce((sum, row) => sum + row.post_count, 0),
        },
      };
    }

    // Too many places: group them by grid cell instead
    const { zoom, cell } = gridFor(bounds);
    const cells = await this.prisma.$queryRaw<CellRow[]>(
      buildClustersSql(viewerId, filter, bounds, cell),
    );

    // A cell with one place is shown as that place
    const singles = cells.filter((c) => c.location_count === 1);
    const placePins = new Map(
      (
        await this.placePins(
          viewerId,
          singles.map((c) => ({
            id: c.first_id,
            post_count: c.post_count,
            rated: c.rated,
            rating_sum: c.rating_sum,
          })),
        )
      ).map((pin) => [pin.location.id, pin]),
    );
    const pins = cells.flatMap((c): (MapPlacePin | MapClusterPin)[] => {
      if (c.location_count === 1) {
        const pin = placePins.get(c.first_id);
        return pin ? [pin] : [];
      }
      return [
        {
          kind: 'cluster',
          id: `${zoom}:${c.cx}:${c.cy}`,
          latitude: c.latitude,
          longitude: c.longitude,
          locationCount: c.location_count,
          postCount: c.post_count,
          rating: ratingOf(c),
          bounds: {
            north: c.north,
            south: c.south,
            east: c.east,
            west: c.west,
          },
        },
      ];
    });

    return {
      pins,
      clustered: true,
      totals: {
        locationCount: cells[0]?.total_locations ?? 0,
        postCount: cells[0]?.total_posts ?? 0,
      },
    };
  }

  // A place's page. rating and postCount follow the filters, like its pin.
  async detail(
    viewerId: string,
    id: string,
    query: LocationFilterQueryDto,
  ): Promise<LocationDetailResponse> {
    const location = await this.prisma.location.findUnique({
      where: { id },
      include: locationSaveInclude(viewerId),
    });
    if (!location) {
      throw new NotFoundException('Location not found');
    }
    return this.toDetail(viewerId, location, toPageFilter(query));
  }

  // A place from search someone has already tagged, so the app can tell a
  // place that's already on Yuji from a new one. Never creates a row.
  async lookup(
    viewerId: string,
    placeId: string,
    query: LocationFilterQueryDto,
  ): Promise<LocationDetailResponse> {
    const location = await this.prisma.location.findUnique({
      where: placeKey(placeId),
      include: locationSaveInclude(viewerId),
    });
    if (!location) {
      throw new NotFoundException('Location not found');
    }
    return this.toDetail(viewerId, location, toPageFilter(query));
  }

  async listPosts(
    viewerId: string,
    id: string,
    query: LocationListQueryDto,
  ): Promise<PaginatedResponse<PostResponse>> {
    const filter = toPageFilter(query);
    await this.assertPageVisible(viewerId, id, filter);
    return this.posts.listForLocation(
      viewerId,
      id,
      mapTripWhere(viewerId, filter),
      listName('location-posts', id, filter),
      pageQuery(query),
    );
  }

  async listTrips(
    viewerId: string,
    id: string,
    query: LocationListQueryDto,
  ): Promise<PaginatedResponse<TripResponse>> {
    const filter = toPageFilter(query);
    await this.assertPageVisible(viewerId, id, filter);
    return this.trips.listForLocation(
      viewerId,
      id,
      mapTripWhere(viewerId, filter),
      listName('location-trips', id, filter),
      pageQuery(query),
    );
  }

  // The place's most-saved posts, for the sheet's photos
  async photos(
    viewerId: string,
    id: string,
    query: LocationFilterQueryDto,
  ): Promise<LocationPhotosResponse> {
    const filter = toPageFilter(query);
    await this.assertPageVisible(viewerId, id, filter);
    return {
      items: await this.posts.topForLocation(
        viewerId,
        id,
        mapTripWhere(viewerId, filter),
        TOP_PHOTOS,
      ),
    };
  }

  // The people with matching posts here, with their saves and reviews here
  async people(
    viewerId: string,
    id: string,
    query: LocationPeopleQueryDto,
  ): Promise<LocationPeopleResponse> {
    const filter = toPageFilter(query);
    await this.assertPageVisible(viewerId, id, filter);
    const rows = await this.prisma.$queryRaw<PersonRow[]>(
      buildPeopleSql(viewerId, filter, id, query.sort ?? 'saves', TOP_PEOPLE),
    );
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((row) => row.owner_id) } },
      select: userSummarySelect,
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    const items = await Promise.all(
      rows.flatMap((row) => {
        const user = byId.get(row.owner_id);
        if (!user) return [];
        return [
          toUserSummary(user, this.storage).then((summary) => ({
            user: summary,
            saveCount: row.save_count,
            reviewCount: row.review_count,
            postCount: row.post_count,
            trip: { id: row.trip_id, title: row.trip_title },
          })),
        ];
      }),
    );
    return { items };
  }

  private async placePins(
    viewerId: string,
    rows: PlaceRow[],
  ): Promise<MapPlacePin[]> {
    if (rows.length === 0) return [];
    const locations = await this.prisma.location.findMany({
      where: { id: { in: rows.map((row) => row.id) } },
      include: locationSaveInclude(viewerId),
    });
    const byId = new Map(locations.map((l) => [l.id, l]));
    // In the query's order. A place deleted in between is skipped.
    return rows.flatMap((row) => {
      const found = byId.get(row.id);
      if (!found) return [];
      // A Google place whose coordinates expired in between (LOC-7) is off
      // the map
      const location = toLocation(found);
      if (location.latitude === null || location.longitude === null) return [];
      return [
        {
          kind: 'place' as const,
          location: location as PinnedLocation,
          postCount: row.post_count,
          rating: ratingOf(row),
        },
      ];
    });
  }

  private async toDetail(
    viewerId: string,
    location: Location & LocationSaveRelations,
    filter: MapFilter,
  ): Promise<LocationDetailResponse> {
    const [counts] = await this.prisma.$queryRaw<Omit<PlaceRow, 'id'>[]>`
      SELECT count(*)::int AS post_count, count(p.rating)::int AS rated,
        coalesce(sum(p.rating), 0)::int AS rating_sum
      FROM posts p
      JOIN trips t ON t.id = p.trip_id
      JOIN locations l ON l.id = p.location_id
      WHERE p.location_id = ${location.id}::uuid AND ${mapFilterSql(viewerId, filter)}`;
    // A dropped pin is only as public as its post
    if (location.provider === CUSTOM_PROVIDER && counts.post_count === 0) {
      throw new NotFoundException('Location not found');
    }
    return {
      ...toLocation(location),
      rating: ratingOf(counts),
      postCount: counts.post_count,
    };
  }

  // 404 for a place that doesn't exist, or a dropped pin with no matching
  // post. A place from search with none just has empty lists.
  private async assertPageVisible(
    viewerId: string,
    id: string,
    filter: MapFilter,
  ): Promise<void> {
    const location = await this.prisma.location.findUnique({
      where: { id },
      select: { provider: true },
    });
    const hidden =
      !location ||
      (location.provider === CUSTOM_PROVIDER &&
        (await this.prisma.post.count({
          where: { locationId: id, trip: mapTripWhere(viewerId, filter) },
        })) === 0);
    if (hidden) {
      throw new NotFoundException('Location not found');
    }
  }
}

function toFilter(query: LocationFilterQueryDto): MapFilter {
  return {
    audience: query.audience ?? 'everyone',
    userId: query.userId,
    category: query.category,
  };
}

// A location's page ignores category: every post at a place shares the
// place's category, so it would either change nothing or hide them all. The
// app can still send the tapped pin's filters unchanged.
function toPageFilter(query: LocationFilterQueryDto): MapFilter {
  return { ...toFilter(query), category: undefined };
}

// The cursor's list names the filters too, so a cursor from one filter is
// rejected on another (common/pagination.ts)
function listName(kind: string, id: string, filter: MapFilter): string {
  return `${kind}:${id}:${filter.audience}:${filter.userId ?? ''}`;
}

function pageQuery(query: LocationListQueryDto): PaginationQueryDto {
  return { cursor: query.cursor, limit: query.limit };
}
