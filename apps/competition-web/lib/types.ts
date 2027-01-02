import type { MatchLength } from "./match-length";
import type { MatchTurn } from "@enigmic/competition-contracts";
import type { EventGame } from "./games";

export type FixtureSide = "A" | "B" | null;

export type ScheduleProposal = {
  id: string;
  /** Sent back with an answer, so it only counts for the proposal on the page. */
  version: number;
  proposedStartAt: string;
  note: string | null;
  /**
   * pending (opponent to answer), acknowledged (it's the match's time), superseded,
   * withdrawn. accepted: both agreed, and an organiser still confirms it.
   */
  status: string;
  proposedBySide: FixtureSide;
  /** False: the opponent has no account, so an organiser sets the time. */
  opponentCanAnswer: boolean;
};

/** Who makes a logged result final: an organiser, or the opponent by confirming it. */
export type ResultRule = "organiser_confirms" | "players_agree";

/** The fixture's current result (D-058): logged, then confirmed/disputed, then finalised. */
export type ResultSubmissionView = {
  id: string;
  /** Sent back with an answer, so it only counts for the result on the page. */
  version: number;
  state: "submitted" | "confirmed" | "disputed" | "finalized" | "corrected";
  submittedBySide: FixtureSide;
  disputeNote: string | null;
  /** The event's rule when it was logged. */
  resultRule: ResultRule;
  /** False: the opponent has no account, so an organiser settles it. */
  opponentCanAnswer: boolean;
  /** False while the opponent still has time to answer it. */
  needsOrganiser?: boolean;
  /** After this it goes to an organiser. Null when the opponent isn't given 48 hours. */
  answerBy?: string | null;
};

/** How often nobody answered a logged result within 48 hours. Organisers only. */
export type AnswerCount = {
  logged: number;
  unanswered: number;
  /** Of those, matches with a set time. */
  unansweredWithTime: number;
};

export type MatchSummary = {
  id: string;
  sequence: number;
  outcome: string | null;
  pointsPlayerA: number;
  pointsPlayerB: number;
  games: Array<{ sequence: number; outcome: string }>;
  /** Null without a result. */
  score: MatchScore | null;
};

/** Games each side won, and who won the match (null: void or a double loss). */
export type MatchScore = { gamesA: number; gamesB: number; winner: "A" | "B" | null };

/** A player left the league, an organiser ruled it not played, or the event ended. */
export type ClosedBy = "player_left" | "organiser" | "event_ended";

/** A player who left the league, and whether what they played still counts. */
export type LeftLeague = { played: number; of: number; resultsCount: boolean };

export type FixtureView = {
  gamesToWinMatch?: 1 | 2;
  /** One-day events. */
  tableNumber?: number;
  tableToFollow?: boolean;
  id: string;
  roundId: string;
  seasonId: string;
  state: string;
  /** Closed without a result; `closedBy` says why. */
  notPlayed?: boolean;
  /** Null for an open match and for one with a result of its own. */
  closedBy?: ClosedBy | null;
  /** False: a player left the league early, so it isn't in the table. */
  counts?: boolean;
  /** The names of its players who left the league. */
  playersLeft?: string[];
  confirmedStartAt: string | null;
  /** Set on a knockout match: someone has to go through. */
  bracketMatch?: string;
  opponentDisplayName?: string;
  /** The opponent's Master Duel ID (9 digits), to add each other in the game. */
  opponentMasterDuelId?: string | null;
  myParticipantId?: string;
  isPlayerA?: boolean;
  participantADisplayName?: string;
  participantBDisplayName?: string;
  roundLabel?: string;
  /** The round's number in the event (1 = first). */
  roundSequence?: number;
  roundPublished?: boolean;
  /** One-day events: the round's suggested start. */
  suggestedStartAt?: string | null;
  /** Events played over weeks: the last day to play it, in the group's time zone. */
  roundLastDay?: string | null;
  /** This match got more time than its round: its own last day. */
  extendedTo?: string | null;
  /** Its last day has passed and it's still open: an organiser decides. */
  ranOut?: boolean;
  /** It ran out and no result is logged: marked as overdue. */
  overdue?: boolean;
  seasonName?: string;
  competitionId?: string;
  competitionName?: string;
  timezone?: string;
  scheduleProposals: ScheduleProposal[];
  /** The last day before an organiser decides it, a later time they set included. */
  openUntil?: string | null;
  matches: MatchSummary[];
  slots: Array<{ side: "A" | "B"; participantId: string }>;
  resultSubmission?: ResultSubmissionView | null;
  /** The event's rule now, for a result that isn't logged yet. */
  resultRule?: ResultRule;
  /** Who has to do something now, and what; null when nobody has to. */
  turn?: MatchTurn | null;
};

