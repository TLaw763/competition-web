import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { v1Panel } from "@enigmic-co/ui/v1";
import {
  formatDateTime,
  formatDay,
  formatDateRange,
  formatResultTime,
  formatStartTime,
} from "./bff-client.ts";
import { dateOf, dayText, momentText, rangeText } from "./dates.ts";
import { BUILD_THEME, restyled, themeFor } from "./restyle.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** As a page of a restyled build: <html data-enigmic-theme="v1">. */
function onRestyledPage() {
  Object.assign(globalThis, {
    document: { documentElement: { dataset: { enigmicTheme: "v1" } } },
  });
}
afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

test("the switch is off unless it says exactly v1", () => {
  assert.equal(themeFor("v1"), "v1");
  for (const value of [undefined, "", "V1", "v1 ", "1", "true", "on", "classic"]) {
    assert.equal(themeFor(value), undefined, String(value));
  }
  // No variable in this run, and no page: off.
  assert.equal(BUILD_THEME, undefined);
  assert.equal(restyled(), false);
});

test("in the browser the page itself says whether it is restyled", () => {
  onRestyledPage();
  assert.equal(restyled(), true);
});

test("nothing that builds or runs production turns it on", () => {
  for (const file of [
    "../../../Dockerfile.competition-web",
    "../../../infra/imac/competition-web/compose.yml",
    "../../../infra/imac/competition-web/deploy.sh",
    "../vercel.json",
    "../next.config.mjs",
    "../package.json",
  ]) {
    assert.doesNotMatch(read(file), /ENIGMIC_UI_THEME/, file);
  }
});

test("every style of the restyle is behind the switch", () => {
  const css = read("../app/restyle.css").replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  let prelude = "";
  const outer: string[] = [];
  for (const char of css) {
    if (char === "{" && depth++ === 0) outer.push(prelude.trim());
    if (char === "}") depth--;
    if (depth === 0) prelude = char === "}" || char === ";" ? "" : prelude + char;
  }
  assert.ok(outer.length > 1);
  for (const selector of outer) {
    assert.match(
      selector,
      /^(:root\[data-enigmic-theme="v1"\]|@keyframes restyle-)/,
      selector,
    );
  }
});

const AT = "2031-03-08T16:00:00.000Z";
const ZONE = "Africa/Johannesburg";

test("one date style, whatever writes the date", () => {
  onRestyledPage();
  const moment = "Sat 8 Mar 2031, 18:00 SAST";
  assert.equal(formatDateTime(AT, ZONE), moment);
  assert.equal(formatStartTime({ confirmedStartAt: AT, timezone: ZONE }), moment);
  assert.equal(formatResultTime({ confirmedStartAt: AT, timezone: ZONE }), moment);
  assert.equal(formatDateRange(AT, null, ZONE), moment);
  // Without a zone, a played match shows its date alone.
  assert.equal(formatResultTime({ confirmedStartAt: AT }), "Sat 8 Mar 2031 UTC");
});

test("a date with no time is that date, without one", () => {
  onRestyledPage();
  assert.equal(formatDay("2027-02-28"), "Sun 28 Feb 2027");
  assert.equal(
    formatStartTime({ confirmedStartAt: AT, day: "2031-09-01" }),
    "Mon 1 Sep 2031",
  );
});

test("a range names its date once within a day, and both dates otherwise", () => {
  onRestyledPage();
  assert.equal(
    formatDateRange(AT, "2031-03-08T20:30:00.000Z", ZONE),
    "Sat 8 Mar 2031, 18:00 – 22:30 SAST",
  );
  assert.equal(
    formatDateRange(AT, "2031-03-09T08:00:00.000Z", ZONE),
    "Sat 8 Mar 2031, 18:00 SAST – Sun 9 Mar 2031, 10:00 SAST",
  );
  // The clocks go forward between the two: each end says its zone.
  assert.match(
    rangeText("2027-03-14T06:00:00.000Z", "2027-03-14T08:00:00.000Z", "America/New_York"),
    /01:00 \S+.* – .*04:00 \S+/,
  );
});

test("midnight is 00:00", () => {
  assert.equal(
    momentText("2031-03-07T22:00:00.000Z", ZONE),
    "Sat 8 Mar 2031, 00:00 SAST",
  );
});

