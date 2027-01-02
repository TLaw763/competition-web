"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "../components/auth-provider";
import { bffFetch } from "./bff-client";
import type { GroupAccessRole, MyAccess } from "./types";

type AccessValue = {
  access: MyAccess | null;
  /** Signed in, and the answer isn't here yet. */
  loading: boolean;
  reload: () => Promise<void>;
};

const AccessContext = createContext<AccessValue | null>(null);

/** Asks once per sign-in; the header and the page share the answer. */
export function AccessProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  // Kept with the account it's for: another account's answer doesn't count.
  const [answer, setAnswer] = useState<{
    accountId: string;
    access: MyAccess | null;
  } | null>(null);

  const reload = useCallback(async () => {
    if (!session) return;
    const access = await bffFetch<MyAccess>("/v1/me/access").catch(() => null);
    setAnswer({ accountId: session.customerAccountId, access });
  }, [session]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const value = useMemo<AccessValue>(() => {
    const known = session !== null && answer?.accountId === session.customerAccountId;
    return {
      access: known ? answer.access : null,
      loading: session !== null && !known,
      reload,
    };
  }, [session, answer, reload]);

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

/** What the signed-in account may do (the API still checks every call). */
export function useAccess(): AccessValue {
  const value = useContext(AccessContext);
  if (!value) throw new Error("useAccess must be used within AccessProvider");
  return value;
}

/** Main organiser powers: the main organiser and the platform admin. */
export function canRunGroup(role: GroupAccessRole | null | undefined): boolean {
  return role === "main_organiser" || role === "platform_admin";
}

export const GROUP_ROLE_LABEL: Record<GroupAccessRole, string> = {
  platform_admin: "Platform admin",
  main_organiser: "Main organiser",
  organiser: "Event organiser",
};

export { openProposal, mySide } from "./fixture-states";
