"use client";

import { buttonVariants } from "./ui/button";

import { FixtureStateBadge, OverdueMark } from "./site-chrome";
import { openProposal } from "../lib/access";
import { formatDateTime, formatDay, scoreLabel } from "../lib/bff-client";
import { closedNote, isFixtureClosed, lastDayOf } from "../lib/fixture-states";
import type { FixtureView } from "../lib/types";
import { formatMasterDuelId } from "../lib/games";
import { tableText } from "../lib/round-clock";

type FixtureCardProps = {
  fixture: FixtureView;
  timezone?: string;
  children?: React.ReactNode;
  /** Anchor id, e.g. for links from the organiser's approvals list. */
  id?: string;
  /** The small line above the players; the round's label by default. */
  eyebrow?: string;
};

export function FixtureCard({
  fixture,
  timezone,
  children,
  id,
  eyebrow,
}: FixtureCardProps) {
  const title =
    fixture.participantADisplayName && fixture.participantBDisplayName
      ? `${fixture.participantADisplayName} vs ${fixture.participantBDisplayName}`
      : `vs ${fixture.opponentDisplayName ?? "TBD"}`;

  return (
    <li
      id={id}
      className="rounded-xl border bg-card text-card-foreground shadow-xs scroll-mt-4 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {eyebrow ?? fixture.roundLabel ?? "Fixture"}
            {tableText(fixture.tableNumber, fixture.tableToFollow)
              ? ` · ${tableText(fixture.tableNumber, fixture.tableToFollow)}`
              : ""}
          </p>
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {fixture.opponentMasterDuelId ? (
            <p className="text-sm text-muted-foreground">
              {fixture.opponentDisplayName ?? "Opponent"}&apos;s Master Duel ID{" "}
              <span className="font-medium tabular-nums text-foreground">
                {formatMasterDuelId(fixture.opponentMasterDuelId)}
              </span>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {fixture.overdue ? <OverdueMark /> : null}
          <FixtureStateBadge
            state={
              fixture.resultSubmission?.state === "submitted"
                ? "result_pending"
                : fixture.state
            }
            notPlayed={fixture.notPlayed}
          />
        </div>
      </div>
      <FixtureDetails fixture={fixture} timezone={timezone} playerCard>
        {children}
      </FixtureDetails>
    </li>
  );
}

/** Its time, last day and result, and what can be done to it, without the names. */
export function FixtureDetails({
  fixture,
  timezone,
  children,
  playerCard = false,
}: Pick<FixtureCardProps, "fixture" | "timezone" | "children"> & {
  playerCard?: boolean;
}) {
  const note = closedNote(fixture);
  const lastDay = lastDayOf(fixture);
  const proposal = openProposal(fixture);
  // On a player card the proposal and its note are in the form below.
  const omitTime =
    fixture.notPlayed ||
    fixture.closedBy ||
    (playerCard && !fixture.confirmedStartAt && (fixture.resultSubmission || proposal));
  return (
    <>
      {note ? <p className="mt-3 text-sm text-muted-foreground">{note}</p> : null}
      {omitTime ? null : fixture.confirmedStartAt ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Confirmed: {formatDateTime(fixture.confirmedStartAt, timezone)}
        </p>
      ) : proposal ? (
        <div className="mt-3 space-y-1 text-sm">
          <p className="text-warning">
            Proposed: {formatDateTime(proposal.proposedStartAt, timezone)}
          </p>
          {proposal.note ? (
            <p className="text-muted-foreground">Note: {proposal.note}</p>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          No time set yet.
          {fixture.suggestedStartAt ? (
            <>
              {" "}
              Suggested start:{" "}
              <strong className="text-foreground">
                {formatDateTime(fixture.suggestedStartAt, timezone ?? fixture.timezone)}
              </strong>
              .
            </>
          ) : null}
        </p>
      )}

      {!lastDay || isFixtureClosed(fixture) ? null : fixture.overdue ? (
        <p className="mt-2 text-sm text-warning">
          The last day to play this match was {formatDay(lastDay)}. An organiser decides
          what happens to it.
        </p>
      ) : fixture.ranOut ? (
        // Played, with its result still to settle.
        <p className="mt-2 text-sm text-muted-foreground">
          The last day to play this match was {formatDay(lastDay)}.
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Play by <strong className="text-foreground">{formatDay(lastDay)}</strong>, end
          of day{fixture.timezone ? ` (${fixture.timezone})` : ""}.
          {fixture.extendedTo ? " This match got more time." : ""}
        </p>
      )}

      {fixture.state === "cancelled" ? (
        <p className="mt-2 text-sm text-muted-foreground">
          This match was cancelled and will not count toward standings.
        </p>
      ) : fixture.matches.some((m) => m.outcome) ? (
        <p className="mt-2 text-sm text-foreground">
          Result:{" "}
          {scoreLabel(
            fixture.matches.find((m) => m.outcome)!,
            {
              a: fixture.participantADisplayName ?? "Player A",
              b: fixture.participantBDisplayName ?? "Player B",
            },
            fixture.gamesToWinMatch,
          )}
          {!isFixtureClosed(fixture) ? (
            <span className="text-muted-foreground"> · pending confirmation</span>
          ) : null}
        </p>
      ) : null}

      {children ? (
        <div className="mt-4 space-y-3 border-t border-border pt-4">{children}</div>
      ) : null}
    </>
  );
}

export function ScoreQuickPick({
  onSelect,
  disabled,
  presets,
}: {
  onSelect: (myWins: number, opponentWins: number) => void;
  disabled?: boolean;
  presets: Array<{ label: string; myWins: number; opponentWins: number }>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {presets.map((preset) => (
        <button
          key={preset.label}
          type="button"
          disabled={disabled}
          className={buttonVariants({ variant: "outline" })}
          onClick={() => onSelect(preset.myWins, preset.opponentWins)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}
