import { Logger, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DbModule } from "../../shared/database/db.module";
import {
  LegalDocument,
  LegalDocumentSchema,
} from "../../shared/database/mongodb/schemas/legal-document.schema";
import {
  UserConsentLog,
  UserConsentLogSchema,
} from "../../shared/database/mongodb/schemas/user-consent-log.schema";
import { AuditService } from "../audit-logs/audit.service";
import { EmailService } from "../auth/email.service";
import { LegalDocumentsController } from "./legal-documents.controller";
import { LegalDocumentsService } from "./legal-documents.service";

@Module({
  imports: [
    DbModule,
    MongooseModule.forFeature([
      { name: LegalDocument.name, schema: LegalDocumentSchema },
      { name: UserConsentLog.name, schema: UserConsentLogSchema },
    ]),
  ],
  controllers: [LegalDocumentsController],
  providers: [LegalDocumentsService, AuditService, EmailService, Logger],
  exports: [LegalDocumentsService],
})
export class LegalDocumentsModule {}
