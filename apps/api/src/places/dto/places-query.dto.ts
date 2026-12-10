import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type {
  LocationCategory,
  PlaceAutocompleteQuery,
  PlaceCategoryQuery,
  PlaceSearchScope,
} from 'shared-types';
import { LOCATION_CATEGORIES } from '../../locations/location-category';

// Query params arrive as strings. Blank becomes NaN, so @IsNumber rejects it
// rather than it silently meaning 0 (the equator).
const NumberParam = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim() === ''
        ? NaN
        : Number(value)
      : value,
  );

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// A Google place ID ("ChIJ...", LOC-6 #261), a Geoapify place_id (hex) or an
// OpenStreetMap ID like "w314752241" (geoapify-mapping.ts stablePlaceId).
// Checked so only IDs of those shapes reach a provider; placeProviderOf
// (google-mapping.ts) tells them apart.
export const PLACE_ID_PATTERN =
  /^(?:[nwr]\d{1,20}|[0-9a-f]{16,256}|[A-Za-z0-9_-]{16,300})$/;

// A Google autocomplete session token: URL-safe, at most 36 characters
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,36}$/;

export class PlaceAutocompleteQueryDto implements PlaceAutocompleteQuery {
  // DOC-1: search waits for 2 characters
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) q!: string;

  @IsOptional() @IsIn(['poi', 'area']) scope?: PlaceSearchScope;
  @IsOptional() @IsIn(LOCATION_CATEGORIES) category?: LocationCategory;

  @IsOptional() @NumberParam() @IsNumber() @Min(-180) @Max(180) west?: number;
  @IsOptional() @NumberParam() @IsNumber() @Min(-90) @Max(90) south?: number;
  @IsOptional() @NumberParam() @IsNumber() @Min(-180) @Max(180) east?: number;
  @IsOptional() @NumberParam() @IsNumber() @Min(-90) @Max(90) north?: number;

  @IsOptional() @NumberParam() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional()
  @NumberParam()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
  @IsOptional() @NumberParam() @IsNumber() @Min(1) @Max(1000) radiusKm?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;

  @IsOptional()
  @IsString()
  @Matches(SESSION_TOKEN_PATTERN)
  sessionToken?: string;
}

export class PlaceDetailsQueryDto {
  @IsString() @Matches(PLACE_ID_PATTERN) id!: string;
  @IsOptional()
  @IsString()
  @Matches(SESSION_TOKEN_PATTERN)
  sessionToken?: string;
}

export class PlaceCategoryQueryDto implements PlaceCategoryQuery {
  @IsIn(LOCATION_CATEGORIES) category!: LocationCategory;
  @NumberParam() @IsNumber() @Min(-180) @Max(180) west!: number;
  @NumberParam() @IsNumber() @Min(-90) @Max(90) south!: number;
  @NumberParam() @IsNumber() @Min(-180) @Max(180) east!: number;
  @NumberParam() @IsNumber() @Min(-90) @Max(90) north!: number;
}

export class GeocodeQueryDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) q!: string;
}
