"use client";

import { OverdueMark } from "./site-chrome";
import { buttonVariants } from "./ui/button";

import Link from "next/link";
import { useState } from "react";
import { formatDateTime, formatDay, resultLabel } from "../lib/bff-client";
import { isFixtureDone } from "../lib/fixture-states";
import type { PublicSeasonFixtures } from "../lib/types";
import { tableText } from "../lib/round-clock";

type Round = PublicSeasonFixtures["rounds"][number];

function scheduling(round: Round): { label: string; tone: string } {
  if (round.fixtures.some((f) => f.notPlayed))
    return { label: "Not played", tone: "bg-muted text-muted-foreground" };
  const open = round.fixtures;
  const timed = open.filter((f) => f.confirmedStartAt).length;
  if (timed === 0)
    return { label: "Not scheduled", tone: "bg-muted text-muted-foreground" };
  if (timed < open.length)
    return { label: "Partly scheduled", tone: "bg-warning-soft text-warning" };
  return { label: "Scheduled", tone: "bg-info-soft text-info" };
}

/** Timed matches newest first, then the untimed ones in their round order. */
function latestFirst(fixtures: Round["fixtures"]): Round["fixtures"] {
  const timed = fixtures
    .filter((f) => f.confirmedStartAt)
    .sort((a, b) => b.confirmedStartAt!.localeCompare(a.confirmedStartAt!));
  return [...timed, ...fixtures.filter((f) => !f.confirmedStartAt)];
}

/** The small line under a match. */
function statusText(f: Round["fixtures"][number], timezone: string): string {
  if (f.state === "cancelled") return "Cancelled";
  if (f.notPlayed) {
    return f.closedBy === "player_left"
      ? "Not played: a player left the league"
      : "Not played";
  }
  if (f.closedBy === "player_left") return "Forfeit: a player left the league";
  if (f.counts === false) return "Doesn't count: a player left the league";
  if (f.state === "postponed") return "Postponed";
  if (f.score?.doubleLoss) return "Double loss";
  if (f.confirmedStartAt) return formatDateTime(f.confirmedStartAt, timezone);
  return f.score ? "Played" : "Time not set yet";
}

type Show = "toPlay" | "played";

/**
 * The rounds with a match still outstanding, or those with a finished one, each
 * with only those matches. A bye isn't a match: it goes along with its round,
 * outstanding until the round is done (or the event ended), and in one list only.
 */
function roundsWith(rounds: Round[], played: boolean, ended: boolean): Round[] {
  return rounds.flatMap((round) => {
    const done = round.fixtures.filter((f) => isFixtureDone(f, ended));
    const open = round.fixtures.filter((f) => !isFixtureDone(f, ended));
    const fixtures = played ? done : open;
    if (fixtures.length === 0) return [];
    const byeIsPlayed = open.length === 0 || (ended && done.length > 0);
    return [{ ...round, fixtures, bye: byeIsPlayed === played ? round.bye : null }];
  });
}

/**
 * An event's matches by round. "To play" (the default) lists only the matches
 * still outstanding; "Played" has the finished (and cancelled or closed) ones. Once the
 * event has ended, "Played" is the default and the rest were "Not played".
 */
