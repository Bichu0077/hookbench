import mongoose from 'mongoose';
import { Endpoint } from '../models/Endpoint.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { DeliveryAttempt } from '../models/DeliveryAttempt.js';
import { sseBroker } from '../services/sseBroker.js';
import { replayWebhookEvent } from '../services/replayService.js';
import { AppError } from '../utils/AppError.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listEndpointEvents(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    const {
      signatureStatus,
      driftStatus,
      eventType,
      q,
      page = 1,
      limit = 50,
    } = req.query;

    const filter = {
      endpointId: endpoint._id,
      userId: new mongoose.Types.ObjectId(req.user.id),
    };

    if (signatureStatus) filter.signatureStatus = signatureStatus;
    if (driftStatus) filter.driftStatus = driftStatus;
    if (eventType) filter.eventType = eventType;

    if (q && q.trim()) {
      const regex = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ eventType: regex }, { rawBody: regex }];
    }

    const skip = (page - 1) * limit;

    const [events, total] = await Promise.all([
      WebhookEvent.find(filter)
        .sort({ receivedAt: -1 })
        .skip(skip)
        .limit(limit),
      WebhookEvent.countDocuments(filter),
    ]);

    const eventIds = events.map((ev) => ev._id);
    const latestMap = new Map();

    if (eventIds.length > 0) {
      const latestAttempts = await DeliveryAttempt.aggregate([
        { $match: { eventId: { $in: eventIds } } },
        { $sort: { attemptedAt: -1 } },
        {
          $group: {
            _id: '$eventId',
            responseStatus: { $first: '$responseStatus' },
            outcome: { $first: '$outcome' },
            latencyMs: { $first: '$latencyMs' },
            attemptedAt: { $first: '$attemptedAt' },
          },
        },
      ]);

      for (const row of latestAttempts) {
        latestMap.set(row._id.toString(), {
          responseStatus: row.responseStatus,
          outcome: row.outcome,
          latencyMs: row.latencyMs,
          attemptedAt: row.attemptedAt,
        });
      }
    }

    const enriched = events.map((ev) => {
      const json = ev.toJSON();
      return {
        ...json,
        latestDelivery: latestMap.get(json.id) || null,
      };
    });

    return res.json({
      events: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getEventDetail(req, res, next) {
  try {
    const event = await WebhookEvent.findOne({
      _id: req.params.eventId,
      userId: req.user.id,
    });

    if (!event) {
      return next(AppError.notFound('Webhook event not found', 'EVENT_NOT_FOUND'));
    }

    const [deliveries, endpoint] = await Promise.all([
      DeliveryAttempt.find({ eventId: event._id, userId: req.user.id }).sort({ attemptedAt: -1 }),
      Endpoint.findById(event.endpointId).select('name slug signatureHeader signingSecret targetUrl baselineEventId'),
    ]);

    return res.json({
      event: event.toJSON(),
      deliveries: deliveries.map((d) => d.toJSON()),
      endpoint: endpoint ? endpoint.toJSON() : null,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteEvent(req, res, next) {
  try {
    const event = await WebhookEvent.findOne({
      _id: req.params.eventId,
      userId: req.user.id,
    });

    if (!event) {
      return next(AppError.notFound('Webhook event not found', 'EVENT_NOT_FOUND'));
    }

    await Promise.all([
      DeliveryAttempt.deleteMany({ eventId: event._id }),
      WebhookEvent.deleteOne({ _id: event._id }),
      Endpoint.updateOne(
        { _id: event.endpointId, baselineEventId: event._id },
        { $set: { baselineEventId: null } }
      ),
    ]);

    return res.json({ deletedId: event._id.toString() });
  } catch (err) {
    return next(err);
  }
}

export async function replayEvent(req, res, next) {
  try {
    const event = await WebhookEvent.findOne({
      _id: req.params.eventId,
      userId: req.user.id,
    });

    if (!event) {
      return next(AppError.notFound('Webhook event not found', 'EVENT_NOT_FOUND'));
    }

    const endpoint = await Endpoint.findOne({
      _id: event.endpointId,
      userId: req.user.id,
    });

    if (!endpoint) {
      return next(AppError.notFound('Parent endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    const { targetUrl, overridePayload, resign = true } = req.body;

    const attempt = await replayWebhookEvent({
      event,
      endpoint,
      userId: req.user.id,
      targetUrl,
      overridePayload,
      resign,
    });

    return res.status(201).json({
      attempt: attempt.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

export async function streamEndpointEvents(req, res, next) {
  try {
    const endpoint = await Endpoint.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!endpoint) {
      return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
    }

    sseBroker.addClient(endpoint._id, req, res);
  } catch (err) {
    return next(err);
  }
}
