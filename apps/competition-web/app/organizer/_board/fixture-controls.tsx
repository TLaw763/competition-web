"use client";

import { buttonVariants } from "../../../components/ui/button";

import Link from "next/link";
import { useState } from "react";
import { FixtureAvailability } from "../../../components/fixture-availability";
import { FixtureDetails } from "../../../components/fixture-card";
import { ResultEntry } from "../../../components/result-entry";
import { openProposal } from "../../../lib/access";
import { toDateTimeLocal } from "../../../lib/availability";
import { formatDateTime } from "../../../lib/bff-client";
import { canConfirmSchedule, isAfterLastDay } from "../../../lib/fixture-states";
import type { FixtureView, ScheduleProposal } from "../../../lib/types";
import type { Board } from "./use-board";

/** The opened match on the board: what an organiser can do to it, the result first. */
export function OrganiserFixture({
  board,
  fixture,
}: {
  board: Board;
  fixture: FixtureView;
}) {
  const {
    ctx,
    busy,
    confirmTimes,
    setConfirmTimes,
    streamUrls,
    setStreamUrls,
    isMain,
    ended,
    confirmFixture,
    finalizeFixture,
    enterResult,
    addStream,
    postponeFixture,
    cancelFixture,
    correctFixture,
  } = board;
  const proposal = openProposal(fixture);
  const result = fixture.resultSubmission ?? null;
  const names = {
    a: fixture.participantADisplayName ?? "Player A",
    b: fixture.participantBDisplayName ?? "Player B",
  };
  const knockout = Boolean(fixture.bracketMatch);
  const sideName = (side: "A" | "B" | null) =>
    side === "A"
      ? fixture.participantADisplayName
      : side === "B"
        ? fixture.participantBDisplayName
        : "A player";

  // Nothing can change on an ended event's matches, or on one a player left behind.
  if (ended || fixture.closedBy) {
    return (
      <FixtureDetails fixture={fixture} timezone={ctx?.timezone}>
        {fixture.state === "finalized" ? (
          <Link href={`/fixtures/${fixture.id}`} className="text-sm font-medium">
            View public fixture page →
          </Link>
        ) : null}
        {!ended && fixture.closedBy === "organiser" ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void board.setNotPlayed(fixture, false)}
          >
            Open this match again
          </button>
        ) : null}
      </FixtureDetails>
    );
  }

  return (
    <FixtureDetails fixture={fixture} timezone={ctx?.timezone}>
      {fixture.state === "cancelled" ? (
        <p className="text-sm text-muted-foreground">
          This fixture was cancelled. It no longer appears on the public calendar and
          cannot be rescheduled from here.
        </p>
      ) : null}

      {proposal &&
      !result &&
      (canConfirmSchedule(fixture.state) || fixture.state === "confirmed") ? (
        <ProposedTime
          board={board}
          fixture={fixture}
          proposal={proposal}
          by={sideName(proposal.proposedBySide) ?? "A player"}
        />
      ) : null}

      {result && (result.state === "submitted" || result.state === "confirmed") ? (
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {sideName(result.submittedBySide)} logged the result
              {result.state === "confirmed"
                ? "; the opponent confirmed it."
                : !result.opponentCanAnswer
                  ? "; the opponent has no account, so you settle it."
                  : result.resultRule === "players_agree"
                    ? result.answerBy && result.needsOrganiser
                      ? "; the opponent hasn't answered for 48 hours. They still can, or you settle it."
                      : "; it counts once the opponent confirms it."
                    : "; the opponent hasn't answered yet."}
            </span>
            <button
              type="button"
              className={buttonVariants()}
              disabled={busy}
              onClick={() => void finalizeFixture(fixture)}
            >
              Finalise result
            </button>
          </div>
          <details>
            <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
              Not right? Enter the score yourself
            </summary>
            <div className="mt-2">
              <ResultEntry
                gamesToWinMatch={fixture.gamesToWinMatch}
                disabled={busy}
                isPlayerA
                playerNames={names}
                knockout={knockout}
                onSubmit={(games) => void finalizeFixture(fixture, games)}
              />
            </div>
          </details>
        </div>
      ) : null}

      {!result && fixture.state !== "finalized" && fixture.state !== "cancelled" ? (
        <div className="space-y-2 text-sm">
          <p className="font-medium text-foreground">Enter the result</p>
          <p className="text-xs text-muted-foreground">
            Final at once; you can correct it afterwards. Players can also log it
            themselves
            {fixture.resultRule === "players_agree"
              ? ": it counts once both agree."
              : " for you to finalise."}
          </p>
          <ResultEntry
            gamesToWinMatch={fixture.gamesToWinMatch}
            disabled={busy}
            isPlayerA
            playerNames={names}
            knockout={knockout}
            onSubmit={(games) => void enterResult(fixture.id, games)}
          />
        </div>
      ) : null}

      {result?.state === "disputed" ? (
        <div className="space-y-2 text-sm">
          <p className="text-warning">
            {sideName(result.submittedBySide)} logged the result and the opponent disputed
            it{result.disputeNote ? `: “${result.disputeNote}”` : "."}
          </p>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void finalizeFixture(fixture)}
          >
            Finalise as logged
          </button>
          <p className="font-medium text-foreground">Or settle it with the right score</p>
          <ResultEntry
            gamesToWinMatch={fixture.gamesToWinMatch}
            disabled={busy}
            isPlayerA
            playerNames={names}
            knockout={knockout}
            onSubmit={(games) => void finalizeFixture(fixture, games)}
          />
        </div>
      ) : null}

      {fixture.ranOut || fixture.extendedTo ? (
        <LastDayPanel board={board} fixture={fixture} waiting={Boolean(result)} />
      ) : null}

      {canConfirmSchedule(fixture.state) && fixture.confirmedStartAt && !isMain ? (
        <p className="text-sm text-muted-foreground">
          This match already has a time: the two players can agree on another, and the
          main organiser can change it.
        </p>
      ) : null}

      {canConfirmSchedule(fixture.state) && (isMain || !fixture.confirmedStartAt) ? (
        <div className="space-y-2">
          {proposal?.status !== "accepted" ? (
            <WhenFree
              fixtureId={fixture.id}
              onPick={(startUtc) =>
                setConfirmTimes((prev) => ({
                  ...prev,
                  [fixture.id]: toDateTimeLocal(startUtc),
                }))
              }
            />
          ) : null}
          {fixture.suggestedStartAt ? (
            <button
              type="button"
              className={buttonVariants({ variant: "outline", className: "text-sm" })}
              disabled={busy}
              onClick={() =>
                setConfirmTimes((prev) => ({
                  ...prev,
                  [fixture.id]: toDateTimeLocal(fixture.suggestedStartAt!),
                }))
              }
            >
              Use the suggested time
            </button>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-col gap-1 text-sm text-foreground">
              Or set a time yourself
              <input
                type="datetime-local"
                className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                value={confirmTimes[fixture.id] ?? ""}
                onChange={(e) =>
                  setConfirmTimes((prev) => ({ ...prev, [fixture.id]: e.target.value }))
                }
              />
            </label>
            <button
              type="button"
              className={buttonVariants({ variant: "outline" })}
              disabled={busy || !confirmTimes[fixture.id]}
              onClick={() => void confirmFixture(fixture)}
            >
              Confirm time
            </button>
          </div>
        </div>
      ) : null}

      {fixture.state === "confirmed" && isMain ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Change time (main organiser)
            <input
              type="datetime-local"
              className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
              value={confirmTimes[fixture.id] ?? ""}
              onChange={(e) =>
                setConfirmTimes((prev) => ({ ...prev, [fixture.id]: e.target.value }))
              }
            />
          </label>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy || !confirmTimes[fixture.id]}
            onClick={() => void confirmFixture(fixture)}
          >
            Change time
          </button>
        </div>
      ) : null}

      {fixture.state === "confirmed" || fixture.state === "in_progress" ? (
        <div className="space-y-2">
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Twitch stream URL
            <input
              type="url"
              className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
              placeholder="https://www.twitch.tv/..."
              value={streamUrls[fixture.id] ?? ""}
              onChange={(e) =>
                setStreamUrls((prev) => ({ ...prev, [fixture.id]: e.target.value }))
              }
            />
          </label>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void addStream(fixture.id)}
          >
            Add stream link
          </button>
        </div>
      ) : null}

      {(fixture.state === "confirmed" ||
        fixture.state === "in_progress" ||
        fixture.state === "result_pending" ||
        fixture.state === "postponed") && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void postponeFixture(fixture.id)}
          >
            Postpone
          </button>
          <button
            type="button"
            className={buttonVariants({ variant: "destructive" })}
            disabled={busy}
            onClick={() => void cancelFixture(fixture.id)}
          >
            Cancel fixture
          </button>
        </div>
      )}

      {fixture.state === "finalized" ? (
        <div className="space-y-2">
          <Link href={`/fixtures/${fixture.id}`} className="text-sm font-medium">
            View public fixture page →
          </Link>
          <div>
            <p className="text-sm font-medium text-foreground">
              Correct finalized result
            </p>
            <ResultEntry
              gamesToWinMatch={fixture.gamesToWinMatch}
              disabled={busy}
              isPlayerA
              playerNames={names}
              knockout={knockout}
              onSubmit={(games) => void correctFixture(fixture, games)}
            />
          </div>
        </div>
      ) : null}
    </FixtureDetails>
  );
}

