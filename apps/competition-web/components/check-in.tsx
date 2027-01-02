"use client";

import { useState } from "react";
import { bffFetch, errorMessage, formatDateTime } from "../lib/bff-client";
import { checkInLine } from "../lib/check-in";
import { focusWhenGone } from "../lib/focus";
import type { CheckInBoard, EventCheckInView } from "../lib/types";
import { useToast } from "./toast";
import { buttonVariants } from "./ui/button";

/** A player says they're there, or takes it back. */
export function CheckInButton({
  seasonId,
  seasonName,
  checkedIn,
  focusNext,
  onChanged,
}: {
  seasonId: string;
  /** The id of what gets the keyboard focus when this button goes away. */
  focusNext?: string;
  /** Named for screen readers, where more than one event is listed. */
  seasonName?: string;
  checkedIn: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function change() {
    if (busy) return;
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/check-in/me`, {
        method: "PUT",
        body: JSON.stringify({ checkedIn: !checkedIn }),
      });
      toast.success(checkedIn ? "You're not checked in any more." : "You're checked in.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save your check-in."));
    }
    // Also after a refusal: it may have closed meanwhile.
    await onChanged();
    setBusy(false);
  }

  return (
    <button
      ref={focusNext ? focusWhenGone(focusNext) : undefined}
      type="button"
      className={buttonVariants({
        variant: checkedIn ? "outline" : "default",
        className: "h-11 px-6",
      })}
      aria-label={
        seasonName
          ? `${checkedIn ? "Undo check-in" : "Check in"} for ${seasonName}`
          : undefined
      }
      // Not disabled: that would take the keyboard focus away.
      aria-disabled={busy}
      onClick={() => void change()}
    >
      {checkedIn ? "Undo check-in" : "Check in"}
    </button>
  );
}

/** Check-in on the event's page. */
export function EventCheckIn({
  seasonId,
  timezone,
  checkIn,
  onChanged,
}: {
  seasonId: string;
  timezone: string;
  checkIn: EventCheckInView;
  onChanged: () => Promise<void> | void;
}) {
  const { open, mine, opensAt } = checkIn;
  const count = checkIn.checkedIn ?? 0;
  const line = checkInLine(checkIn, opensAt && formatDateTime(opensAt, timezone));
  return (
    <section
      aria-labelledby="check-in-heading"
      className="rounded-xl border bg-card text-card-foreground shadow-xs flex flex-wrap items-center justify-between gap-3 p-4"
    >
      <div className="space-y-1">
        <h2 id="check-in-heading" className="text-lg font-semibold text-foreground">
          {open ? "Check-in is open" : "Check-in"}
        </h2>
        {open ? (
          <p className="text-sm text-muted-foreground">
            {count} {count === 1 ? "player is" : "players are"} in.
          </p>
        ) : null}
        {line ? <p className="text-sm text-foreground">{line}</p> : null}
      </div>
      {open && (mine === "in" || mine === "out") ? (
        <CheckInButton
          seasonId={seasonId}
          checkedIn={mine === "in"}
          onChanged={onChanged}
        />
      ) : null}
    </section>
  );
}

/** The setting, on the board. Main organiser or platform admin. */
export function CheckInPanel({
  seasonId,
  checkIn,
  canSet,
  onSet,
}: {
  seasonId: string;
  checkIn: CheckInBoard;
  canSet: boolean;
  onSet: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = checkIn.state !== "off";

  async function change(enabled: boolean) {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/check-in`, {
        method: "PUT",
        body: JSON.stringify({ enabled }),
      });
      toast.success(enabled ? "Check-in is on." : "Check-in is off.");
      await onSet();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't change check-in."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Check-in</h2>
        <p className="text-sm text-muted-foreground">
          For one-day events. It opens an hour before the start, or when an organiser
          opens it under Rounds &amp; results. Players say they&apos;re here, or an
          organiser does it for them. Making round 1 or the bracket closes it and drops
          players who aren&apos;t in.
        </p>
      </div>
      {checkIn.unavailable ? (
        <p className="text-sm text-muted-foreground">{checkIn.unavailable}.</p>
      ) : canSet ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Check-in">
          {([false, true] as const).map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={on === value}
              className={buttonVariants({
                variant: on === value ? "default" : "outline",
              })}
              disabled={busy || on === value || checkIn.state === "closed"}
              onClick={() => void change(value)}
            >
              {value ? "On" : "Off"}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {on ? "On." : "Off."} The main organiser changes this.
        </p>
      )}
    </section>
  );
}

/** The question before the event starts without some of its players. */
export function missingPlayersNote(
  names: string[],
  what: "round" | "onlyRound" | "bracket",
) {
  return (
    <div className="space-y-3">
      <p>They haven&apos;t checked in, so they are dropped from the event:</p>
      <ul
        className="max-h-48 list-disc overflow-y-auto pl-5 text-foreground"
        tabIndex={0}
        aria-label="Players who haven't checked in"
      >
        {names.map((name, index) => (
          <li key={index}>{name}</li>
        ))}
      </ul>
      <p>
        {what === "round"
          ? "You can bring someone back later. They then play from the next round, not in this one."
          : what === "onlyRound"
            ? "You can't bring anyone back later: there is no round after this one."
            : "Nobody can be added once the bracket is made."}
      </p>
    </div>
  );
}
