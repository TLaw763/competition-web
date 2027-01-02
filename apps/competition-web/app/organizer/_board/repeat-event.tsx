"use client";

import { cn } from "@enigmic-co/ui/cn";
import { v1Floating } from "@enigmic-co/ui/v1";
import { useRef, useState } from "react";
import { useToast } from "../../../components/toast";
import { buttonVariants } from "../../../components/ui/button";
import { bffFetch, errorMessage } from "../../../lib/bff-client";
import type { Board } from "./use-board";

export function RepeatEvent({ board }: { board: Board }) {
  const { ctx, rosterPlayers, select } = board;
  const dialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  if (!ctx) return null;

  return (
    <>
      <button
        type="button"
        className={buttonVariants({ variant: "outline" })}
        disabled={board.busy || saving}
        onClick={() => {
          setError("");
          dialog.current?.querySelector("form")?.reset();
          dialog.current?.showModal();
        }}
      >
        Run it again
      </button>
      <dialog
        ref={dialog}
        className={cn("confirm-dialog", v1Floating)}
        aria-labelledby="repeat-title"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <form
          className="space-y-4 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            const data = new FormData(e.currentTarget);
            setSaving(true);
            setError("");
            try {
              const created = await bffFetch<{ id: string; name: string }>(
                `/v1/seasons/${ctx.seasonId}/repeat`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    name: data.get("name"),
                    participantIds: data.getAll("participantIds"),
                  }),
                },
              );
              dialog.current?.close();
              toast.success(`${created.name} created. Registration is closed.`);
              select({ seasonId: created.id, tab: "roster" });
            } catch (err) {
              setError(errorMessage(err, "Could not create the event."));
              setSaving(false);
            }
          }}
        >
          <h2 id="repeat-title" className="text-lg font-semibold">
            Run {ctx.seasonName} again
          </h2>
          <p className="text-sm text-muted-foreground">
            Keep the game, format, rules, round lengths, breaks, size and visibility. The
            new event gets its own official list and starts without dates or results.
            Registration stays closed.
          </p>
          <label className="block text-sm font-medium">
            New event name
            <input
              name="name"
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 font-normal shadow-xs"
              required
              maxLength={200}
              disabled={saving}
            />
          </label>
          {rosterPlayers.length ? (
            <fieldset disabled={saving}>
              <legend className="text-sm font-medium">Who’s returning?</legend>
              <p className="mb-2 text-sm text-muted-foreground">
                Choose any players to add now. No invitations will be sent.
              </p>
              <div className="max-h-52 divide-y overflow-y-auto rounded-md border">
                {rosterPlayers.map((p) => (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 p-2 text-sm"
                  >
                    <input type="checkbox" name="participantIds" value={p.id} />
                    {p.displayName}
                    {p.onlineClientUsername ? ` (${p.onlineClientUsername})` : ""}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              className={buttonVariants({ variant: "outline" })}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={buttonVariants()}>
              {saving ? "Creating…" : "Create event"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
