import { dateOf, dayText, momentText, rangeText } from "./dates.ts";
import { restyled } from "./restyle.ts";
import type { MatchSummary, SeasonContext } from "./types";

export class BffError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "BffError";
  }
}

/** A readable message from a failed call: the API's problem detail when there is one. */
export function errorMessage(e: unknown, fallback = "Something went wrong"): string {
  if (e instanceof BffError) {
    try {
      const body = JSON.parse(e.message) as {
        detail?: string;
        title?: string;
        message?: string;
      };
      return body.detail ?? body.message ?? body.title ?? fallback;
    } catch {
      return e.message || fallback;
    }
  }
  return e instanceof Error && e.message ? e.message : fallback;
}

export async function bffFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("content-type", "application/json");
  const res = await fetch(`/api/bff${path}`, { ...init, headers, cache: "no-store" });
  if (!res.ok) {
    throw new BffError(await res.text(), res.status);
  }
  // No Content (e.g. Remove from roster): nothing to parse.
  if (res.status === 204 || res.status === 205) return undefined as T;
  return res.json() as Promise<T>;
}

export async function loadSeasonContext(
  seasonId?: string,
): Promise<SeasonContext | null> {
  const competitions = await bffFetch<{
    items: Array<{ id: string; name: string; timezone: string }>;
  }>("/v1/competitions");

  for (const competition of competitions.items) {
    const seasons = await bffFetch<{ items: Array<{ id: string; name: string }> }>(
      `/v1/competitions/${competition.id}/seasons`,
    );
    const season = seasonId
      ? seasons.items.find((s) => s.id === seasonId)
      : seasons.items[0];
    if (season) {
      return {
        competitionId: competition.id,
        competitionName: competition.name,
        seasonId: season.id,
        seasonName: season.name,
        timezone: competition.timezone,
      };
    }
  }

  return null;
}

/** The zone, or nothing when it isn't one: a misspelled zone is stored as typed. */
function knownZone(timezone?: string): string | undefined {
  if (!timezone) return undefined;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return timezone;
  } catch {
    return undefined;
  }
}

export function formatDateTime(iso: string, timezone?: string): string {
  const zone = knownZone(timezone);
  if (restyled()) return momentText(iso, zone);
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    ...(zone ? { timeZone: zone } : {}),
  });
}

/** A calendar day ("2027-02-28") as "Sun, 28 Feb 2027": the same day for every viewer. */
export function formatDay(day: string): string {
  if (restyled()) return dayText(day);
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

type PlayerTime = { timezone?: string; day?: string };

/** A match to come on a player's page: its day alone when no time is known. */
export function formatStartTime(m: PlayerTime & { confirmedStartAt: string }): string {
  return m.day ? formatDay(m.day) : formatDateTime(m.confirmedStartAt, m.timezone);
}

/**
 * A played match on a player's page, as the event's own results show it.
 * Without a usable zone (an older API, an import without a known time), the
 * date alone, in the server's zone.
 */
export function formatResultTime(m: PlayerTime & { confirmedStartAt: string }): string {
  if (m.day) return formatDay(m.day);
  return knownZone(m.timezone)
    ? formatDateTime(m.confirmedStartAt, m.timezone)
    : dateAlone(m.confirmedStartAt);
}

/** Restyled, a date without a zone is the UTC one, and says so. */
function dateAlone(iso: string): string {
  return restyled() ? `${dateOf(iso)} UTC` : new Date(iso).toLocaleDateString();
}

/** "7 Nov 2026, 09:00 – 15:00" on one day, both dates otherwise. */
export function formatDateRange(
  startIso: string,
  endIso: string | null,
  timezone?: string,
): string {
  const start = formatDateTime(startIso, timezone);
  if (!endIso) return start;
  if (restyled()) return rangeText(startIso, endIso, knownZone(timezone));
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, timezone ? { timeZone: timezone } : {});
  const end =
    day(startIso) === day(endIso)
      ? new Date(endIso).toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
          ...(timezone ? { timeZone: timezone } : {}),
        })
      : formatDateTime(endIso, timezone);
  return `${start} – ${end}`;
}

export function buildResultGames(
  myWins: number,
  opponentWins: number,
  isPlayerA: boolean,
): ResultGame[] {
  const mine = isPlayerA ? "playerAWin" : "playerBWin";
  const theirs = isPlayerA ? "playerBWin" : "playerAWin";
  // The loser's games first, so the winner's last game is the one that decides
  // the match (games after that don't count).
  const winnerIsMe = myWins > opponentWins;
  const loserGames = Array<ResultGame["outcome"]>(
    winnerIsMe ? opponentWins : myWins,
  ).fill(winnerIsMe ? theirs : mine);
  const winnerGames = Array<ResultGame["outcome"]>(
    winnerIsMe ? myWins : opponentWins,
  ).fill(winnerIsMe ? mine : theirs);
  return [...loserGames, ...winnerGames].map((outcome, i) => ({
    sequence: i + 1,
    outcome,
  }));
}

export type ResultGame = {
  sequence: number;
  outcome:
    "playerAWin" | "playerBWin" | "draw" | "forfeit" | "void" | "unplayed" | "doubleLoss";
  forfeitedSide?: "A" | "B";
};

export function buildVoidGames(gamesToWinMatch = 2): ResultGame[] {
  if (gamesToWinMatch === 1) return [{ sequence: 1, outcome: "void" }];
  return [
    { sequence: 1, outcome: "void" },
    { sequence: 2, outcome: "void" },
  ];
}

/** Both players lose: 0-0, no points (organisers only). */
export function buildDoubleLossGames(): ResultGame[] {
  return [{ sequence: 1, outcome: "doubleLoss" }];
}

export function buildForfeitGames(isPlayerA: boolean, iForfeit: boolean): ResultGame[] {
  const forfeitedSide: "A" | "B" = iForfeit === isPlayerA ? "A" : "B";
  return [{ sequence: 1, outcome: "forfeit", forfeitedSide }];
}

/** The calendar day (YYYY-MM-DD) a moment falls on in a time zone. */
export function dayKey(date: Date, timezone?: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** A finished match in lists: the games won, or what decided it instead. */
export function resultLabel(match: {
  outcome: string;
  gamesToWinMatch?: number;
  gamesA: number;
  gamesB: number;
}): string {
  if (match.outcome === "void") return "void";
  if (match.outcome === "doubleLoss") return "0–0 double loss";
  if (match.outcome === "forfeitA" || match.outcome === "forfeitB") return "forfeit";
  if (match.gamesToWinMatch === 1)
    return match.gamesA > match.gamesB ? "Win – Loss" : "Loss – Win";
  return `${match.gamesA}–${match.gamesB}`;
}

export function scoreLabel(
  match: MatchSummary,
  names: { a: string; b: string },
  gamesToWinMatch = 2,
): string {
  if (!match.outcome || !match.score) return "No result";
  switch (match.outcome) {
    case "forfeitA":
      return `${names.a} forfeited, ${names.b} won`;
    case "forfeitB":
      return `${names.b} forfeited, ${names.a} won`;
    case "void":
      return "Void (0-0 pts)";
    case "doubleLoss":
      return "Double loss 0-0 (both lose)";
    case "draw":
      return `Draw (${match.pointsPlayerA}-${match.pointsPlayerB} pts)`;
    default:
      if (gamesToWinMatch === 1)
        return `${match.score.winner === "A" ? names.a : names.b} won`;
      return `${match.score.gamesA}-${match.score.gamesB} (${match.pointsPlayerA}-${match.pointsPlayerB} pts)`;
  }
}