export type GroupAccessRole = "platform_admin" | "main_organiser" | "organiser";

export type MyAccess = {
  platformAdmin: boolean;
  groups: Array<{ competitionId: string; name: string; role: GroupAccessRole }>;
};

export type GroupStaffMember = {
  customerAccountId: string;
  displayName: string;
  email: string | null;
  role: "main_organiser" | "organiser";
  createdAt: string;
};

export type StandingRow = {
  participantId: string;
  seasonId: string;
  displayName?: string;
  onlineClientUsername?: string | null;
  rank: number;
  matchPoints: number;
  matchesPlayed: number;
  matchesWon: number;
  matchesDrawn: number;
  matchesLost: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesDrawn: number;
  gamesLost: number;
  scheduledMatches?: number;
  /** Others have the same place. */
  placeShared?: boolean;
  /** Set when an extra game this player won decides their place. */
  extraGameId?: string;
  tiebreakerValues?: Record<string, number>;
  recentForm: Array<"W" | "D" | "L">;
  /** Set once this player has left the league. */
  left?: LeftLeague | null;
};

/** GET /v1/seasons/:id/swiss (Swiss events only). */
export type SwissStatus = {
  phaseSequence: number;
  label: string;
  roundsTotal: number;
  roundsPaired: number;
  currentRound: {
    id: string;
    sequence: number;
    label: string;
    openFixtures: number;
    byeParticipantId: string | null;
  } | null;
  players: number;
  canPairNext: boolean;
  reason: string | null;
  complete: boolean;
};

export type FormatPlanPreview = {
  template: string;
  templateLabel: string;
  phases: Array<{
    sequence: number;
    label: string;
    kind: string;
    summary: string;
    automationStatus: "available" | "planned";
  }>;
  notes: string[];
};

export type SeasonFormatPlan = {
  id: string;
  seasonId: string;
  template: string;
  phases: Array<{
    sequence: number;
    kind: string;
    label: string;
    leagueMode?: "single_round_robin" | "double_round_robin" | "manual";
    swissRounds?: number;
    cutSize?: number;
    bracketSize?: number;
    bracketStyle?: string;
    status: string;
  }>;
};

export type SeasonParticipantRow = {
  id: string;
  displayName: string;
  onlineClientUsername?: string | null;
  membershipId: string;
  membershipStatus: string;
  droppedAt?: string | null;
  /** They left the league (the reason is for organisers only). */
  left?: (LeftLeague & { at: string; reason: string | null }) | null;
  platformAccess: "roster_only" | "platform";
  pendingPlatformInvite: boolean;
  /** A request to link this player to an account, waiting for its owner (organisers only). */
  linkRequest?: { id: string; email: string; createdAt: string } | null;
  /** The player's Master Duel ID (organisers only; 9 digits). */
  masterDuelId?: string | null;
  /** The player's KONAMI ID (organisers only). */
  konamiId?: string | null;
};

/** GET /v1/seasons/:id/participants/:id/left: what marking them as left would do. */
export type PlayerLeaving = LeftLeague & {
  participantId: string;
  left: SeasonParticipantRow["left"];
  /** Why they can't be marked as left now. */
  blockedBy: string | null;
};

/** The signed-in player's own details (GET/PUT /v1/me/profile). */
export type MyProfile = {
  displayName: string;
  onlineClientUsername: string | null;
  masterDuelId: string | null;
  konamiId: string | null;
  saved: boolean;
  participantIds: string[];
};

export type SeasonContext = {
  competitionId: string;
  competitionName: string;
  seasonId: string;
  seasonName: string;
  timezone: string;
};

