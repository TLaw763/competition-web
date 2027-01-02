/**
 * The organiser board's match filters: what they mean, and how they are kept in
 * the address, so a list can be reloaded, bookmarked or sent to a co-organiser.
 */
export const MATCH_VIEWS = ["upcoming", "needs", "overdue", "past"] as const;
export type MatchView = (typeof MATCH_VIEWS)[number];

export type MatchFilter = {
  /** Null: the event's own default (Upcoming, or Past once it has ended). */
  view: MatchView | null;
  /** What was typed: part of one player's name, or of both. */
  player: string;
  /** Empty: every round. */
  roundId: string;
};

export function readMatchFilter(params: {
  get(name: string): string | null;
}): MatchFilter {
  const view = params.get("show");
  return {
    view: MATCH_VIEWS.find((v) => v === view) ?? null,
    player: params.get("player") ?? "",
    roundId: params.get("round") ?? "",
  };
}

/** The address's query with these filters in it; everything else stays. */
export function withMatchFilter(search: string, filter: MatchFilter): string {
  const params = new URLSearchParams(search);
  const set = (name: string, value: string | null) =>
    value ? params.set(name, value) : params.delete(name);
  set("show", filter.view);
  set("player", filter.player.trim());
  set("round", filter.roundId);
  return params.toString();
}

/** Without capitals and accents: "Zoë" is found by "zoe". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Every typed word is part of a player's name, so "ali bob" finds Alice against
 * Bob, whoever is named first. Nothing typed finds every match.
 */
export function hasPlayer(
  match: { participantADisplayName?: string; participantBDisplayName?: string },
  typed: string,
): boolean {
  const names = [match.participantADisplayName, match.participantBDisplayName].map(
    (name) => plain(name ?? ""),
  );
  return plain(typed)
    .split(/\s+/)
    .filter((word) => word && word !== "vs")
    .every((word) => names.some((name) => name.includes(word)));
}
