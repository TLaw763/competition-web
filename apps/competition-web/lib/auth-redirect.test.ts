import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeRedirectPath } from "./auth-redirect.ts";

describe("where a sign-in may return to", () => {
  it("keeps pages of this site, with their query", () => {
    for (const path of [
      "/",
      "/invite?token=abc",
      "/players/1?tab=account#top",
      "/a%2Fb",
      "/apiary",
      "/login-league/season-1",
      "/signup-cup",
    ]) {
      assert.equal(safeRedirectPath(path), path);
    }
  });

  it("refuses everything that could lead to another site", () => {
    for (const value of [
      null,
      undefined,
      "",
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      "//evil.example",
      "/\\evil.example",
      // Browsers drop tabs and line breaks, and resolve the dots.
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r\\evil.example",
      "\t//evil.example",
      "/..//evil.example",
      "/./\\evil.example",
      "/x/..//evil.example",
      "/%2e%2e//evil.example",
    ]) {
      assert.equal(safeRedirectPath(value), "/my-fixtures", JSON.stringify(value));
    }
  });

  it("refuses pages that would start over or aren't pages", () => {
    for (const value of [
      "/login?next=/",
      "/login/",
      "/login-failed?error=x",
      "/signup",
      "/x/../login",
      "/api/auth/login",
      "/x/../api/auth/logout",
    ]) {
      assert.equal(safeRedirectPath(value), "/my-fixtures", value);
    }
  });
});
