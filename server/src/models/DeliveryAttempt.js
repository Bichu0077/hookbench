import mongoose from 'mongoose';

const deliveryAttemptSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookEvent',
      required: true,
      index: true,
    },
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
    targetUrl: {
      type: String,
      required: true,
    },
    requestHeaders: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    requestBody: {
      type: String,
      default: '',
    },
    isModifiedPayload: {
      type: Boolean,
      default: false,
    },
    responseStatus: {
      type: Number,
      default: null,
    },
    responseHeaders: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    responseBody: {
      type: String,
      default: '',
    },
    latencyMs: {
      type: Number,
      required: true,
    },
    outcome: {
      type: String,
      enum: ['success', 'http_error', 'timeout', 'network_error'],
      required: true,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    attemptedAt: {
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

deliveryAttemptSchema.index({ eventId: 1, attemptedAt: -1 });
deliveryAttemptSchema.index({ userId: 1, attemptedAt: -1 });

export const DeliveryAttempt = mongoose.model('DeliveryAttempt', deliveryAttemptSchema);
