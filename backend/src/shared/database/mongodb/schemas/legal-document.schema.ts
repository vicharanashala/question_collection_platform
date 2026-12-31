import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  LegalDocumentStatus,
  LegalDocumentType,
} from "../../../classes/enums";

export type LegalDocumentDoc = LegalDocument & Document;

export interface LegalDocumentSection {
  id: string;
  title: string;
  body: string;
  order: number;
}

@Schema({ collection: "legal_documents", timestamps: true })
export class LegalDocument {
  _id: Types.ObjectId;

  @Prop({ required: true, enum: LegalDocumentType, index: true })
  type: LegalDocumentType;

  @Prop({ required: true, trim: true })
  version: string;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ type: Date, required: true })
  effectiveDate: Date;

  @Prop({ type: String, default: null })
  summaryOfChanges: string | null;

  @Prop({
    type: [
      {
        id: { type: String, required: true },
        title: { type: String, required: true },
        body: { type: String, required: true },
        order: { type: Number, required: true },
      },
    ],
    default: [],
  })
  sections: LegalDocumentSection[];

  @Prop({
    required: true,
    enum: LegalDocumentStatus,
    default: LegalDocumentStatus.DRAFT,
    index: true,
  })
  status: LegalDocumentStatus;

  /** When true, existing users who haven't accepted this version must re-accept on next visit. */
  @Prop({ type: Boolean, default: true })
  requiresReconsent: boolean;

  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  @Prop({ type: String, default: null })
  publishedBy: string | null;

  @Prop({ type: String, default: null })
  createdBy: string | null;

  @Prop({ type: String, default: null })
  updatedBy: string | null;

  @Prop({ type: Boolean, default: false, index: true })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const LegalDocumentSchema = SchemaFactory.createForClass(LegalDocument);

// Unique version string per document type among non-deleted documents.
LegalDocumentSchema.index(
  { type: 1, version: 1 },
  {
    unique: true,
    partialFilterExpression: { isDeleted: false },
  },
);

// Guarantees at most one active published document per type (terms / privacy).
LegalDocumentSchema.index(
  { type: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: LegalDocumentStatus.PUBLISHED,
      isDeleted: false,
    },
  },
);
