"use client";

import { useId } from "react";
import { buttonVariants } from "./ui/button";

import { toDateTimeLocal } from "../lib/availability";
import type { SeasonSchedule } from "../lib/types";

const INPUT =
  "h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

const ROUND_KINDS = [
  ["none", "No dates for each round"],
  ["oneDay", "One-day event: suggest a start time for each round"],
  ["weeks", "Over days or weeks: a last day to play each round"],
] as const;

/**
 * Event dates and round times or dates, as edited: datetime-local values in the
 * browser's timezone, and `firstDay` as a day in the event group's.
 */
export type ScheduleDraft = {
  startsAt: string;
  endsAt: string;
  rounds: (typeof ROUND_KINDS)[number][0];
  roundMinutes: number;
  breaks: Array<{ afterRound: number; minutes: number }>;
  firstDay: string;
  daysPerRound: number;
  dayBreaks: Array<{ afterRound: number; days: number }>;
};

export const EMPTY_SCHEDULE: ScheduleDraft = {
  startsAt: "",
  endsAt: "",
  rounds: "none",
  roundMinutes: 60,
  breaks: [],
  firstDay: "",
  daysPerRound: 7,
  dayBreaks: [],
};

export function scheduleDraftFrom(
  view: Pick<
    SeasonSchedule,
    "startsAt" | "endsAt" | "roundSchedule" | "roundPattern" | "roundDates"
  >,
): ScheduleDraft {
  const pattern = view.roundSchedule ?? view.roundPattern;
  return {
    startsAt: view.startsAt ? toDateTimeLocal(view.startsAt) : "",
    endsAt: view.endsAt ? toDateTimeLocal(view.endsAt) : "",
    rounds: pattern ? "oneDay" : view.roundDates ? "weeks" : "none",
    roundMinutes: pattern?.roundMinutes ?? 60,
    breaks: pattern?.breaks ?? [],
    firstDay: view.roundDates?.firstDay ?? "",
    daysPerRound: view.roundDates?.daysPerRound ?? 7,
    dayBreaks: view.roundDates?.breaks ?? [],
  };
}

/** The API's fields: ISO instants, and round times starting with the event. */
export function schedulePayload(draft: ScheduleDraft) {
  const startsAt = draft.startsAt ? new Date(draft.startsAt).toISOString() : null;
  return {
    startsAt,
    endsAt: draft.endsAt ? new Date(draft.endsAt).toISOString() : null,
    roundSchedule:
      draft.rounds === "oneDay" && startsAt
        ? { startAt: startsAt, roundMinutes: draft.roundMinutes, breaks: draft.breaks }
        : null,
    roundDates:
      draft.rounds === "weeks"
        ? {
            firstDay: draft.firstDay || null,
            daysPerRound: draft.daysPerRound,
            breaks: draft.dayBreaks,
          }
        : null,
  };
}

const whole = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;

/** Round times need a start time; round dates can wait for theirs. */
export function scheduleDraftValid(draft: ScheduleDraft): boolean {
  if (draft.startsAt && draft.endsAt && draft.endsAt < draft.startsAt) return false;
  if (draft.rounds === "none") return true;
  if (draft.rounds === "weeks") {
    return (
      (!draft.firstDay ||
        (draft.firstDay >= "2000-01-01" && draft.firstDay <= "2100-12-31")) &&
      whole(draft.daysPerRound, 1, 60) &&
      new Set(draft.dayBreaks.map((b) => b.afterRound)).size === draft.dayBreaks.length &&
      draft.dayBreaks.every((b) => whole(b.afterRound, 1, 64) && whole(b.days, 1, 90))
    );
  }
  const after = draft.breaks.map((b) => b.afterRound);
  return (
    Boolean(draft.startsAt) &&
    draft.roundMinutes >= 10 &&
    draft.roundMinutes <= 480 &&
    new Set(after).size === after.length &&
    draft.breaks.every((b) => b.afterRound >= 1 && b.minutes >= 5 && b.minutes <= 480)
  );
}

