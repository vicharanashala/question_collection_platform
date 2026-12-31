import { IsString, IsIn, IsOptional, IsInt, Min, Max, IsDateString, IsArray } from 'class-validator';
import { AnveshanScope } from '../../../shared/utils/anveshan-mode.util';
import { TESTER_FILTER_VALUES, type TesterFilter } from '../../../shared/utils/tester.util';
import { Transform } from 'class-transformer';

export class ListReviewQueueDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) => parseInt(value, 10))
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => parseInt(value, 10))
  limit?: number = 20;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  domain?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      return value.split(',').map((s: string) => s.trim()).filter(Boolean);
    }
    if (Array.isArray(value)) return value.map((s: string) => s.trim()).filter(Boolean);
    return value;
  })
  @IsIn(['pending', 'held', 'approved', 'rejected'], { each: true })
  status?: string[];

  @IsOptional()
  @IsString()
  sortBy?: 'submittedAt' | 'state' | 'reviewedAt' | 'createdAt';

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  @Transform(({ value }) => (value === 'true' ? 'ASC' : value === 'false' ? 'DESC' : value))
  sortOrder?: 'ASC' | 'DESC';

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

  /** Submitter type filter, based on the question's Anveshan flag. */
  @IsOptional()
  @IsIn(['anveshan', 'regular'])
  userType?: 'anveshan' | 'regular';

  /** Staff filter: only tester accounts, or everything except tester accounts. */
  @IsOptional()
  @IsIn(TESTER_FILTER_VALUES)
  tester?: TesterFilter;

  /** Staff Anveshan mode: only Anveshan users or everyone except them. */
  @AnveshanScope()
  anveshanScope?: AnveshanScope;
}

export class ReviewActionDto {
  @IsString()
  @IsIn(['approve', 'reject', 'hold', 'request_info'])
  action: 'approve' | 'reject' | 'hold' | 'request_info';

  /** Required when action is 'reject'; reason for rejection */
  @IsOptional()
  @IsString()
  reason?: string;

  /** Required when action is 'hold'; reason for holding */
  @IsOptional()
  @IsString()
  heldReason?: string;
}

export class HoldQuestionDto {
  @IsString()
  reason: string;
}