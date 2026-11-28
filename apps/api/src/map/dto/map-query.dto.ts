import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  LocationCategory,
  MapAudience,
  MapFilterQuery,
  MapPinsQuery,
} from 'shared-types';
import { LOCATION_CATEGORIES } from '../../locations/location-category';
import { PaginationQueryDto } from '../../common/pagination';

// Query params arrive as strings. Number('') is 0, so a blank bound would
// silently mean the equator or the prime meridian; blanks become NaN instead
// so @IsNumber rejects them.
const NumberParam = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim() === ''
        ? NaN
        : Number(value)
      : value,
  );

const AUDIENCES: MapAudience[] = ['everyone', 'friends', 'me'];

// For a location's page: whose posts count, so its rating and post count
// match the pin that was tapped
export class LocationFilterQueryDto implements Omit<
  MapFilterQuery,
  'category'
> {
  @IsOptional() @IsIn(AUDIENCES) audience?: MapAudience;
  @IsOptional() @IsString() @MaxLength(255) userId?: string;
}

export class MapPinsQueryDto
  extends LocationFilterQueryDto
  implements MapPinsQuery
{
  @IsOptional() @IsIn(LOCATION_CATEGORIES) category?: LocationCategory;

  @NumberParam() @IsNumber() @Min(-90) @Max(90) north!: number;
  @NumberParam() @IsNumber() @Min(-90) @Max(90) south!: number;
  @NumberParam() @IsNumber() @Min(-180) @Max(180) east!: number;
  @NumberParam() @IsNumber() @Min(-180) @Max(180) west!: number;
}

export class LocationLookupQueryDto extends LocationFilterQueryDto {
  @IsString() @MaxLength(256) mapboxId!: string;
}

// A location's posts and trips: the filters, plus ?cursor=&limit=
export class LocationListQueryDto
  extends PaginationQueryDto
  implements Omit<MapFilterQuery, 'category'>
{
  @IsOptional() @IsIn(AUDIENCES) audience?: MapAudience;
  @IsOptional() @IsString() @MaxLength(255) userId?: string;
}
