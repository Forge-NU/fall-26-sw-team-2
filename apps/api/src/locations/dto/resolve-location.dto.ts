import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidationArguments,
  registerDecorator,
} from 'class-validator';
import type { LocationCategory } from 'shared-types';
import { LOCATION_CATEGORIES } from '../location-category';
import {
  PLACE_ID_PATTERN,
  SESSION_TOKEN_PATTERN,
} from '../../places/dto/places-query.dto';

// The fields each kind takes besides `kind`. Anything else is rejected
// rather than silently dropped: a place is only its ID (the API looks up the
// rest, LOC-4 #217), a custom location only a name, a pin a name and a point.
const FIELDS_BY_KIND: Record<string, readonly string[]> = {
  place: ['placeId', 'category', 'sessionToken'],
  custom: ['name'],
  pin: ['name', 'latitude', 'longitude', 'category'],
};
const ALL_FIELDS = [
  'placeId',
  'name',
  'latitude',
  'longitude',
  'category',
  'sessionToken',
] as const;

// Kinds whose name follows the custom name rule. A pin uses the same rule as
// posts.custom_location_name, so picking "Drop a pin" or "Just the name"
// never changes which names are allowed.
const CUSTOM_NAME_KINDS: unknown[] = ['custom', 'pin'];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

function notAllowed(kind: unknown): readonly string[] {
  const allowed = FIELDS_BY_KIND[kind as string];
  return allowed ? ALL_FIELDS.filter((f) => !allowed.includes(f)) : [];
}

function OnlyFieldsForKind() {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'onlyFieldsForKind',
      target: object.constructor,
      propertyName,
      validator: {
        validate(kind: unknown, args: ValidationArguments) {
          const dto = args.object as Record<string, unknown>;
          return notAllowed(kind).every((field) => dto[field] === undefined);
        },
        defaultMessage: (args: ValidationArguments) => {
          const fields = notAllowed(args.value).join(', ');
          if (args.value === 'pin')
            return `pins only take a name, latitude, longitude and category; remove ${fields}`;
          if (args.value === 'place')
            return `places only take a placeId and category; remove ${fields}`;
          return `custom locations only take a name; remove ${fields}`;
        },
      },
    });
  };
}

// Matches posts.custom_location_name, VARCHAR(100).
// (@ValidateIf would skip every check on the property, not just this one.) Counts code points
// like Postgres VARCHAR does; class-validator's maxLength counts emoji such
// as '❤️' (two code points) as one.
const CUSTOM_NAME_MAX_LENGTH = 100;

function MaxLengthForCustomName(max: number) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'maxLengthForCustomName',
      target: object.constructor,
      propertyName,
      validator: {
        validate(name: unknown, args: ValidationArguments) {
          const dto = args.object as Record<string, unknown>;
          return (
            !CUSTOM_NAME_KINDS.includes(dto['kind']) ||
            (typeof name === 'string' && [...name].length <= max)
          );
        },
        defaultMessage: () =>
          `name must be shorter than or equal to ${max} characters`,
      },
    });
  };
}

const isPlace = (dto: ResolveLocationDto) => dto.kind === 'place';
const hasName = (dto: ResolveLocationDto) => dto.kind !== 'place';
const isPin = (dto: ResolveLocationDto) => dto.kind === 'pin';

export class ResolveLocationDto {
  @IsIn(['place', 'custom', 'pin'])
  @OnlyFieldsForKind()
  kind!: 'place' | 'custom' | 'pin';

  @ValidateIf(hasName)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLengthForCustomName(CUSTOM_NAME_MAX_LENGTH)
  name?: string;

  @ValidateIf(isPlace)
  @IsString()
  @Matches(PLACE_ID_PATTERN)
  placeId?: string;

  // The Google autocomplete session the place came from (LOC-6 #261): the
  // details call that creates the row ends it
  @IsOptional()
  @IsString()
  @Matches(SESSION_TOKEN_PATTERN)
  sessionToken?: string;

  @ValidateIf(isPin)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ValidateIf(isPin)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  // Only used when this request creates the row: first write wins, so a
  // place's category never changes after that (MAP-2)
  @IsOptional()
  @IsIn(LOCATION_CATEGORIES)
  category?: LocationCategory | null;
}
