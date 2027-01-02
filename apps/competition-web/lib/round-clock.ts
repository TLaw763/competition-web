/**
 * The round clock on a screen. Time comes from the server: one reading of its
 * clock, moved on by `performance.now()`, which a wrong or changed device clock
 * doesn't touch.
 */

export type ClockView = {
  startedAt: string | null;
  minutes: number;
  /** The length it was started with; more than this is extra time. */
  startMinutes: number;
  /** Time that passed at zero before more was added: it isn't playing time. */
  afterZeroMs: number;
  /** A change names the clock it was made for. */
  revision: number;
  defaultMinutes: number;
};

export type ScreenMatch = {
  fixtureId: string;
  tableNumber: number | null;
  tableToFollow: boolean;
  playerA: string;
  playerB: string;
  done: boolean;
};

export type ScreenRound = {
  roundId: string;
  label: string;
  bye: string | null;
  clock: ClockView;
  matches: ScreenMatch[];
};

export type ScreenData = {
  seasonId: string;
  serverNow: number;
  eventName: string;
  groupName: string;
  groupSlug: string;
  seasonSlug: string;
  available: boolean;
  ended: boolean;
  rounds: ScreenRound[];
};

/** The server's time at one moment of this page's own monotonic clock. */
export type Reading = { serverNow: number; at: number; took: number };

export function readingOf(serverNow: number, sent: number, received: number): Reading {
  return { serverNow, at: (sent + received) / 2, took: received - sent };
}

/** A slow answer says less about the time, so a quick reading is kept for a minute. */
export function betterReading(kept: Reading | null, next: Reading): Reading {
  if (!kept || next.took <= kept.took + 500 || next.at - kept.at > 60_000) return next;
  return kept;
}

export const serverTime = (reading: Reading, now: number) =>
  reading.serverNow + (now - reading.at);

/** Milliseconds left, never below zero; null when the clock isn't running. */
export function remaining(clock: ClockView, serverNow: number): number | null {
  if (!clock.startedAt) return null;
  const end = Date.parse(clock.startedAt) + clock.minutes * 60_000 + clock.afterZeroMs;
  return Number.isFinite(end) ? Math.max(0, end - serverNow) : null;
}

/** "49:05", counting the second that is running. */
export function clockText(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const extraMinutes = (clock: ClockView) =>
  clock.startedAt ? Math.max(0, clock.minutes - clock.startMinutes) : 0;

/** "Table 3", "Table to follow", or nothing for a match without one. */
export function tableText(
  table: number | null | undefined,
  toFollow?: boolean,
): string | null {
  if (Number.isInteger(table) && table! > 0) return `Table ${table}`;
  return toFollow ? "Table to follow" : null;
}
