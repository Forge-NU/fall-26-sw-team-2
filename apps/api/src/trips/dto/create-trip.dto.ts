import {
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { DATE_ONLY } from '../../common/dates';
import { Trim } from '../../common/trim';
import { CharLength } from '../../common/char-length';

export class CreateTripDto {
  @Trim()
  @IsString()
  @CharLength(1, 100)
  title: string;

  @Trim()
  @IsString()
  @CharLength(1, 100)
  destination: string;

  // The place picked in New trip (#163), from POST /api/locations/resolve.
  // The service checks it's a place from search, not a dropped pin.
  @IsOptional()
  @IsUUID('all')
  locationId?: string | null;

  @Matches(DATE_ONLY, { message: 'startDate must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  startDate: string;

  @Matches(DATE_ONLY, { message: 'endDate must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  endDate: string;
}
