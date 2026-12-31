import { IsEnum } from 'class-validator';
import { ReportPriority, ReportStatus } from '../../../shared/classes/enums';

export class UpdateReportStatusDto {
  @IsEnum(ReportStatus)
  status: ReportStatus;
}

export class UpdateReportPriorityDto {
  @IsEnum(ReportPriority)
  priority: ReportPriority;
}
