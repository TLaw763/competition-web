/**
 * The big screen stops waiting after 10 seconds and asks again. Its reads carry
 * this header, so the proxy ends its own request first and two never run at once.
 * Every other request, writes above all, keeps the usual wait.
 */
export const SHORT_WAIT = { "x-short-wait": "1" };
export const SHORT_WAIT_MS = 8000;

/** The big screen's two reads: the event by its address, and what it shows. */
const SCREEN_READS =
  /^\/v1\/public\/(events\/by-slug\/[^/]+\/[^/]+|seasons\/[^/]+\/screen)$/;

/** For the proxy: undefined leaves a request as it was. */
export function shortWaitSignal(
  method: string,
  path: string,
  headers: Pick<Headers, "get">,
  browser: AbortSignal,
  ms = SHORT_WAIT_MS,
): AbortSignal | undefined {
  if (method !== "GET" || headers.get("x-short-wait") !== "1") return undefined;
  if (!SCREEN_READS.test(path)) return undefined;
  return AbortSignal.any([browser, AbortSignal.timeout(ms)]);
}
