import type { FixtureState } from "@enigmic/competition-contracts";
import { dayKey } from "./bff-client.ts";
import type { FixtureView } from "./types";

export type FixtureStateMeta = {
  label: string;
  icon: string;
  className: string;
};

/** Competition fixture state presentation — styling-guide § Card and competition domain tokens. */
export const FIXTURE_STATE_META: Record<FixtureState, FixtureStateMeta> = {
  generated: {
    label: "Generated",
    icon: "📅",
    className: "fixture-state--generated",
  },
  time_proposed: {
    label: "Time proposed",
    icon: "🕐",
    className: "fixture-state--time_proposed",
  },
  confirmed: {
    label: "Confirmed",
    icon: "✓",
    className: "fixture-state--confirmed",
  },
  in_progress: {
    label: "In progress",
    icon: "▶",
    className: "fixture-state--in_progress",
  },
  result_pending: {
    label: "Result pending",
    icon: "⏳",
    className: "fixture-state--result_pending",
  },
  disputed: {
    label: "Disputed",
    icon: "⚠",
    className: "fixture-state--disputed",
  },
  finalized: {
    label: "Finalized",
    icon: "✓",
    className: "fixture-state--finalized",
  },
  postponed: {
    label: "Postponed",
    icon: "📆",
    className: "fixture-state--postponed",
  },
  cancelled: {
    label: "Cancelled",
    icon: "✕",
    className: "fixture-state--cancelled",
  },
};

type Shown = { state: string; notPlayed?: boolean };

/** Not a state of its own: closed without a result. */
const NOT_PLAYED: FixtureStateMeta = {
  label: "Not played",
  icon: "–",
  className: "fixture-state--cancelled",
};

export function getFixtureStateMeta({ state, notPlayed }: Shown): FixtureStateMeta {
  if (notPlayed) return NOT_PLAYED;
  return (
    FIXTURE_STATE_META[state as FixtureState] ?? {
      label: state.replaceAll("_", " "),
      icon: "●",
      className: "fixture-state--generated",
    }
  );
}

export function canConfirmSchedule(state: string): boolean {
  return state === "generated" || state === "time_proposed" || state === "postponed";
}

/** Nothing left to do on it: finished, cancelled, or closed without a result. */
export function isFixtureClosed({ state, notPlayed }: Shown): boolean {
  return state === "cancelled" || state === "finalized" || notPlayed === true;
}

/**
 * On the "played" side of a list. While an event runs, that's every closed match;
 * once it has ended, the ones without a result have a list of their own.
 */
export function isFixtureDone(fixture: Shown, ended: boolean): boolean {
  return isFixtureClosed(fixture) && !(ended && fixture.notPlayed);
}

type Closed = Pick<
  FixtureView,
  "state" | "notPlayed" | "closedBy" | "counts" | "playersLeft"
>;

/** What closed a match other than its own result, in a sentence; null for the rest. */
export function closedNote(fixture: Closed): string | null {
  const who = fixture.playersLeft?.join(" and ") || "A player";
  if (fixture.counts === false) {
    return fixture.notPlayed
      ? `This match won't be played: ${who} left the league.`
      : `This result doesn't count in the table: ${who} left the league early.`;
  }
  if (fixture.closedBy === "player_left") return `Forfeit: ${who} left the league.`;
  if (fixture.closedBy === "organiser") {
    return "Not played in time: no points for either player.";
  }
  return fixture.notPlayed ? "The event ended before this match was played." : null;
}

/**
 * Events over weeks: the last day to play this match. Once that has passed, it's
 * the day it really was: a later time an organiser set gave it until then.
 */
export function lastDayOf(
  fixture: Pick<FixtureView, "roundLastDay" | "extendedTo" | "openUntil" | "ranOut">,
): string | null {
  if (fixture.ranOut && fixture.openUntil) return fixture.openUntil;
  return fixture.extendedTo ?? fixture.roundLastDay ?? null;
}

/**
 * Whether a time falls after the last day the match is open, in the group's time
 * zone. Players get no extra time by agreeing on one; an organiser who sets it gives it.
 */
export function isAfterLastDay(
  fixture: Pick<FixtureView, "openUntil" | "timezone">,
  startAt: string,
): boolean {
  const { openUntil, timezone } = fixture;
  return !!openUntil && dayKey(new Date(startAt), timezone ?? "UTC") > openUntil;
}
/** The proposed time that still waits (on the opponent, or on an organiser), if any. */
export function openProposal(fixture: FixtureView) {
  return (
    [...fixture.scheduleProposals]
      .reverse()
      .find((p) => p.status === "pending" || p.status === "accepted") ?? null
  );
}

export function mySide(fixture: FixtureView): "A" | "B" | null {
  if (!fixture.myParticipantId) return null;
  return fixture.isPlayerA ? "A" : "B";
}
