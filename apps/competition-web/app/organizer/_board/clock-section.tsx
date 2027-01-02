"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useConfirm } from "../../../components/confirm-dialog";
import { buttonVariants } from "../../../components/ui/button";
import { BffError, bffFetch, errorMessage } from "../../../lib/bff-client";
import { focusWhenGone } from "../../../lib/focus";
import {
  clockText,
  remaining,
  type ClockView,
  type ScreenRound,
} from "../../../lib/round-clock";
import { useScreen, useServerNow } from "../../../lib/use-screen";
import type { Board } from "./use-board";

const HEADING = "board-clock";

/** The round clock of a one-day event, and the way to the big screen. */
export function ClockSection({ board }: { board: Board }) {
  const seasonId = board.ctx?.seasonId ?? null;
  const { data, reading, failed, refresh } = useScreen(seasonId);
  const now = useServerNow(reading);
  // A round published or a result entered here shows at once.
  useEffect(() => refresh(), [board.fixtures, refresh]);

  if (!data?.available || data.ended || !data.rounds.length || now === null) return null;
  const rounds = data.rounds.filter(
    (r) => r.clock.startedAt || r.matches.some((m) => !m.done),
  );
  return (
    <section
      aria-labelledby={HEADING}
      className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-4 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={HEADING} tabIndex={-1} className="text-lg font-semibold text-foreground">
          Round clock
        </h2>
        <Link
          href={`/${data.groupSlug}/${data.seasonSlug}/screen`}
          target="_blank"
          className={buttonVariants({ variant: "outline", className: "no-underline" })}
        >
          Open the big screen
        </Link>
      </div>
      {failed ? (
        <p className="text-sm text-warning">
          No connection. Trying again; the clock may be out of date.
        </p>
      ) : null}
      {rounds.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every match is finished.</p>
      ) : (
        rounds.map((round) => (
          <RoundClock
            key={round.roundId}
            seasonId={data.seasonId}
            round={round}
            now={now}
            onChanged={refresh}
          />
        ))
      )}
    </section>
  );
}

function RoundClock({
  seasonId,
  round,
  now,
  onChanged,
}: {
  seasonId: string;
  round: ScreenRound;
  now: number;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  // The answer to a change is newer than the page's last look.
  const [own, setOwn] = useState<ClockView | null>(null);
  const clock = own && own.revision > round.clock.revision ? own : round.clock;
  const [notice, setNotice] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = remaining(clock, now);
  const running = left !== null;
  const url = `/v1/seasons/${seasonId}/rounds/${round.roundId}/clock`;
  const length = typed ?? String(clock.minutes);
  const minutes = Number(length);
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 600;

  /** `revision`: the clock the organiser saw. A newer one is refused and shown. */
  async function send(
    path: string,
    method: "POST" | "PUT",
    body: { revision: number; minutes?: number },
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const next = await bffFetch<ClockView & { added?: number }>(url + path, {
        method,
        body: JSON.stringify(body),
      });
      setOwn(next);
      setTyped(null);
      if (next.added !== undefined && next.minutes >= 600) {
        setNotice(
          `600 minutes is the longest: ${next.added} minute${next.added === 1 ? "" : "s"} added.`,
        );
      }
    } catch (e) {
      if (e instanceof BffError && e.status === 409) setTyped(null);
      setError(errorMessage(e, "Couldn't change the clock"));
    }
    setBusy(false);
    onChanged();
  }

  const setLength = (to: number) =>
    send("", "PUT", { revision: clock.revision, minutes: to });

  async function startOrStop() {
    const { revision } = clock;
    if (!running) {
      return send("/start", "POST", {
        revision,
        ...(typed !== null && valid ? { minutes } : {}),
      });
    }
    const sure = await confirm({
      title: `Stop the clock for ${round.label}?`,
      body: "Starting it again begins with the full time.",
      confirmLabel: "Stop the clock",
    });
    if (sure) await send("/stop", "POST", { revision });
  }

  return (
    <div role="group" aria-label={`Clock for ${round.label}`} className="space-y-2">
      <p className="text-sm text-foreground">
        <span className="font-semibold">{round.label}:</span>{" "}
        {left === null ? (
          `not started, ${clock.minutes} minutes`
        ) : left === 0 ? (
          <span className="font-semibold text-danger">time is up</span>
        ) : (
          <>
            <span className="font-semibold tabular-nums">{clockText(left)}</span> left of{" "}
            {clock.minutes} minutes
          </>
        )}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="button"
          className={buttonVariants({ variant: running ? "outline" : "default" })}
          aria-disabled={busy}
          ref={focusWhenGone(HEADING)}
          onClick={() => void startOrStop()}
        >
          {running ? "Stop the clock" : "Start the clock"}
        </button>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Minutes
          <input
            type="number"
            min={1}
            max={600}
            inputMode="numeric"
            ref={focusWhenGone(HEADING)}
            className="h-9 w-24 rounded-md border border-input bg-transparent px-3 text-base text-foreground sm:text-sm"
            value={length}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={buttonVariants({ variant: "outline" })}
          aria-disabled={busy || !valid}
          ref={focusWhenGone(HEADING)}
          onClick={() => valid && void setLength(minutes)}
        >
          Set length
        </button>
        {running ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            aria-disabled={busy}
            ref={focusWhenGone(HEADING)}
            onClick={() =>
              void send("/add", "POST", { revision: clock.revision, minutes: 5 })
            }
          >
            Add 5 minutes
          </button>
        ) : null}
      </div>
      <p role="status" className={notice ? "text-sm text-warning" : "sr-only"}>
        {notice}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
