import assert from "node:assert/strict";
import test from "node:test";
import { checkInLine } from "./check-in.ts";

test("a player who is in is never asked to come back, also when the start moved later", () => {
  for (const open of [true, false])
    for (const opens of [null, "1 Jun 2030, 17:00"]) {
      const line = checkInLine({ open, mine: "in" }, opens)!;
      assert.match(line, /^You're checked in\./);
      assert.doesNotMatch(line, /[Cc]ome back/);
    }
  assert.match(checkInLine({ open: false, mine: "in" }, "17:00")!, /from 17:00/);
});

test("the others read what to do, and visitors nothing", () => {
  assert.match(
    checkInLine({ open: false, mine: "out" }, "17:00")!,
    /^Opens 17:00\. Come/,
  );
  assert.match(checkInLine({ open: false, mine: "out" }, null)!, /An organiser opens it/);
  assert.match(checkInLine({ open: true, mine: "out" }, null)!, /Are you here\?/);
  assert.match(
    checkInLine({ open: false, mine: "missed" }, null)!,
    /Talk to an organiser/,
  );
  assert.equal(checkInLine({ open: true, mine: null }, null), null);
});
