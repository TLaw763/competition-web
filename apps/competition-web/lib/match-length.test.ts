import assert from "node:assert/strict";
import { it } from "node:test";
import { lengthLabel, resultPresets } from "./match-length.ts";
import { buildResultGames, resultLabel } from "./bff-client.ts";

it("defaults to the four best-of-three scores", () => {
  assert.equal(lengthLabel({}), "Best of 3");
  assert.deepEqual(
    resultPresets().map((p) => p.label),
    ["Win 2-0", "Win 2-1", "Lose 1-2", "Lose 0-2"],
  );
  assert.deepEqual(
    resultPresets(2, { a: "A", b: "B" }).map((p) => p.label),
    ["A 2-0", "A 2-1", "B 2-1", "B 2-0"],
  );
});
it("a single game from either seat or the organiser's view", () => {
  const picks = resultPresets(1);
  assert.deepEqual(
    picks.map((p) => p.label),
    ["Win", "Loss"],
  );
  assert.deepEqual(
    resultPresets(1, { a: "Cat", b: "Dan" }).map((p) => p.label),
    ["Cat wins", "Dan wins"],
  );
  for (const isA of [true, false]) {
    assert.deepEqual(
      picks.map((p) => buildResultGames(p.myWins, p.opponentWins, isA)),
      [
        [{ sequence: 1, outcome: isA ? "playerAWin" : "playerBWin" }],
        [{ sequence: 1, outcome: isA ? "playerBWin" : "playerAWin" }],
      ],
    );
  }
});
it("shows both lengths when they differ and uses the match's own length", () => {
  assert.equal(
    lengthLabel({ gamesToWinMatch: 1, cutGamesToWinMatch: 2 }),
    "Swiss · Best of 1 / Top cut · Best of 3",
  );
  assert.equal(lengthLabel({ gamesToWinMatch: 1, cutGamesToWinMatch: 1 }), "Best of 1");
  assert.equal(
    resultLabel({ outcome: "playerBWin", gamesA: 0, gamesB: 1, gamesToWinMatch: 1 }),
    "Loss – Win",
  );
  assert.equal(resultLabel({ outcome: "playerBWin", gamesA: 1, gamesB: 2 }), "1–2");
});
