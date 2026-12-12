import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { QuestionStatus, MediaType } from '../../../classes/enums';

export type QuestionDocument = Question & Document;

/* ---------- Agricultural context ---------- */

@Schema({ _id: false })
export class QuestionAgriContext {
  @Prop({ type: [String], default: [] })
  domains: string[];

  @Prop({ type: String, required: true })
  season: string;

  @Prop({ type: String, required: true })
  cropType: string;

  @Prop({ type: String, default: null })
  agroClimaticZone: string | null;
}

/* ---------- Location ---------- */

// GPS location captured on the device at submission time.
@Schema({ _id: false })
export class SubmissionLocation {
  @Prop({ required: true })
  latitude: number;

  @Prop({ required: true })
  longitude: number;

  @Prop({ required: true })
  state: string;

  @Prop({ required: true })
  district: string;

  @Prop({ required: true })
  block: string;

  @Prop({ required: true })
  village: string;

  @Prop({ required: true })
  capturedAt: Date;
}

// Region the question is about, plus the optional device-captured location.
@Schema({ _id: false })
export class QuestionLocation {
  @Prop({ type: String, required: true })
  state: string;

  @Prop({ type: String, required: true })
  district: string;

  @Prop({ type: String, default: null })
  block: string | null;

  @Prop({ type: SubmissionLocation, default: null })
  captured: SubmissionLocation | null;
}

/* ---------- Media ---------- */

@Schema({ _id: false })
export class QuestionMedia {
  @Prop({ type: String, required: true, enum: MediaType, default: MediaType.NONE })
  type: MediaType;

  @Prop({ type: [String], default: null })
  urls: string[] | null;

  @Prop({ type: [String], default: null })
  audioUrls: string[] | null;
}

/* ---------- Review ---------- */

@Schema({ _id: false })
export class QuestionReview {
  @Prop({ type: String, default: null })
  reviewerId: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt: Date | null;

  @Prop({ type: String, default: null })
  approvalReason: string | null;

  @Prop({ type: String, default: null })
  heldReason: string | null;

  @Prop({ type: String, default: null })
  rejectionReason: string | null;
}

/* ---------- Duplicate detection ---------- */

@Schema({ _id: false })
export class QuestionDuplicate {
  @Prop({ type: Boolean, default: false })
  isDuplicate: boolean;

  @Prop({ type: String, default: null })
  ofId: string | null;
}

/* ---------- Question ---------- */

@Schema({ collection: 'questions', timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } })
export class Question {
  _id: Types.ObjectId;

  // Stringified users._id.
  @Prop({ type: String, required: true })
  userId: string;

  @Prop({ type: String, required: true })
  questionText: string;

  @Prop({ type: String, required: true, default: 'en' })
  language: string;

  @Prop({ type: String, required: true, enum: QuestionStatus, default: QuestionStatus.PENDING })
  status: QuestionStatus;

  @Prop({ type: Date, required: true })
  submittedAt: Date;

  // Grouped sections
  @Prop({ type: QuestionAgriContext, required: true })
  context: QuestionAgriContext;

  @Prop({ type: QuestionLocation, required: true })
  location: QuestionLocation;

  @Prop({ type: QuestionMedia, default: () => ({}) })
  media: QuestionMedia;

  @Prop({ type: QuestionReview, default: () => ({}) })
  review: QuestionReview;

  @Prop({ type: QuestionDuplicate, default: () => ({}) })
  duplicate: QuestionDuplicate;

  /** Vector embedding for external vector DB lookups (GdbService). */
  @Prop({ type: [Number], default: null })
  embedding: number[] | null;

  @Prop({ type: Object, default: null })
  deviceInfo: Record<string, unknown> | null;

  // Anveshan
  @Prop({ type: Boolean, default: false })
  isAnveshan: boolean;

  /** True once the Anveshan user has answered this question; the answer lives in `anveshan_answers`. */
  @Prop({ type: Boolean, default: false })
  isAnswerSubmitted: boolean;

  // Soft delete
  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const QuestionSchema = SchemaFactory.createForClass(Question);

// Single-field indexes, including nested paths.
QuestionSchema.index({ userId: 1 });
QuestionSchema.index({ language: 1 });
QuestionSchema.index({ status: 1 });
QuestionSchema.index({ submittedAt: 1 });
QuestionSchema.index({ 'context.domains': 1 });
QuestionSchema.index({ 'context.cropType': 1 });
QuestionSchema.index({ 'location.state': 1 });
QuestionSchema.index({ 'duplicate.ofId': 1 });

// Full-text search on question text.
QuestionSchema.index({ questionText: 'text' });

// Compound indexes for common query patterns.
QuestionSchema.index({ userId: 1, submittedAt: -1 });
QuestionSchema.index({ status: 1, submittedAt: -1 });
