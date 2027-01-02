import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  formatDateTime,
  formatDay,
  formatResultTime,
  formatStartTime,
} from "./bff-client.ts";

const before = process.env.TZ;
after(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

/** Node reads TZ again each time it changes: the server's own zone. */
function onServer<T>(zone: string, read: () => T): T {
  process.env.TZ = zone;
  return read();
}

const text = (value: string) => value.replace(/\s/g, " ");
const SERVERS = ["Pacific/Kiritimati", "UTC", "Pacific/Pago_Pago"];

// 23:30 in New York, the evening before and the evening of the spring change.
const NIGHTS = [
  ["2027-03-14T04:30:00.000Z", /\b13\b.*(11:30.PM|23:30)/],
  ["2027-03-15T03:30:00.000Z", /\b14\b.*(11:30.PM|23:30)/],
] as const;

test("a late match keeps the event's day, whatever zone the server is in", () => {
  for (const [at, shown] of NIGHTS) {
    const seen = SERVERS.map((server) =>
      onServer(server, () => [
        text(formatDateTime(at, "America/New_York")),
        text(formatResultTime({ confirmedStartAt: at, timezone: "America/New_York" })),
      ]),
    ).flat();
    assert.equal(new Set(seen).size, 1, seen.join(" | "));
    assert.match(seen[0]!, shown);
  }
});

test("without a zone a played match shows the server's own date, as before", () => {
  const at = NIGHTS[0][0];
  for (const server of SERVERS) {
    onServer(server, () =>
      assert.equal(
        formatResultTime({ confirmedStartAt: at }),
        new Date(at).toLocaleDateString(),
      ),
    );
  }
});

test("a zone that doesn't exist shows what a missing one does", () => {
  const match = { confirmedStartAt: NIGHTS[0][0], timezone: "America/Los_Angles" };
  assert.equal(formatStartTime(match), formatDateTime(match.confirmedStartAt));
  assert.equal(
    formatDateTime(match.confirmedStartAt, match.timezone),
    formatStartTime(match),
  );
  assert.equal(
    formatResultTime(match),
    formatResultTime({ confirmedStartAt: match.confirmedStartAt }),
  );
});

test("a day without a time is that day, wherever the server is", () => {
  const match = { confirmedStartAt: "2026-11-03T00:00:00.000Z", day: "2026-11-03" };
  for (const server of SERVERS) {
    onServer(server, () => {
      for (const shown of [formatStartTime(match), formatResultTime(match)]) {
        assert.equal(shown, formatDay("2026-11-03"));
        assert.doesNotMatch(shown, /\d:\d\d/);
      }
    });
  }
});