test("without a usable zone it is UTC, whatever zone the machine is in", (t) => {
  onRestyledPage();
  const own = process.env.TZ;
  t.after(() => {
    if (own === undefined) delete process.env.TZ;
    else process.env.TZ = own;
  });
  // As a server and a browser far apart, drawing the same page.
  for (const machine of ["Pacific/Auckland", "America/Los_Angeles"]) {
    process.env.TZ = machine;
    const moment = "Sat 8 Mar 2031, 16:00 UTC";
    assert.equal(formatDateTime(AT), moment, machine);
    assert.equal(formatDateTime(AT, "Africa/Johanesburg"), moment, machine);
    assert.equal(momentText(AT), moment, machine);
    assert.equal(
      formatDateRange(AT, "2031-03-08T23:30:00.000Z", "Nowhere/Town"),
      "Sat 8 Mar 2031, 16:00 – 23:30 UTC",
      machine,
    );
    assert.equal(
      formatResultTime({ confirmedStartAt: "2031-03-08T23:30:00.000Z" }),
      "Sat 8 Mar 2031 UTC",
      machine,
    );
    assert.equal(dateOf("2031-03-08T23:30:00.000Z"), "Sat 8 Mar 2031", machine);
  }
});

test("what isn't a real date says so: no crash, and no other day", () => {
  onRestyledPage();
  const bad = [
    "",
    "soon",
    "2031",
    "2031-13-01T10:00:00.000Z",
    "2031-02-30",
    "2031-02-30T10:00:00.000Z",
    "2031-02-29T10:00:00.000+02:00",
    "2031-03-08T25:00:00.000Z",
    "2031-03-08 and more",
  ];
  for (const value of bad) {
    assert.equal(momentText(value, ZONE), "Invalid Date", value);
    assert.equal(dateOf(value), "Invalid Date", value);
    assert.equal(dayText(value), "Invalid Date", value);
    assert.equal(formatDateTime(value, ZONE), "Invalid Date", value);
    assert.equal(
      formatResultTime({ confirmedStartAt: value, timezone: ZONE }),
      "Invalid Date",
      value,
    );
  }
  assert.equal(formatDay("2031-02-30"), "Invalid Date");
  // A range keeps the end that is a date.
  assert.equal(rangeText("soon", AT, ZONE), "Invalid Date – Sat 8 Mar 2031, 18:00 SAST");
  assert.equal(
    formatDateRange(AT, "2031-02-30T10:00:00.000Z", ZONE),
    "Sat 8 Mar 2031, 18:00 SAST – Invalid Date",
  );
  // Real ones still read, in every form the app is sent.
  assert.equal(dayText("2028-02-29"), "Tue 29 Feb 2028");
  assert.equal(
    momentText("2031-03-08T18:00:00+02:00", ZONE),
    "Sat 8 Mar 2031, 18:00 SAST",
  );
});

test("panels take exactly the shared package's panel recipe", () => {
  const css = read("../app/restyle.css");
  const applied = /\.rounded-xl\.bg-card \{\s*@apply ([^;]+);/.exec(css)?.[1];
  assert.deepEqual(applied?.split(/\s+/).sort(), v1Panel.split(" ").sort());
});

test("with the switch off, dates are written as before", () => {
  assert.equal(
    formatDateTime(AT, ZONE),
    new Date(AT).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
      timeZone: ZONE,
    }),
  );
});

test("a time with no offset isn't a moment, on any machine", (t) => {
  onRestyledPage();
  const own = process.env.TZ;
  t.after(() => {
    if (own === undefined) delete process.env.TZ;
    else process.env.TZ = own;
  });
  for (const machine of ["UTC", "America/Los_Angeles", "Pacific/Auckland"]) {
    process.env.TZ = machine;
    for (const local of ["2031-03-08T01:00:00", "2031-03-08 01:00"]) {
      assert.equal(momentText(local), "Invalid Date", machine);
      assert.equal(formatDateTime(local, "Africa/Johannesburg"), "Invalid Date", machine);
    }
    // A date with no time has no offset to give.
    assert.equal(dayText("2031-03-08"), "Sat 8 Mar 2031", machine);
  }
});
