"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../components/auth-provider";
import { missingPlayersNote } from "../../../components/check-in";
import { useConfirm } from "../../../components/confirm-dialog";
import {
  emptyManualRound,
  manualPairingsPayload,
  type ManualRoundDraft,
} from "../../../components/manual-fixture-builder";
import {
  EMPTY_SCHEDULE,
  scheduleDraftFrom,
  schedulePayload,
  type ScheduleDraft,
} from "../../../components/schedule-fields";
import { useAskWinner } from "../../../components/event-winner";
import { useAskLeaving } from "../../../components/player-leaving";
import { useSamePerson } from "../../../components/same-person";
import { useToast } from "../../../components/toast";
import { canRunGroup, openProposal, useAccess } from "../../../lib/access";
import {
  BffError,
  bffFetch,
  errorMessage,
  formatDay,
  type ResultGame,
} from "../../../lib/bff-client";
import { isFixtureClosed, lastDayOf } from "../../../lib/fixture-states";
import { readLastEvent, rememberEvent, type LastEvent } from "../../../lib/last-event";
import type {
  AnswerCount,
  ScheduleProposal,
  AddPersonResult,
  BracketStatus,
  BracketView,
  CheckInBoard,
  EventWinnerInfo,
  ExtraGames,
  FixtureView,
  FormatPlanPreview,
  GroupStaffMember,
  RosterCandidates,
  RoundDaysRow,
  GroupPlayerCandidate,
  PlayerLeaving,
  ResultRule,
  SeasonContext,
  SeasonFormatPlan,
  SeasonParticipantRow,
  SeasonSchedule,
  SharedPlace,
  SwissStatus,
  SwissFormat,
  TopCutPreview,
} from "../../../lib/types";
import { useScope } from "./use-scope";

export const BOARD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "roster", label: "Roster" },
  { id: "rounds", label: "Rounds & results" },
  { id: "schedule", label: "Schedule" },
  { id: "settings", label: "Settings" },
] as const;

export type BoardTab = (typeof BOARD_TABS)[number]["id"];

export function parseBoardTab(value: string | null): BoardTab {
  return BOARD_TABS.some((t) => t.id === value) ? (value as BoardTab) : "overview";
}

export type GenerationMode = "single_round_robin" | "double_round_robin" | "manual";

function leagueModeFromPlan(plan: SeasonFormatPlan | null): GenerationMode {
  const mode = plan?.phases.find((phase) => phase.kind === "league")?.leagueMode;
  if (
    mode === "double_round_robin" ||
    mode === "single_round_robin" ||
    mode === "manual"
  ) {
    return mode;
  }
  return "single_round_robin";
}

export type GenerationPreview = {
  /** Null when there are errors: that preview can't be saved. */
  previewToken: string | null;
  rounds: Array<{
    sequence: number;
    label: string;
    fixtures: Array<{ participantAId: string; participantBId: string; isBye: boolean }>;
  }>;
  warnings: Array<{ code: string; message: string }>;
  blockingErrors: Array<{ code: string; message: string }>;
};

export type SwissPreview = {
  label: string;
  swissRound: number;
  roundsTotal: number;
  fixtures: Array<{ participantAId: string; participantBId: string }>;
  byeParticipantId: string | null;
  warnings: Array<{ code: string; message: string }>;
  /** Round 1 with check-in: publishing drops these players. */
  missing?: Array<{ participantId: string; displayName: string }>;
  previewToken: string;
};

/** What an organiser has to do on a fixture, most urgent first (D-058). */
export type Approval = {
  fixture: FixtureView;
  kind: "dispute" | "result" | "date" | "ran_out";
  /** Why it waits: "result disputed". */
  reason: string;
  /** The same, with the players' names in front. */
  label: string;
};

function approvalsFor(fixtures: FixtureView[], isMain: boolean): Approval[] {
  const items: Approval[] = [];
  for (const fixture of fixtures) {
    const { turn } = fixture;
    if (turn?.who !== "organiser" && !(turn?.who === "main_organiser" && isMain)) {
      continue;
    }
    const kind = turn.what === "time" ? "date" : turn.what;
    const vs = `${fixture.participantADisplayName} vs ${fixture.participantBDisplayName}`;
    const reason = whyItWaits(fixture, kind);
    items.push({ fixture, kind, reason, label: `${vs}: ${reason}` });
  }
  const order = { dispute: 0, result: 1, date: 2, ran_out: 3 };
  return items.sort((a, b) => order[a.kind] - order[b.kind]);
}

function whyItWaits(fixture: FixtureView, kind: Approval["kind"]): string {
  const result = fixture.resultSubmission;
  switch (kind) {
    case "dispute":
      return "result disputed";
    case "result":
      if (result?.state === "confirmed") return "result agreed by both players";
      if (!result?.opponentCanAnswer) return "result logged, the opponent has no account";
      return result.answerBy
        ? "result logged, no answer for 48 hours"
        : "result logged, opponent hasn't answered";
    case "ran_out": {
      const day = lastDayOf(fixture);
      return `not played${day ? ` by ${formatDay(day)}` : " in time"}`;
    }
    case "date":
      return openProposal(fixture)?.status === "accepted"
        ? "time agreed by both players"
        : "time proposed, the opponent has no account";
  }
}

/** A read that takes longer is given up on, so the board never waits for ever. */
const READ_LIMIT_MS = 30_000;