/**
 * Asked for when it is opened: a league has hundreds of open matches, and one
 * request for each made the board slow.
 */
function WhenFree(props: { fixtureId: string; onPick: (startUtc: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
        When are both players free?
      </summary>
      {open ? (
        <div className="mt-2">
          <FixtureAvailability {...props} showStatus />
        </div>
      ) : null}
    </details>
  );
}

/**
 * The time a player proposed. The opponent answers it. An organiser sets it when the
 * opponent has no account, or when the event has an organiser confirm what both agreed.
 */
function ProposedTime({
  board,
  fixture,
  proposal,
  by,
}: {
  board: Board;
  fixture: FixtureView;
  proposal: ScheduleProposal;
  by: string;
}) {
  const { ctx, busy, isMain, confirmFixture } = board;
  const time = <strong>{formatDateTime(proposal.proposedStartAt, ctx?.timezone)}</strong>;
  const agreed = proposal.status === "accepted";
  const moving = fixture.state === "confirmed" && fixture.confirmedStartAt;
  const ours = agreed || !proposal.opponentCanAnswer;
  const mayI = isMain || !fixture.confirmedStartAt;
  const late = isAfterLastDay(fixture, proposal.proposedStartAt);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p className={ours ? undefined : "text-muted-foreground"}>
        {agreed ? (
          <>
            Both players agreed {moving ? "to move it to" : "on"} {time}
            {mayI ? "." : "; the main organiser confirms it."}
          </>
        ) : (
          <>
            {by} {moving ? "asked to move it to" : "proposed"} {time}
            {ours
              ? `; the opponent has no account, so ${mayI ? "you set" : "the main organiser sets"} the time.`
              : "; waiting for the opponent to answer."}
          </>
        )}
      </p>
      {ours && mayI ? (
        <button
          type="button"
          className={buttonVariants()}
          disabled={busy}
          onClick={() => void confirmFixture(fixture, proposal)}
        >
          Confirm this time
        </button>
      ) : null}
      {ours && mayI && moving ? (
        <button
          type="button"
          className={buttonVariants({ variant: "outline" })}
          disabled={busy}
          onClick={() => void board.keepTime(fixture)}
        >
          Keep the current time
        </button>
      ) : null}
      {ours && mayI && late ? (
        <p className="basis-full text-warning">
          That&apos;s after the last day to play this match. Confirming it gives the match
          until the end of that day.
        </p>
      ) : null}
    </div>
  );
}

