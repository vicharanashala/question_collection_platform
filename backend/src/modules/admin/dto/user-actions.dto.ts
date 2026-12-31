import { IsString, IsOptional, IsIn, IsDateString, IsNotEmpty, MinLength, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class SuspendUserDto {
  @IsString()
  @IsIn(['suspend', 'ban'])
  action: 'suspend' | 'ban';

  @IsOptional()
  @IsString()
  reason?: string;

  /** ISO-8601 date-time — required for suspend, ignored for ban */
  @IsOptional()
  @IsDateString()
  suspendedUntil?: string;
}

export class UserActionsDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class RejectUserDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Rejection reason is required' })
  @MinLength(3, { message: 'Rejection reason must be at least 3 characters' })
  @MaxLength(500)
  reason: string;
}

export class UpdateUserDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsIn(['farmer', 'fpo', 'student', 'volunteer', 'ngo'])
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  block?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  village?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  languagePreference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  farmSize?: string;
}