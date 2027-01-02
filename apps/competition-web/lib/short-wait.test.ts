import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHORT_WAIT, shortWaitSignal } from "./short-wait.ts";

describe("the proxy's wait for the big screen", () => {
  const marked = new Headers(SHORT_WAIT);
  const browser = () => new AbortController();
  const read = "/v1/public/seasons/s1/screen";

  it("leaves other requests, and every write, as they were", () => {
    const { signal } = browser();
    assert.equal(shortWaitSignal("GET", read, new Headers(), signal), undefined);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"])
      assert.equal(shortWaitSignal(method, read, marked, signal), undefined, method);
  });

  it("applies to the big screen's two reads and no other", () => {
    const { signal } = browser();
    const bySlug = "/v1/public/events/by-slug/venue/saturday-cup";
    for (const path of [read, bySlug])
      assert.ok(shortWaitSignal("GET", path, marked, signal), path);
    for (const path of [
      "/v1/public/seasons/s1/standings",
      "/v1/public/seasons/s1/screen/more",
      "/v1/seasons/s1/participants",
      "/v1/public/events/by-slug/venue",
      "/v1/me",
    ])
      assert.equal(shortWaitSignal("GET", path, marked, signal), undefined, path);
  });

  it("ends the read when the browser does, or when its time is up", async () => {
    const leaving = browser();
    const signal = shortWaitSignal("GET", read, marked, leaving.signal)!;
    assert.equal(signal.aborted, false);
    leaving.abort();
    assert.equal(signal.aborted, true);

    const slow = shortWaitSignal("GET", read, marked, browser().signal, 5)!;
    await new Promise((done) => setTimeout(done, 50));
    assert.equal(slow.aborted, true);
  });
});