export type PublicFixtureView = {
  /** One-day events. */
  tableNumber?: number;
  tableToFollow?: boolean;
  gamesToWinMatch?: 1 | 2;
  id: string;
  seasonId: string;
  seasonName: string;
  competitionName: string;
  roundLabel: string;
  timezone: string;
  state: string;
  /** Closed without a result; `closedBy` says why. */
  notPlayed?: boolean;
  /** Null for an open match and for one with a result of its own. */
  closedBy?: ClosedBy | null;
  /** False: a player left the league early, so it isn't in the table. */
  counts?: boolean;
  /** The names of its players who left the league. */
  playersLeft?: string[];
  /** Events over weeks: its last day has passed and no result is logged. */
  overdue?: boolean;
  /** Null for a finished match whose time was never recorded. */
  confirmedStartAt: string | null;
  participantAId: string;
  participantBId: string;
  participantADisplayName: string;
  participantBDisplayName: string;
  participantAUsername?: string | null;
  participantBUsername?: string | null;
  finalizedScore: {
    matches: Array<{
      sequence: number;
      scoreSummary: string;
      gamesA: number;
      gamesB: number;
      winner: "A" | "B" | null;
      outcome: string;
    }>;
  } | null;
  streamLinks: Array<{ url: string; label: string | null }>;
  /** Null until the match is final, and always without a Deck Builder. */
  revealedDeckRevisionIds?: {
    participantA: string | null;
    participantB: string | null;
  } | null;
};

export type PublicFixtureDecklists = {
  fixtureId: string;
  seasonId: string;
  participantA: {
    participantId: string;
    displayName: string;
    deckRevisionId: string;
    lockedAt: string;
    printings: Array<{
      printingId: string;
      cardId: string;
      name: string;
      setCode: string | null;
      rarity: string | null;
    }>;
  } | null;
  participantB: {
    participantId: string;
    displayName: string;
    deckRevisionId: string;
    lockedAt: string;
    printings: Array<{
      printingId: string;
      cardId: string;
      name: string;
      setCode: string | null;
      rarity: string | null;
    }>;
  } | null;
};

export type PublicCalendarItem = {
  fixtureId: string;
  seasonId: string;
  competitionId: string;
  confirmedStartAt: string;
  participantAId: string;
  participantBId: string;
  participantADisplayName: string;
  participantBDisplayName: string;
  state: string;
  /** Public stream links; missing from an older API. */
  streamLinks?: Array<{ url: string; label: string | null }>;
};

export type PublicPlayerFixture = {
  fixtureId: string;
  roundLabel: string;
  confirmedStartAt: string;
  /** The event's time zone; missing from an older API. */
  timezone?: string;
  /** Only the date is known (YYYY-MM-DD). */
  day?: string;
  opponent: {
    participantId: string;
    displayName: string;
    onlineClientUsername: string | null;
  };
};

export type PublicPlayerResult = Omit<PublicPlayerFixture, "confirmedStartAt"> & {
  gamesToWinMatch?: 1 | 2;
  /** Null when the result was entered without a match time (e.g. imported). */
  confirmedStartAt: string | null;
  result: "W" | "D" | "L";
  gamesWon: number;
  gamesLost: number;
  /** Won or lost by a forfeit, not by the games. */
  forfeit: boolean;
  /** False: a player left the league early, so it isn't in the table. */
  counts?: boolean;
};

export type PublicPlayerOverview = {
  participantId: string;
  seasonId: string;
  competitionName: string;
  seasonName: string;
  displayName: string;
  onlineClientUsername: string | null;
  standing: StandingRow;
  nextFixture: PublicPlayerFixture | null;
  recentResults: PublicPlayerResult[];
  /** The player and the rows just above and below them in the table. */
  tableAround?: Array<{
    participantId: string;
    displayName: string;
    rank: number;
    placeShared?: boolean;
    matchesPlayed: number;
    matchPoints: number;
  }>;
};

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** Wall-clock "HH:MM" in the owner's timezone; `end` may be "24:00". */
export type WeeklySlot = { day: Weekday; start: string; end: string };

export type MyAvailability = {
  timezone: string | null;
  slots: WeeklySlot[];
  note: string | null;
  updatedAt: string | null;
};

export type FixtureAvailability = {
  timezone: string;
  players: Array<{
    side: "A" | "B";
    displayName: string;
    availability: { timezone: string; slots: WeeklySlot[]; note: string | null } | null;
  }>;
  bothFree: Array<WeeklySlot & { startUtc: string; endUtc: string }>;
};

