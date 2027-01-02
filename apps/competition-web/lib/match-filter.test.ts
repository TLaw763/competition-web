import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasPlayer, readMatchFilter, withMatchFilter } from "./match-filter.ts";

describe("finding a match by its players", () => {
  const match = {
    participantADisplayName: "Zoë van Dyk",
    participantBDisplayName: "Bob",
  };

  it("takes part of one name or of both, in any order", () => {
    for (const typed of ["", "  ", "zoe", "ZOË", "van d", "bob zo", "Zoe vs Bob"]) {
      assert.equal(hasPlayer(match, typed), true, typed);
    }
  });

  it("needs every word", () => {
    for (const typed of ["alice", "bob alice", "zoe b0b"]) {
      assert.equal(hasPlayer(match, typed), false, typed);
    }
  });

  it("copes with a match without names", () => {
    assert.equal(hasPlayer({}, ""), true);
    assert.equal(hasPlayer({}, "bob"), false);
  });
});

describe("filters in the address", () => {
  it("come back as they were, next to what was there", () => {
    const filter = { view: "needs", player: "zoë & bob", roundId: "round_1" } as const;
    const search = withMatchFilter("?groupId=g&tab=rounds", filter);
    const params = new URLSearchParams(search);
    assert.equal(params.get("groupId"), "g");
    assert.equal(params.get("tab"), "rounds");
    assert.deepEqual(readMatchFilter(params), filter);
  });

  it("leave nothing behind when cleared, and ignore a view that doesn't exist", () => {
    const none = { view: null, player: " ", roundId: "" };
    assert.equal(
      withMatchFilter("tab=rounds&show=past&player=x&round=r", none),
      "tab=rounds",
    );
    assert.equal(readMatchFilter(new URLSearchParams("show=everything")).view, null);
  });
});
