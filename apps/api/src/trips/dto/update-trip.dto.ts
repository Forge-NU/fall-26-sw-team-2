import {
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';
import { DATE_ONLY } from '../../common/dates';
import { Trim } from '../../common/trim';
import { CharLength } from '../../common/char-length';

// Every field is optional. locationId and coverMediaId can be cleared with
// null; the rest reject null.
export class UpdateTripDto {
  @ValidateIf((_, value) => value !== undefined)
  @Trim()
  @IsString()
  @CharLength(1, 100)
  title?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Trim()
  @IsString()
  @CharLength(1, 100)
  destination?: string;

  @IsOptional()
  @IsUUID('all')
  locationId?: string | null;

  // The trip photo (#163): one of this trip's post photos, or null to go back
  // to the first post's first photo. The service checks it's on this trip.
  @IsOptional()
  @IsUUID('all')
  coverMediaId?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Matches(DATE_ONLY, { message: 'startDate must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  startDate?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Matches(DATE_ONLY, { message: 'endDate must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  endDate?: string;
}