export type PublicPlayerRef = { participantId: string; displayName: string };

/** GET /v1/seasons/:id/winner (organisers): who won, and who it could be. */
export type EventWinnerInfo = {
  winner: PublicPlayerRef | null;
  /** Null when nobody decided: then whoever is alone in first place won. */
  decision: {
    participantId: string | null;
    reason: string | null;
    decidedAt: string;
    decidedBy: string | null;
  } | null;
  /** Several when they share first place; none before a match was played. */
  first: string[];
  matchesPlayed: number;
  /** In the table's order. */
  players: PublicPlayerRef[];
};

/** Players nothing in the table separates. */
export type SharedPlace = {
  place: number;
  /** What it decides in this event; null: nothing. */
  decides: "winner" | "cut" | null;
  players: Array<PublicPlayerRef & { canWin: boolean }>;
};

/** GET /v1/seasons/:id/extra-games (organisers) */
export type ExtraGames = {
  /** Why no extra game can be entered now; null when it can. */
  reason: string | null;
  shared: SharedPlace[];
  entered: Array<{
    id: string;
    winner: PublicPlayerRef | null;
    players: PublicPlayerRef[];
    enteredAt: string;
    enteredBy: string | null;
    counts: boolean;
  }>;
};

/** An event on public pages (R3); only an ended event has a winner. */
export type PublicEventSummary = {
  seasonId: string;
  name: string;
  status: "draft" | "active" | "completed" | "archived";
  startsAt: string | null;
  endsAt: string | null;
  playerCount: number;
  matchesPlayed: number;
  winner: PublicPlayerRef | null;
  runnerUp: PublicPlayerRef | null;
  leader: PublicPlayerRef | null;
};

export type PublicCompetitionSummary = {
  competitionId: string;
  name: string;
  description: string | null;
  timezone: string;
  currentEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
};

export type SeasonResults = {
  seasonId: string;
  rounds: Array<{
    roundLabel: string;
    fixtures: Array<{
      fixtureId: string;
      confirmedStartAt: string | null;
      playerA: PublicPlayerRef;
      playerB: PublicPlayerRef;
      gamesToWinMatch?: 1 | 2;
      gamesA: number;
      gamesB: number;
      winner: "A" | "B" | null;
      outcome: string;
      /** False: a player left the league early, so it isn't in the table. */
      counts?: boolean;
    }>;
  }>;
};

export type PlayerProfile = {
  participantId: string;
  displayName: string;
  onlineClientUsername: string | null;
  record: {
    events: number;
    matchesPlayed: number;
    won: number;
    drawn: number;
    lost: number;
    gamesWon: number;
    gamesLost: number;
    points: number;
    titles: number;
  };
  form: Array<"W" | "D" | "L">;
  upcoming: Array<{
    fixtureId: string;
    seasonId: string;
    seasonName: string;
    confirmedStartAt: string;
    timezone?: string;
    day?: string;
    opponent: PublicPlayerRef;
  }>;
  events: Array<{
    participantId: string;
    competitionId: string;
    competitionName: string;
    seasonId: string;
    seasonName: string;
    status: PublicEventSummary["status"];
    ended: boolean;
    rank: number | null;
    placeShared?: boolean;
    playerCount: number;
    points: number;
    champion: boolean;
    results: PublicPlayerResult[];
  }>;
};

export type RoundSchedule = {
  startAt: string;
  roundMinutes: number;
  breaks: Array<{ afterRound: number; minutes: number }>;
};

/** Events played over weeks. Days are "2027-02-28", in the group's time zone. */
export type RoundDates = {
  firstDay: string | null;
  daysPerRound: number;
  breaks: Array<{ afterRound: number; days: number }>;
};

export type RoundDaysRow = {
  /** Null: a round the event will likely have, not made yet. */
  roundId: string | null;
  label: string;
  firstDay: string;
  lastDay: string;
  /** Not where the round dates as filled in would put it. */
  moved: boolean;
};

