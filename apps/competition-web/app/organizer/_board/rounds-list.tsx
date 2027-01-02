"use client";

import { OverdueMark } from "../../../components/site-chrome";
import { buttonVariants } from "../../../components/ui/button";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatDateTime,
  formatDay,
  resultLabel,
  scoreLabel,
} from "../../../lib/bff-client";
import { isFixtureDone, lastDayOf } from "../../../lib/fixture-states";
import {
  hasPlayer,
  readMatchFilter,
  withMatchFilter,
  type MatchFilter,
  type MatchView,
} from "../../../lib/match-filter";
import type { FixtureView } from "../../../lib/types";
import { tableText } from "../../../lib/round-clock";
import { OrganiserFixture } from "./fixture-controls";
import type { Board } from "./use-board";

type RoundGroup = {
  roundId: string;
  label: string;
  lastDay: string | null;
  fixtures: FixtureView[];
  done: number;
  timed: number;
  waiting: number;
  /** Not played by their last day: an organiser decides. */
  overdue: number;
};

/** Fixtures in round order (as the API lists them), one group per round. */
export function groupByRound(fixtures: FixtureView[], ended: boolean): RoundGroup[] {
  const groups = new Map<string, RoundGroup>();
  for (const fixture of fixtures) {
    let group = groups.get(fixture.roundId);
    if (!group) {
      group = {
        roundId: fixture.roundId,
        label: fixture.roundLabel ?? "Round",
        lastDay: fixture.roundLastDay ?? null,
        fixtures: [],
        done: 0,
        timed: 0,
        waiting: 0,
        overdue: 0,
      };
      groups.set(fixture.roundId, group);
    }
    group.fixtures.push(fixture);
    if (isFixtureDone(fixture, ended)) group.done += 1;
    if (fixture.confirmedStartAt) group.timed += 1;
    if (fixture.overdue) group.overdue += 1;
    const result = fixture.resultSubmission?.state;
    if (result === "submitted" || result === "confirmed" || result === "disputed") {
      group.waiting += 1;
    }
  }
  return [...groups.values()];
}

/** Finished first: the latest match first (untimed ones after, in round order). */
function latestFirst(fixtures: FixtureView[]): FixtureView[] {
  const timed = fixtures
    .filter((f) => f.confirmedStartAt)
    .sort((a, b) => b.confirmedStartAt!.localeCompare(a.confirmedStartAt!));
  return [...timed, ...fixtures.filter((f) => !f.confirmedStartAt)];
}

/** A longer list starts with only its first round open. */
const SHORT_LIST = 30;

const lineId = (fixtureId: string) => `match-line-${fixtureId}`;

/**
 * Every match as a line, in collapsible rounds; a line opens on tap, one at a time.
 *
 * Views: Upcoming (still to play or settle, oldest round first), Needs me (the same
 * matches as "Needs you" on Overview), Overdue (not played by its last day) and Past
 * (finalised, cancelled or closed, newest round first). Once the event has ended,
 * Past comes first and the rest is Not played.
 *
 * Quick entry: type a name, pick the result, and the name is selected for the next
 * one. Without a name typed, the next line gets the focus. Nothing opens by itself
 * after a result: a second tap could then settle the wrong match.
 */
