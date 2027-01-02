"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

type Values = Record<string, unknown>;

/**
 * State that belongs to one event, or one group, as the address names it. It is
 * held in one place and replaced as a whole when the address names another. A
 * setter belongs to what was shown when it was made: after a switch it does
 * nothing, so a late answer or save can't land on the other one.
 */
export function useScope(scope: string) {
  const [held, setHeld] = useState<{ scope: string; values: Values }>({
    scope,
    values: {},
  });
  // Before anything is drawn: the page never shows the last one's values.
  if (held.scope !== scope) setHeld({ scope, values: {} });
  const shown = useRef(scope);
  useLayoutEffect(() => {
    shown.current = scope;
  }, [scope]);
  /** First values and setters, so both stay the same from one render to the next. */
  const [kept] = useState(() => new Map<string, unknown>());

  return function field<T>(name: string, first: T): [T, Dispatch<SetStateAction<T>>] {
    if (!kept.has(name)) kept.set(name, first);
    const empty = kept.get(name) as T;
    const key = `${scope} ${name}`;
    if (!kept.has(key)) {
      const set: Dispatch<SetStateAction<T>> = (next) => {
        if (shown.current !== scope) return;
        setHeld((now) => {
          if (now.scope !== scope) return now;
          const from = name in now.values ? (now.values[name] as T) : empty;
          const to = typeof next === "function" ? (next as (v: T) => T)(from) : next;
          return Object.is(from, to)
            ? now
            : { scope, values: { ...now.values, [name]: to } };
        });
      };
      kept.set(key, set);
    }
    const value =
      held.scope === scope && name in held.values ? (held.values[name] as T) : empty;
    return [value, kept.get(key) as Dispatch<SetStateAction<T>>];
  };
}
