import { IsOptional, IsString, IsUUID, ValidateIf } from 'class-validator';
import { CharLength } from '../../common/char-length';
import { Trim } from '../../common/trim';

// Up to 280 characters, counted the way Postgres's varchar(280) counts them
export const MAX_BUCKET_NOTE_LENGTH = 280;

// Body of POST /api/trips/:id/bucket (CreateBucketItemRequest). The note is
// trimmed, and an empty one is stored as no note.
export class CreateBucketItemDto {
  @IsUUID('all')
  locationId!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @CharLength(0, MAX_BUCKET_NOTE_LENGTH)
  note?: string | null;
}

// Body of PATCH /api/bucket-items/:id (UpdateBucketItemRequest). null or an
// empty note clears it.
export class UpdateBucketItemDto {
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @IsString()
  @CharLength(0, MAX_BUCKET_NOTE_LENGTH)
  note!: string | null;
}
