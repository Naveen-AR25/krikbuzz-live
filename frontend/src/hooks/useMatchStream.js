import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL, MATCH_ID, WS_URL } from '../lib/config.js';

const MAX_RECONNECT_DELAY_MS = 15_000;
const BASE_RECONNECT_DELAY_MS = 1_000;
const MAX_STORED_BALLS = 180;

/**
 * Custom hook encapsulating the M3-grade WebSocket reconnect protocol:
 * - Tracks monotonic `lastSeq` in both ref (for reconnect URLs) and state (for UI).
 * - Connects to `${WS_URL}/ws?matchId=demo&since=${lastSeq}`.
 * - Reconnects with exponential backoff on disconnect so zero deliveries are missed.
 * - Merges replayed & live balls idempotently by `seq` (sorted ascending, zero duplicates).
 */
export function useMatchStream({ matchId = MATCH_ID, token = null, onLiveEvent = null } = {}) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState('reconnecting'); // 'live' | 'reconnecting' | 'offline'
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState('');

  const lastSeqRef = useRef(0);
  const retryAttemptRef = useRef(0);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const unmountedRef = useRef(false);
  const tokenRef = useRef(token);
  const onLiveEventRef = useRef(onLiveEvent);
  const connectedAtRef = useRef(0);
  const seenChatIdsRef = useRef(new Set());

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    onLiveEventRef.current = onLiveEvent;
  }, [onLiveEvent]);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/matches/${matchId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!unmountedRef.current) {
        setMatch(data);
        setError('');
      }
    } catch {
      if (!unmountedRef.current) {
        setError('Unable to reach the live match server. Retrying automatically…');
      }
    } finally {
      if (!unmountedRef.current) {
        setInitialLoading(false);
      }
    }
  }, [matchId]);

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/matches/${matchId}/leaderboard`);
      if (!res.ok) return;
      const data = await res.json();
      if (!unmountedRef.current && Array.isArray(data)) {
        setLeaderboard(data);
      }
    } catch {
      // Transient failure; next over_complete or manual refresh updates it
    }
  }, [matchId]);

  const fetchChatHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/matches/${matchId}/chat`);
      if (!res.ok) return;
      const data = await res.json();
      if (!unmountedRef.current && Array.isArray(data.messages)) {
        for (const msg of data.messages) {
          seenChatIdsRef.current.add(msg.id);
        }
        setChatMessages((prev) => {
          const byId = new Map();
          for (const msg of [...data.messages, ...prev]) {
            byId.set(msg.id, msg);
          }
          return Array.from(byId.values()).slice(-120);
        });
      }
    } catch {
      // Ignore transient error
    }
  }, [matchId]);

  const fetchMyPredictions = useCallback(
    async (overrideToken) => {
      const activeToken = overrideToken ?? tokenRef.current;
      if (!activeToken) {
        setMyPredictions([]);
        return;
      }
      try {
        const res = await fetch(`${API_URL}/api/matches/${matchId}/predictions/me`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!unmountedRef.current && Array.isArray(data.predictions)) {
          setMyPredictions(data.predictions);
        }
      } catch {
        // Ignore transient error
      }
    },
    [matchId]
  );

  // Hydrate initial REST data
  useEffect(() => {
    unmountedRef.current = false;
    void fetchSnapshot();
    void fetchLeaderboard();
    void fetchChatHistory();
    return () => {
      unmountedRef.current = true;
    };
  }, [fetchSnapshot, fetchLeaderboard, fetchChatHistory]);

  // Refresh user predictions when auth token changes
  useEffect(() => {
    void fetchMyPredictions(token);
  }, [token, fetchMyPredictions]);

  // Native WebSocket lifecycle with exponential backoff & seq replay
  useEffect(() => {
    unmountedRef.current = false;

    function clearReconnectTimer() {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    }

    function scheduleReconnect() {
      if (unmountedRef.current) return;
      clearReconnectTimer();

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setConnectionStatus('offline');
        return;
      }

      setConnectionStatus('reconnecting');
      const delay = Math.min(
        MAX_RECONNECT_DELAY_MS,
        BASE_RECONNECT_DELAY_MS * 2 ** retryAttemptRef.current
      );
      retryAttemptRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(connect, delay);
    }

    function connect() {
      if (unmountedRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setConnectionStatus('offline');
        return;
      }

      clearReconnectTimer();
      setConnectionStatus((prev) => (prev === 'live' ? 'reconnecting' : prev));

      const endpoint = `${WS_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      let socket;
      try {
        socket = new WebSocket(endpoint);
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmountedRef.current) {
          socket.close();
          return;
        }
        retryAttemptRef.current = 0;
        connectedAtRef.current = Date.now();
        setConnectionStatus('live');
        setError('');
        void fetchSnapshot();
      };

      socket.onmessage = (event) => {
        if (unmountedRef.current) return;
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        const isLiveWindow = Date.now() - connectedAtRef.current > 600;

        if (payload.type === 'ball') {
          const seq = Number(payload.seq);
          const isNew = Number.isFinite(seq) && seq > lastSeqRef.current;
          if (isNew) {
            lastSeqRef.current = seq;
            setLastSeq(seq);
          }

          setBalls((prev) => {
            if (prev.some((item) => item.seq === payload.seq)) {
              return prev;
            }
            const merged = [...prev, payload].sort((a, b) => a.seq - b.seq);
            return merged.slice(-MAX_STORED_BALLS);
          });

          setMatch((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              innings: payload.innings ?? prev.innings,
              scorecard: payload.scorecard ?? prev.scorecard,
              latestSeq: Math.max(prev.latestSeq || 0, Number.isFinite(seq) ? seq : 0),
            };
          });
          setInitialLoading(false);
          if (isLiveWindow && isNew) {
            onLiveEventRef.current?.(payload);
          }
          void fetchSnapshot();
        } else if (payload.type === 'commentary') {
          setBalls((prev) =>
            prev.map((ball) =>
              ball.seq === payload.seq
                ? {
                    ...ball,
                    commentary: payload.commentary,
                    aiEnhanced: true,
                    aiUpdatedAt: Date.now(),
                  }
                : ball
            )
          );
        } else if (payload.type === 'chat') {
          if (seenChatIdsRef.current.has(payload.id)) return;
          seenChatIdsRef.current.add(payload.id);
          setChatMessages((prev) => [...prev, payload].slice(-120));
          if (isLiveWindow) {
            onLiveEventRef.current?.(payload);
          }
        } else if (payload.type === 'over_complete') {
          if (Array.isArray(payload.leaderboard)) {
            setLeaderboard(payload.leaderboard);
          } else {
            void fetchLeaderboard();
          }
          onLiveEventRef.current?.(payload);
          void fetchMyPredictions();
        } else if (payload.type === 'error') {
          setError(payload.error || 'Live stream reported an error.');
        }
      };

      socket.onerror = () => {
        try {
          socket.close();
        } catch {
          // Safe close
        }
      };

      socket.onclose = () => {
        if (!unmountedRef.current) {
          scheduleReconnect();
        }
      };
    }

    function handleOnline() {
      retryAttemptRef.current = 0;
      connect();
    }

    function handleOffline() {
      clearReconnectTimer();
      setConnectionStatus('offline');
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      unmountedRef.current = true;
      clearReconnectTimer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [matchId, fetchSnapshot, fetchLeaderboard, fetchMyPredictions]);

  const manualRefresh = useCallback(() => {
    void fetchSnapshot();
    void fetchLeaderboard();
    void fetchChatHistory();
    void fetchMyPredictions();
  }, [fetchSnapshot, fetchLeaderboard, fetchChatHistory, fetchMyPredictions]);

  const addLocalPrediction = useCallback((prediction) => {
    setMyPredictions((prev) => {
      if (prev.some((p) => p.id === prediction.id)) return prev;
      return [prediction, ...prev];
    });
  }, []);

  return {
    match,
    balls,
    chatMessages,
    leaderboard,
    myPredictions,
    lastSeq,
    connectionStatus,
    initialLoading,
    error,
    clearError: () => setError(''),
    manualRefresh,
    addLocalPrediction,
  };
}
