"use client";

import { useCallback, useState } from "react";
import type { EventWinnerInfo } from "../lib/types";
import { useConfirm } from "./confirm-dialog";

/** `participantId` null: undecided. */
export type WinnerAnswer = { participantId: string | null; reason: string | null };

/** More than this many sharing first place are picked from the list instead. */
const MAX_FIRST = 4;

/** Asks the organiser who won. Null when they cancel. */
export function useAskWinner() {
  const confirm = useConfirm();
  return useCallback(
    async (options: {
      title: string;
      body?: string;
      confirmLabel: string;
      info: EventWinnerInfo;
    }): Promise<WinnerAnswer | null> => {
      let answer: WinnerAnswer = { participantId: null, reason: null };
      const confirmed = await confirm({
        title: options.title,
        body: (
          <div className="space-y-4">
            {options.body ? <p>{options.body}</p> : null}
            <WinnerFields info={options.info} onAnswer={(next) => (answer = next)} />
          </div>
        ),
        confirmLabel: options.confirmLabel,
      });
      return confirmed ? answer : null;
    },
    [confirm],
  );
}

/** Nothing is chosen for the organiser, and the dialog's form needs an answer. */
function WinnerFields({
  info,
  onAnswer,
}: {
  info: EventWinnerInfo;
  onAnswer: (answer: WinnerAnswer) => void;
}) {
  const first = info.players.filter(
    (p) => info.first.length <= MAX_FIRST && info.first.includes(p.participantId),
  );
  const others = info.players.filter((p) => !first.includes(p));
  const [choice, setChoice] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [reason, setReason] = useState("");

  function update(next: { choice?: string; other?: string; reason?: string }) {
    const now = { choice, other, reason, ...next };
    if (next.choice !== undefined) setChoice(next.choice);
    if (next.other !== undefined) setOther(next.other);
    if (next.reason !== undefined) setReason(next.reason);
    onAnswer({
      participantId:
        now.choice === "undecided"
          ? null
          : now.choice === "other"
            ? now.other || null
            : now.choice,
      reason: now.reason.trim() || null,
    });
  }
  const radio = (value: string, label: string) => (
    <label key={value} className="flex items-start gap-2">
      <input
        type="radio"
        className="mt-1"
        name="event-winner"
        required
        checked={choice === value}
        onChange={() => update({ choice: value })}
      />
      <span>{label}</span>
    </label>
  );

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium text-foreground">Who won?</legend>
        {first.length > 1 ? (
          <p>
            They&apos;re level on everything. If they play an extra game, enter who won
            under Shared places on Overview before you end the event.
          </p>
        ) : null}
        {first.map((p) =>
          radio(
            p.participantId,
            first.length === 1
              ? `${p.displayName}, first in the table`
              : `${p.displayName}, shares first place`,
          ),
        )}
        {others.length > 0
          ? radio("other", first.length > 0 ? "Someone else" : "A player")
          : null}
        {choice === "other" ? (
          <select
            className="ml-6 h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            aria-label="Winner"
            required
            value={other}
            onChange={(e) => update({ other: e.target.value })}
          >
            <option value="">Choose a player</option>
            {others.map((p) => (
              <option key={p.participantId} value={p.participantId}>
                {p.displayName}
              </option>
            ))}
          </select>
        ) : null}
        {radio("undecided", "Undecided: no winner for now")}
      </fieldset>
      <label className="flex flex-col gap-1 text-foreground">
        Why (optional, only organisers see it)
        <input
          type="text"
          className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          maxLength={500}
          value={reason}
          onChange={(e) => update({ reason: e.target.value })}
        />
      </label>
      <p>You can change the winner later.</p>
    </>
  );
}
