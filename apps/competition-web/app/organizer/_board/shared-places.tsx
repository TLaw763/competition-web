"use client";

import { useState } from "react";
import { buttonVariants } from "../../../components/ui/button";
import type { ExtraGames, SharedPlace } from "../../../lib/types";
import type { Board } from "./use-board";

const listNames = (names: string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const DECIDES = {
  winner: "It decides who wins, so they play one extra game.",
  cut: "It decides who makes the top cut, so they play one extra game.",
};

/** Overview: players nothing in the table separates, and who won their extra game. */
export function SharedPlaces({ board, info }: { board: Board; info: ExtraGames }) {
  const { busy, enterExtraGame, undoExtraGame } = board;
  const deciding = info.shared.filter((s) => s.decides);
  const others = info.shared.filter((s) => !s.decides);
  if (info.shared.length === 0 && info.entered.length === 0) return null;
  const form = (shared: SharedPlace) => (
    <SharedPlaceForm
      key={shared.players.map((p) => p.participantId).join()}
      shared={shared}
      busy={busy}
      onEnter={(winnerId) => void enterExtraGame(shared, winnerId)}
    />
  );
  return (
    <section
      aria-labelledby="shared-places"
      className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5"
    >
      <div>
        <h2 id="shared-places" className="text-lg font-semibold text-foreground">
          Shared places
        </h2>
        <p className="text-sm text-muted-foreground">
          Nothing in the table separates these players. An extra game gives no points: it
          only puts its winner above the others.
        </p>
      </div>
      {deciding.length > 0 ? (
        <ul className="space-y-2 text-sm">{deciding.map(form)}</ul>
      ) : null}
      {others.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-foreground">
            Shared places that decide nothing in this event ({others.length})
          </summary>
          <p className="mt-2 text-muted-foreground">
            They can stay shared. Enter an extra game only if the place matters somewhere
            else, for example for who goes on to another event.
          </p>
          <ul className="mt-2 space-y-2">{others.map(form)}</ul>
        </details>
      ) : null}
      {info.entered.length > 0 ? (
        <ul className="space-y-2 text-sm" aria-label="Extra games entered">
          {info.entered.map((game) => (
            <li
              key={game.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/50 p-3"
            >
              <span>
                {game.winner?.displayName ?? "A player"} won the extra game with{" "}
                {listNames(
                  game.players
                    .filter((p) => p.participantId !== game.winner?.participantId)
                    .map((p) => p.displayName),
                )}
                {game.enteredBy ? ` (entered by ${game.enteredBy})` : ""}.
                {game.counts
                  ? ""
                  : " It doesn't count now: other players share that place, or nobody does."}
              </span>
              <button
                type="button"
                className={buttonVariants({ variant: "outline" })}
                disabled={busy}
                onClick={() => void undoExtraGame(game.id)}
              >
                Undo
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SharedPlaceForm({
  shared,
  busy,
  onEnter,
}: {
  shared: SharedPlace;
  busy: boolean;
  onEnter: (winnerId: string) => void;
}) {
  const [winnerId, setWinnerId] = useState("");
  return (
    <li className="space-y-2 rounded-lg border bg-muted/50 p-3">
      <p className="text-foreground">
        {listNames(shared.players.map((p) => p.displayName))} share place {shared.place}.{" "}
        {shared.decides ? DECIDES[shared.decides] : null}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onEnter(winnerId);
        }}
      >
        <label className="flex min-w-0 flex-col gap-1 text-foreground">
          Who won the extra game?
          <select
            className="h-9 max-w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            required
            value={winnerId}
            onChange={(e) => setWinnerId(e.target.value)}
          >
            <option value="">Choose a player</option>
            {shared.players
              .filter((p) => p.canWin)
              .map((p) => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
          </select>
        </label>
        <button type="submit" className={buttonVariants()} disabled={busy}>
          Save extra game
        </button>
      </form>
    </li>
  );
}
