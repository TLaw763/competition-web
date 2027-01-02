"use client";

import { buttonVariants } from "../../components/ui/button";
import { cn } from "@enigmic-co/ui/cn";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FixtureCard } from "../../components/fixture-card";
import { DeckSubmissionPanel } from "../../components/deck-submission-panel";
import { FixtureAvailability } from "../../components/fixture-availability";
import { ResultEntry } from "../../components/result-entry";
import { CheckInButton } from "../../components/check-in";
import { useAuth } from "../../components/auth-provider";
import { LinkRequestsPanel } from "../../components/link-requests";
import { FixturesSkeleton } from "../../components/skeleton";
import { mySide, openProposal, useAccess } from "../../lib/access";
import { organizerHref, readLastEvent } from "../../lib/last-event";
import { toDateTimeLocal } from "../../lib/availability";
import {
  bffFetch,
  errorMessage,
  formatDateTime,
  type ResultGame,
} from "../../lib/bff-client";
import { nextStep, type Step } from "../../lib/next-step";
import {
  getFixtureStateMeta,
  isAfterLastDay,
  isFixtureClosed,
} from "../../lib/fixture-states";
import type {
  FixtureView,
  MyCheckIn,
  ResultSubmissionView,
  ScheduleProposal,
} from "../../lib/types";

export default function MyFixturesPage() {
  return (
    <Suspense fallback={<FixturesSkeleton />}>
      <MyFixtures />
    </Suspense>
  );
}

