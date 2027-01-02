/**
 * A place in a table: "3", or "=3" when others have it too. Players who are all
 * level because nothing has been played have no place yet.
 */
export function placeText(row: {
  rank: number;
  placeShared?: boolean;
  matchesPlayed: number;
}): string {
  if (!row.placeShared) return String(row.rank);
  return row.matchesPlayed === 0 ? "–" : `=${row.rank}`;
}
