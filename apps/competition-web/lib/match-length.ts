export type MatchLength = {
  gamesToWinMatch?: 1 | 2;
  cutGamesToWinMatch?: 1 | 2 | null;
};

export function lengthLabel({ gamesToWinMatch = 2, cutGamesToWinMatch }: MatchLength) {
  const label = (wins: number) => (wins === 1 ? "Best of 1" : "Best of 3");
  return cutGamesToWinMatch && cutGamesToWinMatch !== gamesToWinMatch
    ? `Swiss · ${label(gamesToWinMatch)} / Top cut · ${label(cutGamesToWinMatch)}`
    : label(gamesToWinMatch);
}

export function resultPresets(gamesToWinMatch = 2, names?: { a: string; b: string }) {
  if (gamesToWinMatch === 1)
    return [
      { label: names ? `${names.a} wins` : "Win", myWins: 1, opponentWins: 0 },
      { label: names ? `${names.b} wins` : "Loss", myWins: 0, opponentWins: 1 },
    ];
  return [
    { label: `${names?.a ?? "Win"} 2-0`, myWins: 2, opponentWins: 0 },
    { label: `${names?.a ?? "Win"} 2-1`, myWins: 2, opponentWins: 1 },
    { label: names ? `${names.b} 2-1` : "Lose 1-2", myWins: 1, opponentWins: 2 },
    { label: names ? `${names.b} 2-0` : "Lose 0-2", myWins: 0, opponentWins: 2 },
  ];
}