function MyFixtures() {
  const { session, loading: authLoading } = useAuth();
  const { access } = useAccess();
  const seasonId = useSearchParams().get("seasonId");
  // Browser-only: the board link follows the chosen event.
  const [boardHref, setBoardHref] = useState("/organizer");
  useEffect(() => {
    setBoardHref(
      organizerHref(
        readLastEvent(),
        (access?.groups ?? []).map((g) => g.competitionId),
      ),
    );
  }, [access]);
  const [fixtures, setFixtures] = useState<FixtureView[]>([]);
  const [byes, setByes] = useState<MyBye[]>([]);
  const [checkIns, setCheckIns] = useState<MyCheckIn[]>([]);
  const [deckBuilderConnected, setDeckBuilderConnected] = useState(false);
  // Until the first load ends, "No fixtures" would be wrong: show placeholders.
  const [loaded, setLoaded] = useState(false);
  const [othersVisible, setOthersVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [proposalTimes, setProposalTimes] = useState<Record<string, string>>({});
  const [proposalNotes, setProposalNotes] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(0);
  const [view, setView] = useState<View>("upcoming");

  useEffect(() => {
    if (!session) return;
    void load();
  }, [session]);

  async function load() {
    setError(null);
    try {
      const res = await bffFetch<{
        items: FixtureView[];
        byes?: MyBye[];
        checkIns?: MyCheckIn[];
        deckBuilderConnected?: boolean;
      }>("/v1/me/fixtures");
      // Organisers also get their groups' fixtures here; this page is for their own.
      setNow(Date.now());
      setFixtures(res.items.filter((fixture) => fixture.myParticipantId));
      setByes(res.byes ?? []);
      setCheckIns(res.checkIns ?? []);
      setDeckBuilderConnected(res.deckBuilderConnected ?? false);
      setOthersVisible(res.items.some((fixture) => !fixture.myParticipantId));
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load fixtures");
    }
  }

  async function act(
    fixtureId: string,
    /** What to say, or how to say it from the API's answer. */
    done: string | ((answer: { status?: string }) => string),
    path: string,
    body: unknown = {},
  ) {
    setBusyId(fixtureId);
    setError(null);
    setMessage(null);
    try {
      const answer = await bffFetch<{ status?: string }>(
        `/v1/fixtures/${fixtureId}${path}`,
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      );
      setOpened((prev) => ({ ...prev, [fixtureId]: true }));
      if (path === "/proposals") clearProposal(fixtureId);
      await load();
      setMessage(typeof done === "string" ? done : done(answer));
    } catch (e) {
      // The match may have changed since the page was opened: show it as it is now.
      await load();
      setError(errorMessage(e, "Request failed"));
    } finally {
      setBusyId(null);
    }
  }

  /** Sent: the next one starts empty. */
  function clearProposal(fixtureId: string) {
    setEditing((prev) => ({ ...prev, [fixtureId]: false }));
    setProposalTimes((prev) =>
      prev[fixtureId] === proposalTimes[fixtureId] ? { ...prev, [fixtureId]: "" } : prev,
    );
    setProposalNotes((prev) =>
      prev[fixtureId] === proposalNotes[fixtureId] ? { ...prev, [fixtureId]: "" } : prev,
    );
  }

  function propose(fixture: FixtureView) {
    const proposedStartAt = proposalTimes[fixture.id];
    if (!proposedStartAt) return;
    const note = proposalNotes[fixture.id]?.trim();
    void act(
      fixture.id,
      "Time proposed — your opponent can accept it or suggest another.",
      "/proposals",
      {
        proposedStartAt: new Date(proposedStartAt).toISOString(),
        note: note || null,
      },
    );
  }

  /** One of your matches with everything you can do on it. */
  function card(fixture: FixtureView, eyebrow?: string) {
    const resultPanel = (
      <ResultPanel
        fixture={fixture}
        busy={busyId === fixture.id}
        disputeNote={disputeNotes[fixture.id] ?? ""}
        onDisputeNote={(value) =>
          setDisputeNotes((prev) => ({ ...prev, [fixture.id]: value }))
        }
        onLog={(games: ResultGame[]) =>
          void act(fixture.id, "Result logged.", "/results", { games })
        }
        onConfirm={(result) =>
          void act(
            fixture.id,
            result.resultRule === "players_agree"
              ? "Result confirmed. It's final and counts now."
              : "Result confirmed — an organiser will finalise it.",
            "/results/confirm",
            seen(result),
          )
        }
        onDispute={(result) =>
          void act(
            fixture.id,
            "Result disputed — an organiser will settle it.",
            "/results/dispute",
            { ...seen(result), note: disputeNotes[fixture.id]?.trim() || null },
          )
        }
        onWithdraw={(result) =>
          void act(fixture.id, "Result withdrawn.", "/results/withdraw", seen(result))
        }
      />
    );
    const datePanel = (
      <DatePanel
        fixture={fixture}
        busy={busyId === fixture.id}
        editing={editing[fixture.id] ?? false}
        onEdit={(value) => setEditing((prev) => ({ ...prev, [fixture.id]: value }))}
        time={proposalTimes[fixture.id] ?? ""}
        note={proposalNotes[fixture.id] ?? ""}
        onTime={(value) => setProposalTimes((prev) => ({ ...prev, [fixture.id]: value }))}
        onNote={(value) => setProposalNotes((prev) => ({ ...prev, [fixture.id]: value }))}
        onPropose={() => propose(fixture)}
        onAccept={(proposal) =>
          void act(
            fixture.id,
            ({ status }) =>
              status === "accepted"
                ? "Time agreed. An organiser will confirm it."
                : "Time agreed. The match is set, and it's on the event's calendar.",
            `/proposals/${proposal.id}/accept`,
            { version: proposal.version },
          )
        }
        onWithdraw={(proposal) =>
          void act(
            fixture.id,
            "Proposal withdrawn.",
            `/proposals/${proposal.id}/withdraw`,
            { version: proposal.version },
          )
        }
      />
    );
    const proposal = openProposal(fixture);
    const timeFirst =
      !fixture.resultSubmission &&
      proposal?.status === "pending" &&
      proposal.proposedBySide !== mySide(fixture);
    return (
      <FixtureCard
        key={fixture.id}
        fixture={fixture}
        timezone={fixture.timezone}
        eyebrow={eyebrow}
      >
        {fixture.roundPublished === false ? (
          <p className="text-sm">Waiting for the round to be published.</p>
        ) : (
          <>
            {timeFirst ? datePanel : resultPanel}
            {timeFirst ? resultPanel : datePanel}
          </>
        )}
        {deckBuilderConnected ? (
          <DeckSubmissionPanel fixture={fixture} onUpdated={() => void load()} />
        ) : null}
        {fixture.state === "finalized" ? (
          <Link href={`/fixtures/${fixture.id}`} className="text-sm font-medium">
            View public fixture page →
          </Link>
        ) : null}
      </FixtureCard>
    );
  }

  const scoped = seasonId ? fixtures.filter((f) => f.seasonId === seasonId) : fixtures;
  const scopedByes = seasonId ? byes.filter((b) => b.seasonId === seasonId) : byes;
  const scopedCheckIns = seasonId
    ? checkIns.filter((c) => c.seasonId === seasonId)
    : checkIns;
  const scopedEmpty = !scoped.length && !scopedByes.length && !scopedCheckIns.length;
  const scopedName = seasonId
    ? (scoped[0]?.seasonName ??
      scopedCheckIns[0]?.seasonName ??
      scopedByes[0]?.seasonName ??
      (readLastEvent()?.seasonId === seasonId ? readLastEvent()?.name : undefined))
    : undefined;

  const filterNotice = seasonId ? (
    <p className="rounded-lg border bg-muted/50 flex flex-wrap items-center justify-between gap-2 p-3 text-sm text-foreground">
      <span>
        Showing <span className="font-medium">{scopedName ?? "this event"}</span> only.
      </span>
      <Link href="/my-fixtures" className="font-medium">
        Show all my events
      </Link>
    </p>
  ) : null;
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          My fixtures
        </h1>
      </div>
      {authLoading ? (
        <FixturesSkeleton />
      ) : !session ? (
        <div className="rounded-lg border bg-muted/50 space-y-2 p-4 text-sm">
          <p>Sign in to view your private fixtures.</p>
          <Link
            href="/login"
            className={buttonVariants({ className: "inline-block no-underline" })}
          >
            Sign in
          </Link>
        </div>
      ) : (
        <>
          {message ? (
            <p
              className={cn(
                "rounded-md border border-info/35 bg-info-soft p-3 text-foreground",
                "text-sm",
              )}
              role="status"
            >
              {message}
            </p>
          ) : null}
          {error ? (
            <p
              className={cn(
                "rounded-md border border-danger/35 bg-danger-soft p-3 text-danger",
                "text-sm",
              )}
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {loaded && scopedEmpty ? (
            <>
              <LinkRequestsPanel />
              {filterNotice}
            </>
          ) : null}
          {!loaded ? (
            error ? null : (
              <FixturesSkeleton />
            )
          ) : seasonId && scopedEmpty ? (
            <div className="rounded-lg border bg-muted/50 space-y-2 p-4 text-sm text-muted-foreground">
              <p>You have no matches in this event.</p>
              {fixtures.length > 0 || byes.length > 0 || checkIns.length > 0 ? (
                <Link href="/my-fixtures" className="font-medium">
                  See your matches in other events
                </Link>
              ) : null}
            </div>
          ) : scopedEmpty ? (
            <div className="rounded-lg border bg-muted/50 space-y-2 p-4 text-sm text-muted-foreground">
              <p>Nothing to do right now. No fixtures assigned yet.</p>
              <p>
                Fixtures appear here once an organiser adds you to an event and generates
                the schedule. If an organiser sent you an invitation link, open it to
                join.
              </p>
            </div>
          ) : (
            <MyFixturesLists
              fixtures={scoped}
              byes={scopedByes}
              checkIns={scopedCheckIns}
              onCheckedIn={load}
              view={view}
              onView={setView}
              card={card}
              filterNotice={filterNotice}
              now={now}
              opened={opened}
              toggle={(id) => setOpened((prev) => ({ ...prev, [id]: !prev[id] }))}
            />
          )}
          {othersVisible ? (
            <p className="rounded-lg border bg-muted/50 p-4 text-sm">
              Setting times and settling results for your groups happens on the{" "}
              <Link href={boardHref} className="font-medium">
                Organizer board
              </Link>
              .
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function DatePanel({
  editing,
  onEdit,
  fixture,
  busy,
  time,
  note,
  onTime,
  onNote,
  onPropose,
  onAccept,
  onWithdraw,
}: {
  editing: boolean;
  onEdit: (value: boolean) => void;
  fixture: FixtureView;
  busy: boolean;
  time: string;
  note: string;
  onTime: (value: string) => void;
  onNote: (value: string) => void;
  onPropose: () => void;
  onAccept: (proposal: ScheduleProposal) => void;
  onWithdraw: (proposal: ScheduleProposal) => void;
}) {
  const set = fixture.state === "confirmed" ? fixture.confirmedStartAt : null;
  const schedulable =
    !isFixtureClosed(fixture) &&
    !fixture.resultSubmission &&
    (fixture.state === "generated" ||
      fixture.state === "time_proposed" ||
      fixture.state === "postponed" ||
      fixture.state === "confirmed");
  if (!schedulable) return null;
  const open = openProposal(fixture);
  const playersAgree = fixture.resultRule === "players_agree";
  const fromOpponent = open && open.proposedBySide !== mySide(fixture);
  const opponent = fixture.opponentDisplayName ?? "Your opponent";
  const when = (iso: string) => formatDateTime(iso, fixture.timezone);
  const late =
    open && isAfterLastDay(fixture, open.proposedStartAt) ? (
      <p className="text-warning">
        That&apos;s after the last day to play this match.{" "}
        {fromOpponent || open.opponentCanAnswer
          ? "You can agree on it, but an organiser may decide the match once that day has passed."
          : "An organiser decides whether the match gets more time."}
      </p>
    ) : null;
  const form = (
    <ProposeTime
      fixture={fixture}
      label={open || set ? "Suggest another time" : "Propose a time"}
      action={open || set ? "Suggest" : "Propose"}
      primary={!open && !set}
      busy={busy}
      time={time}
      note={note}
      onTime={onTime}
      onNote={onNote}
      onPropose={onPropose}
    />
  );

  return (
    <div className="space-y-3">
      {open?.note ? (
        <p className="max-h-16 overflow-auto break-words text-sm text-muted-foreground">
          Note: {open.note}
        </p>
      ) : null}
      {open?.status === "accepted" ? (
        <p
          className={cn(
            "rounded-md border border-info/35 bg-info-soft p-3 text-foreground",
            "text-sm",
          )}
        >
          Agreed: <strong>{when(open.proposedStartAt)}</strong>. Waiting for an organiser
          to confirm it.{set ? ` Until then ${when(set)} stands.` : ""}
        </p>
      ) : open && fromOpponent ? (
        <div className="rounded-lg border bg-muted/50 space-y-2 p-3 text-sm">
          <p>
            {opponent} {set ? "asks to move the match to" : "proposes"}{" "}
            <strong>{when(open.proposedStartAt)}</strong>.
          </p>
          <p className="text-muted-foreground">
            {playersAgree
              ? "If you accept, the time is set and shown on the event's pages."
              : "If you accept, an organiser still confirms it."}
            {set ? ` Until then ${when(set)} stands.` : ""}
          </p>
          {late}
          <button
            type="button"
            className={buttonVariants()}
            disabled={busy}
            onClick={() => onAccept(open)}
          >
            Accept this time
          </button>
          <p className="text-xs text-muted-foreground">Or suggest another time below.</p>
        </div>
      ) : open ? (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            {set ? "You asked to move the match to" : "You proposed"}{" "}
            <strong>{when(open.proposedStartAt)}</strong>.{" "}
            {open.opponentCanAnswer
              ? `Waiting for ${opponent} to answer.`
              : `${opponent} has no account here, so an organiser sets the time.`}
            {set ? ` Until then ${when(set)} stands.` : ""}
          </p>
          {late}
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => onWithdraw(open)}
          >
            Withdraw this time
          </button>
        </div>
      ) : null}

      {set ? (
        <details
          open={editing}
          onToggle={(e) => onEdit(e.currentTarget.open)}
          className="text-sm"
        >
          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
            {open ? "Suggest another time" : "Need another time?"}
          </summary>
          <div className="mt-2 space-y-2">
            {open ? null : (
              <p className="text-muted-foreground">
                {opponent} has to agree
                {playersAgree ? "" : ", and an organiser confirms it"}. Until then{" "}
                {when(set)} stands.
              </p>
            )}
            {form}
          </div>
        </details>
      ) : (
        form
      )}
    </div>
  );
}

/** Pick a time, with what both have free next to it, and send it to the opponent. */
function ProposeTime({
  fixture,
  label,
  action,
  primary,
  busy,
  time,
  note,
  onTime,
  onNote,
  onPropose,
}: {
  fixture: FixtureView;
  label: string;
  action: string;
  primary: boolean;
  busy: boolean;
  time: string;
  note: string;
  onTime: (value: string) => void;
  onNote: (value: string) => void;
  onPropose: () => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1 text-sm text-foreground">
          {label}
          <input
            type="datetime-local"
            className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
            value={time}
            onChange={(e) => onTime(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={buttonVariants({ variant: primary ? "default" : "outline" })}
          disabled={busy || !time}
          onClick={onPropose}
        >
          {action}
        </button>
      </div>
      <label className="flex flex-col gap-1 text-sm text-foreground">
        Note (optional)
        <input
          type="text"
          className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
          placeholder="e.g. Weekday evenings only"
          maxLength={500}
          value={note}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
      <FixtureAvailability
        fixtureId={fixture.id}
        onPick={(startUtc) => onTime(toDateTimeLocal(startUtc))}
      />
      {fixture.suggestedStartAt ? (
        <button
          type="button"
          className={buttonVariants({ variant: "outline", className: "text-sm" })}
          disabled={busy}
          onClick={() => onTime(toDateTimeLocal(fixture.suggestedStartAt!))}
        >
          Use the suggested time (
          {formatDateTime(fixture.suggestedStartAt, fixture.timezone)})
        </button>
      ) : null}
    </div>
  );
}

function ResultPanel({
  fixture,
  busy,
  disputeNote,
  onDisputeNote,
  onLog,
  onConfirm,
  onDispute,
  onWithdraw,
}: {
  fixture: FixtureView;
  busy: boolean;
  disputeNote: string;
  onDisputeNote: (value: string) => void;
  onLog: (games: ResultGame[]) => void;
  onConfirm: (result: ResultSubmissionView) => void;
  onDispute: (result: ResultSubmissionView) => void;
  onWithdraw: (result: ResultSubmissionView) => void;
}) {
  if (isFixtureClosed(fixture)) return null;
  const result = fixture.resultSubmission ?? null;
  const loggedByMe = result?.submittedBySide === mySide(fixture);
  const opponent = fixture.opponentDisplayName ?? "Your opponent";

  if (!result) {
    if (fixture.state !== "confirmed" && fixture.state !== "in_progress") return null;
    return (
      <div className="space-y-2">
        <div>
          <p className="text-sm font-medium text-foreground">Log the result</p>
          <p className="text-xs text-muted-foreground">
            {fixture.resultRule === "players_agree"
              ? `It counts once ${opponent} confirms it.`
              : "It counts once an organiser finalises it."}
          </p>
        </div>
        <ResultEntry
          gamesToWinMatch={fixture.gamesToWinMatch}
          disabled={busy}
          isPlayerA={fixture.isPlayerA ?? false}
          knockout={Boolean(fixture.bracketMatch)}
          onSubmit={onLog}
        />
      </div>
    );
  }

  if (result.state === "submitted" && !loggedByMe) {
    return (
      <div className="space-y-2 text-sm">
        <p>
          {opponent} logged this result. Is it right?
          {result.resultRule === "players_agree" ? " Confirming makes it final." : ""}
        </p>
        <AnswerBy result={result} timezone={fixture.timezone} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonVariants()}
            disabled={busy}
            onClick={() => onConfirm(result)}
          >
            Confirm result
          </button>
          <button
            type="button"
            className={buttonVariants({ variant: "destructive" })}
            disabled={busy}
            onClick={() => onDispute(result)}
          >
            Dispute
          </button>
        </div>
        <label className="flex flex-col gap-1 text-foreground">
          What&apos;s wrong? (sent with a dispute)
          <input
            type="text"
            className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
            maxLength={500}
            placeholder={fixture.gamesToWinMatch === 1 ? "e.g. I won" : "e.g. I won 2-1"}
            value={disputeNote}
            onChange={(e) => onDisputeNote(e.target.value)}
          />
        </label>
      </div>
    );
  }

  if (result.state === "submitted") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <p>
          {result.opponentCanAnswer
            ? `You logged this result. Waiting for ${opponent} to confirm or dispute it.`
            : `You logged this result. ${opponent} has no account here, so an organiser settles it.`}
        </p>
        <AnswerBy result={result} timezone={fixture.timezone} />
        <button
          type="button"
          className={buttonVariants({ variant: "outline" })}
          disabled={busy}
          onClick={() => onWithdraw(result)}
        >
          Withdraw
        </button>
      </div>
    );
  }

  if (result.state === "confirmed") {
    return (
      <p
        className={cn(
          "rounded-md border border-info/35 bg-info-soft p-3 text-foreground",
          "text-sm",
        )}
      >
        Both players agree. Waiting for an organiser to finalise the result.
      </p>
    );
  }

  if (result.state === "disputed") {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-warning">
          {loggedByMe ? `${opponent} disputed your result` : "You disputed this result"}
          {result.disputeNote ? `: “${result.disputeNote}”` : ""}. An organiser will
          settle it.
        </p>
        {loggedByMe ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            disabled={busy}
            onClick={() => onWithdraw(result)}
          >
            Withdraw and log it again
          </button>
        ) : null}
      </div>
    );
  }

  return null;
}

/** Until when the opponent can answer before an organiser looks at it (D-099). */
function AnswerBy({
  result,
  timezone,
}: {
  result: ResultSubmissionView;
  timezone?: string;
}) {
  if (!result.answerBy) return null;
  return (
    <p className="basis-full text-xs text-muted-foreground">
      {result.needsOrganiser
        ? "There was no answer for 48 hours, so an organiser can settle it now."
        : `Without an answer by ${formatDateTime(result.answerBy, timezone)}, it goes to an organiser.`}
    </p>
  );
}

/** Names the exact result on the page: a newer one is refused, never confirmed unseen. */
const seen = (result: ResultSubmissionView) => ({
  resultId: result.id,
  version: result.version,
});

type MyBye = {
  roundId: string;
  roundLabel: string;
  roundSequence: number;
  seasonId: string;
  seasonName: string;
  competitionName: string;
};

type View = "upcoming" | "past";

const instructions: Record<Step, string> = {
  result: "Confirm or dispute the result",
  time: "Review the proposed time for your match",
  log: "Log the result",
  overdue: "Check your overdue match",
  play: "Play your next match",
  arrange: "Propose a time for your match",
  waiting: "Waiting",
  past: "Finished",
};

const labels: Record<Step, string> = {
  result: "Check result",
  time: "Answer time",
  log: "Log result",
  overdue: "Overdue",
  play: "Scheduled",
  arrange: "Set time",
  waiting: "Waiting",
  past: "Finished",
};

function MyFixturesLists({
  fixtures,
  byes,
  checkIns,
  onCheckedIn,
  view,
  onView,
  card,
  now,
  filterNotice,
  opened,
  toggle,
}: {
  fixtures: FixtureView[];
  byes: MyBye[];
  checkIns: MyCheckIn[];
  onCheckedIn: () => Promise<void>;
  view: View;
  onView: (view: View) => void;
  card: (fixture: FixtureView, eyebrow?: string) => React.ReactNode;
  now: number;
  filterNotice: React.ReactNode;
  opened: Record<string, boolean>;
  toggle: (id: string) => void;
}) {
  const { checkIn, next, rest, more, past } = nextStep(fixtures, now, checkIns);
  const otherCheckIns = checkIns.filter((c) => c !== checkIn);
  const nextId = next?.fixture.id;
  useEffect(() => {
    // A reply can promote a different match while the old form is scrolled into view.
    if (nextId && !(document.activeElement instanceof HTMLInputElement))
      window.scrollTo(0, 0);
  }, [nextId]);
  const when =
    next?.step === "time"
      ? openProposal(next.fixture)?.proposedStartAt
      : next?.step === "play" || next?.step === "log" || next?.step === "result"
        ? next.fixture.confirmedStartAt
        : null;
  const openCount = rest.length + (next ? 1 : 0);
  const playing = new Set(
    fixtures.filter((f) => !isFixtureClosed(f)).map((f) => f.seasonId),
  );
  const standing = rest.find(
    ({ fixture: f }) =>
      f.roundPublished !== false &&
      f.state === "confirmed" &&
      f.confirmedStartAt &&
      Date.parse(f.confirmedStartAt) > now,
  )?.fixture;
  const rows = view === "upcoming" ? rest : past;
  const shownByes = byes.filter((b) => playing.has(b.seasonId) === (view === "upcoming"));
  const heading = (f: FixtureView) =>
    headingFor(f.competitionName, f.seasonName, f.roundLabel);
  return (
    <div className="space-y-4">
      {view === "upcoming" ? (
        <section aria-label="Your next step" className="space-y-2">
          <h2 id="next-step" tabIndex={-1} className="text-lg font-semibold">
            Your next step
          </h2>
          {checkIn ? (
            <div className="rounded-xl border bg-card text-card-foreground shadow-xs space-y-3 p-4">
              <p className="text-sm">
                Check in for <strong>{checkIn.seasonName}</strong>
                {checkIn.startsAt
                  ? ` (starts ${formatDateTime(checkIn.startsAt, checkIn.timezone)})`
                  : ""}
                . Players who don&apos;t check in aren&apos;t in its matches.{" "}
                {more ? (
                  <span className="text-muted-foreground">
                    {more} {more === 1 ? "match needs" : "matches need"} you too.
                  </span>
                ) : null}
              </p>
              <CheckInButton
                // Another event's check-in is another button, so the focus moves on.
                key={checkIn.seasonId}
                focusNext="next-step"
                seasonId={checkIn.seasonId}
                seasonName={checkIn.seasonName}
                checkedIn={false}
                onChanged={onCheckedIn}
              />
            </div>
          ) : next ? (
            <>
              <p className="text-sm">
                {instructions[next.step]} against{" "}
                {next.fixture.opponentDisplayName ?? "your opponent"} in{" "}
                {next.fixture.seasonName ?? "your event"}
                {when ? ` (${formatDateTime(when, next.fixture.timezone)})` : ""}.{" "}
                {more ? (
                  <span className="text-muted-foreground">
                    {more} more {more === 1 ? "match needs" : "matches need"} you.
                  </span>
                ) : null}
              </p>
              <ul>{card(next.fixture, next.fixture.roundLabel ?? "Fixture")}</ul>
            </>
          ) : (
            <p className="text-sm">
              Nothing to do right now.
              {standing?.confirmedStartAt
                ? ` Next match: ${standing.opponentDisplayName} in ${standing.seasonName}, ${formatDateTime(standing.confirmedStartAt, standing.timezone)}.`
                : ""}
            </p>
          )}
        </section>
      ) : null}
      {view === "upcoming" && otherCheckIns.length ? (
        <section aria-label="Check-in" className="space-y-2">
          {otherCheckIns.map((c) => (
            <div
              key={c.seasonId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 p-3 text-sm"
            >
              <p>
                <strong>{c.seasonName}</strong>:{" "}
                {c.checkedIn ? "you're checked in." : "check-in is open."}
              </p>
              <CheckInButton
                focusNext="next-step"
                seasonId={c.seasonId}
                seasonName={c.seasonName}
                checkedIn={c.checkedIn}
                onChanged={onCheckedIn}
              />
            </div>
          ))}
        </section>
      ) : null}
      <LinkRequestsPanel />
      {filterNotice}
      <nav
        className="flex gap-1 overflow-x-auto border-b border-border"
        role="tablist"
        aria-label="My fixtures"
      >
        {(
          [
            ["upcoming", `Upcoming (${openCount})`],
            ["past", `Past (${past.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`my-tab-${id}`}
            aria-selected={view === id}
            aria-controls="my-panel"
            className="-mb-px whitespace-nowrap border-b-2 border-transparent px-2 py-2 text-sm font-medium text-muted-foreground no-underline hover:text-foreground aria-selected:border-primary aria-selected:text-foreground sm:px-3"
            onClick={() => onView(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div
        id="my-panel"
        role="tabpanel"
        aria-labelledby={`my-tab-${view}`}
        className="space-y-8"
      >
        {rows.length || shownByes.length ? null : (
          <p className="text-sm text-muted-foreground">
            {view === "past"
              ? "No finished matches yet."
              : openCount
                ? "No other upcoming matches."
                : "Nothing left to play. Finished matches are under Past."}
          </p>
        )}
        <ul className="divide-y">
          {rows.map(({ fixture: f, step }) => {
            const expanded = !!opened[f.id];
            const moving =
              (step === "log" || step === "play" || step === "overdue") &&
              openProposal(f);
            const status = step === "past" ? getFixtureStateMeta(f).label : labels[step];
            return (
              <li key={f.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => toggle(f.id)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm hover:bg-accent"
                >
                  <span className="min-w-0 break-words">
                    <strong>vs {f.opponentDisplayName ?? "TBD"}</strong> ·{" "}
                    {f.seasonName ?? f.competitionName} · {f.roundLabel}
                  </span>
                  <span className="text-right text-muted-foreground">
                    {status}
                    {moving ? " · Waiting for a time change" : ""}
                    {f.state === "confirmed" && f.confirmedStartAt
                      ? " · " + formatDateTime(f.confirmedStartAt, f.timezone)
                      : ""}
                  </span>
                  <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                </button>
                {expanded ? <ul>{card(f, heading(f))}</ul> : null}
              </li>
            );
          })}
        </ul>
        {shownByes.map((b) => (
          <p key={b.roundId} className="rounded-lg border bg-muted/50 p-4 text-sm">
            {headingFor(b.competitionName, b.seasonName, b.roundLabel)} ·{" "}
            <strong>You have a bye this round.</strong> No match to play: it counts as a
            win in the standings.
          </p>
        ))}
      </div>
    </div>
  );
}

const headingFor = (competition?: string, season?: string, round?: string) =>
  [[competition, season].filter(Boolean).join(" · "), round ?? "Fixtures"]
    .filter(Boolean)
    .join(" — ");
