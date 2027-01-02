"use client";

import { useEffect, useState, useRef } from "react";
import type { DiscordKind, DiscordSettings } from "@enigmic/competition-contracts";
import { bffFetch, BffError } from "../lib/bff-client";
import { Button } from "./ui/button";

const labels: Record<DiscordKind, string> = {
  registration: "Registration opens",
  roster: "Final roster",
  pairings: "Round pairings",
  scheduled: "Match scheduled",
  result: "Results",
  weekly: "This week",
  turn: "Your turn",
  winner: "Event winner",
};
const notices = {
  queued: "Test post queued.",
  sending: "Sending test post…",
  sent: "Test post sent. Check your channel.",
  unknown: "Delivery unconfirmed. Check your channel before sending again.",
  failed: "Test post failed. Check your webhook and try again.",
};

export function DiscordPanel({ groupId, name }: { groupId: string; name: string }) {
  const path = "/v1/competitions/" + groupId + "/discord";
  const [settings, setSettings] = useState<DiscordSettings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const addressInput = useRef<HTMLInputElement>(null);
  const connectedAction = useRef<HTMLButtonElement>(null);
  const focusAfterSave = useRef<"address" | "connected" | null>(null);
  useEffect(() => {
    if (busy || !focusAfterSave.current) return;
    (focusAfterSave.current === "address"
      ? addressInput
      : connectedAction
    ).current?.focus();
    focusAfterSave.current = null;
  }, [busy, settings, error]);
  const pending = settings?.test === "queued" || settings?.test === "sending";
  useEffect(() => {
    if (busy || (settings && !pending)) return;
    let active = true;
    const timer = setTimeout(
      () => {
        void bffFetch<DiscordSettings>(path)
          .then((data) => {
            if (active) setSettings(data);
          })
          .catch(() => {
            if (active) setError("Couldn’t check Discord. Reload to try again.");
          });
      },
      settings ? 2000 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, settings, pending, busy]);

  async function change(method: string, body?: object, optimistic?: DiscordSettings) {
    if (busy) return;
    if (optimistic) setSettings(optimistic);
    setError("");
    setBusy(true);
    try {
      setSettings(
        await bffFetch<DiscordSettings>(path, { method, body: JSON.stringify(body) }),
      );
      if (method === "PUT" && !optimistic) focusAfterSave.current = "connected";
      if (method === "DELETE") focusAfterSave.current = "address";
    } catch (e) {
      if (method === "PUT" && !optimistic) focusAfterSave.current = "address";
      if (optimistic) setSettings(settings);
      setError(
        e instanceof BffError && e.status === 429
          ? "Wait 10 seconds between test posts."
          : e instanceof BffError && e.status === 400
            ? "Paste the full webhook URL copied from Discord."
            : "Couldn’t save. Reload to check the connection.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Discord"
      className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-4 p-5 text-sm"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Discord</h2>
          {settings && (
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
              {settings.connected
                ? "Connected"
                : settings.disabled
                  ? "Switched off"
                  : "Not connected"}
            </span>
          )}
        </div>
        <p className="text-muted-foreground break-words">
          One channel for all public events in {name}.
        </p>
      </div>
      {settings && !settings.postsEnabled && (
        <p role="status">Discord posts are switched off on this server.</p>
      )}
      {settings &&
        (settings.connected ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Button
                ref={settings.postsEnabled ? connectedAction : undefined}
                disabled={busy || pending || !settings.postsEnabled}
                onClick={() => void change("POST")}
              >
                Send test post
              </Button>
              <Button
                ref={!settings.postsEnabled ? connectedAction : undefined}
                variant="outline"
                disabled={busy}
                onClick={() => void change("DELETE")}
              >
                Disconnect
              </Button>
            </div>
            {settings.test && <p role="status">{notices[settings.test]}</p>}
            <fieldset aria-busy={busy} className="border-t pt-3">
              <legend className="font-medium">Event posts</legend>
              <p className="text-muted-foreground mb-3">
                Choose posts for public events. This week lists matches on Mondays. Your
                turn reminds players to check My fixtures after a day. Changes save
                immediately.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(labels) as DiscordKind[]).map((kind) => {
                  const checked = settings.enabled.includes(kind);
                  return (
                    <label key={kind} className="flex items-center gap-2 min-h-7">
                      <input
                        aria-disabled={busy}
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={checked}
                        onChange={() => {
                          const enabled = checked
                            ? settings.enabled.filter((k) => k !== kind)
                            : [...settings.enabled, kind];
                          void change("PUT", { enabled }, { ...settings, enabled });
                        }}
                      />
                      {labels[kind]}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </>
        ) : (
          <>
            {settings.disabled && (
              <p role="alert">
                Discord no longer accepts this webhook. Connect a new one to resume
                posting.
              </p>
            )}
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const address = new FormData(form).get("address");
                form.reset();
                void change("PUT", { address });
              }}
            >
              <label className="flex flex-col gap-1 font-medium">
                Discord webhook URL
                <input
                  ref={addressInput}
                  type="password"
                  name="address"
                  autoComplete="off"
                  required
                  readOnly={busy}
                  className="rounded-md border border-input bg-transparent h-9 px-3"
                />
              </label>
              <p className="text-muted-foreground">
                Copy the URL from your channel’s Integrations settings. Keep it private.
                You won’t see it here again.
              </p>
              <Button disabled={busy}>Connect channel</Button>
            </form>
          </>
        ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