/** GET /v1/seasons/:id/schedule */
export type SeasonSchedule = {
  startsAt: string | null;
  endsAt: string | null;
  roundSchedule: RoundSchedule | null;
  roundPattern?: Omit<RoundSchedule, "startAt">;
  /** After saving a start on another day: players who have to check in again. */
  checkInsCleared?: number;
  /** These two are missing from an API older than round dates. */
  roundDates?: RoundDates | null;
  roundDays?: RoundDaysRow[];
  rounds: Array<{
    roundId: string;
    label: string;
    suggestedStartAt: string | null;
    matches: number;
    withoutTime: number;
  }>;
  slots: Array<{ round: number; startAt: string; breakAfterMinutes: number | null }>;
};

/** GET /v1/seasons/:id/roster-candidates: the group's people an organiser can add. */
export type RosterCandidate = {
  email: string;
  displayName: string;
  hasAccount: boolean;
  /** `invited`: an old invitation that doesn't say which player it is for. */
  sources: Array<"allowed" | "played" | "invited">;
  inEvent: boolean;
  /** Their account is a player in the group already: they join as that player. */
  inGroup?: boolean;
};

export type GroupPlayerCandidate = {
  participantId: string;
  displayName: string;
  onlineClientUsername: string | null;
  events: string[];
};

export type RosterCandidates = {
  items: RosterCandidate[];
  players?: GroupPlayerCandidate[];
};

/** GET /v1/seasons/:id/registration: the event's registration and the viewer's place. */
export type RegistrationView = {
  matchLengthLocked?: boolean;
  open: boolean;
  closedReason:
    | "closed"
    | "not_public"
    | "no_start_date"
    | "started"
    | "finished"
    | "full"
    | "date_passed"
    | null;
  /** When it closes by itself: the closing date or the event's start. */
  closesAt: string | null;
  /** The closing date the organisers set, if any. */
  closingDate: string | null;
  /** The organisers' switch (the dates can still close registration). */
  registrationOpen: boolean;
  /** Who or what closed it last (null while open, or never opened). */
  closedBy: "organiser" | "full" | "date" | null;
  /** The event's size; null for no limit. */
  capacity: number | null;
  placesTaken: number;
  placesLeft: number | null;
  /** What a player agrees to by joining. */
  rules?: MatchLength & {
    /** A league: what happens to the matches of somebody who leaves early. */
    leaving: boolean;
    /** Rounds have a last day to play. */
    lastDays: boolean;
    /** Only a bracket: "not played" isn't possible there. */
    knockout?: boolean;
    /** Leagues: what separates players, in order. */
    tiebreakers: string[] | null;
  };
  viewer: {
    status: "signed_out" | "none" | "pending" | "reserve" | "declined" | "in_event";
    requestId?: string;
    /** Who they said they played as, until the organisers answer. */
    playedAs?: string;
  };
  /** An organiser of the group not yet playing in it: "Add myself". */
  canAddSelf: boolean;
  /** The event this one follows; organisers only. */
  previousSeasonId?: string | null;
};

/** GET /v1/seasons/:id/join-requests (organisers): who asked, by where they stand. */
export type JoinRequests = {
  notices?: {
    configured: boolean;
    held: boolean;
    paused: boolean;
    limitReached: boolean;
    items: Array<{
      id: string;
      displayName: string;
      subject: string;
      dueAt: string;
      sentAt: string | null;
      failed: boolean;
      verified: boolean;
      attempts: number;
    }>;
  };
  /** Waiting for an answer. */
  items: JoinRequestRow[];
  /** Returning players first, then in the order they became reserves. */
  reserves: JoinRequestRow[];
  declined: JoinRequestRow[];
  /** The event this one follows: its players come first in each list. */
  previousEvent: { id: string; name: string } | null;
  /** Its players who aren't on the roster and have no request here. */
  notAsked: Array<{
    participantId: string;
    displayName: string;
    hasAccount: boolean;
    email: string | null;
  }>;
  capacity: number | null;
  placesTaken: number;
  placesLeft: number | null;
};

/** A player of the group without an account, with the events they were in. */
export type PlayedAsName = {
  participantId: string;
  displayName: string;
  events: string[];
};

