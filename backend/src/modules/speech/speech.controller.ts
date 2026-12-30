import {
  Controller,
  Post,
  Body,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
  HttpException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { RateLimit, RateLimitPreset } from '../../shared/database/cache/decorators/rate-limit.decorator';
import { JwtAuthGuard } from '../../shared/middleware/guards/jwt-auth.guard';
import { SarvamService } from './sarvam.service';
import {
  IsString,
  IsNotEmpty,
  IsNumber,
  Min,
  IsIn,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { Request } from 'express';
import { DevelopmentOnlyGuard } from '@/shared/middleware/guards/development-only.guard';
import { Public } from '@/shared';
import { Type } from 'class-transformer';

interface MultipartFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

interface AuthenticatedRequest extends Request {
  user: { userId: string; email: string };
}

// ─── DTOs ───────────────────────────────────────────────────────────────────

class SttDto {
  @IsString()
  @IsOptional()
  language?: string;
}

const TARGET_LANGUAGES = [
  'as-IN', 'bn-IN', 'brx-IN', 'doi-IN', 'gu-IN', 'hi-IN', 'kn-IN', 'ks-IN',
  'kok-IN', 'mai-IN', 'ml-IN', 'mni-IN', 'mr-IN', 'ne-IN', 'od-IN', 'pa-IN',
  'sa-IN', 'sat-IN', 'sd-IN', 'ta-IN', 'te-IN', 'ur-IN',
] as const;

class ChunkTranscribeDto {
  @IsString()
  @IsNotEmpty()
  languageCode: string;

  @IsNumber()
  @Min(0)
  sequenceNumber: number;
}

class TranslateDto {
  @IsString()
  @IsNotEmpty()
  text: string;

  @IsString()
  @IsNotEmpty()
  @IsIn([
    'as-IN', 'bn-IN', 'brx-IN', 'doi-IN', 'gu-IN', 'hi-IN', 'kn-IN', 'ks-IN',
    'kok-IN', 'mai-IN', 'ml-IN', 'mni-IN', 'mr-IN', 'ne-IN', 'or-IN', 'pa-IN',
    'sa-IN', 'sat-IN', 'sd-IN', 'ta-IN', 'te-IN', 'ur-IN', 'en-IN',
  ])
  targetLanguage: string;

  @IsString()
  @IsOptional()
  sourceLanguage?: string;
}

class BulkTranslationItemDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  @IsNotEmpty()
  text: string;
}

export class BulkTranslateDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => BulkTranslationItemDto)
  items: BulkTranslationItemDto[];

  @IsString()
  @IsIn(TARGET_LANGUAGES)
  targetLanguage: (typeof TARGET_LANGUAGES)[number];

  @IsString()
  @IsOptional()
  sourceLanguage?: string;
}

// ─── Controller ─────────────────────────────────────────────────────────────

@Controller('speech')
@UseGuards(JwtAuthGuard)
export class SpeechController {
  constructor(private readonly sarvamService: SarvamService) {}

  /**
   * One-shot STT: record → stop → upload → transcribe.
   * Accepts audio up to 100 MB. Chunks audio > 5 min into manageable
   * segments and processes sequentially.
   */
  @Post('stt')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimitPreset('SPEECH', 'speech_stt')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 100 * 1024 * 1024 } }))
  async speechToText(
    @UploadedFile() file: MultipartFile,
    @Body() dto: SttDto,
  ) {
    if (!file) {
      throw new HttpException('No audio file provided', HttpStatus.BAD_REQUEST);
    }

    // Minimum viable audio: a few bytes. Blank recordings are rejected.
    if (file.size < 512) {
      throw new HttpException(
        'Audio is too short. Please record a longer message.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const languageCode = dto.language || 'unknown';

    const result = await this.sarvamService.transcribeFile(
      file.buffer,
      file.originalname,
      file.mimetype,
      languageCode,
    );

    return { text: result.text };
  }

  /**
   * Transcribe a rolling audio chunk (used during active recording).
   * File is streamed directly to Sarvam — never written to disk.
   */
  @Post('transcribe-chunk')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @RateLimit(30, 60, 'speech_transcribe_chunk')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  async transcribeChunk(
    @UploadedFile() file: MultipartFile,
    @Body() dto: ChunkTranscribeDto,
  ) {
    if (!file) {
      return { sequenceNumber: dto.sequenceNumber, text: '', error: 'No audio file' };
    }
    try {
      const result = await this.sarvamService.transcribeBuffer(
        file.buffer,
        file.originalname,
        file.mimetype,
        dto.languageCode,
      );
      return { sequenceNumber: dto.sequenceNumber, text: result.text, error: null };
    } catch {
      return { sequenceNumber: dto.sequenceNumber, text: '', error: 'Transcription failed' };
    }
  }

  /**
   * Final transcription when user stops recording.
   */
  @Post('transcribe-final')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RateLimitPreset('SPEECH', 'speech_transcribe_final')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  async transcribeFinal(
    @UploadedFile() file: MultipartFile,
    @Body() dto: ChunkTranscribeDto,
  ) {
    if (!file) {
      return { sequenceNumber: dto.sequenceNumber, text: '', error: 'No audio file' };
    }
    try {
      const result = await this.sarvamService.transcribeBuffer(
        file.buffer,
        file.originalname,
        file.mimetype,
        dto.languageCode,
      );
      return { sequenceNumber: dto.sequenceNumber, text: result.text, error: null };
    } catch {
      return { sequenceNumber: dto.sequenceNumber, text: '', error: 'Transcription failed' };
    }
  }

  @Post('translate')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @RateLimitPreset('SPEECH', 'speech_translate')
  @HttpCode(HttpStatus.OK)
  async translate(
    @Body() dto: TranslateDto,
    @Req() _req: AuthenticatedRequest,
  ) {
    return this.sarvamService.translateText(
      dto.text,
      dto.targetLanguage,
      dto.sourceLanguage ?? "en-IN",
    );
  }

  // Translates up to 50 UI strings in one call for the local i18n CLI. Development only, no login needed.
  @Post('translate/bulk')
  @Public()
  @UseGuards(DevelopmentOnlyGuard)
  @HttpCode(HttpStatus.OK)
  async translateBulk(@Body() dto: BulkTranslateDto) {
    const sourceLanguage = dto.sourceLanguage ?? 'en-IN';
    const items = dto.items;
    const results = new Array(items.length);
    let nextIndex = 0;
    const concurrency = 5;

    const worker = async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= items.length) return;
        const item = items[index];
        try {
          const translated = await this.sarvamService.translateText(
            item.text,
            dto.targetLanguage,
            sourceLanguage,
          );
          results[index] = {
            key: item.key,
            status: 'success',
            translatedText: translated.translatedText,
            confidence: translated.confidence,
            sourceLanguage: translated.sourceLanguage,
            targetLanguage: translated.targetLanguage,
          };
        } catch (error) {
          results[index] = {
            key: item.key,
            status: 'failed',
            error: error instanceof Error ? error.message : 'Translation failed',
          };
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
    );

    return {
      targetLanguage: dto.targetLanguage,
      sourceLanguage,
      total: results.length,
      succeeded: results.filter((item) => item.status === 'success').length,
      failed: results.filter((item) => item.status === 'failed').length,
      results,
    };
  }
}
