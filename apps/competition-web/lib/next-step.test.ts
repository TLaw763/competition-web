import assert from "node:assert/strict";
import test from "node:test";
import { nextStep } from "./next-step.ts";
import type { FixtureView, ResultSubmissionView, ScheduleProposal } from "./types";

const now = Date.parse("2030-01-01T12:00Z");
function match(id: string, changes: Partial<FixtureView> = {}): FixtureView {
  return {
    id,
    seasonId: id,
    roundId: "round",
    state: "generated",
    myParticipantId: "me",
    isPlayerA: true,
    confirmedStartAt: null,
    scheduleProposals: [],
    matches: [],
    slots: [],
    ...changes,
  };
}
const result: ResultSubmissionView = {
  id: "score",
  version: 1,
  state: "submitted",
  submittedBySide: "B",
  disputeNote: null,
  resultRule: "players_agree",
  opponentCanAnswer: true,
};
const proposal: ScheduleProposal = {
  id: "time",
  version: 1,
  status: "pending",
  proposedBySide: "B",
  proposedStartAt: "2030-01-03T12:00Z",
  note: null,
  opponentCanAnswer: true,
};

for (const gamesToWinMatch of [1, 2] as const) {
  test(`Every event competes for the next step, best of ${gamesToWinMatch * 2 - 1}`, () => {
    const rows = [
      match("arrange"),
      match("play", { state: "confirmed", confirmedStartAt: "2030-01-02T12:00Z" }),
      match("overdue", { overdue: true }),
      match("log", {
        state: "confirmed",
        confirmedStartAt: "2030-01-01T12:00Z",
        overdue: true,
      }),
      match("time", { scheduleProposals: [proposal] }),
      match("result", { resultSubmission: result }),
    ].map((f) => ({ ...f, gamesToWinMatch }));
    assert.equal(nextStep(rows, now).more, 4);
    for (const step of ["result", "time", "log", "overdue", "play", "arrange"]) {
      const { next } = nextStep(rows, now);
      assert.equal(next?.step, step);
      assert.equal(next?.fixture.id, step);
      rows.pop();
    }
  });
}

test("Waiting, closed and organiser-only matches never ask for action", () => {
  const { next, rest, past, more } = nextStep(
    [
      match("board", { myParticipantId: undefined, resultSubmission: result }),
      match("mine", { isPlayerA: false, resultSubmission: result }),
      match("agreed", { resultSubmission: { ...result, state: "confirmed" } }),
      match("dispute", { resultSubmission: { ...result, state: "disputed" } }),
      match("sent", { isPlayerA: false, scheduleProposals: [proposal] }),
      match("organiser", { scheduleProposals: [{ ...proposal, status: "accepted" }] }),
      match("draft", { turn: null }),
      match("closed", { notPlayed: true }),
      match("cancelled", { state: "cancelled" }),
      match("final", { state: "finalized" }),
    ],
    now,
  );
  assert.equal(next, undefined);
  assert.equal(more, 0);
  assert.deepEqual(
    rest.map((r) => r.step),
    Array(6).fill("waiting"),
  );
  assert.equal(past.length, 3);
});

test("Earliest time, then earliest last day, stable ties and undated last", () => {
  const rows = [
    match("later", { state: "confirmed", confirmedStartAt: "2030-02-01T12:00Z" }),
    match("first", { state: "confirmed", confirmedStartAt: "2030-01-02T12:00Z" }),
    match("undated", { state: "postponed", confirmedStartAt: "2029-01-01T12:00Z" }),
    match("extended", { roundLastDay: "2030-01-01", extendedTo: "2030-01-05" }),
    match("b", { roundLastDay: "2030-01-03" }),
    match("a", { roundLastDay: "2030-01-03" }),
  ];
  for (const input of [rows, [...rows].reverse()]) {
    const { next, rest } = nextStep(input, now);
    assert.equal(next?.fixture.id, "first");
    assert.deepEqual(
      rest.map((r) => r.fixture.id),
      ["later", "a", "b", "extended", "undated"],
    );
  }
});

for (const status of ["pending", "accepted"]) {
  test(`A move (${status}) keeps the standing start until it changes`, () => {
    const scheduleProposals = [{ ...proposal, status, proposedBySide: "A" as const }];
    const moving = match("moving", {
      scheduleProposals,
      state: "confirmed",
      confirmedStartAt: "2030-01-02T12:00Z",
    });
    const later = match("later", {
      state: "confirmed",
      confirmedStartAt: "2030-01-30T12:00Z",
    });
    const { next } = nextStep([later, moving], now);
    assert.equal(next?.step, "play");
    assert.equal(next?.fixture.id, moving.id);
    assert.equal(nextStep([moving], Date.parse("2030-01-02T15:00Z")).next?.step, "log");
    assert.equal(nextStep([{ ...moving, overdue: true }], now).next?.step, "overdue");
    assert.equal(nextStep([match("unset", { scheduleProposals })], now).next, undefined);
    assert.equal(
      nextStep([{ ...moving, scheduleProposals: [proposal] }], now).next?.step,
      "time",
    );
  });
}
test("Draft rounds never prompt a player, even with a set time or a proposal", () => {
  for (const confirmedStartAt of ["2029-12-31T12:00Z", "2030-01-02T12:00Z"]) {
    const draft = match("draft", {
      roundPublished: false,
      turn: null,
      state: "confirmed",
      confirmedStartAt,
    });
    assert.equal(nextStep([draft], now).next, undefined);
    assert.equal(
      nextStep([{ ...draft, scheduleProposals: [proposal] }], now).next,
      undefined,
    );
    assert.ok(nextStep([{ ...draft, roundPublished: true }], now).next);
  }
  assert.equal(nextStep([match("legacy")], now).next?.step, "arrange");
});

test("An open check-in comes before every match, until the player is in", () => {
  const rows = [match("result", { resultSubmission: result }), match("arrange")];
  const event = (seasonId: string, checkedIn: boolean) => ({
    seasonId,
    seasonName: seasonId,
    competitionName: "Group",
    timezone: "UTC",
    startsAt: null,
    checkedIn,
  });
  const before = nextStep(rows, now, [event("first", true), event("second", false)]);
  assert.equal(before.checkIn?.seasonId, "second");
  assert.equal(before.next, undefined);
  assert.equal(before.rest.length, 2);
  assert.equal(before.more, 2);

  const after = nextStep(rows, now, [event("first", true), event("second", true)]);
  assert.equal(after.checkIn, undefined);
  assert.equal(after.next?.step, "result");
  assert.deepEqual(nextStep(rows, now), { ...after });
});
