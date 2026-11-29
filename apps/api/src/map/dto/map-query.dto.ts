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
  LocationPeopleQuery,
  LocationPeopleSort,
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

// The map's filters. A location's page takes the same ones, so the app can
// send the tapped pin's filters as they are: audience and userId decide whose
// posts count, and category is accepted but ignored there, since every post at
// a place shares the place's category.
export class LocationFilterQueryDto implements MapFilterQuery {
  @IsOptional() @IsIn(AUDIENCES) audience?: MapAudience;
  @IsOptional() @IsString() @MaxLength(255) userId?: string;
  @IsOptional() @IsIn(LOCATION_CATEGORIES) category?: LocationCategory;
}

export class MapPinsQueryDto
  extends LocationFilterQueryDto
  implements MapPinsQuery
{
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
  implements MapFilterQuery
{
  @IsOptional() @IsIn(AUDIENCES) audience?: MapAudience;
  @IsOptional() @IsString() @MaxLength(255) userId?: string;
  @IsOptional() @IsIn(LOCATION_CATEGORIES) category?: LocationCategory;
}

// A location's people: the filters, plus how to order them
export class LocationPeopleQueryDto
  extends LocationFilterQueryDto
  implements LocationPeopleQuery
{
  @IsOptional()
  @IsIn(['saves', 'reviews'])
  sort?: LocationPeopleSort;
}
