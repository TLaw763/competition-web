"use client";

import { useEffect, useRef, useState } from "react";
import { BffError, bffFetch } from "../lib/bff-client";
import { focusWhenGone } from "../lib/focus";
import { SHORT_WAIT } from "../lib/short-wait";
import {
  clockText,
  extraMinutes,
  remaining,
  tableText,
  type ScreenRound,
} from "../lib/round-clock";
import type { EventPageData } from "../lib/types";
import { useScreen, useServerNow } from "../lib/use-screen";

const PAGE_MS = 10_000;
/** One match's height, and the least width of a column, on a wide screen. */
const ROW_PX = 96;
const COLUMN_PX = 520;

/** The event's id, asked for until there is an answer. */
function useSeasonId(groupSlug: string, seasonSlug: string) {
  const [found, setFound] = useState<{ id: string | null; missing: boolean }>({
    id: null,
    missing: false,
  });
  useEffect(() => {
    const stop = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const page = await bffFetch<EventPageData>(
          `/v1/public/events/by-slug/${groupSlug}/${seasonSlug}`,
          {
            headers: SHORT_WAIT,
            signal: AbortSignal.any([stop.signal, AbortSignal.timeout(10_000)]),
          },
        );
        if (!stop.signal.aborted) setFound({ id: page.event.seasonId, missing: false });
      } catch (error) {
        if (stop.signal.aborted) return;
        setFound({
          id: null,
          missing: error instanceof BffError && error.status === 404,
        });
        timer = window.setTimeout(() => void load(), 5000);
      }
    }
    void load();
    return () => {
      stop.abort();
      window.clearTimeout(timer);
    };
  }, [groupSlug, seasonSlug]);
  return found;
}

const HEADING = "screen-heading";

/** Pairings, tables and the time left, for a screen in the room. */
export function BigScreen({
  groupSlug,
  seasonSlug,
}: {
  groupSlug: string;
  seasonSlug: string;
}) {
  const found = useSeasonId(groupSlug, seasonSlug);
  const { data, reading, failed, gone } = useScreen(found.id);
  const now = useServerNow(reading);
  const rounds = data?.rounds ?? [];
  const running = rounds.filter((r) => r.clock.startedAt);
  const clocks = running.length ? running : rounds.slice(0, 1);
  const up = now !== null && running.some((r) => remaining(r.clock, now) === 0);

  const message =
    found.missing || gone
      ? "This event can't be shown. If it is private, sign in on this device with an account that may see it."
      : !data
        ? "Loading…"
        : !data.available
          ? "This event has no big screen."
          : data.ended
            ? "This event has ended."
            : !rounds.length
              ? "The pairings appear here when the first round is published."
              : null;

  return (
    <div className="flex flex-col gap-4 bg-background text-foreground sm:fixed sm:inset-0 sm:z-40 sm:overflow-hidden sm:p-4 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className="text-base text-muted-foreground lg:text-2xl">{data?.groupName}</p>
          <h1
            id={HEADING}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight lg:text-5xl"
          >
            {data?.eventName ?? "Event"}
          </h1>
          {message ? null : (
            <p className="mt-1 text-xl font-medium lg:text-4xl">
              {rounds.map((r) => r.label).join(" · ")}
            </p>
          )}
        </div>
        {message || now === null ? null : (
          <div className="flex flex-wrap gap-8">
            {clocks.map((round) => (
              <Clock
                key={round.roundId}
                round={round}
                now={now}
                named={rounds.length > 1}
              />
            ))}
          </div>
        )}
      </header>
      {/* Said once, not every second. */}
      <p role="status" className="sr-only">
        {up ? "Time is up" : ""}
      </p>
      <p
        role="status"
        className={failed ? "text-lg font-medium text-warning lg:text-2xl" : "sr-only"}
      >
        {failed ? "No connection. Trying again; this may be out of date." : ""}
      </p>
      {message ? (
        <p className="text-lg text-muted-foreground lg:text-3xl">{message}</p>
      ) : (
        <Pairings rounds={rounds} />
      )}
    </div>
  );
}

function Clock({
  round,
  now,
  named,
}: {
  round: ScreenRound;
  now: number;
  named: boolean;
}) {
  const left = remaining(round.clock, now);
  const extra = extraMinutes(round.clock);
  return (
    <div className="text-right">
      {named ? <p className="text-base font-medium lg:text-2xl">{round.label}</p> : null}
      <div
        role="timer"
        aria-label={`Time left in ${round.label}`}
        className={`font-semibold leading-none tabular-nums ${
          left === 0 ? "text-danger" : left === null ? "text-muted-foreground" : ""
        } text-[clamp(3.5rem,11vw,11rem)]`}
      >
        {clockText(left ?? round.clock.minutes * 60_000)}
      </div>
      <p className={`text-lg font-medium lg:text-3xl ${left === 0 ? "text-danger" : ""}`}>
        {left === null ? "Not started" : left === 0 ? "Time is up" : "Time left"}
        {extra ? ` · includes ${extra} extra minute${extra === 1 ? "" : "s"}` : ""}
      </p>
    </div>
  );
}