/** For reads only: a save that is given up on may still have been saved. */
async function limitedRead<T>(path: string, giveUp?: AbortSignal): Promise<T> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), READ_LIMIT_MS);
  try {
    return await bffFetch<T>(path, {
      signal: giveUp ? AbortSignal.any([limit.signal, giveUp]) : limit.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** An older API has no such route. Any other failure says nothing about the event. */
function isMissingRoute(e: unknown): boolean {
  return e instanceof BffError && e.status === 404 && /"Route GET:/.test(e.message);
}

/** Numbers the reads of each thing as they are sent: an older answer is not shown. */
function useNewestRead() {
  const sent = useRef(0);
  const shown = useRef<Record<string, number>>({});
  return useCallback((what: string) => {
    const number = ++sent.current;
    return () => {
      if ((shown.current[what] ?? 0) > number) return false;
      shown.current[what] = number;
      return true;
    };
  }, []);
}

/** The event's format, with where its Swiss rounds and bracket stand. */
async function loadFormat(get: <T>(path: string) => Promise<T>) {
  const { formatPlan, preview } = await get<{
    formatPlan: SeasonFormatPlan;
    preview: FormatPlanPreview;
  }>("format-plan");
  const has = (kind: string) => formatPlan.phases.some((p) => p.kind === kind);
  // Undefined: it couldn't be read, so what the board has stays.
  let failed: unknown;
  const optional = <T>(path: string) =>
    get<T>(path).catch((e) => {
      if (isMissingRoute(e)) return null;
      failed = e;
      return undefined;
    });
  // Before the status: a format that says round 1 is out then comes with that round.
  const swissFormat = has("swiss") ? await optional<SwissFormat>("swiss-format") : null;
  const [swiss, bracket, checkIn] = await Promise.all([
    has("swiss") ? get<SwissStatus>("swiss") : null,
    has("bracket") ? get<BracketStatus>("bracket") : null,
    has("swiss") || has("bracket") ? optional<CheckInBoard>("check-in") : null,
  ]);
  return { formatPlan, preview, swiss, swissFormat, bracket, checkIn, failed };
}

/** Everything the organiser board shows and does; each tab takes what it needs. */
export function useOrganizerBoard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, loading: authLoading } = useAuth();
  const { access, loading: accessLoading } = useAccess();
  const groups = access?.groups ?? [];
  // Without an event in the link, open the chosen event (the one last opened)
  // when its group is one of yours; else the first group. The board renders
  // nothing until access has loaded, so reading storage here is safe.
  const [saved] = useState<LastEvent | null>(() =>
    typeof window === "undefined" ? null : readLastEvent(),
  );
  const savedGroup =
    saved?.groupId && groups.some((g) => g.competitionId === saved.groupId)
      ? saved.groupId
      : null;
  const groupId =
    searchParams.get("groupId") ?? savedGroup ?? groups[0]?.competitionId ?? null;
  const group = groups.find((g) => g.competitionId === groupId) ?? null;
  const isMain = canRunGroup(group?.role);
  const seasonIdParam = searchParams.get("seasonId");
  /** Everything about the event on the board, and about its group. */
  const event = useScope(`${groupId}|${seasonIdParam}`);
  const ofGroup = useScope(String(groupId));
  const [ctx, setCtx] = event<SeasonContext | null>("ctx", null);
  const [seasons, setSeasons] = ofGroup<
    Array<{
      id: string;
      name: string;
      status: string;
      game?: string | null;
      visibility?: "public" | "private";
      resultRule?: ResultRule;
    }>
  >("seasons", []);
  /** Who won, for an ended event. */
  const [winner, setWinner] = event<EventWinnerInfo | null>("winner", null);
  const [extraGames, setExtraGames] = event<ExtraGames | null>("extraGames", null);
  const [staff, setStaff] = ofGroup<GroupStaffMember[]>("staff", []);
  const [organiserEmail, setOrganiserEmail] = ofGroup("organiserEmail", "");
  const [formatPlan, setFormatPlan] = event<SeasonFormatPlan | null>("formatPlan", null);
  const [formatPreview, setFormatPreview] = event<FormatPlanPreview | null>(
    "formatPreview",
    null,
  );
  const [fixtures, setFixtures] = event<FixtureView[]>("fixtures", []);
  const [answers, setAnswers] = event<AnswerCount | null>("answers", null);
  const toast = useToast();
  const confirm = useConfirm();
  const askSamePerson = useSamePerson();
  const askWinner = useAskWinner();
  const askLeaving = useAskLeaving();
  const setMessage = (text: string) => toast.success(text);
  const setError = (text: string) => toast.error(text);
  const [busy, setBusy] = event("busy", false);
  /** Placeholders until the event is known; "failed" can be tried again. */
  const [status, setStatus] = event<"loading" | "ready" | "failed">("status", "loading");
  const [confirmTimes, setConfirmTimes] = event<Record<string, string>>(
    "confirmTimes",
    {},
  );
  const [streamUrls, setStreamUrls] = event<Record<string, string>>("streamUrls", {});
  const [chosenMode, setGenerationMode] = event<GenerationMode>(
    "chosenMode",
    "single_round_robin",
  );
  // An automatic schedule goes in once; after that, rounds are added by hand.
  const scheduled = fixtures.some((f) => f.state !== "cancelled");
  const generationMode: GenerationMode = scheduled ? "manual" : chosenMode;
  // Until the organiser types something, the form offers the next new round.
  const [manualDraft, setManualRounds] = event<ManualRoundDraft[] | null>(
    "manualDraft",
    null,
  );
  const lastRound = Math.max(
    0,
    ...fixtures.filter((f) => f.state !== "cancelled").map((f) => f.roundSequence ?? 0),
  );
  const manualRounds = manualDraft ?? [emptyManualRound(lastRound + 1)];
  const [generationPreview, setGenerationPreview] = event<GenerationPreview | null>(
    "generationPreview",
    null,
  );
  const [swiss, setSwiss] = event<SwissStatus | null>("swiss", null);
  const [swissPreview, setSwissPreview] = event<SwissPreview | null>(
    "swissPreview",
    null,
  );
  const [swissFormat, setSwissFormat] = event<SwissFormat | null>("swissFormat", null);
  const [bracket, setBracket] = event<BracketStatus | null>("bracket", null);
  const [checkIn, setCheckIn] = event<CheckInBoard | null>("checkIn", null);
  /** Check-in answers hold everyone's state, so saves go one after the other. */
  const checkInSaves = useRef<Promise<unknown>>(Promise.resolve());
  /** Goes up when a check-in read or save starts or ends: older reads are ignored. */
  const checkInEpoch = useRef(0);
  /** The check-in read on its way, if any: there is one at a time. */
  const checkInRead = useRef<AbortController | null>(null);
  /** Goes up with each load of the board: only the latest one is shown. */
  const boardLoad = useRef(0);
  /** The event an address without one was resolved to: it stays that one. */
  const pinned = useRef<{ address: string; id: string } | null>(null);
  const newest = useNewestRead();
  const [seedOrder, setSeedOrder] = event<string[]>("seedOrder", []);
  const [thirdPlace, setThirdPlace] = event("thirdPlace", false);
  const [bracketPreview, setBracketPreview] = event<BracketView | null>(
    "bracketPreview",
    null,
  );
  const [cutPreview, setCutPreview] = event<TopCutPreview | null>("cutPreview", null);
  const [inviteEmail, setInviteEmail] = event("inviteEmail", "");
  const [inviteName, setInviteName] = event("inviteName", "");
  const [lastInvitation, setLastInvitation] = event<{
    email: string;
    token: string;
    acceptUrl: string;
    delivery?: "emailed" | "has_account" | "failed" | "off";
  } | null>("lastInvitation", null);
  const [invitationEmails, setInvitationEmails] = event<
    Array<{ to: string; subject: string; acceptUrl: string; createdAt: string }>
  >("invitationEmails", []);
  const [rosterPlayers, setRosterPlayers] = event<SeasonParticipantRow[]>(
    "rosterPlayers",
    [],
  );
  const [rosterName, setRosterName] = event("rosterName", "");
  const [candidates, setCandidates] = event<RosterCandidates>("candidates", {
    items: [],
  });
  const [schedule, setSchedule] = event<SeasonSchedule | null>("schedule", null);
  const [scheduleDraft, setScheduleDraft] = event<ScheduleDraft>(
    "scheduleDraft",
    EMPTY_SCHEDULE,
  );
  const [candidateQuery, setCandidateQuery] = event("candidateQuery", "");
  const [editing, setEditing] = event<{
    id: string;
    name: string;
    username: string;
    masterDuelId: string;
  } | null>("editing", null);
  const [rosterUsername, setRosterUsername] = event("rosterUsername", "");
  const [rosterMasterDuelId, setRosterMasterDuelId] = event("rosterMasterDuelId", "");
  /** The roster player whose "Link account" email is being entered. */
  const [linking, setLinking] = event<{ id: string; email: string } | null>(
    "linking",
    null,
  );
  const [merging, setMerging] = event<{ id: string; intoId: string } | null>(
    "merging",
    null,
  );

  const tab = parseBoardTab(searchParams.get("tab"));
  const approvals = approvalsFor(fixtures, isMain);
  const currentSeason = seasons.find((s) => s.id === ctx?.seasonId) ?? null;
  const ended =
    currentSeason?.status === "completed" || currentSeason?.status === "archived";
  /** Players leave leagues; a Swiss drops them, and in a knockout they forfeit. */
  const isLeague = !formatPlan || formatPlan.phases.some((p) => p.kind === "league");
  /** Master Duel events (or no game set): players have a username and a 9-digit ID. */
  const isMasterDuel = !currentSeason?.game || currentSeason.game === "master_duel";
  const onlineNameLabel = isMasterDuel ? "Master Duel username" : "Online username";

  const addressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /**
   * Changes the address after a pause, unless the organiser moves to another tab or
   * event first: written later, it would undo that. Returns a function that cancels it.
   */
  const queueAddress = useCallback((write: () => void, pause: number) => {
    clearTimeout(addressTimer.current);
    addressTimer.current = setTimeout(write, pause);
    return () => clearTimeout(addressTimer.current);
  }, []);

  function select(next: { groupId?: string; seasonId?: string | null; tab?: BoardTab }) {
    // The tab that is open already: its filters stay in the address.
    if (next.tab === tab && !next.groupId && !next.seasonId) return;
    clearTimeout(addressTimer.current);
    const params = new URLSearchParams();
    const g = next.groupId ?? groupId;
    if (g) params.set("groupId", g);
    const s =
      next.groupId && next.groupId !== groupId ? null : (next.seasonId ?? seasonIdParam);
    if (s) params.set("seasonId", s);
    const t = next.tab ?? tab;
    if (t !== "overview") params.set("tab", t);
    router.replace(`/organizer?${params.toString()}`, { scroll: false });
  }

  /**
   * Loads the board for the address. A later load, also for another event, takes
   * over: this one then changes nothing, and its failure is nobody's.
   */
  const load = useCallback(async () => {
    const mine = ++boardLoad.current;
    const current = () => boardLoad.current === mine;
    const address = `${groupId}|${seasonIdParam}`;
    let resolved = false;
    const shown =
      <T>(set: (value: T) => void) =>
      (value: T) => {
        if (current()) set(value);
      };
    // What this loads is newer than any format read on its way.
    formatEpoch.current++;
    const read = async () => {
      if (!groupId || !group) {
        resolved = true;
        setCtx(null);
        setFixtures([]);
        return;
      }
      const [competition, seasonList, staffList] = await Promise.all([
        limitedRead<{
          id: string;
          name: string;
          timezone: string;
          slug?: string;
          visibility?: "public" | "private";
          logoUrl?: string | null;
        }>(`/v1/competitions/${groupId}`),
        limitedRead<{
          items: Array<{
            id: string;
            name: string;
            status: string;
            game?: string | null;
            visibility?: "public" | "private";
            resultRule?: ResultRule;
            slug?: string;
            logoUrl?: string | null;
          }>;
        }>(`/v1/competitions/${groupId}/seasons`),
        limitedRead<{ items: GroupStaffMember[] }>(`/v1/competitions/${groupId}/staff`),
      ]);
      if (!current()) return;
      setSeasons(seasonList.items);
      setStaff(staffList.items);
      const savedSeason = saved?.groupId === groupId ? saved.seasonId : undefined;
      const before = pinned.current?.address === address ? pinned.current.id : undefined;
      const season =
        seasonList.items.find((s) => s.id === seasonIdParam) ??
        seasonList.items.find((s) => s.id === before) ??
        seasonList.items.find((s) => s.id === savedSeason) ??
        seasonList.items.at(-1) ??
        null;
      resolved = true;
      pinned.current = season ? { address, id: season.id } : null;
      if (!season) {
        setCtx(null);
        return;
      }
      const seasonCtx: SeasonContext = {
        competitionId: competition.id,
        competitionName: competition.name,
        seasonId: season.id,
        seasonName: season.name,
        timezone: competition.timezone,
      };
      setCtx(seasonCtx);
      // The event on the board becomes the chosen one: the top bar and links follow it.
      if (competition.slug && season.slug && readLastEvent()?.seasonId !== season.id) {
        rememberEvent({
          groupSlug: competition.slug,
          seasonSlug: season.slug,
          seasonId: season.id,
          groupId: competition.id,
          name: season.name,
          groupName: competition.name,
          logoUrl: season.logoUrl ?? competition.logoUrl ?? null,
          game: season.game ?? null,
          private:
            competition.visibility === "private" || season.visibility === "private",
        });
      }
      const fixturesAreNewest = newest("fixtures");
      const data = await limitedRead<{ items: FixtureView[]; answers?: AnswerCount }>(
        `/v1/seasons/${season.id}/fixtures`,
      );
      if (!current()) return;
      if (fixturesAreNewest()) {
        setFixtures(data.items);
        setAnswers(data.answers ?? null);
      }
      const checkInBefore = checkInEpoch.current;
      // The rest doesn't depend on each other: one after the other kept the board busy.
      // Each is shown when it arrives, so one that fails doesn't hold back the others.
      const get = <T>(path: string) => limitedRead<T>(`/v1/seasons/${season.id}/${path}`);
      const over = season.status === "completed" || season.status === "archived";
      const formatIsNewest = newest("format");
      const rosterIsNewest = newest("roster");
      // These keep what is on the board when they can't be read.
      const parts = await Promise.allSettled([
        (over ? get<EventWinnerInfo>("winner") : Promise.resolve(null)).then(
          shown(setWinner),
          () => undefined,
        ),
        get<ExtraGames>("extra-games").then(shown(setExtraGames), () => undefined),
        loadFormat(get)
          // An event without a format plan. Anything else is a failed load.
          .catch((e) => {
            if (e instanceof BffError && /Format plan not found/.test(e.message))
              return null;
            throw e;
          })
          .then((format) => {
            if (!current()) return;
            setFormatPlan(format?.formatPlan ?? null);
            setFormatPreview(format?.preview ?? null);
            if (formatIsNewest()) {
              setSwiss(format?.swiss ?? null);
              if (!format || format.swissFormat !== undefined)
                setSwissFormat(format?.swissFormat ?? null);
              setBracket(format?.bracket ?? null);
            }
            // A check-in saved or read meanwhile is newer than this one.
            if (
              !format ||
              (format.checkIn !== undefined && checkInEpoch.current === checkInBefore)
            )
              setCheckIn(format?.checkIn ?? null);
            if (format?.failed) throw format.failed;
          }),
        get<{
          items: Array<{
            to: string;
            subject: string;
            acceptUrl: string;
            createdAt: string;
          }>;
        }>("invitation-emails").then(({ items }) => shown(setInvitationEmails)(items)),
        get<{ items: SeasonParticipantRow[] }>("participants").then(({ items }) => {
          if (current() && rosterIsNewest()) setRosterPlayers(items);
        }),
        get<RosterCandidates>("roster-candidates").then(
          shown(setCandidates),
          () => undefined,
        ),
        get<SeasonSchedule>("schedule").then((seasonSchedule) => {
          if (!current()) return;
          setSchedule(seasonSchedule);
          setScheduleDraft(scheduleDraftFrom(seasonSchedule));
        }),
      ]);
      const failed = parts.find((part) => part.status === "rejected");
      if (failed) throw failed.reason;
    };
    try {
      await read();
    } catch (e) {
      if (current()) throw e;
    } finally {
      // A board already on screen stays: a reload that fails is only reported.
      if (current())
        setStatus((was) => (resolved || was === "ready" ? "ready" : "failed"));
    }
  }, [
    groupId,
    group,
    seasonIdParam,
    saved,
    newest,
    setAnswers,
    setBracket,
    setCandidates,
    setCheckIn,
    setCtx,
    setExtraGames,
    setFixtures,
    setFormatPlan,
    setFormatPreview,
    setInvitationEmails,
    setRosterPlayers,
    setSchedule,
    setScheduleDraft,
    setSeasons,
    setStaff,
    setStatus,
    setSwiss,
    setSwissFormat,
    setWinner,
  ]);

  // A save can end after the organiser moved on: it loads what the board shows now.
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  }, [load]);
  /** Loads the board again. A failure is said here, apart from what led to it. */
  const refresh = useCallback(async () => {
    try {
      await latestLoad.current();
    } catch {
      toast.error(
        "The board couldn't be reloaded. Reload the page to see how it is now.",
      );
    }
  }, [toast]);

  useEffect(() => {
    if (!formatPlan || !ctx) return;
    setGenerationMode(leagueModeFromPlan(formatPlan));
    setManualRounds(null);
    setGenerationPreview(null);
    setSwissPreview(null);
    setBracketPreview(null);
    setCutPreview(null);
    // Only for another event: a refresh brings new copies of the same one, and
    // must not throw away what the organiser is preparing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.seasonId, formatPlan?.id]);

  /** Until the event starts, only players who checked in will play. */
  const checkInPending = checkIn?.state === "open" || checkIn?.state === "not_open";
  const checkedInKey = checkInPending
    ? checkIn.players
        .filter((p) => p.checkedInAt)
        .map((p) => p.participantId)
        .join()
    : null;
  // Somebody checked in or out: the bracket on the page isn't the one they'd get.
  useEffect(() => setBracketPreview(null), [checkedInKey, setBracketPreview]);

  // Seed order starts as the roster order; players added or dropped since are kept in step.
  useEffect(() => {
    const checkedIn = checkedInKey === null ? null : new Set(checkedInKey.split(","));
    const seedable = rosterPlayers
      .filter((p) => !p.droppedAt && (!checkedIn || checkedIn.has(p.id)))
      .map((p) => p.id);
    setSeedOrder((current) => [
      ...current.filter((id) => seedable.includes(id)),
      ...seedable.filter((id) => !current.includes(id)),
    ]);
  }, [rosterPlayers, checkedInKey, setSeedOrder]);

  const checkInSeason = ctx?.seasonId;

  // Another organiser added or reinstated someone: the seeds and names come from the
  // roster, so load it again. Once per check-in list: an unknown player can't loop.
  const rosterBehind =
    checkInPending &&
    status === "ready" &&
    checkIn.players.some(
      (p) => !rosterPlayers.some((r) => r.id === p.participantId && !r.droppedAt),
    );
  useEffect(() => {
    if (!rosterBehind || !checkInSeason) return;
    let stale = false;
    const isNewest = newest("roster");
    void limitedRead<{ items: SeasonParticipantRow[] }>(
      `/v1/seasons/${checkInSeason}/participants`,
    )
      .then(({ items }) => {
        if (!stale && isNewest()) setRosterPlayers(items);
      })
      // The next check-in list tries again.
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [rosterBehind, checkIn, checkInSeason, newest, setRosterPlayers]);

  const shownSeason = useRef(checkInSeason);
  useEffect(() => {
    shownSeason.current = checkInSeason;
  }, [checkInSeason]);
  /** A Swiss round is out and its matches aren't on the board. */
  const lacksMatches = (status: SwissStatus | null, list: FixtureView[]) => {
    const round = status?.currentRound?.id;
    return Boolean(round) && !list.some((f) => f.roundId === round);
  };
  const shownFixtures = useRef(fixtures);
  useEffect(() => {
    shownFixtures.current = fixtures;
  }, [fixtures]);
  /** Goes up when what a format read on its way will answer is out of date. */
  const formatEpoch = useRef(0);
  /** The format read on its way, if any: there is one at a time. */
  const formatRead = useRef<Promise<void> | null>(null);
  /** The one waiting behind it, if any, and for which event. */
  const formatQueued = useRef<{ season?: string; read: Promise<void> } | null>(null);
  // A read of the event before would hold back this one's refreshes.
  useEffect(() => () => checkInRead.current?.abort(), [checkInSeason]);
  // Another event, another tab or another page: the answer isn't for this one.
  useEffect(
    () => () => {
      formatEpoch.current++;
    },
    [checkInSeason, tab],
  );
  /** Rounds and cut as they are now, with what else on the tab shows them. */
  const refreshSwissFormat = useCallback(() => {
    // One that hasn't been sent yet will do for this too.
    const waiting = formatQueued.current;
    if (waiting && waiting.season === checkInSeason) return waiting.read;
    const read = async () => {
      formatQueued.current = null;
      const epoch = formatEpoch.current;
      const formatIsNewest = newest("format");
      const get = <T>(path: string) =>
        limitedRead<T>(`/v1/seasons/${checkInSeason}/${path}`);
      // One after the other, as in `loadFormat`.
      const format = await get<SwissFormat>("swiss-format");
      const status = await get<SwissStatus>("swiss");
      // A round published elsewhere: its matches, and who was dropped with it.
      const behind = lacksMatches(status, shownFixtures.current);
      const fixturesAreNewest = behind ? newest("fixtures") : null;
      const rosterIsNewest = behind ? newest("roster") : null;
      const [cut, matches, roster] = await Promise.all([
        format.cutSize === null ? null : get<BracketStatus>("bracket"),
        behind ? get<{ items: FixtureView[]; answers?: AnswerCount }>("fixtures") : null,
        behind ? get<{ items: SeasonParticipantRow[] }>("participants") : null,
      ]);
      // A save or a reload of the board overtook it: theirs is newer.
      if (formatEpoch.current !== epoch || shownSeason.current !== checkInSeason) return;
      if (formatIsNewest()) {
        setSwissFormat(format);
        setSwiss(status);
        setBracket(cut);
      }
      if (matches && fixturesAreNewest?.()) {
        setFixtures(matches.items);
        setAnswers(matches.answers ?? null);
      }
      if (roster && rosterIsNewest?.()) setRosterPlayers(roster.items);
    };
    const next = (formatRead.current ?? Promise.resolve())
      .catch(() => undefined)
      .then(read)
      .finally(() => {
        if (formatRead.current === next) formatRead.current = null;
      });
    formatRead.current = next;
    formatQueued.current = { season: checkInSeason, read: next };
    return next;
  }, [
    checkInSeason,
    newest,
    setAnswers,
    setBracket,
    setFixtures,
    setRosterPlayers,
    setSwiss,
    setSwissFormat,
  ]);
  // A preview belongs to the numbers and the round it was made for.
  const formatKey = swissFormat && `${swissFormat.swissRounds}/${swissFormat.cutSize}`;
  /** Goes up when those change: an answer asked for before is then out of date. */
  const previewVersion = useRef(0);
  useEffect(() => {
    previewVersion.current++;
    setSwissPreview(null);
  }, [formatKey, swiss?.roundsPaired, setSwissPreview]);

  const hasSwiss = swiss !== null;
  /** The suggested rounds and cut follow who is in. */
  const followCheckIn = useCallback(async () => {
    if (hasSwiss) await refreshSwissFormat().catch(() => undefined);
  }, [hasSwiss, refreshSwissFormat]);

  /**
   * The list as it is now, in place of a read already on its way: that one may be
   * from before what this one is for. It never holds back a save.
   */
  const readCheckIn = useCallback(async () => {
    // For an event the organiser has left: nothing to read.
    if (shownSeason.current !== checkInSeason) return;
    checkInRead.current?.abort();
    const mine = new AbortController();
    checkInRead.current = mine;
    const epoch = ++checkInEpoch.current;
    try {
      const view = await limitedRead<CheckInBoard>(
        `/v1/seasons/${checkInSeason}/check-in`,
        mine.signal,
      );
      if (checkInEpoch.current !== epoch || shownSeason.current !== checkInSeason) return;
      setCheckIn(view);
    } finally {
      if (checkInRead.current === mine) checkInRead.current = null;
    }
    await followCheckIn();
  }, [checkInSeason, followCheckIn, setCheckIn]);

  /** Opens check-in, or marks a player. No time limit: see `limitedRead`. */
  const saveCheckIn = useCallback(
    async (path: string, init: RequestInit) => {
      const send = async () => {
        // Reads on their way may not have this save.
        const outdate = () => {
          if (shownSeason.current !== checkInSeason) return;
          checkInEpoch.current++;
          formatEpoch.current++;
        };
        outdate();
        try {
          const view = await bffFetch<CheckInBoard>(
            `/v1/seasons/${checkInSeason}${path}`,
            init,
          );
          if (shownSeason.current === checkInSeason) setCheckIn(view);
        } finally {
          outdate();
        }
      };
      const saved = checkInSaves.current.then(send);
      checkInSaves.current = saved.catch(() => undefined);
      await saved;
      // Not part of the queue: the next click doesn't wait for it.
      void followCheckIn();
    },
    [checkInSeason, followCheckIn, setCheckIn],
  );

  // Players check themselves in, and other organisers too: keep the list up to date.
  const watchCheckIn = tab === "rounds" && checkInPending && !ended;
  useEffect(() => {
    if (!watchCheckIn) return;
    const timer = setInterval(() => {
      // A slow one is still on its way: another would only add to it.
      if (
        document.visibilityState === "visible" &&
        !checkInRead.current &&
        !formatRead.current
      )
        void readCheckIn().catch(() => undefined);
    }, 15_000);
    return () => clearInterval(timer);
  }, [watchCheckIn, readCheckIn]);

  // Without a check-in to watch, others still add and drop players, or save other
  // numbers, while the rounds and cut are on the page.
  // Also until a round published elsewhere has its matches on the board.
  const watchFormat =
    tab === "rounds" &&
    !watchCheckIn &&
    !ended &&
    (Boolean(swissFormat?.editable) || lacksMatches(swiss, fixtures));
  useEffect(() => {
    if (!watchFormat) return;
    const timer = setInterval(() => {
      // A slow one is still on its way: another would only queue behind it.
      if (document.visibilityState === "visible" && !formatRead.current)
        void refreshSwissFormat().catch(() => undefined);
    }, 15_000);
    return () => clearInterval(timer);
  }, [watchFormat, refreshSwissFormat]);

  async function openCheckIn() {
    try {
      await saveCheckIn("/check-in/open", { method: "POST", body: JSON.stringify({}) });
      setMessage("Check-in is open.");
    } catch (e) {
      setError(errorMessage(e, "Couldn't open check-in"));
    }
  }

  async function markCheckedIn(participantId: string, checkedIn: boolean) {
    try {
      await saveCheckIn(`/participants/${participantId}/check-in`, {
        method: "PUT",
        body: JSON.stringify({ checkedIn }),
      });
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the check-in"));
      void readCheckIn().catch(() => undefined);
    }
  }

  /** Who starting now drops: the organiser sees their names and agrees, or nothing happens. */
  function agreeMissing(
    missing: Array<{ displayName: string }>,
    what: "round" | "onlyRound" | "bracket",
  ): Promise<boolean> | true {
    if (!missing.length) return true;
    const count = `${missing.length} ${missing.length === 1 ? "player" : "players"}`;
    return confirm({
      title: `Start without ${count}?`,
      body: missingPlayersNote(
        missing.map((p) => p.displayName),
        what,
      ),
      confirmLabel: `Drop ${count} and start`,
      danger: true,
    });
  }

  /** Refused because somebody was added, or checked in or out, meanwhile: show who is in now. */
  async function startEvent(start: () => Promise<unknown>) {
    try {
      await start();
    } catch (e) {
      if (
        checkInPending &&
        e instanceof BffError &&
        (e.status === 409 || e.status === 400)
      ) {
        setSwissPreview(null);
        await readCheckIn().catch(() => undefined);
      }
      throw e;
    }
  }

  useEffect(() => {
    if (!session || accessLoading) return;
    void load().catch((e) =>
      toast.error(errorMessage(e, "Failed to load organizer board")),
    );
  }, [load, session, accessLoading, toast]);
  const loaded = status === "ready";
  const loadFailed = status === "failed";
  function retryLoad() {
    setStatus("loading");
    void load().catch((e) =>
      toast.error(errorMessage(e, "Failed to load organizer board")),
    );
  }

  /**
   * `fn` returns false when the organiser cancelled: then nothing is said. Or what
   * to say after the label.
   */
  async function runStep(label: string, fn: () => Promise<void | false | string>) {
    setBusy(true);
    try {
      const result = await fn();
      if (result === false) return;
      setMessage(result ? `${label} ${result}` : label);
      await refresh();
    } catch (e) {
      setError(errorMessage(e, "Request failed"));
    } finally {
      setBusy(false);
    }
  }

  async function previewGeneration() {
    if (!ctx) return;
    await runStep("Generation preview ready.", async () => {
      const manualPairings =
        generationMode === "manual" ? manualPairingsPayload(manualRounds) : undefined;
      const preview = await bffFetch<GenerationPreview>(
        `/v1/seasons/${ctx.seasonId}/fixtures/generate/preview`,
        {
          method: "POST",
          body: JSON.stringify({
            seasonId: ctx.seasonId,
            mode: generationMode,
            manualPairings,
          }),
        },
      );
      setGenerationPreview(preview);
    });
  }

  async function commitGeneration() {
    if (!ctx || !generationPreview) return;
    if (generationPreview.blockingErrors.length) {
      setError(generationPreview.blockingErrors[0]!.message);
      return;
    }
    await runStep("Fixtures generated.", async () => {
      const key = crypto.randomUUID();
      await bffFetch(`/v1/seasons/${ctx.seasonId}/fixtures/generate/commit`, {
        method: "POST",
        headers: { "idempotency-key": key },
        body: JSON.stringify({
          previewToken: generationPreview.previewToken,
          idempotencyKey: key,
        }),
      });
      setGenerationPreview(null);
      setManualRounds(null);
    });
  }

  async function previewSwissRound() {
    if (!ctx) return;
    const asked = previewVersion.current;
    await runStep("Pairings ready: check them, then publish the round.", async () => {
      const preview = await bffFetch<SwissPreview>(
        `/v1/seasons/${ctx.seasonId}/swiss/next-round/preview`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      // The board moved on while it was asked: nothing to check or publish.
      if (previewVersion.current !== asked) return false;
      setSwissPreview(preview);
    });
  }

  async function commitSwissRound() {
    if (!ctx || !swissPreview) return;
    const missing = swissPreview.missing ?? [];
    const what = swiss?.roundsTotal === 1 ? "onlyRound" : "round";
    if (!(await agreeMissing(missing, what))) return;
    await runStep(`${swissPreview.label} published.`, async () => {
      try {
        await startEvent(() =>
          bffFetch(`/v1/seasons/${ctx.seasonId}/swiss/next-round/commit`, {
            method: "POST",
            headers: { "idempotency-key": crypto.randomUUID() },
            body: JSON.stringify({
              previewToken: swissPreview.previewToken,
              ...(missing.length ? { missing: missing.map((p) => p.participantId) } : {}),
            }),
          }),
        );
      } catch (e) {
        // Refused: the event isn't what this preview was made for.
        if (e instanceof BffError && e.status < 500) setSwissPreview(null);
        throw e;
      }
      setSwissPreview(null);
    });
  }

  /** Rounds and top cut, before round 1; true once saved. */
  async function saveSwissFormat(format: {
    swissRounds: number;
    cutSize: number | null;
    players?: number;
  }): Promise<boolean> {
    if (!ctx) return false;
    let saved = false;
    await runStep("Rounds and top cut saved.", async () => {
      // A read sent before this save may still have the old numbers.
      formatEpoch.current++;
      try {
        await bffFetch(`/v1/seasons/${ctx.seasonId}/swiss-format`, {
          method: "PUT",
          body: JSON.stringify(format),
        });
      } catch (e) {
        // The number of players changed, or round 1 is out: show how it is now.
        if (e instanceof BffError && e.status === 409) await refresh();
        throw e;
      }
      saved = true;
    });
    return saved;
  }

  function moveSeed(index: number, by: number) {
    setSeedOrder((order) => {
      const next = [...order];
      const target = index + by;
      if (target < 0 || target >= next.length) return order;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
    setBracketPreview(null);
  }

  function shuffleSeeds() {
    setSeedOrder((order) => {
      const next = [...order];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j]!, next[i]!];
      }
      return next;
    });
    setBracketPreview(null);
  }

  async function previewBracket() {
    if (!ctx) return;
    await runStep("Bracket preview ready: check it, then make the bracket.", async () => {
      await startEvent(async () =>
        setBracketPreview(
          await bffFetch<BracketView>(`/v1/seasons/${ctx.seasonId}/bracket/preview`, {
            method: "POST",
            body: JSON.stringify({ seeds: seedOrder, thirdPlace }),
          }),
        ),
      );
    });
  }

  async function makeBracket() {
    if (!ctx) return;
    const missing = checkInPending ? checkIn.players.filter((p) => !p.checkedInAt) : [];
    if (!(await agreeMissing(missing, "bracket"))) return;
    await runStep("Bracket made: the first matches are ready.", async () => {
      await startEvent(() =>
        bffFetch(`/v1/seasons/${ctx.seasonId}/bracket`, {
          method: "POST",
          headers: { "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({
            seeds: seedOrder,
            thirdPlace,
            ...(missing.length ? { missing: missing.map((p) => p.participantId) } : {}),
          }),
        }),
      );
      setBracketPreview(null);
    });
  }

  async function previewTopCut() {
    if (!ctx) return;
    await runStep("Top cut ready: check it, then make the cut.", async () => {
      setCutPreview(
        await bffFetch<TopCutPreview>(`/v1/seasons/${ctx.seasonId}/top-cut/preview`, {
          method: "POST",
          body: JSON.stringify({ thirdPlace }),
        }),
      );
    });
  }

  async function makeTopCut() {
    if (!ctx) return;
    await runStep("Top cut made: the first bracket matches are ready.", async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/top-cut`, {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ thirdPlace }),
      });
      setCutPreview(null);
    });
  }

  async function addByEmail(
    people: Array<{ email: string; displayName?: string; participantId?: string }>,
  ) {
    if (!ctx || people.length === 0) return;
    let summary = "";
    await runStep("Players added.", async () => {
      const res = await askSamePerson((answers) =>
        bffFetch<{ items: AddPersonResult[] }>(
          `/v1/seasons/${ctx.seasonId}/participants/by-email`,
          {
            method: "POST",
            body: JSON.stringify({
              people: people.map((person, i) => ({ ...person, ...answers.get(i) })),
            }),
          },
        ),
      );
      if (!res) return false;
      const count = (status: AddPersonResult["status"]) =>
        res.items.filter((r) => r.status === status).length;
      summary = [
        count("added") ? `${count("added")} added (they have accounts)` : "",
        count("invited") ? `${count("invited")} invited by email` : "",
        count("already_in") ? `${count("already_in")} already in the event` : "",
        count("link_requested")
          ? `${count("link_requested")} asked to confirm on their Account page that this is them`
          : "",
        count("account_deleted")
          ? `${count("account_deleted")} not invited (the account was just deleted)`
          : "",
      ]
        .filter(Boolean)
        .join(", ");
    });
    if (summary) setMessage(`Players: ${summary}.`);
  }

  async function confirmRoundTimes(roundId: string, label: string) {
    if (!ctx) return;
    await runStep(
      `${label}: suggested time confirmed for the matches without one.`,
      async () => {
        await bffFetch(
          `/v1/seasons/${ctx.seasonId}/rounds/${roundId}/confirm-suggested`,
          {
            method: "POST",
            body: JSON.stringify({}),
          },
        );
      },
    );
  }

  async function saveSchedule() {
    if (!ctx) return;
    const payload = schedulePayload(scheduleDraft);
    // Saving other round dates sets every round again, so say what gets lost.
    if (
      schedule?.roundDays?.some((r) => r.moved) &&
      JSON.stringify(payload.roundDates) !==
        JSON.stringify(schedulePayload(scheduleDraftFrom(schedule)).roundDates) &&
      !(await confirm({
        title: "Set the dates of every round again?",
        body: "You moved one or more rounds. Saving other round dates replaces those too, also for rounds that were played already. To change only what is still to come, cancel and move the round under Round dates instead.",
        confirmLabel: "Set every round again",
      }))
    ) {
      return;
    }
    await runStep("Schedule saved.", async () => {
      const { checkInsCleared } = await bffFetch<SeasonSchedule>(
        `/v1/seasons/${ctx.seasonId}/schedule`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      if (checkInsCleared)
        return `The start is on another day, so ${checkInsCleared} ${checkInsCleared === 1 ? "player who was" : "players who were"} checked in must check in again.`;
    });
  }

  /** Other days for a round; true once saved. */
  async function moveRound(
    round: RoundDaysRow,
    dates: { firstDay: string; lastDay: string; moveLater: boolean },
  ): Promise<boolean> {
    if (!ctx || !round.roundId) return false;
    let saved = false;
    await runStep(
      dates.moveLater
        ? `${round.label} and the rounds after it moved.`
        : `${round.label} moved.`,
      async () => {
        await bffFetch(`/v1/seasons/${ctx.seasonId}/rounds/${round.roundId}/dates`, {
          method: "PUT",
          body: JSON.stringify(dates),
        });
        saved = true;
      },
    );
    return saved;
  }

  async function saveRename() {
    if (!ctx || !editing) return;
    const { id, name, username, masterDuelId } = editing;
    await runStep("Player updated.", async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          displayName: name,
          onlineClientUsername: username.trim() || null,
          ...(isMasterDuel
            ? { masterDuelId: masterDuelId.replace(/[\s-]/g, "") || null }
            : {}),
        }),
      });
      setEditing(null);
    });
  }

  async function requestLink() {
    if (!ctx || !linking?.email.trim()) return;
    const { id, email } = linking;
    const player = rosterPlayers.find((p) => p.id === id);
    let delivery = "";
    await runStep(`Link request sent to ${email.trim()}.`, async () => {
      const res = await bffFetch<{ delivery: string }>(
        `/v1/seasons/${ctx.seasonId}/participants/${id}/link-request`,
        { method: "POST", body: JSON.stringify({ email: email.trim() }) },
      );
      delivery = res.delivery;
      setLinking(null);
    });
    if (delivery === "has_account") {
      setMessage(
        `${email.trim()} will see the request on their Account page and can accept it to become ${player?.displayName ?? "this player"}.`,
      );
    } else if (delivery === "emailed") {
      setMessage(
        `${email.trim()} has no account yet: we've emailed them a sign-up link. Once signed up they can accept the request on their Account page.`,
      );
    } else if (delivery === "failed") {
      setError(
        "Request saved, but Enigmic accounts couldn't be reached to email a sign-up link. Ask them to sign up, or send it again in a moment.",
      );
    }
  }

  /** A duplicate player (account added twice): its account moves onto the roster player. */
  async function mergePlayer(duplicate: SeasonParticipantRow, intoParticipantId: string) {
    if (!ctx) return;
    const into = rosterPlayers.find((p) => p.id === intoParticipantId);
    if (!into) return;
    if (
      !(await confirm({
        title: `Merge ${duplicate.displayName} into ${into.displayName}?`,
        body: `${into.displayName} gets ${duplicate.displayName}'s account in every event of this group, and ${duplicate.displayName} is removed from the roster. Only works before ${duplicate.displayName} has fixtures.`,
        confirmLabel: "Merge",
      }))
    ) {
      return;
    }
    await runStep(
      `${duplicate.displayName} merged into ${into.displayName}.`,
      async () => {
        await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${duplicate.id}/merge`, {
          method: "POST",
          body: JSON.stringify({ intoParticipantId }),
        });
        setMerging(null);
      },
    );
  }

  async function cancelLinkRequest(player: SeasonParticipantRow) {
    if (!ctx) return;
    await runStep(`Link request for ${player.displayName} cancelled.`, async () => {
      await bffFetch(
        `/v1/seasons/${ctx.seasonId}/participants/${player.id}/link-request`,
        {
          method: "DELETE",
        },
      );
    });
  }

  async function unlinkPlayer(player: SeasonParticipantRow) {
    if (!ctx) return;
    if (
      !(await confirm({
        title: `Unlink ${player.displayName}?`,
        body: "The player stays on the roster and keeps their results, in every event of this group, but their account no longer plays as them (no My fixtures or result entry).",
        confirmLabel: "Unlink",
      }))
    ) {
      return;
    }
    await runStep(`${player.displayName} is roster-only now.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${player.id}/link`, {
        method: "DELETE",
      });
    });
  }

  /** A player added by mistake leaves this event (only before they've played in it). */
  async function removePlayer(player: SeasonParticipantRow) {
    if (!ctx) return;
    if (
      !(await confirm({
        title: `Remove ${player.displayName} from the roster?`,
        body: `${player.displayName} leaves this event. Only works before they have fixtures, a bye, a bracket seed or a deck here.${
          swiss
            ? " To stop pairing someone who has played, use Drop."
            : isLeague
              ? ` For someone who stops playing, use "Left the league".`
              : ""
        } Their other events in this group aren't touched.`,
        confirmLabel: "Remove",
        danger: true,
      }))
    ) {
      return;
    }
    await runStep(`${player.displayName} removed from the roster.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${player.id}`, {
        method: "DELETE",
      });
      if (editing?.id === player.id) setEditing(null);
      if (merging?.id === player.id) setMerging(null);
      if (linking?.id === player.id) setLinking(null);
      // Previews made with them on the roster can't be committed any more.
      setGenerationPreview(null);
      setSwissPreview(null);
      setCutPreview(null);
    });
  }

  /** Dropped for not checking in, and no Swiss round left to play: they stay out. */
  function cantComeBack(participantId: string): boolean {
    return Boolean(
      swiss &&
      swiss.roundsPaired >= swiss.roundsTotal &&
      checkIn?.players.some((p) => p.missed && p.participantId === participantId),
    );
  }

  async function setDropped(player: SeasonParticipantRow, dropped: boolean) {
    if (!ctx) return;
    await runStep(
      dropped
        ? `${player.displayName} dropped: not paired in later rounds.`
        : `${player.displayName} is back in the pairings.`,
      async () => {
        await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${player.id}/drop`, {
          method: "POST",
          body: JSON.stringify({ dropped }),
        });
        setSwissPreview(null);
      },
    );
  }

  /** They stop playing: the API says what that does, the organiser confirms. */
  async function playerLeft(player: SeasonParticipantRow) {
    if (!ctx) return;
    const url = `/v1/seasons/${ctx.seasonId}/participants/${player.id}/left`;
    await runStep(`${player.displayName} has left the league.`, async () => {
      const info = await bffFetch<PlayerLeaving>(url);
      if (info.blockedBy) throw new Error(info.blockedBy);
      const answer = await askLeaving(player.displayName, info);
      if (!answer) return false;
      await bffFetch(url, { method: "PUT", body: JSON.stringify(answer) });
      setGenerationPreview(null);
    });
  }

  async function playerBack(player: SeasonParticipantRow) {
    if (
      !ctx ||
      !(await confirm({
        title: `Is ${player.displayName} back in the league?`,
        body: "Their results count again, and the matches they hadn't played are open again.",
        confirmLabel: "Back in the league",
      }))
    )
      return;
    await runStep(`${player.displayName} is back in the league.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/participants/${player.id}/left`, {
        method: "DELETE",
      });
      setGenerationPreview(null);
    });
  }

  /** A later last day for one match; null for its round's again. */
  async function giveMoreTime(fixture: FixtureView, lastDay: string | null) {
    await runStep(
      lastDay
        ? `This match can be played until ${formatDay(lastDay)}.`
        : "This match has its round's last day again.",
      async () => {
        await bffFetch(`/v1/fixtures/${fixture.id}/last-day`, {
          method: "PUT",
          body: JSON.stringify({ lastDay }),
        });
      },
    );
  }

  async function setNotPlayed(fixture: FixtureView, notPlayed: boolean) {
    await runStep(
      notPlayed
        ? "Marked as not played: no points for either player."
        : "This match is open again.",
      async () => {
        await bffFetch(`/v1/fixtures/${fixture.id}/not-played`, {
          method: "PUT",
          body: JSON.stringify({ notPlayed }),
        });
      },
    );
  }

  /** With the player's proposal on the page: refused when it isn't waiting any more. */
  async function confirmFixture(fixture: FixtureView, proposal?: ScheduleProposal) {
    const fromInput = confirmTimes[fixture.id];
    const confirmedStartAt =
      proposal?.proposedStartAt ?? (fromInput ? new Date(fromInput).toISOString() : null);
    if (!confirmedStartAt) {
      setError("Pick a time, or wait for the players to agree one.");
      return;
    }
    await runStep(
      `Confirmed ${fixture.participantADisplayName} vs ${fixture.participantBDisplayName} — it's on the public calendar.`,
      async () => {
        try {
          await bffFetch(`/v1/fixtures/${fixture.id}/confirm`, {
            method: "POST",
            body: JSON.stringify({
              confirmedStartAt,
              ...(proposal
                ? { proposal: { id: proposal.id, version: proposal.version } }
                : {}),
            }),
          });
        } catch (e) {
          await refresh();
          throw e;
        }
      },
    );
  }

  /** Setting the time it has closes the players' request to move it. */
  async function keepTime(fixture: FixtureView) {
    await runStep("The match keeps its time.", async () => {
      await bffFetch(`/v1/fixtures/${fixture.id}/confirm`, {
        method: "POST",
        body: JSON.stringify({ confirmedStartAt: fixture.confirmedStartAt }),
      });
    });
  }

  /** The API refuses it when the result isn't the one on the page any more. */
  async function finalizeFixture(fixture: FixtureView, games?: ResultGame[]) {
    const result = fixture.resultSubmission;
    await runStep("Result finalised — standings updated.", async () => {
      try {
        await bffFetch(`/v1/fixtures/${fixture.id}/results/finalize`, {
          method: "POST",
          body: JSON.stringify({
            ...(games ? { games } : {}),
            ...(result ? { resultId: result.id, version: result.version } : {}),
          }),
        });
      } catch (e) {
        await refresh();
        throw e;
      }
    });
  }

  async function enterResult(fixtureId: string, games: ResultGame[]) {
    await runStep("Result entered — standings updated.", async () => {
      await bffFetch(`/v1/fixtures/${fixtureId}/results/enter`, {
        method: "POST",
        body: JSON.stringify({ games }),
      });
    });
  }

  /** `shared` as the organiser saw it: the API refuses it when the table changed. */
  async function enterExtraGame(shared: SharedPlace, winnerId: string) {
    if (!ctx) return;
    const winnerName = shared.players.find(
      (p) => p.participantId === winnerId,
    )?.displayName;
    await runStep(`${winnerName} won the extra game: the table is updated.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/extra-games`, {
        method: "POST",
        body: JSON.stringify({
          participantIds: shared.players.map((p) => p.participantId),
          winnerId,
        }),
      });
      setCutPreview(null);
    });
  }

  async function undoExtraGame(extraGameId: string) {
    if (
      !ctx ||
      !(await confirm({
        title: "Take this extra game back?",
        body: "Its players share their place again.",
        confirmLabel: "Take it back",
      }))
    )
      return;
    await runStep("Extra game taken back.", async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/extra-games/${extraGameId}`, {
        method: "DELETE",
      });
      setCutPreview(null);
    });
  }

  async function completeEvent() {
    if (!ctx) return;
    const open = fixtures.filter((f) => !isFixtureClosed(f)).length;
    await runStep(`${ctx.seasonName} has ended — it's on Past events.`, async () => {
      const answer = await askWinner({
        title: `End ${ctx.seasonName}?`,
        body: `Its table becomes final and it moves to past events. Dates and results can't change afterwards.${
          open
            ? ` ${open} open match${open === 1 ? "" : "es"} will show as not played.`
            : ""
        }`,
        confirmLabel: "End event",
        info: await bffFetch<EventWinnerInfo>(`/v1/seasons/${ctx.seasonId}/winner`),
      });
      if (!answer) return false;
      await bffFetch(`/v1/seasons/${ctx.seasonId}/complete`, {
        method: "POST",
        body: JSON.stringify({ winner: answer }),
      });
    });
  }

  async function changeWinner() {
    if (!ctx || !winner) return;
    await runStep("Winner saved.", async () => {
      const answer = await askWinner({
        title: `Who won ${ctx.seasonName}?`,
        confirmLabel: "Save",
        info: winner,
      });
      if (!answer) return false;
      await bffFetch(`/v1/seasons/${ctx.seasonId}/winner`, {
        method: "PUT",
        body: JSON.stringify(answer),
      });
    });
  }

  async function reopenEvent() {
    if (
      !ctx ||
      !(await confirm({ title: `Reopen ${ctx.seasonName}?`, confirmLabel: "Reopen" }))
    )
      return;
    await runStep(`${ctx.seasonName} is open again.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/reopen`, {
        method: "POST",
        body: "{}",
      });
    });
  }

  async function addOrganiser() {
    if (!groupId || !organiserEmail.trim()) return;
    await runStep(`Added ${organiserEmail.trim()} as an event organiser.`, async () => {
      await bffFetch(`/v1/competitions/${groupId}/organisers`, {
        method: "POST",
        body: JSON.stringify({ email: organiserEmail.trim() }),
      });
      setOrganiserEmail("");
    });
  }

  async function removeOrganiser(member: GroupStaffMember) {
    if (
      !groupId ||
      !(await confirm({
        title: `Remove ${member.displayName}?`,
        body: "They stop being an event organiser in this group.",
        confirmLabel: "Remove",
        danger: true,
      }))
    )
      return;
    await runStep(`Removed ${member.displayName}.`, async () => {
      await bffFetch(
        `/v1/competitions/${groupId}/organisers/${member.customerAccountId}`,
        {
          method: "DELETE",
        },
      );
    });
  }

  async function addStream(fixtureId: string) {
    const url = streamUrls[fixtureId];
    if (!url) return;
    await runStep("Stream link added.", async () => {
      await bffFetch(`/v1/fixtures/${fixtureId}/streams`, {
        method: "POST",
        body: JSON.stringify({ url, visibility: "public" }),
      });
    });
  }

  async function rebuildStandings() {
    if (!ctx) return;
    await runStep("Standings rebuilt.", async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/standings/rebuild`, {
        method: "POST",
        body: JSON.stringify({}),
      });
    });
  }

  async function postponeFixture(fixtureId: string) {
    if (
      !(await confirm({
        title: "Postpone this match?",
        body: "Its time is kept; it shows as postponed until you set it again.",
        confirmLabel: "Postpone",
      }))
    )
      return;
    await runStep("Fixture postponed.", async () => {
      await bffFetch(`/v1/fixtures/${fixtureId}/postpone`, {
        method: "POST",
        body: JSON.stringify({}),
      });
    });
  }

  async function cancelFixture(fixtureId: string) {
    if (
      !(await confirm({
        title: "Cancel this match?",
        body: "It leaves the calendar and any logged result is dropped. This can't be undone.",
        confirmLabel: "Cancel match",
        cancelLabel: "Keep it",
        danger: true,
      }))
    )
      return;
    await runStep("Fixture cancelled.", async () => {
      await bffFetch(`/v1/fixtures/${fixtureId}/cancel`, {
        method: "POST",
        body: JSON.stringify({}),
      });
    });
  }

  async function correctFixture(fixture: FixtureView, games: ResultGame[]) {
    if (
      !(await confirm({
        title: "Correct this result?",
        body: "The final result is replaced and the standings rebuild.",
        confirmLabel: "Correct result",
      }))
    )
      return;
    await runStep("Result corrected and standings updated.", async () => {
      await bffFetch(`/v1/fixtures/${fixture.id}/results/correct`, {
        method: "POST",
        body: JSON.stringify({ games }),
      });
    });
  }

  async function addGroupPlayer({ participantId, displayName }: GroupPlayerCandidate) {
    if (!ctx) return;
    await runStep(`Added ${displayName} to the roster.`, async () => {
      await bffFetch(`/v1/seasons/${ctx.seasonId}/participants`, {
        method: "POST",
        body: JSON.stringify({ participantId, displayName }),
      });
    });
  }

  async function addRosterPlayer() {
    if (!ctx || !rosterName.trim()) return;
    await runStep(`Added ${rosterName.trim()} to the roster.`, async () => {
      const added = await askSamePerson((answers) =>
        bffFetch<SeasonParticipantRow>(`/v1/seasons/${ctx.seasonId}/participants`, {
          method: "POST",
          body: JSON.stringify({
            displayName: rosterName.trim(),
            onlineClientUsername: rosterUsername.trim() || null,
            masterDuelId: rosterMasterDuelId.replace(/[\s-]/g, "") || null,
            role: "participant",
            enrollmentMode: "roster_only",
            ...answers.get(0),
          }),
        }),
      );
      if (!added) return false;
      setRosterName("");
      setRosterUsername("");
      setRosterMasterDuelId("");
    });
  }

  async function sendInvitation() {
    if (!ctx || !inviteEmail.trim() || !inviteName.trim()) return;
    await runStep(`Invitation made for ${inviteEmail.trim()}.`, async () => {
      const invitation = await askSamePerson((answers) =>
        bffFetch<{
          email: string;
          token: string;
          acceptUrl: string;
          delivery?: "emailed" | "has_account" | "failed" | "off";
        }>(`/v1/seasons/${ctx.seasonId}/invitations`, {
          method: "POST",
          body: JSON.stringify({
            email: inviteEmail.trim(),
            displayName: inviteName.trim(),
            role: "participant",
            ...answers.get(0),
          }),
        }),
      );
      if (!invitation) return false;
      setLastInvitation({
        email: invitation.email,
        token: invitation.token,
        acceptUrl: invitation.acceptUrl,
        delivery: invitation.delivery,
      });
      setInviteEmail("");
      setInviteName("");
    });
  }

  return {
    ctx,
    setCtx,
    seasons,
    setSeasons,
    staff,
    setStaff,
    organiserEmail,
    setOrganiserEmail,
    formatPlan,
    setFormatPlan,
    formatPreview,
    setFormatPreview,
    fixtures,
    setFixtures,
    setMessage,
    setError,
    busy,
    loaded,
    loadFailed,
    retryLoad,
    setBusy,
    confirmTimes,
    setConfirmTimes,
    streamUrls,
    setStreamUrls,
    scheduled,
    generationMode,
    setGenerationMode,
    manualRounds,
    setManualRounds,
    generationPreview,
    setGenerationPreview,
    swiss,
    setSwiss,
    swissPreview,
    setSwissPreview,
    bracket,
    setBracket,
    checkIn,
    checkInPending,
    openCheckIn,
    markCheckedIn,
    seedOrder,
    setSeedOrder,
    thirdPlace,
    setThirdPlace,
    bracketPreview,
    setBracketPreview,
    cutPreview,
    setCutPreview,
    inviteEmail,
    setInviteEmail,
    inviteName,
    setInviteName,
    lastInvitation,
    setLastInvitation,
    invitationEmails,
    setInvitationEmails,
    rosterPlayers,
    setRosterPlayers,
    cantComeBack,
    rosterName,
    setRosterName,
    candidates,
    setCandidates,
    schedule,
    setSchedule,
    scheduleDraft,
    setScheduleDraft,
    candidateQuery,
    setCandidateQuery,
    editing,
    setEditing,
    rosterUsername,
    setRosterUsername,
    rosterMasterDuelId,
    setRosterMasterDuelId,
    linking,
    setLinking,
    merging,
    setMerging,
    isMasterDuel,
    onlineNameLabel,
    router,
    searchParams,
    groups,
    groupId,
    group,
    isMain,
    seasonIdParam,
    approvals,
    queueAddress,
    answers,
    currentSeason,
    ended,
    refresh,
    session,
    authLoading,
    access,
    accessLoading,
    select,
    runStep,
    previewGeneration,
    commitGeneration,
    previewSwissRound,
    commitSwissRound,
    swissFormat,
    saveSwissFormat,
    moveSeed,
    shuffleSeeds,
    previewBracket,
    makeBracket,
    previewTopCut,
    makeTopCut,
    addByEmail,
    confirmRoundTimes,
    saveSchedule,
    moveRound,
    saveRename,
    requestLink,
    mergePlayer,
    cancelLinkRequest,
    unlinkPlayer,
    removePlayer,
    setDropped,
    isLeague,
    playerLeft,
    playerBack,
    giveMoreTime,
    setNotPlayed,
    confirmFixture,
    keepTime,
    finalizeFixture,
    enterResult,
    extraGames,
    enterExtraGame,
    undoExtraGame,
    completeEvent,
    changeWinner,
    winner,
    reopenEvent,
    addOrganiser,
    removeOrganiser,
    addStream,
    rebuildStandings,
    postponeFixture,
    cancelFixture,
    correctFixture,
    addRosterPlayer,
    addGroupPlayer,
    sendInvitation,
    tab,
    toast,
    confirm,
  };
}

export type Board = ReturnType<typeof useOrganizerBoard>;
