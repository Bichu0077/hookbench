import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Endpoint } from '../models/Endpoint.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { DeliveryAttempt } from '../models/DeliveryAttempt.js';
import { AppError } from '../utils/AppError.js';
import { diffSchemas, inferSchema } from '../services/schemaDriftService.js';
import { buildSimulatedWebhook } from '../services/simulatorService.js';
import { processWebhookIngest } from './ingestController.js';

async function getStatsMapForEndpoints(endpointIds) {
  if (!endpointIds.length) return new Map();

  const rows = await WebhookEvent.aggregate([
    { $match: { endpointId: { $in: endpointIds } } },
    {
      $group: {
        _id: '$endpointId',
        totalEvents: { $sum: 1 },
        driftedCount: {
          $sum: { $cond: [{ $eq: ['$driftStatus', 'drifted'] }, 1, 0] },
        },
        invalidSigCount: {
          $sum: { $cond: [{ $eq: ['$signatureStatus', 'invalid'] }, 1, 0] },
        },
        verifiedSigCount: {
          $sum: { $cond: [{ $eq: ['$signatureStatus', 'verified'] }, 1, 0] },
        },
        lastEventAt: { $max: '$receivedAt' },
      },
    },
  ]);

  const map = new Map();
  for (const row of rows) {
    map.set(row._id.toString(), {
      totalEvents: row.totalEvents,
      driftedCount: row.driftedCount,
      invalidSigCount: row.invalidSigCount,
      verifiedSigCount: row.verifiedSigCount,
      lastEventAt: row.lastEventAt,
    });
  }
  return map;
}

const DEFAULT_STATS = {
  totalEvents: 0,
  driftedCount: 0,
  invalidSigCount: 0,
  verifiedSigCount: 0,
  lastEventAt: null,
};

export async function listEndpoints(req, res, next) {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const endpoints = await Endpoint.find({ userId: userObjectId }).sort({ createdAt: -1 });
    const statsMap = await getStatsMapForEndpoints(endpoints.map((ep) => ep._id));

    const payload = endpoints.map((ep) => {
      const json = ep.toJSON();
      return {
        ...json,
        stats: statsMap.get(json.id) || { ...DEFAULT_STATS },
      };
    });

    return res.json({ endpoints: payload });
  } catch (err) {
    return next(err);
  }
}

export async function createEndpoint(req, res, next) {
  try {
    const {
      name,
      description,
      providerPreset,
      targetUrl,
      signatureHeader,
      requireSignature,
      signingSecret,
    } = req.body;

    const endpoint = await Endpoint.create({
      userId: req.user.id,
      name,
      description: description || '',
      providerPreset: providerPreset || 'custom',
      targetUrl: targetUrl || '',
      signatureHeader: (signatureHeader || 'x-hookbench-signature').toLowerCase(),
      requireSignature: requireSignature !== undefined ? requireSignature : true,
      ...(signingSecret ? { signingSecret } : {}),
    });

    return res.status(201).json({
      endpoint: {
        ...endpoint.toJSON(),
        stats: { ...DEFAULT_STATS },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateEndpoint(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({ _id: req.params.id, userId: req.user.id });
    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    const {
      name,
      description,
      providerPreset,
      targetUrl,
      signatureHeader,
      requireSignature,
      signingSecret,
      regenerateSecret,
      status,
    } = req.body;

    if (name !== undefined) endpoint.name = name;
    if (description !== undefined) endpoint.description = description;
    if (providerPreset !== undefined) endpoint.providerPreset = providerPreset;
    if (targetUrl !== undefined) endpoint.targetUrl = targetUrl;
    if (signatureHeader !== undefined) endpoint.signatureHeader = signatureHeader.toLowerCase();
    if (requireSignature !== undefined) endpoint.requireSignature = requireSignature;
    if (status !== undefined) endpoint.status = status;

    if (regenerateSecret) {
      endpoint.signingSecret = crypto.randomBytes(24).toString('hex');
    } else if (signingSecret !== undefined) {
      endpoint.signingSecret = signingSecret;
    }

    await endpoint.save();
    const statsMap = await getStatsMapForEndpoints([endpoint._id]);

    return res.json({
      endpoint: {
        ...endpoint.toJSON(),
        stats: statsMap.get(endpoint._id.toString()) || { ...DEFAULT_STATS },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteEndpoint(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({ _id: req.params.id, userId: req.user.id });
    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    await Promise.all([
      DeliveryAttempt.deleteMany({ endpointId: endpoint._id }),
      WebhookEvent.deleteMany({ endpointId: endpoint._id }),
      Endpoint.deleteOne({ _id: endpoint._id }),
    ]);

    return res.json({ deletedId: endpoint._id.toString() });
  } catch (err) {
    return next(err);
  }
}

export async function setBaseline(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({ _id: req.params.id, userId: req.user.id });
    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    const baselineEvent = await WebhookEvent.findOne({
      _id: req.body.eventId,
      endpointId: endpoint._id,
      userId: req.user.id,
    });

    if (!baselineEvent) {
      return next(AppError.notFound('Target baseline event not found on this endpoint', 'EVENT_NOT_FOUND'));
    }

    if (baselineEvent.driftStatus === 'non_json' || baselineEvent.parsedBody === null) {
      return next(
        AppError.badRequest(
          'Cannot lock a non-JSON payload as a schema baseline',
          null,
          'NON_JSON_EVENT'
        )
      );
    }

    const newBaselineSchema = inferSchema(baselineEvent.parsedBody);
    endpoint.baselineSchema = newBaselineSchema;
    endpoint.baselineEventId = baselineEvent._id;
    endpoint.markModified('baselineSchema');
    await endpoint.save();

    const allEvents = await WebhookEvent.find({ endpointId: endpoint._id });
    const bulkOps = [];

    for (const ev of allEvents) {
      if (ev._id.equals(baselineEvent._id)) {
        bulkOps.push({
          updateOne: {
            filter: { _id: ev._id },
            update: { $set: { driftStatus: 'baseline', driftDiffs: [] } },
          },
        });
      } else if (ev.driftStatus !== 'non_json' && ev.parsedBody !== null) {
        const candidateSchema = inferSchema(ev.parsedBody);
        const diffs = diffSchemas(newBaselineSchema, candidateSchema);
        bulkOps.push({
          updateOne: {
            filter: { _id: ev._id },
            update: {
              $set: {
                driftStatus: diffs.length > 0 ? 'drifted' : 'clean',
                driftDiffs: diffs,
              },
            },
          },
        });
      }
    }

    if (bulkOps.length > 0) {
      await WebhookEvent.bulkWrite(bulkOps);
    }

    const statsMap = await getStatsMapForEndpoints([endpoint._id]);

    return res.json({
      endpoint: {
        ...endpoint.toJSON(),
        stats: statsMap.get(endpoint._id.toString()) || { ...DEFAULT_STATS },
      },
      updatedEventsCount: bulkOps.length,
    });
  } catch (err) {
    return next(err);
  }
}

export async function simulateEndpoint(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({ _id: req.params.id, userId: req.user.id });
    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    const { preset, customPayload, customEventType, invalidSignature } = req.body;

    const simReq = buildSimulatedWebhook({
      preset,
      endpoint,
      customPayload,
      customEventType,
      invalidSignature,
    });

    const result = await processWebhookIngest({
      endpoint,
      method: simReq.method,
      rawHeaders: simReq.headers,
      rawBuffer: simReq.rawBuffer,
      sourceIp: simReq.sourceIp,
    });

    return res.status(202).json(result);
  } catch (err) {
    return next(err);
  }
}
