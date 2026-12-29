import { MediaType } from '../classes/enums';
import type { Question } from '../database/mongodb/schemas/question.schema';

/**
 * Maps legacy flat Question field names to their dot-delimited nested paths
 * in the grouped QuestionSchema so updates, sorts, and queries translate uniformly.
 */
export const FLAT_TO_NESTED_QUESTION_PATH: Record<string, string> = {
  // Agricultural context
  domains: 'context.domains',
  season: 'context.season',
  cropType: 'context.cropType',
  agroClimaticZone: 'context.agroClimaticZone',
  // Location
  state: 'location.state',
  district: 'location.district',
  block: 'location.block',
  submissionLocation: 'location.captured',
  // Media
  mediaType: 'media.type',
  mediaUrls: 'media.urls',
  audioUrls: 'media.audioUrls',
  // Review
  reviewerId: 'review.reviewerId',
  reviewedAt: 'review.reviewedAt',
  approvalReason: 'review.approvalReason',
  heldReason: 'review.heldReason',
  rejectionReason: 'review.rejectionReason',
  // Duplicate detection
  duplicateFlag: 'duplicate.isDuplicate',
  duplicateOfId: 'duplicate.ofId',
};

/**
 * Resolves a flat or already-nested Question field key to its schema path.
 */
export function resolveQuestionFieldPath(field: string): string {
  return FLAT_TO_NESTED_QUESTION_PATH[field] ?? field;
}

/**
 * Converts a flat update map into MongoDB dot-notation `$set` keys so
 * `update`/`updateMany` never overwrites sibling subdocument fields.
 */
export function toQuestionDotUpdate(updates: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    out[resolveQuestionFieldPath(key)] = value;
  }
  return out;
}

/**
 * Reads a flat field name from a nested Question document (falling back to legacy flat docs).
 */
export function getQuestionField(question: Partial<Question> | Record<string, unknown>, flatKey: string): unknown {
  const path = resolveQuestionFieldPath(flatKey);
  const parts = path.split('.');
  let cur: unknown = question;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') {
      cur = undefined;
      break;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  if (cur !== undefined) return cur;
  return (question as Record<string, unknown>)[flatKey];
}

/**
 * Mutates an in-memory Question object at the nested path for a flat field name,
 * initializing missing intermediate subdocument objects as needed.
 */
export function setQuestionField(question: Question | Record<string, unknown>, flatKey: string, value: unknown): void {
  const path = resolveQuestionFieldPath(flatKey);
  const parts = path.split('.');
  let cur = question as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null || typeof cur[key] !== 'object') {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

/**
 * Serializes a nested Question document into the flat Question API shape
 * expected by web/mobile clients and downstream snapshots.
 */
export function toFlatQuestion(question: Question) {
  const id =
    question._id != null
      ? String(question._id)
      : ((question as unknown as { id?: string }).id ?? '');

  return {
    id,
    userId: question.userId,
    questionText: question.questionText,
    language: question.language ?? 'en',
    status: question.status,
    submittedAt: question.submittedAt,
    domains: (getQuestionField(question, 'domains') as string[] | undefined) ?? [],
    season: (getQuestionField(question, 'season') as string | undefined) ?? '',
    cropType: (getQuestionField(question, 'cropType') as string | undefined) ?? '',
    agroClimaticZone: (getQuestionField(question, 'agroClimaticZone') as string | null | undefined) ?? null,
    state: (getQuestionField(question, 'state') as string | undefined) ?? '',
    district: (getQuestionField(question, 'district') as string | undefined) ?? '',
    block: (getQuestionField(question, 'block') as string | null | undefined) ?? null,
    submissionLocation:
      (getQuestionField(question, 'submissionLocation') as Question['location']['captured'] | undefined) ?? null,
    mediaType: (getQuestionField(question, 'mediaType') as MediaType | undefined) ?? MediaType.NONE,
    mediaUrls: (getQuestionField(question, 'mediaUrls') as string[] | null | undefined) ?? null,
    audioUrls: (getQuestionField(question, 'audioUrls') as string[] | null | undefined) ?? null,
    reviewerId: (getQuestionField(question, 'reviewerId') as string | null | undefined) ?? null,
    reviewedAt: (getQuestionField(question, 'reviewedAt') as Date | null | undefined) ?? null,
    approvalReason: (getQuestionField(question, 'approvalReason') as string | null | undefined) ?? null,
    heldReason: (getQuestionField(question, 'heldReason') as string | null | undefined) ?? null,
    rejectionReason: (getQuestionField(question, 'rejectionReason') as string | null | undefined) ?? null,
    duplicateFlag: Boolean(getQuestionField(question, 'duplicateFlag')),
    duplicateOfId: (getQuestionField(question, 'duplicateOfId') as string | null | undefined) ?? null,
    embedding: question.embedding ?? null,
    deviceInfo: question.deviceInfo ?? null,
    isAnveshan: !!question.isAnveshan,
    isAnswerSubmitted: !!question.isAnswerSubmitted,
    isDeleted: !!question.isDeleted,
    deletedAt: question.deletedAt ?? null,
    createdAt: question.createdAt,
    updatedAt: question.updatedAt,
  };
}
