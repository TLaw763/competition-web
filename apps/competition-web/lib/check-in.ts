import type { EventCheckInView } from "./types";

/** What the event's page tells one of its players. `opens`: when, in words, if it has a time. */
export function checkInLine(
  { open, mine }: Pick<EventCheckInView, "open" | "mine">,
  opens: string | null,
): string | null {
  if (!mine) return null;
  if (mine === "missed")
    return "You didn't check in, so you're not in this event's matches. Are you here? Talk to an organiser.";
  // In, and then the start moved later: there is nothing left to do.
  if (mine === "in")
    return !open && opens
      ? `You're checked in. Can't come after all? Undo it from ${opens}.`
      : "You're checked in.";
  if (open) return "Are you here? Players who don't check in aren't in the matches.";
  return opens
    ? `Opens ${opens}. Come back then to say you're here.`
    : "An organiser opens it before the event starts. Come back then to say you're here.";
}