/** How many columns and rows fit; null on a phone, which scrolls instead. */
function useFit(area: React.RefObject<HTMLDivElement | null>) {
  const [fit, setFit] = useState<{ columns: number; rows: number } | null>(null);
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const measure = () => {
      const next =
        window.innerWidth < 640
          ? null
          : {
              columns: Math.max(1, Math.floor(element.clientWidth / COLUMN_PX)),
              rows: Math.max(1, Math.floor(element.clientHeight / ROW_PX)),
            };
      setFit((last) =>
        last?.columns === next?.columns && last?.rows === next?.rows ? last : next,
      );
    };
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [area]);
  return fit;
}

/** Every match by table. What doesn't fit comes on the next page, without animation. */
function Pairings({ rounds }: { rounds: ScreenRound[] }) {
  const area = useRef<HTMLDivElement>(null);
  const fit = useFit(area);
  const matches = rounds
    .flatMap((round) => round.matches.map((match) => ({ ...match, round })))
    .sort((a, b) => (a.tableNumber ?? Infinity) - (b.tableNumber ?? Infinity));
  const size = fit ? fit.columns * fit.rows : matches.length;
  const pages = Math.max(1, Math.ceil(matches.length / Math.max(1, size)));
  const [turn, setTurn] = useState(0);
  // The page a paused screen stays on; null while the pages turn.
  const [held, setHeld] = useState<number | null>(null);
  const paused = held !== null;
  // One timer for as long as there is more than one page: new data doesn't restart it.
  useEffect(() => {
    if (pages < 2 || paused) return;
    const timer = window.setInterval(() => setTurn((t) => t + 1), PAGE_MS);
    return () => window.clearInterval(timer);
  }, [pages, paused]);
  const page = held === null ? turn % pages : Math.min(held, pages - 1);
  // Its page is gone: it stays on the last one, however many come back.
  if (held !== null && held > page) setHeld(page);
  const byes = rounds.flatMap((r) => (r.bye ? [r.bye] : []));
  return (
    <>
      <div ref={area} className="sm:min-h-0 sm:flex-1 sm:overflow-hidden">
        <ul
          aria-label="Pairings"
          className="grid gap-x-8 sm:grid-flow-col"
          style={
            fit
              ? {
                  gridTemplateRows: `repeat(${fit.rows}, ${ROW_PX}px)`,
                  gridTemplateColumns: `repeat(${fit.columns}, minmax(0, 1fr))`,
                }
              : undefined
          }
        >
          {matches.slice(page * size, (page + 1) * size).map((match) => (
            <li
              key={match.fixtureId}
              className="flex items-center gap-4 border-b border-border py-2"
            >
              <span className="w-24 shrink-0 text-center">
                <span className="sr-only">
                  {tableText(match.tableNumber, match.tableToFollow)}
                </span>
                <span aria-hidden="true">
                  <span className="block text-xs uppercase text-muted-foreground">
                    Table
                  </span>
                  {match.tableToFollow ? (
                    <span className="block text-base font-medium">to follow</span>
                  ) : (
                    <span className="block text-4xl font-semibold tabular-nums">
                      {match.tableNumber ?? "–"}
                    </span>
                  )}
                </span>
              </span>
              <span className="min-w-0 flex-1 text-xl font-medium lg:text-2xl">
                <span className="block break-words sm:truncate">{match.playerA}</span>
                <span className="sr-only"> against </span>
                <span className="block break-words sm:truncate">{match.playerB}</span>
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">
                {rounds.length > 1 ? (
                  <span className="block">{match.round.label}</span>
                ) : null}
                {match.done ? "Finished" : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {byes.length || pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-4 text-lg lg:text-2xl">
          <span>{byes.length ? `Bye: ${byes.join(", ")}` : ""}</span>
          {pages > 1 ? (
            <div className="flex items-center gap-4 text-muted-foreground">
              <span>
                Page {page + 1} of {pages}
              </span>
              <button
                type="button"
                className="rounded-md border border-border px-3 py-1 text-base outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                ref={focusWhenGone(HEADING)}
                onClick={() => {
                  if (paused) setTurn(page);
                  setHeld(paused ? null : page);
                }}
              >
                {paused ? "Resume pages" : "Pause pages"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