export function ScheduleFields({
  value,
  onChange,
}: {
  value: ScheduleDraft;
  onChange: (next: ScheduleDraft) => void;
}) {
  const set = <K extends keyof ScheduleDraft>(key: K, v: ScheduleDraft[K]) =>
    onChange({ ...value, [key]: v });
  const radioName = useId();
  const backwards = value.startsAt && value.endsAt && value.endsAt < value.startsAt;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Starts (optional)
          <input
            type="datetime-local"
            className={INPUT}
            value={value.startsAt}
            onChange={(e) => set("startsAt", e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Ends (optional)
          <input
            type="datetime-local"
            className={INPUT}
            value={value.endsAt}
            onChange={(e) => set("endsAt", e.target.value)}
          />
        </label>
      </div>
      {backwards ? (
        <p className="text-sm text-danger" role="alert">
          The event can&apos;t end before it starts.
        </p>
      ) : null}
      <fieldset className="space-y-1 text-sm text-foreground">
        <legend className="mb-1">Rounds</legend>
        {ROUND_KINDS.map(([kind, label]) => (
          <label key={kind} className="flex items-center gap-2">
            <input
              type="radio"
              name={radioName}
              checked={value.rounds === kind}
              onChange={() =>
                onChange({
                  ...value,
                  rounds: kind,
                  // Most often the first round starts with the event.
                  firstDay:
                    kind === "weeks" && !value.firstDay
                      ? value.startsAt.slice(0, 10)
                      : value.firstDay,
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      {value.rounds === "oneDay" ? (
        <div className="rounded-lg border bg-muted/50 space-y-3 p-3 text-sm">
          {!value.startsAt ? (
            <p className="text-warning">
              Set when the event starts: the first round starts then.
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-foreground">
            Minutes per round
            <input
              type="number"
              min={10}
              max={480}
              className={`${INPUT} w-28`}
              value={value.roundMinutes}
              onChange={(e) => set("roundMinutes", Number(e.target.value))}
            />
          </label>
          <Breaks
            unit="Minutes"
            min={5}
            max={480}
            value={value.breaks.map((b) => ({
              afterRound: b.afterRound,
              length: b.minutes,
            }))}
            added={30}
            onChange={(next) =>
              set(
                "breaks",
                next.map((b) => ({ afterRound: b.afterRound, minutes: b.length })),
              )
            }
          />
          <p className="text-xs text-muted-foreground">
            Suggestions only: players still propose and agree their match times.
          </p>
        </div>
      ) : null}
      {value.rounds === "weeks" ? (
        <div className="rounded-lg border bg-muted/50 space-y-3 p-3 text-sm">
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-foreground">
              First round starts
              <input
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                className={INPUT}
                value={value.firstDay}
                onChange={(e) => set("firstDay", e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-foreground">
              Days per round
              <input
                type="number"
                min={1}
                max={60}
                className={`${INPUT} w-28`}
                value={value.daysPerRound}
                onChange={(e) => set("daysPerRound", Number(e.target.value))}
              />
            </label>
          </div>
          {!value.firstDay ? (
            <p className="text-muted-foreground">
              No date yet? Save it like this: rounds get their dates once you fill in the
              first day.
            </p>
          ) : null}
          <Breaks
            unit="Days"
            min={1}
            max={90}
            value={value.dayBreaks.map((b) => ({
              afterRound: b.afterRound,
              length: b.days,
            }))}
            added={7}
            onChange={(next) =>
              set(
                "dayBreaks",
                next.map((b) => ({ afterRound: b.afterRound, days: b.length })),
              )
            }
          />
          <p className="text-xs text-muted-foreground">
            Players see the last day of each round. A match that isn&apos;t played by then
            stays open: an organiser decides what happens.
          </p>
        </div>
      ) : null}
    </div>
  );
}

type Break = { afterRound: number; length: number };

function Breaks({
  unit,
  min,
  max,
  value,
  added,
  onChange,
}: {
  unit: "Minutes" | "Days";
  min: number;
  max: number;
  value: Break[];
  /** The length a new break starts with. */
  added: number;
  onChange: (next: Break[]) => void;
}) {
  const setBreak = (index: number, patch: Partial<Break>) =>
    onChange(value.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  return (
    <div className="space-y-2">
      <p className="text-foreground">Breaks</p>
      {value.map((b, index) => (
        <div key={index} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-muted-foreground">
            After round
            <input
              type="number"
              min={1}
              max={64}
              className={`${INPUT} w-24`}
              value={b.afterRound}
              onChange={(e) => setBreak(index, { afterRound: Number(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-muted-foreground">
            {unit}
            <input
              type="number"
              min={min}
              max={max}
              className={`${INPUT} w-24`}
              value={b.length}
              onChange={(e) => setBreak(index, { length: Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className={buttonVariants({ variant: "outline" })}
        onClick={() =>
          onChange([
            ...value,
            { afterRound: (value.at(-1)?.afterRound ?? 2) + 1, length: added },
          ])
        }
      >
        Add a break
      </button>
    </div>
  );
}
