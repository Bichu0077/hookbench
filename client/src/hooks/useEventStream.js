import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../api/client.js';

/**
 * Subscribes to live webhook events for the selected endpoint via Server-Sent Events
 * with automatic capped backoff reconnection.
 */
export function useEventStream({ endpointId, token, onEvent }) {
  const [connectionState, setConnectionState] = useState('offline');
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!endpointId || !token) {
      setConnectionState('offline');
      return undefined;
    }

    let source = null;
    let reconnectTimer = null;
    let disposed = false;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      const streamUrl = `${API_BASE_URL}/api/endpoints/${encodeURIComponent(
        endpointId
      )}/stream?token=${encodeURIComponent(token)}`;

      source = new EventSource(streamUrl);

      source.addEventListener('connected', () => {
        if (disposed) return;
        attempt = 0;
        setConnectionState('live');
      });

      source.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setConnectionState('live');
      };

      source.addEventListener('webhook_event', (message) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(message.data);
          onEventRef.current?.(parsed);
        } catch {
          // Ignore malformed SSE payload frames
        }
      });

      source.onerror = () => {
        if (disposed) return;
        source?.close();
        source = null;
        setConnectionState('reconnecting');
        attempt += 1;
        const delay = Math.min(8000, 1500 * Math.pow(1.5, attempt - 1));
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (source) {
        source.close();
      }
    };
  }, [endpointId, token]);

  return connectionState;
}
