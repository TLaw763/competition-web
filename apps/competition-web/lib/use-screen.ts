"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BffError, bffFetch } from "./bff-client";
import {
  betterReading,
  readingOf,
  serverTime,
  type Reading,
  type ScreenData,
} from "./round-clock";
import { SHORT_WAIT } from "./short-wait";

const EVERY_MS = 5000;
const GIVE_UP_MS = 10_000;

type Screen = {
  data: ScreenData | null;
  reading: Reading | null;
  /** The last request got no answer: what is shown may be old. */
  failed: boolean;
  /** The event can't be seen (any more). */
  gone: boolean;
};

const NOTHING: Screen = { data: null, reading: null, failed: false, gone: false };

/**
 * An event's big-screen data, asked for again and again: one request at a time,
 * and an answer asked for before `refresh()` is thrown away.
 */
export function useScreen(seasonId: string | null) {
  const [screen, setScreen] = useState<Screen & { seasonId?: string }>(NOTHING);
  const version = useRef(0);
  const ask = useRef<() => void>(() => {});

  useEffect(() => {
    if (!seasonId) return;
    const stop = new AbortController();
    let timer: number | undefined;
    let busy = false;
    let again = false;
    let reading: Reading | null = null;

    async function poll() {
      window.clearTimeout(timer);
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      again = false;
      const asked = version.current;
      const sent = performance.now();
      try {
        const data = await bffFetch<ScreenData>(`/v1/public/seasons/${seasonId}/screen`, {
          headers: SHORT_WAIT,
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(GIVE_UP_MS)]),
        });
        if (!stop.signal.aborted && asked === version.current) {
          reading = betterReading(
            reading,
            readingOf(data.serverNow, sent, performance.now()),
          );
          setScreen({ seasonId: seasonId!, data, reading, failed: false, gone: false });
        }
      } catch (error) {
        if (!stop.signal.aborted && asked === version.current) {
          const gone = error instanceof BffError && error.status === 404;
          setScreen((last) =>
            gone ? { ...NOTHING, seasonId: seasonId!, gone } : { ...last, failed: true },
          );
        }
      }
      busy = false;
      if (!stop.signal.aborted)
        timer = window.setTimeout(() => void poll(), again ? 0 : EVERY_MS);
    }

    // The page's own clock can stand still while a device sleeps: read again.
    const wake = () => {
      if (document.visibilityState === "hidden") return;
      reading = null;
      void poll();
    };
    ask.current = () => void poll();
    void poll();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stop.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [seasonId]);

  const refresh = useCallback(() => {
    version.current += 1;
    ask.current();
  }, []);

  // Another event's answer is never shown for this one.
  const current = screen.seasonId === seasonId ? screen : NOTHING;
  return { ...current, refresh };
}

/** The server's time now, redrawn a few times a second; null before it is known. */
export function useServerNow(reading: Reading | null): number | null {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(performance.now());
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [reading]);
  // A reading newer than the last tick counts from its own moment.
  return reading ? serverTime(reading, Math.max(now, reading.at)) : null;
}