export type JoinRequestRow = {
  id: string;
  displayName: string;
  onlineClientUsername: string | null;
  note: string | null;
  email: string | null;
  /** Already a player in another of the group's events (joins as that player). */
  knownAs: string | null;
  /** Was in the previous event. */
  returning: boolean;
  /**
   * "I played as ...": `open` waits for the organisers' answer, `taken` has an
   * account by now. Null once they are a player in the group.
   */
  playedAs: (PlayedAsName & { state: "open" | "refused" | "taken" }) | null;
  createdAt: string;
};

/** `samePerson` of a 409 when adding people: names the group already has. */
export type SamePersonQuestion = {
  /** Their place in the request (0 = first). */
  index: number;
  displayName: string;
  email: string | null;
  players: Array<{
    participantId: string;
    displayName: string;
    events: string[];
    /** Belongs to an account with another email, so it can't be chosen. */
    otherAccount: boolean;
  }>;
};

/** POST /v1/seasons/:id/participants/by-email, one per person. */
export type AddPersonResult = {
  email: string;
  displayName: string;
  /** `link_requested`: a player without an account; asked to confirm that's them. */
  status: "added" | "invited" | "already_in" | "link_requested" | "account_deleted";
  delivery?: "emailed" | "has_account" | "failed" | "off";
};

/** GET /v1/seasons/:id/bracket (events with a bracket phase). */
export type BracketSlotView =
  | { kind: "player"; participantId: string; seed: number; displayName: string }
  | { kind: "bye" }
  | { kind: "tbd" };

export type BracketMatchView = {
  key: string;
  a: BracketSlotView;
  b: BracketSlotView;
  winnerId: string | null;
  fixtureId: string | null;
  fixtureState: string | null;
};

export type BracketView = {
  size: number;
  rounds: Array<{ round: number; label: string; matches: BracketMatchView[] }>;
  thirdPlace: BracketMatchView | null;
  championId: string | null;
  complete: boolean;
  placements: Array<{
    place: string;
    players: Array<{ participantId: string; displayName: string }>;
  }>;
};

export type BracketStatus = {
  phaseSequence: number;
  label: string;
  created: boolean;
  seededByCut: boolean;
  cutSize: number | null;
  cutReady: boolean;
  thirdPlace: boolean;
  bracket: BracketView | null;
};

/** POST /v1/seasons/:id/top-cut/preview */
/** Rounds and top cut of a one-day Swiss, as organisers see it. */
export type SwissFormat = {
  /** False once round 1 is made, and for events this doesn't apply to. */
  editable: boolean;
  players: number;
  counted: "checked_in" | "registered";
  swissRounds: number;
  cutSize: number | null;
  cutGamesToWinMatch: number | null;
  suggestion: { swissRounds: number; cutSize: number | null } | null;
};

export type TopCutRow = {
  participantId: string;
  displayName: string;
  rank: number;
  matchPoints: number;
  opponentsMatchWinPct: number;
};

export type TopCutPreview = {
  cutSize: number;
  made: TopCutRow[];
  missed: TopCutRow[];
  warnings: string[];
  bracket: BracketView;
};

export type EventPhase = "ongoing" | "upcoming" | "past";

/** An event as a card on the home page and the header of its page. */
export type EventCard = PublicEventSummary & {
  seasonSlug: string;
  groupId: string;
  groupName: string;
  groupSlug: string;
  private: boolean;
  /** Hidden by its organisers: only its players and the organisers see it. */
  hidden: boolean;
  timezone: string;
  phase: EventPhase;
  game: EventGame | null;
  /** Taking join requests now (upcoming public event, organisers opened it). */
  registrationOpen?: boolean;
  logoUrl: string | null;
  coverUrl: string | null;
};

/** Check-in on the organiser board (one-day events). */
export type CheckInBoard = {
  state: "off" | "not_open" | "open" | "closed";
  /** Why this event can't have it; null when it can. */
  unavailable: string | null;
  /** An hour before the start; null without a start time. */
  opensAt: string | null;
  openedByHand: boolean;
  checkedIn: number;
  players: Array<{
    participantId: string;
    displayName: string;
    checkedInAt: string | null;
    /** Dropped at the start for not checking in. */
    missed: boolean;
  }>;
};

/** Check-in on the event's page: `mine` only for its players. */
export type EventCheckInView = {
  open: boolean;
  checkedIn: number | null;
  opensAt: string | null;
  mine: "in" | "out" | "missed" | null;
};

