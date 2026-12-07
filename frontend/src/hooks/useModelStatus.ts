import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL, getHealth } from "@/services/api";
import type { ModelStatus } from "@/types/movie";

const POLL_STARTING_MS = 4_000;
const POLL_INACTIVE_MS = 10_000;
const POLL_ACTIVE_MS = 30_000;

/** Failed checks tolerated before the first success (hosts like Render cold-start slowly). */
const MAX_STARTUP_FAILURES = 6;
/** Failed checks tolerated after the backend was healthy once. */
const MAX_RUNTIME_FAILURES = 2;

/**
 * Polls GET /health.
 * - starting: no successful check yet, still within the startup window
 * - active:   last check returned { status: "ok" }
 * - inactive: the backend is unreachable or unhealthy
 */
export function useModelStatus() {
  const [status, setStatus] = useState<ModelStatus>(API_BASE_URL ? "starting" : "inactive");
  const [attempt, setAttempt] = useState(0);
  const failures = useRef(0);
  const wasActive = useRef(false);

  useEffect(() => {
    if (!API_BASE_URL) return;

    let cancelled = false;
    let timer: number | undefined;
    const controller = new AbortController();

    const check = async () => {
      let next: ModelStatus;
      try {
        const health = await getHealth(controller.signal);
        if (health.status !== "ok") throw new Error("Unhealthy");
        failures.current = 0;
        wasActive.current = true;
        next = "active";
      } catch {
        if (cancelled) return;
        failures.current += 1;
        const limit = wasActive.current ? MAX_RUNTIME_FAILURES : MAX_STARTUP_FAILURES;
        next = failures.current >= limit ? "inactive" : "starting";
      }

      if (cancelled) return;
      setStatus(next);
      const delay =
        next === "active" ? POLL_ACTIVE_MS : next === "starting" ? POLL_STARTING_MS : POLL_INACTIVE_MS;
      timer = window.setTimeout(check, delay);
    };

    void check();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [attempt]);

  /** Restarts the startup window and checks again immediately. */
  const retry = useCallback(() => {
    failures.current = 0;
    wasActive.current = false;
    if (API_BASE_URL) setStatus("starting");
    setAttempt((value) => value + 1);
  }, []);

  return { status, retry };
}
