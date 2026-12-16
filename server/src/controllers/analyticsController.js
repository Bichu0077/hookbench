import mongoose from 'mongoose';
import { Endpoint } from '../models/Endpoint.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { DeliveryAttempt } from '../models/DeliveryAttempt.js';
import { AppError } from '../utils/AppError.js';

function computePercentile(sortedValues, percentile) {
  if (!sortedValues.length) return 0;
  const idx = Math.ceil((percentile / 100) * sortedValues.length) - 1;
  const clamped = Math.max(0, Math.min(sortedValues.length - 1, idx));
  return Math.round(sortedValues[clamped]);
}

function roundRate(numerator, denominator) {
  if (!denominator) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export async function getAnalyticsOverview(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const { endpointId } = req.query;

    let scopedEndpoint = null;
    if (endpointId) {
      scopedEndpoint = await Endpoint.findOne({
        _id: endpointId,
        userId,
      }).lean();
      if (!scopedEndpoint) {
        return next(AppError.notFound('Endpoint not found', 'ENDPOINT_NOT_FOUND'));
      }
    }

    const matchEvents = {
      userId,
      ...(scopedEndpoint ? { endpointId: scopedEndpoint._id } : {}),
    };

    const matchDeliveries = {
      userId,
      ...(scopedEndpoint ? { endpointId: scopedEndpoint._id } : {}),
    };

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [eventAgg, deliveryAgg, deliveryLatencies, eventBuckets, deliveryBuckets, userEndpoints, perEndpointEvents, perEndpointDeliveries] =
      await Promise.all([
        WebhookEvent.aggregate([
          { $match: matchEvents },
          {
            $group: {
              _id: null,
              totalEvents: { $sum: 1 },
              events24h: {
                $sum: { $cond: [{ $gte: ['$receivedAt', since24h] }, 1, 0] },
              },
              verifiedCount: {
                $sum: { $cond: [{ $eq: ['$signatureStatus', 'verified'] }, 1, 0] },
              },
              invalidSigCount: {
                $sum: { $cond: [{ $eq: ['$signatureStatus', 'invalid'] }, 1, 0] },
              },
              missingSigCount: {
                $sum: { $cond: [{ $eq: ['$signatureStatus', 'missing'] }, 1, 0] },
              },
              driftedCount: {
                $sum: { $cond: [{ $eq: ['$driftStatus', 'drifted'] }, 1, 0] },
              },
            },
          },
        ]),

        DeliveryAttempt.aggregate([
          { $match: matchDeliveries },
          {
            $group: {
              _id: null,
              totalDeliveries: { $sum: 1 },
              successfulDeliveries: {
                $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] },
              },
            },
          },
        ]),

        DeliveryAttempt.find(matchDeliveries).select('latencyMs').sort({ latencyMs: 1 }).lean(),

        WebhookEvent.aggregate([
          { $match: { ...matchEvents, receivedAt: { $gte: since24h } } },
          {
            $group: {
              _id: {
                $dateTrunc: { date: '$receivedAt', unit: 'hour' },
              },
              total: { $sum: 1 },
              drifted: { $sum: { $cond: [{ $eq: ['$driftStatus', 'drifted'] }, 1, 0] } },
              invalidSig: { $sum: { $cond: [{ $eq: ['$signatureStatus', 'invalid'] }, 1, 0] } },
            },
          },
        ]),

        DeliveryAttempt.aggregate([
          { $match: { ...matchDeliveries, attemptedAt: { $gte: since24h } } },
          {
            $group: {
              _id: {
                $dateTrunc: { date: '$attemptedAt', unit: 'hour' },
              },
              deliveryFailures: {
                $sum: { $cond: [{ $ne: ['$outcome', 'success'] }, 1, 0] },
              },
            },
          },
        ]),

        Endpoint.find({ userId, ...(scopedEndpoint ? { _id: scopedEndpoint._id } : {}) })
          .select('_id name slug providerPreset status')
          .sort({ createdAt: -1 })
          .lean(),

        WebhookEvent.aggregate([
          { $match: matchEvents },
          {
            $group: {
              _id: '$endpointId',
              totalEvents: { $sum: 1 },
              verifiedCount: {
                $sum: { $cond: [{ $eq: ['$signatureStatus', 'verified'] }, 1, 0] },
              },
              invalidSigCount: {
                $sum: { $cond: [{ $eq: ['$signatureStatus', 'invalid'] }, 1, 0] },
              },
              driftedCount: {
                $sum: { $cond: [{ $eq: ['$driftStatus', 'drifted'] }, 1, 0] },
              },
            },
          },
        ]),

        DeliveryAttempt.aggregate([
          { $match: matchDeliveries },
          {
            $group: {
              _id: '$endpointId',
              deliveryTotal: { $sum: 1 },
              deliverySuccess: {
                $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] },
              },
              avgLatencyMs: { $avg: '$latencyMs' },
            },
          },
        ]),
      ]);

    const evStats = eventAgg[0] || {
      totalEvents: 0,
      events24h: 0,
      verifiedCount: 0,
      invalidSigCount: 0,
      missingSigCount: 0,
      driftedCount: 0,
    };

    const delStats = deliveryAgg[0] || {
      totalDeliveries: 0,
      successfulDeliveries: 0,
    };

    const sortedLatencies = deliveryLatencies.map((d) => d.latencyMs).filter((n) => typeof n === 'number');
    const latencyP50Ms = computePercentile(sortedLatencies, 50);
    const latencyP95Ms = computePercentile(sortedLatencies, 95);

    // Build contiguous 12-hour or 24-hour bucket series for crisp SVG timeline rendering
    const eventBucketMap = new Map(
      eventBuckets.map((b) => [new Date(b._id).getTime(), b])
    );
    const deliveryBucketMap = new Map(
      deliveryBuckets.map((b) => [new Date(b._id).getTime(), b])
    );

    const nowHour = new Date();
    nowHour.setMinutes(0, 0, 0);
    const timeline = [];
    for (let i = 23; i >= 0; i -= 1) {
      const bucketDate = new Date(nowHour.getTime() - i * 60 * 60 * 1000);
      const key = bucketDate.getTime();
      const evRow = eventBucketMap.get(key);
      const delRow = deliveryBucketMap.get(key);
      const hourLabel = `${String(bucketDate.getUTCHours()).padStart(2, '0')}:00`;
      timeline.push({
        timestamp: bucketDate.toISOString(),
        label: hourLabel,
        total: evRow?.total || 0,
        drifted: evRow?.drifted || 0,
        invalidSig: evRow?.invalidSig || 0,
        deliveryFailures: delRow?.deliveryFailures || 0,
      });
    }

    const evByEndpoint = new Map(perEndpointEvents.map((row) => [row._id.toString(), row]));
    const delByEndpoint = new Map(perEndpointDeliveries.map((row) => [row._id.toString(), row]));

    const endpointBreakdown = userEndpoints.map((ep) => {
      const id = ep._id.toString();
      const ev = evByEndpoint.get(id) || {
        totalEvents: 0,
        verifiedCount: 0,
        invalidSigCount: 0,
        driftedCount: 0,
      };
      const del = delByEndpoint.get(id) || {
        deliveryTotal: 0,
        deliverySuccess: 0,
        avgLatencyMs: 0,
      };

      return {
        endpointId: id,
        name: ep.name,
        slug: ep.slug,
        providerPreset: ep.providerPreset,
        status: ep.status,
        totalEvents: ev.totalEvents,
        verifiedCount: ev.verifiedCount,
        invalidSigCount: ev.invalidSigCount,
        driftedCount: ev.driftedCount,
        signaturePassRate: roundRate(ev.verifiedCount, ev.totalEvents),
        deliveryTotal: del.deliveryTotal,
        deliverySuccess: del.deliverySuccess,
        deliverySuccessRate: roundRate(del.deliverySuccess, del.deliveryTotal),
        avgLatencyMs: del.avgLatencyMs ? Math.round(del.avgLatencyMs) : 0,
      };
    });

    return res.json({
      summary: {
        totalEvents: evStats.totalEvents,
        events24h: evStats.events24h,
        verifiedCount: evStats.verifiedCount,
        invalidSigCount: evStats.invalidSigCount,
        missingSigCount: evStats.missingSigCount,
        verifiedRate: roundRate(evStats.verifiedCount, evStats.totalEvents),
        driftedCount: evStats.driftedCount,
        driftRate: roundRate(evStats.driftedCount, evStats.totalEvents),
        totalDeliveries: delStats.totalDeliveries,
        successfulDeliveries: delStats.successfulDeliveries,
        deliverySuccessRate: roundRate(delStats.successfulDeliveries, delStats.totalDeliveries),
        latencyP50Ms,
        latencyP95Ms,
      },
      timeline,
      endpointBreakdown,
    });
  } catch (err) {
    return next(err);
  }
}
