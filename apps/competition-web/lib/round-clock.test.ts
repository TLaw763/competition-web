import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  betterReading,
  clockText,
  extraMinutes,
  readingOf,
  remaining,
  serverTime,
  tableText,
} from "./round-clock.ts";

const clock = {
  startedAt: "2027-03-06T08:00:00.000Z",
  minutes: 50,
  startMinutes: 50,
  afterZeroMs: 0,
  revision: 1,
  defaultMinutes: 50,
};
const start = Date.parse(clock.startedAt);

describe("the round clock", () => {
  it("works out the time left from the server's time", () => {
    // Asked at 1000 ms of the page's life, answered at 1200.
    const reading = readingOf(start + 60_000, 1000, 1200);
    assert.equal(remaining(clock, serverTime(reading, 1100)), 49 * 60_000);
    assert.equal(remaining(clock, serverTime(reading, 31_100)), 49 * 60_000 - 30_000);
    assert.equal(remaining(clock, start + 51 * 60_000), 0);
    assert.equal(remaining({ ...clock, startedAt: null }, start), null);
    assert.equal(remaining({ ...clock, startedAt: "soon" }, start), null);
  });

  it("leaves out the time that passed at zero before more was added", () => {
    const more = { ...clock, minutes: 55, afterZeroMs: 90_000 };
    assert.equal(remaining(more, start + 51.5 * 60_000), 5 * 60_000);
  });

  it("keeps a quick reading over a slow one, for a minute", () => {
    const quick = readingOf(start, 0, 100);
    const slow = readingOf(start + 5000, 5000, 9000);
    assert.equal(betterReading(quick, slow), quick);
    const late = readingOf(start + 70_000, 68_000, 72_000);
    assert.equal(betterReading(quick, late), late);
    assert.equal(betterReading(null, slow), slow);
  });

  it("writes the time, the extra time and the table", () => {
    assert.equal(clockText(50 * 60_000), "50:00");
    assert.equal(clockText(61_001), "1:02");
    assert.equal(clockText(0), "0:00");
    assert.equal(extraMinutes({ ...clock, minutes: 55 }), 5);
    assert.equal(extraMinutes({ ...clock, minutes: 40 }), 0);
    assert.equal(tableText(3), "Table 3");
    assert.equal(tableText(0), null);
    assert.equal(tableText(undefined), null);
    assert.equal(tableText(undefined, true), "Table to follow");
  });
});
