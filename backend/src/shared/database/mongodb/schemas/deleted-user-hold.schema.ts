import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type DeletedUserHoldDoc = DeletedUserHold & Document;

/**
 * Minimal statutory registration-cancellation record retained for 180 days under
 * Rule 3(1)(h) of India's Information Technology (Intermediary Guidelines and
 * Digital Media Ethics Code) Rules, 2021.
 *
 * Kept strictly separated from the live `users` collection (which is immediately
 * tombstoned/anonymised on account deletion) and auto-purged by MongoDB's TTL
 * index once `expiresAt` (deletedAt + 180 days) passes.
 */
@Schema({
  collection: "deleted_user_holds",
  timestamps: { createdAt: true, updatedAt: false },
})
export class DeletedUserHold {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  originalUserId: string;

  @Prop({ type: String, default: null })
  mobileNumber: string | null;

  @Prop({ type: String, default: null })
  email: string | null;

  @Prop({ type: String, default: "" })
  name: string;

  @Prop({ type: String, default: "user" })
  role: string;

  @Prop({ required: true, enum: ["user", "admin"] })
  deletedBy: "user" | "admin";

  @Prop({ type: String, default: null })
  actorId: string | null;

  @Prop({ type: String, default: null })
  reason: string | null;

  @Prop({ required: true, type: Date })
  deletedAt: Date;

  /** MongoDB TTL field — automatically hard-deletes document on Day 180. */
  @Prop({ required: true, type: Date })
  expiresAt: Date;

  createdAt: Date;
}

export const DeletedUserHoldSchema =
  SchemaFactory.createForClass(DeletedUserHold);

// Auto-purge on Day 180 via MongoDB TTL monitor.
DeletedUserHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
