"use client";

import { MatchLengthFields } from "./match-length";
import { lengthLabel, type MatchLength } from "../lib/match-length";
import { buttonVariants } from "./ui/button";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { authHref } from "../lib/auth-redirect";
import { signInHref } from "../lib/auth";
import { bffFetch, errorMessage, formatDateTime } from "../lib/bff-client";
import { toDateTimeLocal } from "../lib/availability";
import type {
  JoinRequestRow,
  JoinRequests,
  PlayedAsName,
  RegistrationView,
} from "../lib/types";
import { useAuth } from "./auth-provider";
import { useToast } from "./toast";

const INPUT =
  "h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

const CLOSED_REASON: Record<NonNullable<RegistrationView["closedReason"]>, string> = {
  closed: "Registration is closed.",
  not_public: "Only public events take registrations.",
  no_start_date:
    "Set a start date, a size or a closing date first: registration closes then.",
  started: "The event has started, so registration is closed.",
  finished: "The event has finished.",
  full: "The event is full, so registration is closed.",
  date_passed: "Registration has closed.",
};

/** "until 5 Jan 2031, 18:00", for open registration. */
function openUntil(view: RegistrationView, timezone: string): string {
  if (view.closingDate && view.closesAt === view.closingDate)
    return `until ${formatDateTime(view.closingDate, timezone)}${view.capacity === null ? "" : ", or until the event is full"}`;
  if (view.closesAt)
    return `until the event starts (${formatDateTime(view.closesAt, timezone)})${view.capacity === null ? "" : " or is full"}`;
  return "until the event is full";
}

function placesText(view: { capacity: number | null; placesLeft: number | null }) {
  if (view.capacity === null) return null;
  return view.placesLeft === 0
    ? `All ${view.capacity} places are taken.`
    : `${view.placesLeft} of ${view.capacity} places left.`;
}

/** Loads again whenever `version` is another object: the board makes one at each refresh. */
function useRegistration(seasonId: string, signedIn: boolean, version?: object) {
  const [view, setView] = useState<RegistrationView | null>(null);
  const load = useCallback(async () => {
    try {
      setView(await bffFetch<RegistrationView>(`/v1/seasons/${seasonId}/registration`));
    } catch {
      setView(null);
    }
  }, [seasonId]);
  useEffect(() => {
    void load();
  }, [load, signedIn, version]);
  return { view, load };
}

/** "Kai (Season 1, Season 2)" */
const nameWithEvents = (p: PlayedAsName) => `${p.displayName} (${p.events.join(", ")})`;

/** Who a player was before they had an account; nothing when there is nobody to pick. */
function PlayedAsSelect({
  seasonId,
  value,
  onChange,
}: {
  seasonId: string;
  value: string;
  onChange: (participantId: string) => void;
}) {
  const [names, setNames] = useState<PlayedAsName[]>([]);
  useEffect(() => {
    let current = true;
    bffFetch<{ items: PlayedAsName[] }>(`/v1/seasons/${seasonId}/played-as-names`)
      .then(({ items }) => current && setNames(items))
      // They can still ask, and tell the organisers in the note.
      .catch(() => current && setNames([]));
    return () => {
      current = false;
    };
  }, [seasonId]);
  if (!names.length) return null;
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm text-foreground">
      Played here before without an account? (optional)
      <select
        className={`${INPUT} max-w-full`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">No, or my name isn&apos;t here</option>
        {names.map((p) => (
          <option key={p.participantId} value={p.participantId}>
            {nameWithEvents(p)}
          </option>
        ))}
      </select>
      <span className="text-xs text-muted-foreground">
        Pick the name you played as. The organisers confirm it, and your earlier matches
        become yours.
      </span>
    </label>
  );
}

/** A failed switch read must leave sign-in working without promising sign-up. */
function AccountOffer({ returnTo }: { returnTo: string }) {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void bffFetch<{ open: boolean | null }>("/v1/public/signups", {
      signal: controller.signal,
    })
      .then((status) => setOpen(status.open))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (open === null) return null;
  return open ? (
    <a
      className={buttonVariants({ variant: "outline" })}
      href={authHref("/signup", returnTo)}
    >
      Make an account to ask to join
    </a>
  ) : (
    <p className="text-xs text-muted-foreground">
      Enigmic accounts are invite-only. Ask the organisers for an invitation.
    </p>
  );
}

