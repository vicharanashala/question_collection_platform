import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export class DeleteMyAccountDto {
  /** User must explicitly type "DELETE" to confirm irreversible account erasure. */
  @IsNotEmpty({ message: 'Please type "DELETE" to confirm account deletion.' })
  @IsString()
  @MaxLength(32)
  confirmationText: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RunRetentionPurgeDto {
  /** When true, computes exact counts of records due for purge without modifying any data. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
