"use client";

import { useCallback, useState } from "react";
import type { PlayerLeaving } from "../lib/types";
import { useConfirm } from "./confirm-dialog";

function whatHappens(name: string, { played, of, resultsCount }: PlayerLeaving): string {
  const share = `${name} has played ${played} of their ${of} matches. `;
  if (!resultsCount) {
    return `${share}That's less than half, so none of their results count in the table. They stay visible, marked as not counting.`;
  }
  if (played === of) return `${share}All their results stand.`;
  const rest = of - played;
  return `${share}That's at least half, so their results stand and the other ${
    rest === 1 ? "match is a forfeit" : `${rest} matches are forfeits`
  }.`;
}

/** Says what a player leaving does, and asks why. Null when the organiser cancels. */
export function useAskLeaving() {
  const confirm = useConfirm();
  return useCallback(
    async (
      name: string,
      info: PlayerLeaving,
    ): Promise<{ reason: string | null } | null> => {
      let reason = "";
      const confirmed = await confirm({
        title: `Has ${name} left the league?`,
        body: (
          <div className="space-y-4">
            <p>{whatHappens(name, info)}</p>
            <ReasonField onChange={(next) => (reason = next)} />
            <p>You can undo this later.</p>
          </div>
        ),
        confirmLabel: "Left the league",
      });
      return confirmed ? { reason: reason.trim() || null } : null;
    },
    [confirm],
  );
}

function ReasonField({ onChange }: { onChange: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <label className="flex flex-col gap-1 text-foreground">
      Why (optional, only organisers see it)
      <input
        type="text"
        className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        maxLength={500}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          onChange(e.target.value);
        }}
      />
    </label>
  );
}
