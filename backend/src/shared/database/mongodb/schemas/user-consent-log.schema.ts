import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { LegalDocumentType } from "../../../classes/enums";

export type UserConsentLogDoc = UserConsentLog & Document;

@Schema({ collection: "user_consent_logs", timestamps: false })
export class UserConsentLog {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, enum: LegalDocumentType, index: true })
  documentType: LegalDocumentType;

  @Prop({ required: true, index: true })
  documentId: string;

  @Prop({ required: true })
  version: string;

  @Prop({ required: true, enum: ["accepted", "withdrawn"], default: "accepted" })
  action: "accepted" | "withdrawn";

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  @Prop({ type: Date, default: () => new Date(), index: true })
  timestamp: Date;

  /**
   * Optional TTL expiry stamped (`deletedAt + 180 days`) ONLY when the user's
   * account is deleted. Stays `null` for active users — MongoDB's TTL monitor
   * ignores `null`/missing values, so active users' consent logs are preserved.
   */
  @Prop({ type: Date, default: null })
  expiresAt: Date | null;
}

export const UserConsentLogSchema =
  SchemaFactory.createForClass(UserConsentLog);

UserConsentLogSchema.index({ userId: 1, documentType: 1, timestamp: -1 });
UserConsentLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