/** What separates players on the same points. Others aren't named here. */
const TIEBREAKERS: Record<string, string> = {
  headToHead: "the matches between them",
  miniLeague: "the matches between everyone on those points",
  matchesWon: "matches won",
  gamesWon: "games won",
  gamesWinPct: "the share of games won",
  beatenStrength: "the points of the players they beat",
  opponentsMatchWinPct: "how many of their matches their opponents won",
  opponentsOpponentsMatchWinPct: "the same for their opponents' opponents",
};

/** What a player agrees to, before they ask to join. */
function EventRules({ rules }: { rules: NonNullable<RegistrationView["rules"]> }) {
  const order = (rules.tiebreakers ?? []).flatMap((key) => TIEBREAKERS[key] ?? []);
  if (!rules.leaving && !rules.lastDays && order.length === 0) return null;
  return (
    <div className="rounded-lg border bg-muted/50 p-3 text-sm">
      <h3 className="font-medium text-foreground">Before you join</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
        {rules.leaving ? (
          <li>
            If you leave before you&apos;ve played half of your matches, none of your
            results count. If you leave later, your remaining matches are forfeits.
          </li>
        ) : null}
        {rules.lastDays ? (
          <li>
            Every round has a last day. If a match isn&apos;t played by then, an organiser
            decides:{" "}
            {rules.knockout
              ? "more time or a forfeit."
              : "more time, a forfeit, or not played, with no points for either player."}
          </li>
        ) : null}
        {order.length > 0 ? (
          <li>
            Players on the same points are separated by {order.join(", then ")}. If
            that&apos;s equal too and it decides who wins or goes through, they play one
            extra game.
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * Event page: request to join an upcoming public event while registration is
 * open (organisers decide), and "Add myself" for the group's organisers.
 * Renders nothing when neither applies.
 */
export function EventRegistration({
  seasonId,
  seasonName,
  timezone,
  returnTo,
  onJoined,
}: {
  seasonId: string;
  seasonName: string;
  timezone: string;
  returnTo: string;
  onJoined: () => Promise<void> | void;
}) {
  const { session } = useAuth();
  const toast = useToast();
  const { view, load } = useRegistration(seasonId, Boolean(session));
  const [note, setNote] = useState("");
  const [playedAs, setPlayedAs] = useState("");
  const [busy, setBusy] = useState(false);

  if (!view) return null;
  const status = view.viewer.status;
  const upcoming = view.closedReason !== "started" && view.closedReason !== "finished";
  // Only this player sees it.
  const answered =
    view.closedReason !== "finished" && (status === "reserve" || status === "declined");
  if (status === "in_event" && upcoming) {
    return (
      <p className="rounded-lg border bg-card p-4 text-sm font-medium">
        You’re in. Your place on the roster is confirmed.
      </p>
    );
  }
  // It was open and closed by itself: visitors see why they can't ask any more.
  const closedItself =
    view.closedReason === "full" || view.closedReason === "date_passed";
  if (
    status === "in_event" ||
    !(view.open || view.canAddSelf || status === "pending" || answered || closedItself)
  ) {
    return null;
  }

  async function run(fn: () => Promise<unknown>, done: string, after?: () => unknown) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      await load();
      await after?.();
    } catch (e) {
      toast.error(errorMessage(e, "That didn't work."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Registration</h2>
        <p className="text-sm text-muted-foreground">
          {view.open
            ? `Open ${openUntil(view, timezone)}. The organisers accept each request.`
            : view.closedReason
              ? CLOSED_REASON[view.closedReason]
              : null}
        </p>
        {upcoming && view.capacity !== null ? (
          <p className="text-sm text-foreground">{placesText(view)}</p>
        ) : null}
      </div>

      {upcoming && view.rules ? <EventRules rules={view.rules} /> : null}

      {view.open && status === "signed_out" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a
            className={buttonVariants({ className: "inline-block" })}
            href={signInHref(returnTo)}
          >
            Sign in to request to join
          </a>
          <AccountOffer returnTo={returnTo} />
        </div>
      ) : null}

      {view.open && status === "none" ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                bffFetch(`/v1/seasons/${seasonId}/join-requests`, {
                  method: "POST",
                  body: JSON.stringify({
                    note: note.trim() || null,
                    playedAsParticipantId: playedAs || null,
                  }),
                }),
              `Request sent: the organisers of ${seasonName} will let you know.`,
              () => {
                setNote("");
                setPlayedAs("");
              },
            );
          }}
        >
          <PlayedAsSelect seasonId={seasonId} value={playedAs} onChange={setPlayedAs} />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1 text-sm text-foreground">
              Note for the organisers (optional)
              <input
                type="text"
                className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. my Master Duel name, or when I can play"
              />
            </label>
            <button type="submit" className={buttonVariants()} disabled={busy}>
              Request to join
            </button>
          </div>
        </form>
      ) : null}
      {answered && status === "declined" ? (
        <p className="text-sm text-foreground">
          The organisers declined your request for this event. Only you and they see this.
        </p>
      ) : null}

      {status === "pending" || (answered && status === "reserve") ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs text-warning">
            {status === "pending" ? "Request sent" : "Reserve"}
          </span>
          <span className="text-muted-foreground">
            {status === "pending"
              ? "Waiting for the organisers."
              : "You're on the reserve list: the organisers can still give you a place if one opens. Only you and they see this."}
            {view.viewer.playedAs
              ? ` They'll check that you played as ${view.viewer.playedAs}.`
              : null}
          </span>
          <button
            type="button"
            className={buttonVariants({
              variant: "outline",
              className: "px-2 py-0.5 text-xs",
            })}
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  bffFetch(`/v1/seasons/${seasonId}/join-requests/mine`, {
                    method: "DELETE",
                  }),
                status === "pending"
                  ? "Request cancelled."
                  : "You've left the reserve list.",
              )
            }
          >
            {status === "pending" ? "Cancel request" : "Leave the reserve list"}
          </button>
        </div>
      ) : null}

      {view.canAddSelf ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">You organise this group:</span>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  bffFetch(`/v1/seasons/${seasonId}/participants/me`, {
                    method: "POST",
                    body: "{}",
                  }),
                `You're playing in ${seasonName}.`,
                onJoined,
              )
            }
          >
            Add myself as a player
          </button>
        </div>
      ) : null}
    </section>
  );
}

