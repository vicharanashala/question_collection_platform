import { Logger, Module, forwardRef } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DbModule } from "../../shared/database/db.module";
import { CacheModule } from "../../shared/database/cache/cache.module";
import { UserSchema } from "../../shared/database/mongodb/schemas/user.schema";
import {
  DeletedUserHold,
  DeletedUserHoldSchema,
} from "../../shared/database/mongodb/schemas/deleted-user-hold.schema";
import { QuestionSchema } from "../../shared/database/mongodb/schemas/question.schema";
import { FinalQuestionSchema } from "../../shared/database/mongodb/schemas/final-question.schema";
import { AgriEntitySchema } from "../../shared/database/mongodb/schemas/agri-entity.schema";
import { UserPaymentDetailSchema } from "../../shared/database/mongodb/schemas/user-payment-detail.schema";
import { NotificationSchema } from "../../shared/database/mongodb/schemas/notification.schema";
import { WalletSchema } from "../../shared/database/mongodb/schemas/wallet.schema";
import { TransactionSchema } from "../../shared/database/mongodb/schemas/transaction.schema";
import { WithdrawalRequestSchema } from "../../shared/database/mongodb/schemas/withdrawal-request.schema";
import { ReportSchema } from "../../shared/database/mongodb/schemas/report.schema";
import { ReportReplySchema } from "../../shared/database/mongodb/schemas/report-reply.schema";
import { AuditLogSchema } from "../../shared/database/mongodb/schemas/audit-log.schema";
import {
  UserConsentLog,
  UserConsentLogSchema,
} from "../../shared/database/mongodb/schemas/user-consent-log.schema";
import { StorageModule } from "../storage/storage.module";
import { SessionModule } from "../session/session.module";
import { AuditService } from "../audit-logs/audit.service";
import { EmailService } from "../auth/email.service";
import { DataRetentionController } from "./data-retention.controller";
import { DataRetentionService } from "./data-retention.service";
import { DataRetentionScheduler } from "./data-retention.scheduler";

@Module({
  imports: [
    DbModule,
    CacheModule,
    forwardRef(() => StorageModule),
    SessionModule,
    MongooseModule.forFeature([
      { name: "User", schema: UserSchema },
      { name: DeletedUserHold.name, schema: DeletedUserHoldSchema },
      { name: "Question", schema: QuestionSchema },
      { name: "FinalQuestion", schema: FinalQuestionSchema },
      { name: "AgriEntity", schema: AgriEntitySchema },
      { name: "UserPaymentDetail", schema: UserPaymentDetailSchema },
      { name: "Notification", schema: NotificationSchema },
      { name: "Wallet", schema: WalletSchema },
      { name: "Transaction", schema: TransactionSchema },
      { name: "WithdrawalRequest", schema: WithdrawalRequestSchema },
      { name: "Report", schema: ReportSchema },
      { name: "ReportReply", schema: ReportReplySchema },
      { name: "AuditLog", schema: AuditLogSchema },
      { name: UserConsentLog.name, schema: UserConsentLogSchema },
    ]),
  ],
  controllers: [DataRetentionController],
  providers: [
    DataRetentionService,
    DataRetentionScheduler,
    AuditService,
    EmailService,
    Logger,
  ],
  exports: [DataRetentionService],
})
export class DataRetentionModule {}
