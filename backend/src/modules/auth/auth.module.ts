import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SmsService } from './sms.service';
import { SmsBsnlBrpsService } from './sms-bsnl-brps.service';
import { BrpsTokenService } from './brps-token.service';
import { JwtStrategy } from '../../shared/middleware/guards/jwt.strategy';
import { RegistrationAuthGuard } from '../../shared/middleware/guards/registration-auth.guard';
import { AdminModule } from '../admin/admin.module';
import { CacheModule } from '../../shared/database/cache/cache.module';
import { DbModule } from '../../shared/database/db.module';
import { SessionModule } from '../session/session.module';
import { EmailService } from './email.service';
import { LegalDocumentsModule } from '../legal-documents/legal-documents.module';
import { StorageModule } from '../storage/storage.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    DbModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.secret') ?? 'change-me',
        signOptions: {
          expiresIn: (configService.get<string>('jwt.expiresIn') ?? '7d') as unknown as number,
        },
      }),
    }),
    AdminModule,
    CacheModule,
    SessionModule,
    LegalDocumentsModule,
    forwardRef(() => StorageModule),
    AiModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, SmsService, SmsBsnlBrpsService, BrpsTokenService, JwtStrategy, RegistrationAuthGuard, EmailService],
  exports: [AuthService, JwtModule, PassportModule, RegistrationAuthGuard, EmailService],
})
export class AuthModule {}
