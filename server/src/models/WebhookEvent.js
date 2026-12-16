import mongoose from 'mongoose';

const driftDiffSchema = new mongoose.Schema(
  {
    path: {
      type: String,
      required: true,
    },
    changeType: {
      type: String,
      enum: ['added', 'removed', 'type_changed'],
      required: true,
    },
    expectedType: {
      type: String,
      default: null,
    },
    actualType: {
      type: String,
      default: null,
    },
  },
  { _id: false }
);

const webhookEventSchema = new mongoose.Schema(
  {
    endpointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Endpoint',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    method: {
      type: String,
      enum: ['POST', 'PUT', 'PATCH'],
      default: 'POST',
    },
    eventType: {
      type: String,
      default: 'untyped',
      trim: true,
      index: true,
    },
    headers: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    rawBody: {
      type: String,
      default: '',
    },
    parsedBody: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    contentType: {
      type: String,
      default: 'application/octet-stream',
    },
    payloadSizeBytes: {
      type: Number,
      default: 0,
    },
    sourceIp: {
      type: String,
      default: 'unknown',
    },
    signatureStatus: {
      type: String,
      enum: ['verified', 'invalid', 'missing', 'not_configured'],
      required: true,
    },
    driftStatus: {
      type: String,
      enum: ['baseline', 'clean', 'drifted', 'non_json'],
      required: true,
    },
    driftDiffs: {
      type: [driftDiffSchema],
      default: [],
    },
    receivedAt: {
      type: Date,
      default: Date.now,
      index: true,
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

webhookEventSchema.index({ endpointId: 1, receivedAt: -1 });
webhookEventSchema.index({ userId: 1, receivedAt: -1 });

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