type OtherEvent = { id: string; name: string };

/**
 * Board → Settings: the event's size, registration's closing date, the event it
 * follows, and opening or closing registration.
 */
export function RegistrationPanel({
  canSetLength,
  refresh,
  seasonId,
  seasonName,
  timezone,
  otherEvents,
}: {
  canSetLength: boolean;
  refresh: () => Promise<void>;
  seasonId: string;
  seasonName: string;
  timezone: string;
  /** The group's other events, newest first. */
  otherEvents: OtherEvent[];
}) {
  const { view, load } = useRegistration(seasonId, true);
  if (!view) return null;
  return (
    <>
      {view.rules && (
        <LengthSettings
          key={seasonId}
          seasonId={seasonId}
          rules={view.rules}
          locked={view.matchLengthLocked}
          canSet={canSetLength}
          onSave={async () => {
            await load();
            await refresh();
          }}
        />
      )}
      <RegistrationForm
        // Starts again from what was saved.
        key={`${view.capacity} ${view.closingDate} ${view.previousSeasonId}`}
        view={view}
        load={load}
        seasonId={seasonId}
        seasonName={seasonName}
        timezone={timezone}
        otherEvents={otherEvents}
      />
    </>
  );
}

/** What the two choices show: a cut of the same length reads "Same as Swiss". */
function asChosen({ gamesToWinMatch = 2, cutGamesToWinMatch }: MatchLength): MatchLength {
  return {
    gamesToWinMatch,
    cutGamesToWinMatch:
      cutGamesToWinMatch === gamesToWinMatch ? null : cutGamesToWinMatch,
  };
}

