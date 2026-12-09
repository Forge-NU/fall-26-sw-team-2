import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GooglePlaceNotFoundError } from '../places/google-places.client';
import { PlacesService } from '../places/places.service';
import { PrismaService } from '../prisma/prisma.service';
import { GOOGLE_PROVIDER } from './custom-locations';

const DAY_MS = 24 * 60 * 60 * 1000;

// Google's terms allow keeping a place's coordinates for up to 30 days
// (LOC-7 #262). Refresh from day 27, so three days of failed runs still
// leave time; clear whatever reaches 30.
export const REFRESH_AFTER_DAYS = 27;
export const COORDINATES_MAX_DAYS = 30;

// Places refreshed per run. The job runs hourly, so this covers 4,800 places
// a day, and each place needs one call a month (Essentials, 10,000 free).
export const REFRESH_BATCH_SIZE = 200;

export type CoordinatesRefreshResult = {
  refreshed: number;
  unavailable: number;
  failed: number;
  cleared: number;
};

/**
 * Keeps Google rows inside Google's 30-day limit on coordinates (LOC-7
 * #262). Run by the hourly cleanup task (stories/cleanup.main.ts).
 */
@Injectable()
export class GoogleCoordinatesService {
  private readonly logger = new Logger(GoogleCoordinatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly places: PlacesService,
  ) {}

  async run(
    now = new Date(),
    batchSize = REFRESH_BATCH_SIZE,
  ): Promise<CoordinatesRefreshResult> {
    const result = await this.refresh(now, batchSize);
    const cleared = await this.clearExpired(now);
    this.logger.log(
      `Google coordinates: ${result.refreshed} refreshed, ${result.unavailable} no longer at Google, ${result.failed} failed, ${cleared} cleared after ${COORDINATES_MAX_DAYS} days`,
    );
    return { ...result, cleared };
  }

  /**
   * Re-fetches the coordinates of Google rows fetched 27+ days ago, oldest
   * first. A place Google no longer knows keeps its row (its posts still
   * work) and is marked unavailable. Stops early when Google is unavailable
   * (daily cap, bad key), so the rest wait for the next run.
   */
  async refresh(
    now: Date,
    batchSize: number,
  ): Promise<Omit<CoordinatesRefreshResult, 'cleared'>> {
    const due = await this.prisma.location.findMany({
      where: {
        provider: GOOGLE_PROVIDER,
        unavailableAt: null,
        latitude: { not: null },
        coordinatesFetchedAt: {
          lte: new Date(now.getTime() - REFRESH_AFTER_DAYS * DAY_MS),
        },
      },
      select: { id: true, providerPlaceId: true },
      orderBy: { coordinatesFetchedAt: 'asc' },
      take: batchSize,
    });

    const result = { refreshed: 0, unavailable: 0, failed: 0 };
    for (const row of due) {
      try {
        const point = await this.places.googlePoint(row.providerPlaceId);
        await this.prisma.location.update({
          where: { id: row.id },
          data: {
            latitude: point.latitude,
            longitude: point.longitude,
            coordinatesFetchedAt: new Date(),
          },
        });
        result.refreshed += 1;
      } catch (e) {
        if (e instanceof GooglePlaceNotFoundError) {
          await this.prisma.location.update({
            where: { id: row.id },
            data: { unavailableAt: new Date() },
          });
          result.unavailable += 1;
        } else if (e instanceof ServiceUnavailableException) {
          this.logger.warn(
            'Google Places is unavailable; the remaining refreshes wait for the next run',
          );
          break;
        } else {
          result.failed += 1;
        }
      }
    }
    return result;
  }

  /**
   * Clears Google coordinates older than 30 days that couldn't be refreshed
   * (failures, a place Google removed). The place drops off the map and out
   * of distance search; resolving it again fetches new ones.
   */
  async clearExpired(now: Date): Promise<number> {
    const { count } = await this.prisma.location.updateMany({
      where: {
        provider: GOOGLE_PROVIDER,
        latitude: { not: null },
        coordinatesFetchedAt: {
          lte: new Date(now.getTime() - COORDINATES_MAX_DAYS * DAY_MS),
        },
      },
      data: { latitude: null, longitude: null },
    });
    return count;
  }
}
