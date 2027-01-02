"use client";

import { buttonVariants } from "../../../components/ui/button";
import { cn } from "@enigmic-co/ui/cn";

import Link from "next/link";
import { isFixtureClosed, isFixtureDone } from "../../../lib/fixture-states";
import type { Board } from "./use-board";
import { RepeatEvent } from "./repeat-event";
import { SharedPlaces } from "./shared-places";

/** Overview: what needs the organiser now, and the event's main actions. */
export function OverviewTab({ board }: { board: Board }) {
  const {
    ctx,
    busy,
    groupId,
    isMain,
    approvals,
    ended,
    access,
    completeEvent,
    changeWinner,
    winner,
    reopenEvent,
    rebuildStandings,
    fixtures,
    rosterPlayers,
    select,
  } = board;
  const playersAgree =
    board.seasons.find((s) => s.id === ctx?.seasonId)?.resultRule !==
    "organiser_confirms";
  const done = fixtures.filter((f) => isFixtureDone(f, ended)).length;
  const rounds = new Set(fixtures.map((f) => f.roundId)).size;
  const notPlayed = fixtures.filter((f) => f.notPlayed).length;
  const untimed = fixtures.filter(
    (f) => !f.confirmedStartAt && !isFixtureClosed(f),
  ).length;

  // Matches without a time or a result don't stop the event from ending.
  // Every open result does, also one that isn't on the list yet.
  const openResults = fixtures.filter(
    ({ resultSubmission: r, notPlayed, closedBy }) =>
      r && !notPlayed && !closedBy && /^(submitted|confirmed|disputed)$/.test(r.state),
  );
  const resultsWait = openResults.length > 0;
  const stillAnswering = openResults.filter(
    (f) => f.resultSubmission!.needsOrganiser === false,
  ).length;

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {isMain && groupId ? (
          <Link
            href={`/organizer/create?groupId=${groupId}`}
            className={buttonVariants({ className: "no-underline" })}
          >
            Create event
          </Link>
        ) : null}
        {ctx && isMain && board.loaded ? (
          <RepeatEvent key={ctx.seasonId} board={board} />
        ) : null}
        <button
          type="button"
          className={buttonVariants({ variant: "outline" })}
          disabled={busy || !ctx}
          onClick={() => void rebuildStandings()}
        >
          Rebuild standings
        </button>
        <Link
          href={ctx ? `/standings?seasonId=${ctx.seasonId}` : "/standings"}
          className={buttonVariants({ variant: "outline", className: "no-underline" })}
        >
          Event page
        </Link>
        {ctx && isMain && !ended ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy || resultsWait}
            title={resultsWait ? "Settle the logged results first" : undefined}
            onClick={() => void completeEvent()}
          >
            Complete event
          </button>
        ) : null}
        {ctx && ended && access?.platformAdmin ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => void reopenEvent()}
          >
            Reopen event
          </button>
        ) : null}
      </div>

      {ended ? (
        <div
          className={cn(
            "rounded-md border border-info/35 bg-info-soft p-3 text-foreground",
            "space-y-2 text-sm",
          )}
        >
          <p>
            This event has ended: its table and results are final.{" "}
            <Link href="/?tab=past" className="font-medium">
              Past events →
            </Link>
          </p>
          {winner ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p>
                {winner.winner ? (
                  <>
                    Winner: <strong>{winner.winner.displayName}</strong>
                  </>
                ) : (
                  <strong>No winner decided</strong>
                )}
                {winner.decision?.decidedBy
                  ? ` (decided by ${winner.decision.decidedBy})`
                  : ""}
                {winner.decision?.reason ? `: ${winner.decision.reason}` : ""}
              </p>
              {isMain ? (
                <button
                  type="button"
                  className={buttonVariants({ variant: "outline" })}
                  disabled={busy}
                  onClick={() => void changeWinner()}
                >
                  {winner.winner ? "Change winner" : "Choose the winner"}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {!ctx ? (
        <div
          className={cn(
            "rounded-md border border-info/35 bg-info-soft p-3 text-foreground",
            "text-sm",
          )}
        >
          No events in this group yet.
          {isMain
            ? " Use Create event to set one up."
            : " The main organiser creates events."}
        </div>
      ) : null}

      {ctx ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Players",
              value: rosterPlayers.length,
              tab: isMain ? "roster" : null,
            },
            { label: "Rounds", value: rounds, tab: "rounds" },
            { label: "Matches done", value: `${done}/${fixtures.length}`, tab: "rounds" },
            ended
              ? { label: "Not played", value: notPlayed, tab: "rounds" }
              : { label: "Still without a time", value: untimed, tab: "schedule" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border bg-muted/50 p-3">
              <dt className="text-xs text-muted-foreground">{stat.label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                {stat.tab ? (
                  <button
                    type="button"
                    className="hover:text-muted-foreground"
                    onClick={() =>
                      select({ tab: stat.tab as "roster" | "rounds" | "schedule" })
                    }
                  >
                    {stat.value}
                  </button>
                ) : (
                  stat.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {ctx ? (
        <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Needs you</h2>
            <p className="text-sm text-muted-foreground">
              {playersAgree
                ? "Times and results count once both players agree. Disputes, results without an answer and times only you can set wait for you here."
                : "Players agree times and results between them; nothing is public or counts until you confirm it here."}{" "}
              A match that wasn&apos;t played by its last day waits here too.
            </p>
          </div>
          {approvals.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {approvals.map((item) => (
                <li
                  key={item.fixture.id}
                  className="rounded-lg border bg-muted/50 flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <span
                    className={
                      item.kind === "dispute" ? "text-warning" : "text-foreground"
                    }
                  >
                    {item.label}
                  </span>
                  <Link
                    href={`/organizer?groupId=${groupId}&seasonId=${ctx.seasonId}&tab=rounds&show=needs#fixture-${item.fixture.id}`}
                    scroll={false}
                    className="font-medium"
                  >
                    Review →
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {stillAnswering > 0 ? (
            <p className="text-sm text-muted-foreground">
              {stillAnswering === 1
                ? "1 logged result waits for the opponent. It"
                : `${stillAnswering} logged results wait for the opponent. Each`}{" "}
              comes here after 48 hours without an answer.
            </p>
          ) : null}
          {board.answers && board.answers.unanswered > 0 ? (
            <p className="text-sm text-muted-foreground">
              So far {board.answers.unanswered} of {board.answers.logged}{" "}
              {board.answers.logged === 1 ? "result" : "results"} the opponent could
              answer had no answer after 48 hours ({board.answers.unansweredWithTime} with
              a set match time).
            </p>
          ) : null}
        </section>
      ) : null}

      {ctx && !ended && board.extraGames ? (
        <SharedPlaces board={board} info={board.extraGames} />
      ) : null}
    </>
  );
}
