import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  LogOut,
  Play,
  Plus,
  Webhook,
} from 'lucide-react';
import { endpointsApi, eventsApi } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useEventStream } from '../hooks/useEventStream.js';
import { useKeyboardNav } from '../hooks/useKeyboardNav.js';
import { Sidebar } from '../components/Sidebar.jsx';
import { EventStreamList } from '../components/EventStreamList.jsx';
import { EventInspector } from '../components/EventInspector.jsx';
import { EndpointModal } from '../components/EndpointModal.jsx';
import { ReplayDrawer } from '../components/ReplayDrawer.jsx';
import { SimulatorModal } from '../components/SimulatorModal.jsx';
import { AnalyticsView } from '../components/AnalyticsView.jsx';

const SSE_META = {
  live: { dot: 'bg-[#15803D]', label: 'Live' },
  connecting: { dot: 'bg-[#B45309]', label: 'Connecting' },
  reconnecting: { dot: 'bg-[#B45309]', label: 'Reconnecting' },
  offline: { dot: 'bg-[#8A8A83]', label: 'Offline' },
};

export function WorkbenchPage() {
  const { user, token, logout } = useAuth();

  const [view, setView] = useState('workbench');
  const [mobilePane, setMobilePane] = useState('stream');

  const [endpoints, setEndpoints] = useState([]);
  const [selectedEndpointId, setSelectedEndpointId] = useState(null);

  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');

  const [selectedEventId, setSelectedEventId] = useState(null);
  const [eventDetail, setEventDetail] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [endpointModalState, setEndpointModalState] = useState({
    open: false,
    endpoint: null,
  });
  const [replayOpen, setReplayOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [settingBaseline, setSettingBaseline] = useState(false);
  const [bannerError, setBannerError] = useState('');

  const searchInputRef = useRef(null);

  const loadEndpoints = useCallback(async (preferredId = null) => {
    try {
      const res = await endpointsApi.list();
      const list = res.endpoints || [];
      setEndpoints(list);
      setSelectedEndpointId((current) => {
        if (preferredId && list.some((ep) => ep.id === preferredId)) return preferredId;
        if (current && list.some((ep) => ep.id === current)) return current;
        return list[0]?.id || null;
      });
    } catch (err) {
      setBannerError(err?.message || 'Failed to load endpoints');
    }
  }, []);

  useEffect(() => {
    loadEndpoints();
  }, [loadEndpoints]);

  const loadEndpointEvents = useCallback(
    async (endpointId, { keepSelection = true } = {}) => {
      if (!endpointId) {
        setEvents([]);
        setSelectedEventId(null);
        return;
      }

      setLoadingEvents(true);
      try {
        const queryParams = { limit: 60 };
        if (searchQuery.trim()) queryParams.q = searchQuery.trim();
        if (activeFilter === 'drifted') queryParams.driftStatus = 'drifted';
        if (activeFilter === 'invalid_sig') queryParams.signatureStatus = 'invalid';

        const res = await endpointsApi.listEvents(endpointId, queryParams);
        const list = res.events || [];
        setEvents(list);
        setSelectedEventId((current) => {
          if (keepSelection && current && list.some((ev) => ev.id === current)) {
            return current;
          }
          return list[0]?.id || null;
        });
      } catch (err) {
        setBannerError(err?.message || 'Failed to load events');
      } finally {
        setLoadingEvents(false);
      }
    },
    [searchQuery, activeFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEndpointEvents(selectedEndpointId);
    }, searchQuery ? 180 : 0);
    return () => clearTimeout(timer);
  }, [selectedEndpointId, searchQuery, activeFilter, loadEndpointEvents]);

  const loadEventDetail = useCallback(async (eventId) => {
    if (!eventId) {
      setEventDetail(null);
      setDeliveries([]);
      return;
    }

    setLoadingDetail(true);
    try {
      const res = await eventsApi.getDetail(eventId);
      setEventDetail(res.event);
      setDeliveries(res.deliveries || []);
    } catch (err) {
      setBannerError(err?.message || 'Failed to load event detail');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadEventDetail(selectedEventId);
  }, [selectedEventId, loadEventDetail]);

  const handleIncomingSseEvent = useCallback(
    (incoming) => {
      if (!incoming || incoming.endpointId !== selectedEndpointId) return;

      setEndpoints((prev) =>
        prev.map((ep) => {
          if (ep.id !== selectedEndpointId) return ep;
          const prevStats = ep.stats || {
            totalEvents: 0,
            driftedCount: 0,
            invalidSigCount: 0,
            verifiedSigCount: 0,
          };
          return {
            ...ep,
            stats: {
              ...prevStats,
              totalEvents: prevStats.totalEvents + 1,
              driftedCount:
                prevStats.driftedCount + (incoming.driftStatus === 'drifted' ? 1 : 0),
              invalidSigCount:
                prevStats.invalidSigCount + (incoming.signatureStatus === 'invalid' ? 1 : 0),
              verifiedSigCount:
                prevStats.verifiedSigCount + (incoming.signatureStatus === 'verified' ? 1 : 0),
              lastEventAt: incoming.receivedAt,
            },
          };
        })
      );

      const matchesFilter =
        activeFilter === 'all' ||
        (activeFilter === 'drifted' && incoming.driftStatus === 'drifted') ||
        (activeFilter === 'invalid_sig' && incoming.signatureStatus === 'invalid');

      const qLower = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !qLower ||
        (incoming.eventType || '').toLowerCase().includes(qLower) ||
        (incoming.rawBody || '').toLowerCase().includes(qLower);

      if (matchesFilter && matchesSearch) {
        setEvents((prev) => {
          if (prev.some((ev) => ev.id === incoming.id)) return prev;
          return [incoming, ...prev];
        });
        setSelectedEventId((current) => current || incoming.id);
      }
    },
    [selectedEndpointId, activeFilter, searchQuery]
  );

  const sseState = useEventStream({
    endpointId: view === 'workbench' ? selectedEndpointId : null,
    token,
    onEvent: handleIncomingSseEvent,
  });

  const activeEndpoint = useMemo(
    () => endpoints.find((ep) => ep.id === selectedEndpointId) || null,
    [endpoints, selectedEndpointId]
  );

  const handleSelectEndpoint = (id) => {
    setSelectedEndpointId(id);
    setSelectedEventId(null);
    setEventDetail(null);
    setDeliveries([]);
    setMobilePane('stream');
  };

  const handleSelectEvent = (id) => {
    setSelectedEventId(id);
    setMobilePane('inspector');
  };

  const handleSaveEndpoint = async (payload, editingId) => {
    if (editingId) {
      const res = await endpointsApi.update(editingId, payload);
      setEndpoints((prev) =>
        prev.map((ep) => (ep.id === editingId ? res.endpoint : ep))
      );
    } else {
      const res = await endpointsApi.create(payload);
      setEndpoints((prev) => [res.endpoint, ...prev]);
      setSelectedEndpointId(res.endpoint.id);
      setSelectedEventId(null);
      setView('workbench');
    }
  };

  const handleToggleStatus = async (endpoint) => {
    try {
      const nextStatus = endpoint.status === 'active' ? 'paused' : 'active';
      const res = await endpointsApi.update(endpoint.id, { status: nextStatus });
      setEndpoints((prev) =>
        prev.map((ep) => (ep.id === endpoint.id ? res.endpoint : ep))
      );
    } catch (err) {
      setBannerError(err?.message || 'Failed to update endpoint status');
    }
  };

  const handleDeleteEndpoint = async (endpointId) => {
    try {
      await endpointsApi.remove(endpointId);
      const remaining = endpoints.filter((ep) => ep.id !== endpointId);
      setEndpoints(remaining);
      if (selectedEndpointId === endpointId) {
        setSelectedEndpointId(remaining[0]?.id || null);
        setSelectedEventId(null);
        setEventDetail(null);
        setDeliveries([]);
      }
    } catch (err) {
      setBannerError(err?.message || 'Failed to delete endpoint');
    }
  };

  const handleSetBaseline = async (eventId) => {
    if (!selectedEndpointId) return;
    setSettingBaseline(true);
    try {
      await endpointsApi.setBaseline(selectedEndpointId, eventId);
      await Promise.all([
        loadEndpoints(selectedEndpointId),
        loadEndpointEvents(selectedEndpointId, { keepSelection: true }),
        loadEventDetail(eventId),
      ]);
    } catch (err) {
      setBannerError(err?.message || 'Failed to lock schema baseline');
    } finally {
      setSettingBaseline(false);
    }
  };

  const handleDeleteEvent = async (eventId) => {
    try {
      await eventsApi.remove(eventId);
      const nextEvents = events.filter((ev) => ev.id !== eventId);
      setEvents(nextEvents);
      if (selectedEventId === eventId) {
        setSelectedEventId(nextEvents[0]?.id || null);
      }
      loadEndpoints(selectedEndpointId);
    } catch (err) {
      setBannerError(err?.message || 'Failed to delete event');
    }
  };

  const handleReplay = async (eventId, payload) => {
    const res = await eventsApi.replay(eventId, payload);
    const attempt = res.attempt;
    setDeliveries((prev) => [attempt, ...prev]);
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId
          ? {
              ...ev,
              latestDelivery: {
                responseStatus: attempt.responseStatus,
                outcome: attempt.outcome,
                latencyMs: attempt.latencyMs,
                attemptedAt: attempt.attemptedAt,
              },
            }
          : ev
      )
    );
    return attempt;
  };

  const handleSimulate = async (endpointId, payload) => {
    const res = await endpointsApi.simulate(endpointId, payload);
    if (res.event) {
      setEvents((prev) => {
        if (prev.some((ev) => ev.id === res.event.id)) return prev;
        return [res.event, ...prev];
      });
      setSelectedEventId(res.event.id);
      loadEndpoints(endpointId);
    }
    return res;
  };

  const isAnyOverlayOpen =
    endpointModalState.open || replayOpen || simulatorOpen;

  useKeyboardNav({
    enabled: view === 'workbench',
    isOverlayOpen: isAnyOverlayOpen,
    onNext: () => {
      if (!events.length) return;
      const idx = events.findIndex((ev) => ev.id === selectedEventId);
      const nextIdx = idx < 0 ? 0 : Math.min(events.length - 1, idx + 1);
      setSelectedEventId(events[nextIdx].id);
    },
    onPrev: () => {
      if (!events.length) return;
      const idx = events.findIndex((ev) => ev.id === selectedEventId);
      const prevIdx = idx <= 0 ? 0 : idx - 1;
      setSelectedEventId(events[prevIdx].id);
    },
    onReplay: () => {
      if (eventDetail) {
        setReplayOpen(true);
      }
    },
    onFocusSearch: () => {
      searchInputRef.current?.focus();
    },
    onEscape: () => {
      setEndpointModalState({ open: false, endpoint: null });
      setReplayOpen(false);
      setSimulatorOpen(false);
    },
  });

  const sseMeta = SSE_META[sseState] || SSE_META.offline;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F7F7F5] text-[#141413]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#E4E4E0] bg-white px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded border border-[#E4E4E0] bg-[#F7F7F5]">
              <Webhook className="h-3.5 w-3.5 text-[#141413]" strokeWidth={1.75} />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#141413]">
              Hookbench
            </span>
          </div>

          <span className="h-3.5 w-px bg-[#E4E4E0]" aria-hidden="true" />

          <div
            className="inline-flex items-center gap-1.5 rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#5C5C57]"
            title={`Stream status: ${sseMeta.label}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${sseMeta.dot}`} />
            <span>{sseMeta.label}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <nav className="flex items-center rounded-md border border-[#E4E4E0] bg-[#F7F7F5] p-0.5">
            <button
              type="button"
              onClick={() => setView('workbench')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                view === 'workbench'
                  ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                  : 'text-[#5C5C57] hover:text-[#141413]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Workbench</span>
            </button>
            <button
              type="button"
              onClick={() => setView('analytics')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                view === 'analytics'
                  ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                  : 'text-[#5C5C57] hover:text-[#141413]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Analytics</span>
            </button>
          </nav>

          {activeEndpoint && (
            <button
              type="button"
              onClick={() => setSimulatorOpen(true)}
              title="Simulate Event"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5]"
            >
              <Play className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
              <span className="hidden sm:inline">Simulate Event</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setEndpointModalState({ open: true, endpoint: null })}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#27272A]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">New Endpoint</span>
          </button>

          <span className="hidden h-3.5 w-px bg-[#E4E4E0] md:inline-block" />

          <div className="hidden items-center gap-2 md:flex">
            <span className="text-xs text-[#5C5C57]">{user?.email}</span>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="rounded border border-[#E4E4E0] bg-white p-1.5 text-[#5C5C57] hover:bg-[#F7F7F5] hover:text-[#141413]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={logout}
            title="Sign out"
            className="rounded border border-[#E4E4E0] bg-white p-1.5 text-[#5C5C57] hover:bg-[#F7F7F5] md:hidden"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {bannerError && (
        <div className="flex items-center justify-between border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-1.5 text-xs text-[#B91C1C]">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError('')}
            className="font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {view === 'analytics' ? (
        <AnalyticsView endpoints={endpoints} />
      ) : (
        <>
          {/* Mobile stacked pane switcher */}
          <div className="grid grid-cols-3 border-b border-[#E4E4E0] bg-white md:hidden">
            {[
              { id: 'endpoints', label: `Endpoints (${endpoints.length})` },
              { id: 'stream', label: `Stream (${events.length})` },
              { id: 'inspector', label: 'Inspector' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobilePane(tab.id)}
                className={`border-b-2 py-2 text-xs font-medium ${
                  mobilePane === tab.id
                    ? 'border-[#18181B] text-[#141413]'
                    : 'border-transparent text-[#5C5C57]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 overflow-hidden md:h-[calc(100vh-48px)]">
            <div className={`${mobilePane === 'endpoints' ? 'flex w-full' : 'hidden'} md:flex md:w-auto`}>
              <Sidebar
                endpoints={endpoints}
                selectedEndpointId={selectedEndpointId}
                onSelectEndpoint={handleSelectEndpoint}
                onNewEndpoint={() => setEndpointModalState({ open: true, endpoint: null })}
                onEditEndpoint={(ep) => setEndpointModalState({ open: true, endpoint: ep })}
                onToggleStatus={handleToggleStatus}
                onDeleteEndpoint={handleDeleteEndpoint}
              />
            </div>

            <div className={`${mobilePane === 'stream' ? 'flex w-full' : 'hidden'} md:flex md:w-auto`}>
              <EventStreamList
                events={events}
                loading={loadingEvents}
                selectedEventId={selectedEventId}
                onSelectEvent={handleSelectEvent}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                activeFilter={activeFilter}
                onFilterChange={setActiveFilter}
                searchInputRef={searchInputRef}
                onSimulateClick={activeEndpoint ? () => setSimulatorOpen(true) : null}
              />
            </div>

            <div className={`${mobilePane === 'inspector' ? 'flex w-full' : 'hidden'} md:flex md:flex-1`}>
              <EventInspector
                event={eventDetail}
                deliveries={deliveries}
                loadingDetail={loadingDetail}
                onOpenReplay={() => setReplayOpen(true)}
                onSetBaseline={handleSetBaseline}
                settingBaseline={settingBaseline}
                onDeleteEvent={handleDeleteEvent}
                onSimulateClick={activeEndpoint ? () => setSimulatorOpen(true) : null}
              />
            </div>
          </div>
        </>
      )}

      <EndpointModal
        isOpen={endpointModalState.open}
        endpoint={endpointModalState.endpoint}
        onClose={() => setEndpointModalState({ open: false, endpoint: null })}
        onSave={handleSaveEndpoint}
      />

      <ReplayDrawer
        isOpen={replayOpen}
        event={eventDetail}
        endpoint={activeEndpoint}
        onClose={() => setReplayOpen(false)}
        onReplay={handleReplay}
      />

      <SimulatorModal
        isOpen={simulatorOpen}
        endpoint={activeEndpoint}
        onClose={() => setSimulatorOpen(false)}
        onSimulate={handleSimulate}
      />
    </div>
  );
}
