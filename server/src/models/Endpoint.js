import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { customAlphabet } from 'nanoid';

const generateSlug = customAlphabet('abcdefghijkmnpqrstuvwxyz23456789', 10);

const endpointSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
      default: () => generateSlug(),
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    providerPreset: {
      type: String,
      enum: ['stripe', 'github', 'razorpay', 'custom'],
      default: 'custom',
    },
    signingSecret: {
      type: String,
      required: true,
      default: () => crypto.randomBytes(24).toString('hex'),
    },
    requireSignature: {
      type: Boolean,
      default: true,
    },
    signatureHeader: {
      type: String,
      default: 'x-hookbench-signature',
      lowercase: true,
      trim: true,
    },
    targetUrl: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: ['active', 'paused'],
      default: 'active',
    },
    baselineSchema: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    baselineEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookEvent',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

endpointSchema.index({ userId: 1, createdAt: -1 });

export const Endpoint = mongoose.model('Endpoint', endpointSchema);