export function RoundsList({ board }: { board: Board }) {
  const { fixtures, ended, approvals, queueAddress } = board;
  const [filter, setFilter] = useState<MatchFilter>(() =>
    readMatchFilter(board.searchParams),
  );
  const [opened, setOpened] = useState<string | null>(null);
  // Rounds opened or closed by hand, by view: a round can be in more than one.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const searchBox = useRef<HTMLInputElement>(null);

  const needs = useMemo(
    () => new Map(approvals.map((a) => [a.fixture.id, a.reason])),
    [approvals],
  );
  // Round headers describe the whole round, whatever the list is narrowed to.
  const whole = useMemo(
    () => new Map(groupByRound(fixtures, ended).map((g) => [g.roundId, g])),
    [fixtures, ended],
  );
  const hasLastDays = useMemo(() => fixtures.some((f) => lastDayOf(f)), [fixtures]);
  const views: Array<[MatchView, string]> = ended
    ? [
        ["upcoming", "Not played"],
        ["past", "Past"],
      ]
    : [
        ["upcoming", "Upcoming"],
        ["needs", "Needs me"],
        ...(hasLastDays ? [["overdue", "Overdue"] as [MatchView, string]] : []),
        ["past", "Past"],
      ];
  const show = views.some(([id]) => id === filter.view)
    ? filter.view!
    : ended
      ? "past"
      : "upcoming";
  // A round from an old address that isn't there any more narrows nothing.
  const roundId = whole.has(filter.roundId) ? filter.roundId : "";
  const player = filter.player.trim();

  /** The matches in each view, for these filters. */
  const listsFor = (typed: string): Record<MatchView, FixtureView[]> => {
    const found = fixtures.filter(
      (f) => (!roundId || f.roundId === roundId) && hasPlayer(f, typed),
    );
    const upcoming = found.filter((f) => !isFixtureDone(f, ended));
    return {
      upcoming,
      needs: upcoming.filter((f) => needs.has(f.id)),
      overdue: upcoming.filter((f) => f.overdue),
      past: found.filter((f) => isFixtureDone(f, ended)),
    };
  };
  const lists = listsFor(player);
  const matches = lists[show];
  const groups = groupByRound(matches, ended);
  if (show === "past") {
    groups.reverse();
    for (const group of groups) group.fixtures = latestFirst(group.fixtures);
  }

  const narrowed = Boolean(player || roundId);
  const keyOf = (id: string) => `${show}:${id}`;
  const isGroupOpen = (id: string) =>
    open[keyOf(id)] ??
    (narrowed ||
      (show === "upcoming"
        ? matches.length <= SHORT_LIST || id === groups[0]?.roundId
        : show !== "past"));
  const lines = groups
    .filter((g) => isGroupOpen(g.roundId))
    .flatMap((g) => g.fixtures.map((f) => f.id));

  function narrow(next: Partial<MatchFilter>) {
    setFilter((prev) => ({ ...prev, ...next }));
    setOpened(null);
    // A round closed by hand earlier mustn't hide what is found now.
    if (next.player !== undefined || next.roundId !== undefined) setOpen({});
  }

  /** The only match found opens at once: that saves a tap. */
  function type(typed: string) {
    narrow({ player: typed });
    const found = typed.trim() ? listsFor(typed)[show] : [];
    if (found.length === 1) setOpened(found[0]!.id);
  }

  // A link to one match ("Review →" on Overview) opens it, once.
  const linked = useRef(false);
  useEffect(() => {
    const target = window.location.hash.match(/^#fixture-(.+)$/)?.[1];
    const fixture = target && fixtures.find((f) => f.id === target);
    if (!fixture || linked.current) return;
    linked.current = true;
    const view: MatchView = isFixtureDone(fixture, ended) ? "past" : "upcoming";
    setFilter((prev) => ({
      view: prev.view === "needs" && needs.has(fixture.id) ? "needs" : view,
      player: "",
      roundId: "",
    }));
    setOpen((prev) => ({
      ...prev,
      [`needs:${fixture.roundId}`]: true,
      [`${view}:${fixture.roundId}`]: true,
    }));
    setOpened(fixture.id);
    requestAnimationFrame(() =>
      document.getElementById(`fixture-${target}`)?.scrollIntoView({ block: "start" }),
    );
  }, [fixtures, ended, needs]);

  // The filters go in the address; typing waits for a pause, because browsers limit
  // how often it may change. A link to one match has done its work, so it goes.
  const written = useRef(filter.player);
  useEffect(() => {
    const pause = written.current === filter.player ? 0 : 300;
    return queueAddress(() => {
      written.current = filter.player;
      const { pathname, search, hash } = window.location;
      const next = withMatchFilter(search, filter);
      if (next !== new URLSearchParams(search).toString() || (hash && linked.current)) {
        window.history.replaceState(null, "", `${pathname}?${next}`);
      }
    }, pause);
  }, [filter, queueAddress]);

  // The opened match left the list because it was settled: on to the next one.
  const before = useRef({ fixtures, lines });
  useEffect(() => {
    const prev = before.current;
    before.current = { fixtures, lines };
    if (prev.fixtures === fixtures || !opened || matches.some((f) => f.id === opened)) {
      return;
    }
    const at = prev.lines.indexOf(opened);
    setOpened(null);
    // Unless the organiser went on to something else while it was being saved.
    // The search box can still have the focus: a tap on an iPhone doesn't move it,
    // and typing would have closed the match.
    const active = document.activeElement ?? document.body;
    if (at < 0 || (active !== document.body && active !== searchBox.current)) return;
    const next = prev.lines.slice(at + 1).find((id) => lines.includes(id)) ?? lines[0];
    if (player || !next) {
      searchBox.current?.focus();
      searchBox.current?.select();
    } else {
      document.getElementById(lineId(next))?.focus();
    }
  }, [fixtures, lines, matches, opened, player]);

  if (fixtures.length === 0) {
    return <p className="text-sm text-muted-foreground">No matches yet.</p>;
  }

  const setAll = (value: boolean) =>
    setOpen((prev) => ({
      ...prev,
      ...Object.fromEntries(groups.map((g) => [keyOf(g.roundId), value])),
    }));

  return (
    <section className="space-y-3" aria-label="Matches by round">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">Matches</h2>
        <div className="flex gap-2">
          {(
            [
              ["Open all", true],
              ["Close all", false],
            ] as const
          ).map(([label, value]) => (
            <button
              key={label}
              type="button"
              className={buttonVariants({
                variant: "outline",
                className: "px-2 py-0.5 text-xs",
              })}
              onClick={() => setAll(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show matches">
        {views.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={show === id}
            className={buttonVariants({
              variant: show === id ? "default" : "outline",
              className: "px-3",
            })}
            onClick={() => narrow({ view: id })}
          >
            {label} ({lists[id].length})
          </button>
        ))}
      </div>
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-foreground sm:max-w-sm">
          Find a match
          {/* 16px on a phone: iOS zooms in on a smaller field. */}
          <input
            ref={searchBox}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            className="h-10 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
            placeholder="One or both players"
            value={filter.player}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !player || !lines[0]) return;
              // Or the same key press would click the line, and close it again.
              e.preventDefault();
              const first = opened ?? lines[0];
              setOpened(first);
              document.getElementById(lineId(first))?.focus();
            }}
          />
        </label>
        <label className="flex w-32 flex-col gap-1 text-sm text-foreground sm:w-48">
          Round
          <select
            className="h-10 rounded-md border border-input bg-background px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
            value={roundId}
            onChange={(e) => narrow({ roundId: e.target.value })}
          >
            <option value="">All</option>
            {[...whole.values()].map((round) => (
              <option key={round.roundId} value={round.roundId}>
                {round.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {groups.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
          <p>{narrowed ? "No match like that here." : EMPTY[show]}</p>
          {narrowed ? (
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm" })}
              onClick={() => narrow({ player: "", roundId: "" })}
            >
              Clear the filters
            </button>
          ) : null}
        </div>
      ) : null}
      {groups.map((group) => {
        const key = keyOf(group.roundId);
        const isOpen = isGroupOpen(group.roundId);
        const round = whole.get(group.roundId) ?? group;
        const total = round.fixtures.length;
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
              <span className="font-semibold text-foreground">{group.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  round.done === total
                    ? "bg-success/15 text-success"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {round.done}/{total} done
              </span>
              {ended ? null : (
                <span className="text-xs text-muted-foreground">
                  {round.timed === total
                    ? "all timed"
                    : round.timed === 0
                      ? "no times yet"
                      : `${round.timed}/${total} timed`}
                </span>
              )}
              {round.lastDay && round.done < total && !ended ? (
                <span className="text-xs text-muted-foreground">
                  Play by {formatDay(round.lastDay)}
                </span>
              ) : null}
              {round.waiting ? (
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
                  {round.waiting} result{round.waiting === 1 ? "" : "s"} waiting
                </span>
              ) : null}
              {round.overdue ? <OverdueMark count={round.overdue} /> : null}
            </summary>
            {isOpen ? (
              <ul className="divide-y divide-border border-t border-border">
                {group.fixtures.map((fixture) => (
                  <MatchLine
                    key={fixture.id}
                    board={board}
                    fixture={fixture}
                    reason={needs.get(fixture.id)}
                    opened={opened === fixture.id}
                    onToggle={() => setOpened(opened === fixture.id ? null : fixture.id)}
                  />
                ))}
              </ul>
            ) : null}
          </details>
        );
      })}
    </section>
  );
}

const EMPTY: Record<MatchView, string> = {
  upcoming: "Every match is finalised. They're under Past.",
  needs: "Nothing waits for you.",
  overdue: "No match is overdue.",
  past: "No matches finalised yet.",
};

/** One match: who, when or the score, and who has to act. Opens on tap. */
function MatchLine({
  board,
  fixture,
  reason,
  opened,
  onToggle,
}: {
  board: Board;
  fixture: FixtureView;
  /** Why it waits for this organiser. */
  reason?: string;
  opened: boolean;
  onToggle: () => void;
}) {
  const match = fixture.matches.find((m) => m.outcome && m.score);
  const score = match?.score;
  const name = (side: "A" | "B") => (
    <span
      className={`min-w-0 truncate ${side === "A" ? "text-right" : ""} ${
        score?.winner === side ? "font-semibold" : ""
      }`}
    >
      {nameOf(fixture, side)}
    </span>
  );
  const panel = `match-panel-${fixture.id}`;
  return (
    <li id={`fixture-${fixture.id}`} className="scroll-mt-20">
      <button
        type="button"
        id={lineId(fixture.id)}
        aria-expanded={opened}
        aria-controls={opened ? panel : undefined}
        className={`grid w-full scroll-mt-20 grid-cols-[1fr_auto_1fr] items-center gap-x-2 px-4 py-2 text-left text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 ${
          opened ? "bg-accent" : ""
        }`}
        onClick={onToggle}
      >
        {name("A")}{" "}
        <span className="min-w-12 text-center tabular-nums text-muted-foreground">
          {match && score
            ? resultLabel({
                gamesToWinMatch: fixture.gamesToWinMatch,
                outcome: match.outcome!,
                ...score,
              })
            : "vs"}
        </span>{" "}
        {name("B")}{" "}
        <span
          className={`col-span-3 text-center text-xs ${
            reason ? "text-warning" : "text-muted-foreground"
          }`}
        >
          {tableText(fixture.tableNumber, fixture.tableToFollow)
            ? `${tableText(fixture.tableNumber, fixture.tableToFollow)} · `
            : ""}
          {reason
            ? reason[0]!.toUpperCase() + reason.slice(1)
            : lineStatus(fixture, board.ctx?.timezone)}
        </span>
      </button>
      {opened ? (
        <div id={panel} className="px-4 pb-4">
          <OrganiserFixture board={board} fixture={fixture} />
        </div>
      ) : null}
    </li>
  );
}

function nameOf(fixture: FixtureView, side: "A" | "B"): string {
  return side === "A"
    ? (fixture.participantADisplayName ?? "Player A")
    : (fixture.participantBDisplayName ?? "Player B");
}

/** The small text under a match that doesn't wait for this organiser. */
function lineStatus(fixture: FixtureView, timezone?: string): string {
  const { turn, state } = fixture;
  if (state === "cancelled") return "Cancelled";
  const match = fixture.matches.find((m) => m.outcome);
  if (state === "finalized" && match?.outcome?.startsWith("forfeit")) {
    return scoreLabel(match, { a: nameOf(fixture, "A"), b: nameOf(fixture, "B") });
  }
  if (fixture.closedBy === "player_left") {
    return `${fixture.notPlayed ? "Not played" : "Double loss"}: a player left the league`;
  }
  if (fixture.notPlayed) return "Not played";
  if (turn?.who === "player_a" || turn?.who === "player_b") {
    const who = nameOf(fixture, turn.who === "player_a" ? "A" : "B");
    return `${turn.what === "time" ? "Time proposed" : "Result logged"}, waiting for ${who}`;
  }
  if (turn?.who === "main_organiser") return "New time waits for the main organiser";
  if (state === "postponed") return "Postponed";
  const time =
    fixture.confirmedStartAt && formatDateTime(fixture.confirmedStartAt, timezone);
  if (state === "finalized") return time || "Played";
  const moreTime = fixture.extendedTo
    ? ` · play by ${formatDay(fixture.extendedTo)}`
    : "";
  if (!time) return `No time yet${moreTime}`;
  return turn?.what === "result" ? `${time} · no result yet` : `${time}${moreTime}`;
}