export function EventFixtures({
  data,
  timezone,
  seasonId,
  calendarHref,
  ended,
}: {
  data: PublicSeasonFixtures;
  timezone: string;
  seasonId: string;
  /** The event page's Calendar tab. */
  calendarHref: string;
  ended: boolean;
}) {
  const [picked, setShow] = useState<Show | null>(null);
  const show = picked ?? (ended ? "played" : "toPlay");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (data.rounds.length === 0) {
    return (
      <p className="rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
        No matches yet.
      </p>
    );
  }
  const toPlay = roundsWith(data.rounds, false, ended);
  // Most recent first: last round on top, the latest match first within it.
  const played = roundsWith(data.rounds, true, ended)
    .reverse()
    .map((round) => ({ ...round, fixtures: latestFirst(round.fixtures) }));
  const count = (rounds: Round[]) => rounds.reduce((n, r) => n + r.fixtures.length, 0);
  const rounds = show === "toPlay" ? toPlay : played;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show matches">
        {(
          [
            ["toPlay", `${ended ? "Not played" : "To play"} (${count(toPlay)})`],
            ["played", `Played (${count(played)})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={show === id}
            className={buttonVariants({ variant: show === id ? "default" : "outline" })}
            onClick={() => setShow(id)}
          >
            {label}
          </button>
        ))}
        <Link
          href={calendarHref}
          scroll={false}
          className={buttonVariants({
            variant: "outline",
            className: "ml-auto no-underline",
          })}
        >
          Calendar
        </Link>
      </div>
      {rounds.length === 0 ? (
        <p className="rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
          {show === "toPlay" ? "Every match has been played." : "No matches played yet."}
        </p>
      ) : null}
      {rounds.map((round) => {
        const status =
          show === "toPlay"
            ? scheduling(round)
            : { label: "Played", tone: "bg-success-soft text-success" };
        // Open to start: the next round to play, and rounds with a match booked.
        const key = `${show}:${round.roundId}`;
        const overdue = round.fixtures.filter((f) => f.overdue).length;
        const isOpen =
          open[key] ??
          (show === "toPlay" &&
            (round.roundId === toPlay[0]?.roundId ||
              round.fixtures.some((f) => f.confirmedStartAt)));
        return (
          <details
            key={key}
            className="rounded-xl border bg-card text-card-foreground shadow-xs"
            open={isOpen}
            onToggle={(e) => {
              const next = (e.currentTarget as HTMLDetailsElement).open;
              if (next !== isOpen) setOpen((prev) => ({ ...prev, [key]: next }));
            }}
          >
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-semibold text-foreground">{round.label}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${status.tone}`}>
                {status.label}
              </span>
              <span className="text-xs text-muted-foreground">
                {round.fixtures.length} match{round.fixtures.length === 1 ? "" : "es"}
              </span>
              {round.lastDay && show === "toPlay" && !ended ? (
                <span className="text-xs text-muted-foreground">
                  Play by {formatDay(round.lastDay)}
                </span>
              ) : null}
              {overdue ? <OverdueMark count={overdue} /> : null}
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {round.fixtures.map((f) => {
                const cancelled = f.state === "cancelled";
                const name = (side: "A" | "B") => {
                  const player = side === "A" ? f.playerA : f.playerB;
                  const won = f.score?.winner === side;
                  return (
                    <Link
                      href={`/players/${player.participantId}?seasonId=${seasonId}`}
                      className={`no-underline hover:text-muted-foreground ${
                        won
                          ? "font-semibold text-foreground"
                          : f.score
                            ? "text-muted-foreground"
                            : "text-foreground"
                      }`}
                    >
                      {player.displayName}
                    </Link>
                  );
                };
                return (
                  <li
                    key={f.fixtureId}
                    className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2 text-sm ${
                      cancelled || f.notPlayed || f.counts === false ? "opacity-60" : ""
                    }`}
                  >
                    <span className="min-w-0 truncate text-right">{name("A")}</span>
                    <span className="min-w-16 rounded-md bg-muted px-2 py-0.5 text-center tabular-nums">
                      {f.score?.doubleLoss
                        ? "0–0"
                        : f.score
                          ? resultLabel(f.score)
                          : "vs"}
                    </span>
                    <span className="min-w-0 truncate">{name("B")}</span>
                    <span className="col-span-3 text-center text-xs text-muted-foreground">
                      {tableText(f.tableNumber, f.tableToFollow)
                        ? `${tableText(f.tableNumber, f.tableToFollow)} · `
                        : ""}
                      {statusText(f, timezone)}
                      {f.extendedTo && show === "toPlay" && !ended
                        ? ` · play by ${formatDay(f.extendedTo)}`
                        : ""}
                      {f.overdue ? (
                        <>
                          {" · "}
                          <span className="font-medium text-warning">Overdue</span>
                        </>
                      ) : null}
                    </span>
                  </li>
                );
              })}
              {round.bye ? (
                <li className="px-4 py-2 text-center text-xs text-muted-foreground">
                  Bye: {round.bye.displayName}
                </li>
              ) : null}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
