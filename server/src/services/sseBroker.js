/**
 * In-memory Server-Sent Events (SSE) pub/sub broker keyed by endpointId.
 */
class SseBroker {
  constructor() {
    this.channels = new Map();
  }

  addClient(endpointId, req, res) {
    const key = String(endpointId);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    if (!this.channels.has(key)) {
      this.channels.set(key, new Set());
    }

    const clients = this.channels.get(key);
    clients.add(res);

    this.writeEvent(res, 'connected', {
      endpointId: key,
      connectedAt: new Date().toISOString(),
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, 25000);

    heartbeat.unref?.();

    req.on('close', () => {
      clearInterval(heartbeat);
      const set = this.channels.get(key);
      if (set) {
        set.delete(res);
        if (set.size === 0) {
          this.channels.delete(key);
        }
      }
    });
  }

  writeEvent(res, eventName, payload) {
    if (res.writableEnded) return;
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  }

  publish(endpointId, eventName, payload) {
    const key = String(endpointId);
    const clients = this.channels.get(key);
    if (!clients || clients.size === 0) return 0;

    let delivered = 0;
    for (const res of clients) {
      if (!res.writableEnded) {
        this.writeEvent(res, eventName, payload);
        delivered += 1;
      }
    }
    return delivered;
  }

  getClientCount(endpointId) {
    const clients = this.channels.get(String(endpointId));
    return clients ? clients.size : 0;
  }
}

export const sseBroker = new SseBroker();