/** The last day has passed: more time, not played, or a result (a forfeit) above. */
function LastDayPanel({
  board,
  fixture,
  waiting,
}: {
  board: Board;
  fixture: FixtureView;
  /** A logged result comes first. */
  waiting: boolean;
}) {
  const { busy, giveMoreTime, setNotPlayed } = board;
  const [day, setDay] = useState("");
  if (!fixture.ranOut) {
    return (
      <button
        type="button"
        className={buttonVariants({ variant: "outline" })}
        disabled={busy}
        onClick={() => void giveMoreTime(fixture, null)}
      >
        Take back the extra time
      </button>
    );
  }
  if (waiting) return null;
  return (
    <div className="space-y-2 rounded-lg border border-warning/35 bg-warning-soft p-3 text-sm">
      <p className="font-medium text-foreground">This match wasn&apos;t played in time</p>
      <p className="text-muted-foreground">
        Give it more time
        {fixture.bracketMatch ? "" : ", mark it as not played (no points for either)"} or
        record a forfeit under Enter the result.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-foreground">
          New last day
          <input
            type="date"
            className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={buttonVariants()}
          disabled={busy || !day}
          onClick={() => void giveMoreTime(fixture, day)}
        >
          Give more time
        </button>
        {fixture.bracketMatch ? null : (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void setNotPlayed(fixture, true)}
          >
            Not played
          </button>
        )}
      </div>
    </div>
  );
}
