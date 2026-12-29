import type { Operation } from "../contract";
import { healthFetch } from "../transport";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WELLNESS_TAGS, type Checkin, type HealthCondition, type WellnessData } from "../../shared/wellness.mjs";
import { loadOfflineValue, saveOfflineValue } from "./offline-db";

interface LocalState {
  server: WellnessData;
  pending: Operation[];
}
const EMPTY: LocalState = { server: { checkins: [], conditions: [] }, pending: [] };
const STORAGE_KEY = "wellness-v1";

function mergePending(state: LocalState): WellnessData {
  const checkins = new Map(state.server.checkins.map((entry) => [entry.date, entry]));
  const conditions = new Map(state.server.conditions.map((entry) => [entry.id, entry]));
  for (const operation of state.pending) {
    if (operation.type === "checkin") checkins.set(operation.entry.date, operation.entry);
    else conditions.set(operation.entry.id, operation.entry);
  }
  return {
    checkins: [...checkins.values()].sort((first, second) => second.date.localeCompare(first.date)),
    conditions: [...conditions.values()].sort((first, second) => second.startedOn.localeCompare(first.startedOn)),
  };
}

function operationKey(operation: Operation) {
  return operation.type === "checkin" ? `day:${operation.entry.date}` : `condition:${operation.entry.id}`;
}

async function requestWellness(operation?: Operation): Promise<WellnessData> {
  const response = await healthFetch("/api/wellness", {
    method: operation ? "POST" : "GET",
    cache: "no-store",
    headers: operation ? { "Content-Type": "application/json" } : undefined,
    body: operation ? JSON.stringify(operation) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("状态服务暂不可用，请确认连接的是支持保存的应用服务");
  }
  if (!response.ok) throw new Error(payload.error || `同步失败（HTTP ${response.status}）`);
  if (!Array.isArray(payload.checkins) || !Array.isArray(payload.conditions)) throw new Error("状态服务返回格式不正确");
  return payload as WellnessData;
}

interface WellnessContextValue extends WellnessData {
  ready: boolean;
  busy: boolean;
  pendingCount: number;
  error: string;
  conflict: boolean;
  sync: () => Promise<void>;
  discardPending: () => Promise<void>;
  saveCheckin: (entry: Omit<Checkin, "updatedAt">) => Promise<void>;
  saveCondition: (entry: Omit<HealthCondition, "updatedAt">) => Promise<void>;
}

const WellnessContext = createContext<WellnessContextValue | null>(null);

export function WellnessProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LocalState>(EMPTY);
  const current = useRef(state);
  const lock = useRef(false);
  const initialized = useRef(false);
  const initializing = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  async function persist(next: LocalState) {
    if (!await saveOfflineValue(STORAGE_KEY, next)) throw new Error("本机存储不可用，记录尚未保存，请勿关闭页面");
    current.current = next;
    setState(next);
  }

  async function sync() {
    if (!initialized.current || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const server = await requestWellness();
      await persist({ ...current.current, server });
      while (current.current.pending.length) {
        const operation = current.current.pending[0];
        const updated = await requestWellness(operation);
        await persist({ server: updated, pending: current.current.pending.slice(1) });
      }
      setError("");
      setConflict(false);
    } catch (reason) {
      const message = reason instanceof TypeError || reason instanceof DOMException
        ? "状态服务连接失败，联网后可重试"
        : reason instanceof Error ? reason.message : "无法连接状态服务";
      setError(message);
      setConflict(message.includes("其他设备更新"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function save(operations: Operation[]) {
    if (lock.current || !initialized.current) throw new Error("正在同步，请稍后保存");
    lock.current = true;
    setBusy(true);
    try {
      const pending = [...current.current.pending];
      for (const operation of operations) {
        const index = pending.findIndex((item) => operationKey(item) === operationKey(operation));
        if (index >= 0) {
          operation.baseUpdatedAt = pending[index].baseUpdatedAt;
          pending[index] = operation;
        } else pending.push(operation);
      }
      await persist({
        ...current.current,
        pending,
      });
      setError("");
    } finally {
      lock.current = false;
      setBusy(false);
    }
    void sync();
  }

  async function discardPending() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const server = await requestWellness();
      await persist({ server, pending: [] });
      setError("");
      setConflict(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取失败");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initializing.current) {
      initializing.current = true;
      void loadOfflineValue<LocalState>(STORAGE_KEY).then((saved) => {
        if (saved) {
          current.current = saved;
          setState(saved);
        }
        initialized.current = true;
        setReady(true);
        void sync();
      });
    }
    const refresh = () => { if (document.visibilityState === "visible") void sync(); };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, []);

  const data = useMemo(() => mergePending(state), [state]);
  return (
    <WellnessContext.Provider value={{
      ...data, ready, busy, error, conflict, pendingCount: state.pending.length, sync, discardPending,
      saveCheckin: (entry) => {
        const updatedAt = new Date().toISOString();
        const operations: Operation[] = [{
          id: crypto.randomUUID(), type: "checkin", entry: { ...entry, updatedAt },
          baseUpdatedAt: current.current.server.checkins.find((item) => item.date === entry.date)?.updatedAt ?? null,
        }];
        const conditions = mergePending(current.current).conditions;
        for (const tag of WELLNESS_TAGS.filter((item) => item.cap === 49 && entry.tags.includes(item.id))) {
          if (conditions.some((condition) => condition.tag === tag.id && condition.startedOn <= entry.date &&
              (!condition.recoveredOn || condition.recoveredOn >= entry.date))) continue;
          operations.push({
            id: crypto.randomUUID(), type: "condition", baseUpdatedAt: null,
            entry: {
              id: crypto.randomUUID(), tag: tag.id, bodyPart: "", note: entry.note,
              startedOn: entry.date, recoveredOn: null, updatedAt,
            },
          });
        }
        return save(operations);
      },
      saveCondition: (entry) => save([{
        id: crypto.randomUUID(), type: "condition", entry: { ...entry, updatedAt: new Date().toISOString() },
        baseUpdatedAt: current.current.server.conditions.find((item) => item.id === entry.id)?.updatedAt ?? null,
      }]),
    }}>
      {children}
    </WellnessContext.Provider>
  );
}

export function useWellness() {
  const context = useContext(WellnessContext);
  if (!context) throw new Error("WellnessProvider missing");
  return context;
}
