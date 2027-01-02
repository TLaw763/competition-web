"use client";

import { useState } from "react";
import { bffFetch, errorMessage } from "../lib/bff-client";
import type { ResultRule } from "../lib/types";
import { useToast } from "./toast";
import { buttonVariants } from "./ui/button";

/** Who makes a logged result final. Main organiser or platform admin. */
export function ResultRulePanel({
  seasonId,
  rule,
  canSet,
  onSet,
}: {
  seasonId: string;
  rule: ResultRule;
  canSet: boolean;
  onSet: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function change(next: ResultRule) {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/result-rule`, {
        method: "PUT",
        body: JSON.stringify({ resultRule: next }),
      });
      toast.success(
        next === "players_agree"
          ? "From now on, results and times count once both players agree."
          : "From now on, results and times wait for an organiser.",
      );
      await onSet();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't change who confirms results."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Results and match times</h2>
        <p className="text-sm text-muted-foreground">
          {rule === "players_agree"
            ? "A logged result is final once the opponent confirms it, and a proposed time is set once they accept it. Organisers settle disputes, and matches of players without an account."
            : "An organiser finalises every logged result and confirms every match time, also when both players agree."}{" "}
          Organisers can always correct a result or set a time.
        </p>
      </div>
      {canSet ? (
        <>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Who makes a result final and a time set"
          >
            {(
              [
                ["players_agree", "Both players agree"],
                ["organiser_confirms", "An organiser confirms"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={rule === id}
                className={buttonVariants({
                  variant: rule === id ? "default" : "outline",
                })}
                disabled={busy || rule === id}
                onClick={() => void change(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            A change is for results logged and times accepted afterwards.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">The main organiser changes this.</p>
      )}
    </section>
  );
}
