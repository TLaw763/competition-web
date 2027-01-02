import { isFixtureClosed, lastDayOf, mySide, openProposal } from "./fixture-states.ts";
import type { FixtureView, MyCheckIn } from "./types";

const priority = [
  "result",
  "time",
  "log",
  "overdue",
  "play",
  "arrange",
  "waiting",
  "past",
] as const;
export type Step = (typeof priority)[number];

function stepFor(f: FixtureView, now: number): Step {
  if (isFixtureClosed(f)) return "past";
  if (f.roundPublished === false) return "waiting";
  const result = f.resultSubmission;
  if (result) {
    return result.state === "submitted" && result.submittedBySide !== mySide(f)
      ? "result"
      : "waiting";
  }
  const proposal = openProposal(f);
  if (proposal?.status === "pending" && proposal.proposedBySide !== mySide(f))
    return "time";
  // Postponement keeps the old timestamp for history.
  const set =
    (f.state === "confirmed" || f.state === "in_progress") && f.confirmedStartAt;
  // Before roundPublished, a null turn could also mean a future start.
  if (
    f.roundPublished === undefined &&
    f.turn === null &&
    !proposal &&
    (!set || Date.parse(set) <= now)
  )
    return "waiting";
  if (set && Date.parse(set) <= now) return "log";
  if (f.overdue) return "overdue";
  if (set) return "play";
  return proposal ? "waiting" : "arrange";
}

function orderTime(f: FixtureView, step: Step) {
  if (step === "past")
    return f.confirmedStartAt ? -Date.parse(f.confirmedStartAt) : Infinity;
  const date =
    step === "time"
      ? openProposal(f)?.proposedStartAt
      : step === "result"
        ? (f.resultSubmission?.answerBy ?? f.confirmedStartAt)
        : step === "arrange" || step === "overdue"
          ? lastDayOf(f)
          : f.confirmedStartAt;
  return date ? Date.parse(date) : Infinity;
}

/**
 * Rank the player's matches across events. A future match is a reminder, not a pending reply.
 * An open check-in comes before any match: without it they don't play at all.
 */
export function nextStep(
  fixtures: FixtureView[],
  now: number,
  checkIns: MyCheckIn[] = [],
) {
  const checkIn = checkIns.find((c) => !c.checkedIn);
  const rows = fixtures
    .filter((f) => f.myParticipantId)
    .map((fixture) => {
      const step = stepFor(fixture, now);
      return { fixture, step, time: orderTime(fixture, step) };
    })
    .sort(
      (a, b) =>
        priority.indexOf(a.step) - priority.indexOf(b.step) ||
        a.time - b.time ||
        (a.fixture.roundSequence ?? Infinity) - (b.fixture.roundSequence ?? Infinity) ||
        a.fixture.id.localeCompare(b.fixture.id),
    );
  const open = rows.filter((row) => row.step !== "past");
  const past = rows.filter((row) => row.step === "past");
  const next = checkIn || open[0]?.step === "waiting" ? undefined : open[0];
  const rest = next ? open.slice(1) : open;
  const more = rest.filter((row) => row.step !== "waiting" && row.step !== "play").length;
  return { checkIn, next, rest, more, past };
}