function LengthSettings({
  seasonId,
  rules,
  locked,
  canSet,
  onSave,
}: {
  seasonId: string;
  rules: MatchLength;
  locked?: boolean;
  canSet: boolean;
  onSave: () => Promise<void>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const [value, setValue] = useState(() => asChosen(rules));
  async function save() {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/match-length`, {
        method: "PUT",
        body: JSON.stringify({
          ...value,
          cutGamesToWinMatch: value.cutGamesToWinMatch ?? undefined,
        }),
      });
      setValue(asChosen(value));
      toast.success("Match length saved.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't change match length."));
    } finally {
      setBusy(false);
      await onSave();
      // The Save button is off now, which drops the keyboard's place on the page.
      if (document.activeElement === document.body) panel.current?.focus();
    }
  }
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby="match-length-heading"
      className="space-y-3 rounded-xl border bg-card p-5 text-card-foreground shadow-xs"
    >
      <h2 id="match-length-heading" className="text-lg font-semibold">
        {locked || !canSet ? "Match length" : "Best of 1 or best of 3"}
      </h2>
      {locked || !canSet ? (
        <p className="text-sm">
          {lengthLabel(rules)}.{" "}
          {locked
            ? "The match length is fixed because a result has been logged."
            : "Only the main organiser can change it."}
        </p>
      ) : (
        <>
          <MatchLengthFields
            value={value}
            hasCut={rules.cutGamesToWinMatch != null}
            onChange={(v) => setValue({ ...value, ...v })}
          />
          <p className="text-sm text-muted-foreground">
            You can change this until the first result is logged.
          </p>
          <button
            type="button"
            className={buttonVariants()}
            disabled={busy || lengthLabel(value) === lengthLabel(rules)}
            onClick={() => void save()}
          >
            Save match length
          </button>
        </>
      )}
    </section>
  );
}

function RegistrationForm({
  view,
  load,
  seasonId,
  seasonName,
  timezone,
  otherEvents,
}: {
  view: RegistrationView;
  load: () => Promise<void>;
  seasonId: string;
  seasonName: string;
  timezone: string;
  otherEvents: OtherEvent[];
}) {
  const toast = useToast();
  const savedSize = view.capacity === null ? "" : String(view.capacity);
  const savedDate = view.closingDate ? toDateTimeLocal(view.closingDate) : "";
  const savedPrevious = view.previousSeasonId ?? "";
  const [size, setSize] = useState(savedSize);
  const [date, setDate] = useState(savedDate);
  const [previous, setPrevious] = useState(savedPrevious);
  const [busy, setBusy] = useState(false);
  const changed = size !== savedSize || date !== savedDate || previous !== savedPrevious;
  const over = view.closedReason === "started" || view.closedReason === "finished";

  /** With what is typed above it, so that Open never ignores an unsaved size. */
  async function save(change: { open?: boolean }, done: string) {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/registration`, {
        method: "PUT",
        body: JSON.stringify({
          ...change,
          ...(size !== savedSize ? { capacity: size ? Number(size) : null } : {}),
          ...(date !== savedDate
            ? { closesAt: date ? new Date(date).toISOString() : null }
            : {}),
          ...(previous !== savedPrevious ? { previousSeasonId: previous || null } : {}),
        }),
      });
      toast.success(done);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't change registration."));
    } finally {
      setBusy(false);
    }
  }

  // Nothing would ever close it, or it can't take requests at all.
  const blocked =
    over ||
    view.closedReason === "not_public" ||
    (view.closedReason === "no_start_date" && !size && !date);
  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Registration</h2>
        <p className="text-sm text-muted-foreground">
          {view.open
            ? `Open ${openUntil(view, timezone)}: signed-in players can ask to join on the event page. Requests appear on the Roster tab.`
            : view.closedReason
              ? CLOSED_REASON[view.closedReason]
              : null}
          {view.closedReason === "closed" && view.closedBy === "full"
            ? " It closed when the event filled up; there are places again."
            : null}
        </p>
        {placesText(view) ? (
          <p className="text-sm text-foreground">{placesText(view)}</p>
        ) : null}
      </div>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void save({}, "Registration settings saved.");
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Size (optional)
          <input
            type="number"
            min={Math.max(2, view.placesTaken)}
            max={1024}
            className={`${INPUT} w-28`}
            value={size}
            onChange={(e) => setSize(e.target.value)}
            placeholder="No limit"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Registration closes (optional)
          <input
            type="datetime-local"
            className={INPUT}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {otherEvents.length ? (
          <label className="flex min-w-0 flex-col gap-1 text-sm text-foreground">
            Previous event (optional)
            <select
              className={`${INPUT} max-w-full`}
              value={previous}
              onChange={(e) => setPrevious(e.target.value)}
            >
              <option value="">None</option>
              {otherEvents.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button
          type="submit"
          className={buttonVariants({ variant: "outline" })}
          disabled={busy || !changed}
        >
          Save
        </button>
      </form>
      <p className="text-xs text-muted-foreground">
        Everyone on the roster counts towards the size, also players you add yourself.
        When the last place is taken, registration closes and whoever is still waiting
        becomes a reserve. Without a closing date it stays open until the event starts.
        {otherEvents.length
          ? " Players from the previous event come first in the requests and among the reserves; you still decide who gets a place."
          : ""}
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Registration">
        <button
          type="button"
          aria-pressed={view.open}
          className={buttonVariants({ variant: view.open ? "default" : "outline" })}
          disabled={busy || view.open || blocked}
          onClick={() =>
            void save({ open: true }, `Registration for ${seasonName} is open.`)
          }
        >
          Open
        </button>
        <button
          type="button"
          aria-pressed={!view.open}
          className={buttonVariants({ variant: !view.open ? "default" : "outline" })}
          disabled={busy || !view.registrationOpen}
          onClick={() =>
            void save({ open: false }, `Registration for ${seasonName} is closed.`)
          }
        >
          Closed
        </button>
      </div>
    </section>
  );
}

/**
 * Board → Roster: who asked to join, the reserves of a full event, whoever was
 * declined, and the previous event's players who haven't asked. Organisers
 * accept, decline, or undo a decline.
 */
export function JoinRequestsPanel({
  seasonId,
  version,
  onDecided,
}: {
  seasonId: string;
  /** Another object at each refresh of the board: adding or removing a player moves the places. */
  version: object;
  onDecided: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [requests, setRequests] = useState<JoinRequests | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setRequests(await bffFetch<JoinRequests>(`/v1/seasons/${seasonId}/join-requests`));
    } catch {
      setRequests(null);
    }
  }, [seasonId]);
  useEffect(() => {
    void load();
  }, [load, version]);
  if (!requests) return null;
  const { items, reserves, declined, placesLeft, previousEvent, notAsked } = requests;
  const asked = items.length + reserves.length + declined.length;
  const notices = requests.notices;
  const waiting = notices?.items.filter((m) => !m.sentAt) ?? [];
  if (asked + notAsked.length === 0 && !notices?.items.length && !notices?.held)
    return null;
  const full = placesLeft === 0;

  async function changeNotices(action: "hold" | "send" | "retry", id?: string) {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/registration-notices`, {
        method: "POST",
        body: JSON.stringify({ action, id }),
      });
      await load();
      toast.success(action === "hold" ? "Emails on hold." : "Emails queued.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't update the emails."));
    } finally {
      setBusy(false);
    }
  }

  async function answer(
    request: JoinRequestRow,
    choice: "accept" | "decline" | "undo-decline",
  ) {
    setBusy(true);
    try {
      const { full: lastPlace } = await bffFetch<{ full?: boolean }>(
        `/v1/seasons/${seasonId}/join-requests/${request.id}/${choice}`,
        { method: "POST", body: "{}" },
      );
      toast.success(
        choice === "undo-decline"
          ? `${request.displayName}'s request is back.`
          : choice === "decline"
            ? `${request.displayName}'s request declined.`
            : `${request.displayName} is on the roster.${lastPlace ? " The event is full, so registration is closed." : ""}`,
      );
      await onDecided();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't answer the request."));
    } finally {
      setBusy(false);
    }
  }

  async function answerPlayedAs(
    request: JoinRequestRow,
    name: string,
    confirmed: boolean,
  ) {
    setBusy(true);
    try {
      await bffFetch(`/v1/seasons/${seasonId}/join-requests/${request.id}/played-as`, {
        method: "POST",
        body: JSON.stringify({ confirmed }),
      });
      toast.success(
        confirmed
          ? `${request.displayName} is ${name}, with all of ${name}'s matches.`
          : `${request.displayName} isn't ${name}: accepting makes a new player.`,
      );
      await onDecided();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save the answer."));
    } finally {
      setBusy(false);
    }
  }

  /** Who they say they were, to answer before they can be accepted. */
  const playedAs = (request: JoinRequestRow) => {
    const claim = request.playedAs;
    if (!claim) return null;
    const name = claim.displayName;
    const reply = (confirmed: boolean, label: string) => (
      <button
        type="button"
        className={buttonVariants({
          variant: "outline",
          className: "px-2 py-0.5 text-xs",
        })}
        disabled={busy}
        onClick={() => void answerPlayedAs(request, name, confirmed)}
      >
        {label}
      </button>
    );
    return (
      <div className="flex w-full flex-wrap items-center gap-2 text-xs text-foreground">
        <span>
          {claim.state === "taken"
            ? `Says they played as ${name}, who has an account already.`
            : claim.state === "refused"
              ? `Says they played as ${name}. An organiser said no.`
              : `Says they played as ${nameWithEvents(claim)}. Is that right?`}
        </span>
        {claim.state === "open" ? (
          <>
            {reply(true, `Yes, that's ${name}`)}
            {reply(false, "No, someone else")}
          </>
        ) : null}
        {claim.state === "refused" ? reply(true, `It is ${name} after all`) : null}
      </div>
    );
  };

  const button = (
    request: JoinRequestRow,
    choice: Parameters<typeof answer>[1],
    label: string,
  ) => (
    <button
      type="button"
      className={buttonVariants({
        variant: choice === "accept" ? "default" : "outline",
        className: "px-2 py-0.5 text-xs",
      })}
      disabled={
        busy || (choice === "accept" && (full || request.playedAs?.state === "open"))
      }
      title={
        choice === "accept" && request.playedAs?.state === "open"
          ? "First answer whether they are who they say"
          : undefined
      }
      onClick={() => void answer(request, choice)}
    >
      {label}
    </button>
  );
  const open = (r: JoinRequestRow) => (
    <>
      {button(r, "accept", "Accept")}
      {button(r, "decline", "Decline")}
    </>
  );

  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Requests to join</h2>
        <p className="text-sm text-muted-foreground">
          {asked
            ? "Accepting puts them on the roster, linked to their account."
            : "No requests waiting."}
          {asked && previousEvent
            ? ` Players from ${previousEvent.name} come first.`
            : ""}
          {placesText(requests) ? ` ${placesText(requests)}` : ""}
          {full && reserves.length
            ? " To accept a reserve, remove a player or choose a larger size under Settings."
            : ""}
        </p>
      </div>
      {notices && (notices.items.length || notices.held) ? (
        <section
          aria-label="Registration emails"
          className="space-y-2 rounded-lg border p-3 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">
              Registration emails · {waiting.length} waiting
            </h3>
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm" })}
              disabled={busy}
              onClick={() => void load()}
            >
              Refresh emails
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Players can check their answer on the event page. Sent means the email service
            accepted it.
          </p>
          {notices.held ? <p>Emails on hold.</p> : null}
          {waiting.length ? (
            <>
              {notices.paused ? (
                <p>
                  Emails wait until registration is closed and the event is public and
                  unfinished.
                </p>
              ) : null}
              {!notices.configured ? (
                <p>Email sending isn’t set up. These messages will wait.</p>
              ) : null}
              {notices.limitReached ? (
                <p>Daily email limit reached. The rest wait until tomorrow (UTC).</p>
              ) : null}
            </>
          ) : null}
          {waiting.length || notices.held ? (
            <div className="flex flex-wrap gap-2">
              {!notices.held ? (
                <button
                  type="button"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  disabled={busy}
                  onClick={() => void changeNotices("hold")}
                >
                  Hold
                </button>
              ) : null}
              <button
                type="button"
                className={buttonVariants({ size: "sm" })}
                disabled={busy || notices.paused}
                onClick={() => void changeNotices("send")}
              >
                Send now
              </button>
            </div>
          ) : null}
          <ul className="divide-y divide-border">
            {notices.items.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {m.displayName} · {m.subject}
                </span>
                <span className="text-xs text-muted-foreground">
                  {m.sentAt
                    ? "Sent " + formatDateTime(m.sentAt)
                    : m.failed
                      ? "Failed"
                      : !m.verified
                        ? "Waiting for a verified email"
                        : notices.held
                          ? "On hold"
                          : (m.attempts ? "Retry from " : "Due from ") +
                            formatDateTime(m.dueAt)}
                </span>
                {m.failed ? (
                  <button
                    type="button"
                    disabled={busy || notices.held || notices.paused || !m.verified}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                    onClick={() => void changeNotices("retry", m.id)}
                  >
                    Send again
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {items.length ? (
        <RequestList
          label="Requests to join"
          rows={items}
          actions={open}
          playedAs={playedAs}
        />
      ) : null}
      {reserves.length ? (
        <>
          <h3 className="text-sm font-medium text-foreground">Reserves</h3>
          <RequestList
            label="Reserves"
            rows={reserves}
            actions={open}
            playedAs={playedAs}
          />
        </>
      ) : null}
      {declined.length ? (
        <details>
          <summary className="cursor-pointer text-sm text-foreground">
            Declined ({declined.length})
          </summary>
          <div className="mt-2">
            <RequestList
              label="Declined"
              rows={declined}
              actions={(r) => button(r, "undo-decline", "Undo decline")}
            />
          </div>
        </details>
      ) : null}
      {previousEvent && notAsked.length ? (
        <details>
          <summary className="cursor-pointer text-sm text-foreground">
            Played in {previousEvent.name}, haven&apos;t asked ({notAsked.length})
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Someone without an account may have asked under a new name.
          </p>
          <ul
            aria-label="Haven't asked"
            className="mt-2 divide-y divide-border rounded-lg border border-border text-sm"
          >
            {notAsked.map((p) => (
              <li key={p.participantId} className="px-3 py-2">
                <p className="font-medium text-foreground">{p.displayName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {p.hasAccount ? p.email : "No account"}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function RequestList({
  label,
  rows,
  actions,
  playedAs,
}: {
  label: string;
  rows: JoinRequestRow[];
  actions: (request: JoinRequestRow) => ReactNode;
  playedAs?: (request: JoinRequestRow) => ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      className="divide-y divide-border rounded-lg border border-border text-sm"
    >
      {rows.map((r) => (
        <li
          key={r.id}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        >
          <div className="min-w-0">
            <p className="font-medium text-foreground">
              {r.displayName}
              {r.returning ? (
                <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-xs font-normal text-success">
                  Returning
                </span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {[
                r.email,
                r.onlineClientUsername,
                r.knownAs && r.knownAs !== r.displayName
                  ? `plays as ${r.knownAs} in this group`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {r.note ? <p className="text-xs text-foreground">“{r.note}”</p> : null}
          </div>
          <div className="flex gap-2">{actions(r)}</div>
          {playedAs?.(r)}
        </li>
      ))}
    </ul>
  );
}

/** Board → Roster: an organiser of the group puts themselves on the event, with their profile. */
export function AddSelfButton({
  seasonId,
  seasonName,
  version,
  onJoined,
}: {
  seasonId: string;
  seasonName: string;
  /** Another object at each refresh of the board: a full event has no button. */
  version: object;
  onJoined: () => Promise<void> | void;
}) {
  const toast = useToast();
  const { view } = useRegistration(seasonId, true, version);
  const [busy, setBusy] = useState(false);
  if (!view?.canAddSelf) return null;
  return (
    <button
      type="button"
      className={buttonVariants({ variant: "outline" })}
      disabled={busy}
      title="Join as a player with your Account details. In your own matches your opponent confirms results and another organiser settles them."
      onClick={async () => {
        setBusy(true);
        try {
          await bffFetch(`/v1/seasons/${seasonId}/participants/me`, {
            method: "POST",
            body: "{}",
          });
          toast.success(`You're playing in ${seasonName}.`);
          await onJoined();
        } catch (e) {
          toast.error(errorMessage(e, "Couldn't add you."));
        } finally {
          setBusy(false);
        }
      }}
    >
      Add myself
    </button>
  );
}
