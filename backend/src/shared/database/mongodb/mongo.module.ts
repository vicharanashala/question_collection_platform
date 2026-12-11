import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { isAnveshanEnabled } from '../../../config/environment';

import { User, UserSchema } from './schemas/user.schema';
import { Wallet, WalletSchema } from './schemas/wallet.schema';
import { Transaction, TransactionSchema } from './schemas/transaction.schema';
import { WithdrawalRequest, WithdrawalRequestSchema } from './schemas/withdrawal-request.schema';
import { UserPaymentDetail, UserPaymentDetailSchema } from './schemas/user-payment-detail.schema';
import { PaymentLog, PaymentLogSchema } from './schemas/payment-log.schema';
import { Question, QuestionSchema } from './schemas/question.schema';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';
import { AdminConfig, AdminConfigSchema } from './schemas/admin-config.schema';
import { Notification, NotificationSchema } from './schemas/notification.schema';
import { Report, ReportSchema } from './schemas/report.schema';
import { ReportReply, ReportReplySchema } from './schemas/report-reply.schema';
import { Faq, FaqSchema } from './schemas/faq.schema';
import { Candidate, CandidateSchema } from './schemas/anveshan.schema';
import { softDeleteConnectionFactory } from './soft-delete.plugin';
import { Session, SessionSchema } from './schemas/session.schema';
import { mongoProxyOptionsFor } from '../../../bootstrap/tailnetProxy';

const SCHEMAS = [
  { name: User.name, schema: UserSchema },
  { name: Wallet.name, schema: WalletSchema },
  { name: Transaction.name, schema: TransactionSchema },
  { name: WithdrawalRequest.name, schema: WithdrawalRequestSchema },
  { name: UserPaymentDetail.name, schema: UserPaymentDetailSchema },
  { name: PaymentLog.name, schema: PaymentLogSchema },
  { name: Question.name, schema: QuestionSchema },
  { name: AuditLog.name, schema: AuditLogSchema },
  { name: AdminConfig.name, schema: AdminConfigSchema },
  { name: Notification.name, schema: NotificationSchema },
  { name: Report.name, schema: ReportSchema },
  { name: ReportReply.name, schema: ReportReplySchema },
  { name: Faq.name, schema: FaqSchema },
  { name: Session.name, schema: SessionSchema }
];

const ANVESHAN_SCHEMAS = [
  // { name: Interview.name, schema: InterviewSchema },
  {name: Candidate.name, schema: CandidateSchema}
];

export const ANVESHAN_CONNECTION = 'anveshan';

// Drops a database socket that stays silent this long. Without it, a stalled network path
// (for example over the tailnet) leaves requests waiting until the platform kills them.
const MONGO_SOCKET_TIMEOUT_MS = 30_000;

@Module({
  imports: [
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const uri = configService.get<string>('db.mongoUri') ?? 'mongodb://localhost:27017/question_platform';
        const user = configService.get<string>('db.mongoUser');
        const password = configService.get<string>('db.mongoPassword');
        const dbName = configService.get<string>('db.mongoDbName');

        // Atlas SRV connections require TLS; local dev connections may not
        const isAtlas = uri.includes('+srv://');

        const options: Record<string, unknown> = {
          serverSelectionTimeoutMS: 8_000,
          connectTimeoutMS: 8_000,
          socketTimeoutMS: MONGO_SOCKET_TIMEOUT_MS,
          connectionFactory: softDeleteConnectionFactory,
          ...mongoProxyOptionsFor(uri),
          ...(dbName ? { dbName } : {}),
        };

        if (isAtlas) {
          options.tls = true;
          options.tlsAllowInvalidCertificates = false;
        }

        if (user && password) {
          // Inject credentials into URI if not already present
          try {
            const url = new URL(uri);
            if (!url.username) url.username = user;
            if (!url.password) url.password = password;
            const finalUri = url.toString();
            return { uri: finalUri, ...options };
          } catch {
            // URI parse failed — pass credentials as separate options
          }
          options.user = user;
          options.pass = password;
        }

        // For Atlas SRV connections, ensure authSource is set for SCRAM-SHA-256
        if (isAtlas) {
          try {
            const url = new URL(uri);
            if (!url.searchParams.has('authSource')) {
              url.searchParams.set('authSource', 'admin');
            }
            return { uri: url.toString(), ...options };
          } catch {
            // malformed URI — use as-is
          }
        }

        return { uri, ...options };
      },
    }),

    MongooseModule.forFeature(SCHEMAS),

    ...(isAnveshanEnabled()
      ? [
          MongooseModule.forRootAsync({
            connectionName: ANVESHAN_CONNECTION,
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => {
              const uri = configService.get<string>('anveshanDb.mongoUri');
              const dbName = configService.get<string>('anveshanDb.mongoDbName');
              if (!uri) {
                throw new Error('Missing required env var: ANVESHAN_DB_URL');
              }

              return {
                uri,
                serverSelectionTimeoutMS: 8_000,
                connectTimeoutMS: 8_000,
                socketTimeoutMS: MONGO_SOCKET_TIMEOUT_MS,
                ...mongoProxyOptionsFor(uri),
                ...(dbName ? { dbName } : {}),
                // +srv URIs already negotiate TLS themselves — no extra options needed
              };
            },
          }),
          MongooseModule.forFeature(ANVESHAN_SCHEMAS, ANVESHAN_CONNECTION),
        ]
      : []),
  ],
  exports: [MongooseModule],
})
export class MongoDbModule {}