"use client";

import { useState } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { focusWhenGone } from "../../../lib/focus";
import type { Board } from "./use-board";

const CUT_SIZES = [4, 8, 16, 32];

const INPUT =
  "h-11 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

function describe(rounds: number, cutSize: number | null) {
  const count = `${rounds} ${rounds === 1 ? "round" : "rounds"}`;
  return cutSize === null ? `${count}, no top cut` : `${count} and a top ${cutSize}`;
}

/** Rounds and top cut of a one-day Swiss, with the suggestion, until round 1. */
export function SwissFormatSection({ board }: { board: Board }) {
  const { swissFormat: format, saveSwissFormat, isMain, busy } = board;
  // What the organiser is typing. Null: show what is set, also when it changes.
  const [draft, setDraft] = useState<{ rounds: string; cut: string } | null>(null);
  if (!format?.editable) return null;

  const { suggestion, players, swissRounds, cutSize } = format;
  const who = format.counted === "checked_in" ? "checked in" : "registered";
  const differs =
    suggestion !== null &&
    (suggestion.swissRounds !== swissRounds || suggestion.cutSize !== cutSize);
  const shown = draft ?? { rounds: String(swissRounds), cut: String(cutSize ?? "") };
  const rounds = Number(shown.rounds);
  const cut = shown.cut === "" ? null : Number(shown.cut);
  const valid = Number.isInteger(rounds) && rounds >= 1 && rounds <= 15;
  const changed = rounds !== swissRounds || cut !== cutSize;
  // A cut made elsewhere can have any size: keep it in the list.
  const sizes = [...new Set([...CUT_SIZES, ...(cutSize ? [cutSize] : [])])].sort(
    (a, b) => a - b,
  );

  async function save(next: Parameters<typeof saveSwissFormat>[0]) {
    if (busy) return;
    if (await saveSwissFormat(next)) setDraft(null);
  }

  return (
    <section
      // Round 1 made elsewhere takes the panel away, also from under the keyboard.
      ref={focusWhenGone("board-swiss-rounds")}
      aria-labelledby="board-swiss-format"
      className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-4 p-5"
    >
      <div className="space-y-1">
        <h2
          id="board-swiss-format"
          tabIndex={-1}
          className="text-lg font-semibold text-foreground"
        >
          Rounds and top cut
        </h2>
        <p className="text-sm text-foreground">Set: {describe(swissRounds, cutSize)}.</p>
        <p className="text-sm text-muted-foreground" role="status">
          {suggestion
            ? `Suggested for ${players} players ${who}: ${describe(suggestion.swissRounds, suggestion.cutSize)}.${differs ? "" : " That is what is set."}`
            : `No suggestion yet: it needs at least 4 players ${who}, and there ${players === 1 ? "is 1" : `are ${players}`}.`}
        </p>
      </div>
      {isMain ? (
        <>
          {suggestion && differs ? (
            <button
              ref={focusWhenGone("board-swiss-format")}
              type="button"
              className={buttonVariants({ className: "h-11 px-6" })}
              aria-disabled={busy}
              onClick={() => void save({ ...suggestion, players })}
            >
              Use the suggestion
            </button>
          ) : null}
          <form
            className="flex flex-wrap items-end gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && changed) void save({ swissRounds: rounds, cutSize: cut });
            }}
          >
            <label className="flex flex-col gap-1 text-sm text-foreground">
              Swiss rounds
              <input
                type="number"
                min={1}
                max={15}
                className={`${INPUT} w-28`}
                value={shown.rounds}
                aria-invalid={!valid}
                onChange={(e) => setDraft({ ...shown, rounds: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-foreground">
              Top cut
              <select
                className={`${INPUT} min-w-32`}
                value={shown.cut}
                onChange={(e) => setDraft({ ...shown, cut: e.target.value })}
              >
                <option value="">No top cut</option>
                {sizes.map((size) => (
                  <option key={size} value={size}>
                    Top {size}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className={buttonVariants({
                variant: "outline",
                className: "h-11 aria-disabled:opacity-50",
              })}
              aria-disabled={busy || !valid || !changed}
            >
              Save
            </button>
          </form>
          {valid ? null : (
            <p className="text-sm text-danger" role="alert">
              Choose 1 to 15 rounds.
            </p>
          )}
          {format.cutGamesToWinMatch ? (
            <p className="text-xs text-muted-foreground">
              The top cut is best of {format.cutGamesToWinMatch * 2 - 1}. Removing the cut
              forgets that.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            You can change this until round 1 is published.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">The main organiser changes this.</p>
      )}
    </section>
  );
}
