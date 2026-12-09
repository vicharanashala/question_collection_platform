import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import {
  LegalDocumentStatus,
  LegalDocumentType,
} from "../../../shared/classes/enums";

export class LegalSectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  id?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  title: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(15000)
  body: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  order?: number;
}

export class CreateLegalDocumentDto {
  @IsEnum(LegalDocumentType)
  type: LegalDocumentType;

  @IsNotEmpty()
  @IsString()
  @MaxLength(40)
  version: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  title: string;

  @IsDateString()
  effectiveDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summaryOfChanges?: string;

  @IsOptional()
  @IsBoolean()
  requiresReconsent?: boolean;

  /** Optional ID of an existing document whose sections should be cloned into this new draft. */
  @IsOptional()
  @IsString()
  cloneFromId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LegalSectionDto)
  sections?: LegalSectionDto[];
}

export class UpdateLegalDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summaryOfChanges?: string | null;

  @IsOptional()
  @IsBoolean()
  requiresReconsent?: boolean;

  /** Optional: when updating a published version in-place, send update notification emails to users. */
  @IsOptional()
  @IsBoolean()
  notifyUsersByEmail?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LegalSectionDto)
  sections?: LegalSectionDto[];
}

export class PublishLegalDocumentDto {
  @IsOptional()
  @IsBoolean()
  requiresReconsent?: boolean;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summaryOfChanges?: string;

  /** Defaults to true on publish so users with linked emails are notified of policy updates. */
  @IsOptional()
  @IsBoolean()
  notifyUsersByEmail?: boolean;
}

export class ListLegalDocumentsQueryDto {
  @IsOptional()
  @IsEnum(LegalDocumentType)
  type?: LegalDocumentType;

  @IsOptional()
  @IsEnum(LegalDocumentStatus)
  status?: LegalDocumentStatus;
}

export class AcceptLegalDocumentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(LegalDocumentType, { each: true })
  types: LegalDocumentType[];
}