/** One of the player's events with check-in open. */
export type MyCheckIn = {
  seasonId: string;
  seasonName: string;
  competitionName: string;
  timezone: string;
  startsAt: string | null;
  checkedIn: boolean;
};

export type EventPageData = {
  group: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    timezone: string;
    private: boolean;
  };
  event: EventCard &
    MatchLength & {
      template: string;
      checkIn?: EventCheckInView | null;
      /** It has a big screen page. Missing from an older API. */
      screen?: boolean;
    };
  events: Array<{ name: string; slug: string; phase: EventPhase }>;
};

/** An event's matches by round, as anyone who can see the event sees them. */
export type PublicSeasonFixtures = {
  seasonId: string;
  rounds: Array<{
    roundId: string;
    label: string;
    /** Events played over weeks: the last day to play it, in the group's time zone. */
    lastDay?: string | null;
    bye: PublicPlayerRef | null;
    fixtures: Array<{
      fixtureId: string;
      tableNumber?: number;
      tableToFollow?: boolean;
      state: string;
      /** Closed without a result; `closedBy` says why. */
      notPlayed?: boolean;
      /** Null for an open match and for one with a result of its own. */
      closedBy?: ClosedBy | null;
      /** False: a player left the league early, so it isn't in the table. */
      counts?: boolean;
      /** The names of its players who left the league. */
      playersLeft?: string[];
      /** Its own last day, when it got more time than the round. */
      extendedTo?: string | null;
      /** Its last day has passed and no result is logged. */
      overdue?: boolean;
      confirmedStartAt: string | null;
      playerA: PublicPlayerRef;
      playerB: PublicPlayerRef;
      score: {
        gamesToWinMatch?: 1 | 2;
        gamesA: number;
        gamesB: number;
        winner: "A" | "B" | null;
        outcome: string;
        doubleLoss?: boolean;
      } | null;
    }>;
  }>;
};

/** One card on an event's list: the official value and the organiser's change, if any. */
export type EventCardRow = {
  cardId: string | null;
  name: string;
  official: number;
  event: number | null;
  value: number;
  changeId: string | null;
};

/** An event's Ban List / Genesys Points List. */
export type EventCardList = {
  game: EventGame | null;
  kind: "ban_list" | "genesys" | null;
  /** The day whose official list applies (YYYY-MM-DD). */
  effectiveOn: string | null;
  basis?: "start" | "today" | "event";
  official: OfficialRelease | null;
  officialStatus: "ok" | "unavailable" | "missing" | "not_available" | "none";
  /** A newer list the organisers accepted from its effective date. */
  coming?: (OfficialRelease & { rows: ListDiffRow[] }) | null;
  cards: EventCardRow[];
};

export type OfficialRelease = {
  releaseId: string;
  effectiveFrom: string;
  sourceUrl: string;
};

/** One card a newer official list changes. */
export type ListDiffRow = {
  cardId: string;
  name: string;
  before: number;
  after: number;
  status: "added" | "removed" | "changed";
  /** The organisers' own change for this card (kept unless they drop it). */
  eventChange: { changeId: string; value: number } | null;
};

export type ListDiffSummary = {
  added: number;
  changed: number;
  removed: number;
  conflicts: number;
};

/** A newer official list for an event (organisers). */
export type CardListOffer = OfficialRelease & {
  status: "pending" | "rejected";
  decidedAt: string | null;
  summary: ListDiffSummary;
  rows: ListDiffRow[];
};

export type CardListUpdates = {
  kind: "ban_list" | "genesys";
  current: OfficialRelease | null;
  /** Accepted from its effective date, not in effect yet. */
  next:
    | (OfficialRelease & {
        acceptedBy: string;
        acceptedAt: string;
        summary: ListDiffSummary;
        rows: ListDiffRow[];
      })
    | null;
  releases: CardListOffer[];
  pendingCount: number;
};

/** Events the signed-in organiser runs with a newer list to look at. */
export type MyCardListUpdates = {
  items: Array<{
    seasonId: string;
    seasonName: string;
    competitionId: string;
    competitionName: string | null;
    game: EventGame;
    pending: Array<Omit<CardListOffer, "rows">>;
    next: (OfficialRelease & { summary: ListDiffSummary }) | null;
  }>;
  unavailable: boolean;
};
