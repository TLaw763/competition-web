"use client";

import { useState } from "react";
import { buttonVariants } from "../../../components/ui/button";
import { formatDay } from "../../../lib/bff-client";
import type { RoundDaysRow } from "../../../lib/types";
import type { Board } from "./use-board";

const INPUT =
  "h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

/** Every round's days, and moving one of them or everything from there on. */
export function RoundDatesList({
  board,
  rounds,
}: {
  board: Board;
  rounds: RoundDaysRow[];
}) {
  const { ctx, isMain, ended, busy, moveRound } = board;
  const [editing, setEditing] = useState<{
    roundId: string;
    firstDay: string;
    lastDay: string;
    moveLater: boolean;
  } | null>(null);
  const canMove = isMain && !ended;
  const backwards = editing && editing.lastDay < editing.firstDay;
  return (
    <div className="space-y-2 text-sm">
      <h3 id="round-dates" className="font-medium text-foreground">
        Round dates
      </h3>
      <ul
        aria-labelledby="round-dates"
        className="divide-y divide-border rounded-lg border border-border"
      >
        {rounds.map((round, index) => (
          <li key={round.roundId ?? `to-come-${index}`} className="space-y-3 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-foreground">
                {round.label}
                <span className="ml-2 text-muted-foreground">
                  {round.firstDay === round.lastDay
                    ? formatDay(round.lastDay)
                    : `${formatDay(round.firstDay)} – ${formatDay(round.lastDay)}`}
                  {round.moved ? " · moved" : ""}
                </span>
              </span>
              {canMove && round.roundId && editing?.roundId !== round.roundId ? (
                <button
                  type="button"
                  className={buttonVariants({
                    variant: "outline",
                    className: "px-2 py-0.5 text-xs",
                  })}
                  aria-label={`Move ${round.label}`}
                  disabled={busy}
                  onClick={() =>
                    setEditing({
                      roundId: round.roundId!,
                      firstDay: round.firstDay,
                      lastDay: round.lastDay,
                      moveLater: false,
                    })
                  }
                >
                  Move
                </button>
              ) : null}
            </div>
            {canMove && editing && editing.roundId === round.roundId ? (
              <form
                className="space-y-3 rounded-lg border bg-muted/50 p-3"
                aria-label={`Move ${round.label}`}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const { roundId: _, ...dates } = editing;
                  if (await moveRound(round, dates)) setEditing(null);
                }}
              >
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      ["firstDay", "First day"],
                      ["lastDay", "Last day"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1 text-foreground">
                      {label}
                      <input
                        type="date"
                        required
                        min="2000-01-01"
                        max="2100-12-31"
                        className={INPUT}
                        value={editing[key]}
                        onChange={(e) =>
                          setEditing({ ...editing, [key]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                {backwards ? (
                  <p className="text-danger" role="alert">
                    A round can&apos;t end before it starts.
                  </p>
                ) : null}
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={editing.moveLater}
                    onChange={(e) =>
                      setEditing({ ...editing, moveLater: e.target.checked })
                    }
                  />
                  Move all later rounds by the same number of days
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className={buttonVariants()}
                    disabled={busy || Boolean(backwards)}
                  >
                    Save dates
                  </button>
                  <button
                    type="button"
                    className={buttonVariants({ variant: "outline" })}
                    disabled={busy}
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        A round ends at the end of its last day, {ctx?.timezone} time. Match times that
        are already set don&apos;t move with it.
        {canMove && rounds.some((r) => !r.roundId)
          ? " A round can be moved once its matches are made."
          : ""}
      </p>
    </div>
  );
}
