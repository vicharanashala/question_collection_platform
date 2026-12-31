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

  /** Auto-assigned sequentially by the server (1.0 → 1.1 → ... → 1.9 → 2.0). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;

  /** Fixed by document type ("Terms of Service" or "Privacy Policy"). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsDateString()
  effectiveDate: string;

  @IsNotEmpty({ message: "Summary of changes is required" })
  @IsString()
  @MaxLength(2000)
  summaryOfChanges: string;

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
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsNotEmpty({ message: "Summary of changes cannot be empty" })
  @IsString()
  @MaxLength(2000)
  summaryOfChanges?: string;

  @IsOptional()
  @IsBoolean()
  requiresReconsent?: boolean;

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
