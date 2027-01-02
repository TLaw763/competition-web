"use client";

import { useState } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { formatDateTime } from "../../../lib/bff-client";
import { focusWhenGone } from "../../../lib/focus";
import type { Board } from "./use-board";

/** A list this long gets a search box. */
const LONG_LIST = 10;

/** Check-in on Rounds & results: open it, mark who is there, and who was dropped. */
export function CheckInSection({ board }: { board: Board }) {
  const {
    ctx,
    checkIn,
    openCheckIn,
    markCheckedIn,
    rosterPlayers,
    setDropped,
    swiss,
    busy,
    ended,
  } = board;
  const [query, setQuery] = useState("");
  if (!ctx || !checkIn) return null;
  const { state, players } = checkIn;
  const missed = players.filter((p) => p.missed);
  const canComeBack = swiss !== null && swiss.roundsPaired < swiss.roundsTotal;
  const found = players.filter((p) =>
    p.displayName.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (state === "closed" && (!missed.length || ended)) return null;

  return (
    <section
      aria-labelledby="board-check-in"
      className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-4 p-5"
    >
      <div>
        <h2
          id="board-check-in"
          tabIndex={-1}
          className="text-lg font-semibold text-foreground"
        >
          Check-in
        </h2>
        <p className="text-sm text-muted-foreground" role="status">
          {state === "open"
            ? `Open. ${checkIn.checkedIn} of ${players.length} checked in.`
            : state === "closed"
              ? `Closed. ${missed.length} ${missed.length === 1 ? "player was" : "players were"} dropped for not checking in.`
              : checkIn.opensAt
                ? `Opens ${formatDateTime(checkIn.opensAt, ctx.timezone)}, an hour before the start.`
                : "The event has no start time, so open it yourself."}
        </p>
      </div>
      {state === "not_open" ? (
        <button
          ref={focusWhenGone("board-check-in")}
          type="button"
          className={buttonVariants({ className: "h-11 px-6" })}
          onClick={() => void openCheckIn()}
        >
          Open check-in now
        </button>
      ) : null}
      {state === "open" ? (
        <>
          {players.length > LONG_LIST ? (
            <label className="flex max-w-xs flex-col gap-1 text-sm text-foreground">
              Find a player
              <input
                type="search"
                className="h-11 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          ) : null}
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {found.map((player) => {
              const isIn = player.checkedInAt !== null;
              return (
                <li
                  key={player.participantId}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0 break-words text-foreground">
                    {player.displayName}
                    {isIn ? (
                      <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-xs text-success">
                        In
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className={buttonVariants({
                      variant: isIn ? "ghost" : "outline",
                      className: "h-11 min-w-24",
                    })}
                    aria-label={`${isIn ? "Undo check-in of" : "Check in"} ${player.displayName}`}
                    onClick={() => void markCheckedIn(player.participantId, !isIn)}
                  >
                    {isIn ? "Undo" : "Check in"}
                  </button>
                </li>
              );
            })}
          </ul>
          {found.length ? null : (
            <p className="text-sm text-muted-foreground">
              {players.length
                ? "No player with that name."
                : "No players on the roster yet."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Someone not on the list? Add them under Roster, then check them in here.
          </p>
        </>
      ) : null}
      {state === "closed" ? (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {missed.map((player) => {
              const row = rosterPlayers.find((p) => p.id === player.participantId);
              return (
                <li
                  key={player.participantId}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0 break-words text-foreground">
                    {player.displayName}
                  </span>
                  {row && canComeBack ? (
                    <button
                      // With nobody left on the list, this whole section goes.
                      ref={focusWhenGone("board-check-in", "board-swiss-rounds")}
                      type="button"
                      className={buttonVariants({
                        variant: "outline",
                        className: "h-11",
                      })}
                      aria-label={`Bring back ${player.displayName}`}
                      // Not disabled: that would take the keyboard focus away.
                      aria-disabled={busy}
                      onClick={() => {
                        if (!busy) void setDropped(row, false);
                      }}
                    >
                      Bring back
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            {canComeBack
              ? "Dropped by mistake? Bring them back: they play from the next round, without points for the rounds they missed."
              : swiss
                ? "Every Swiss round is paired, so they can't join any more."
                : "The bracket is made, so they can't join it any more."}
          </p>
        </>
      ) : null}
    </section>
  );
}
