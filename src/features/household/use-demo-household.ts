"use client";

import { useMemo, useSyncExternalStore } from "react";
import { changeDemo, DEMO_SESSION, readDemo, subscribeDemo } from "./demo-store";
import { localDateInputValue } from "./local-date";
import { summarizeMonth } from "./month-summary";
// Types only: the demo must not load or run the code that talks to Supabase.
import type { useHouseholdData } from "./use-household-data";

const account = { isAnonymous: false, hasGoogleIdentity: false, createdAt: null, email: null, displayName: "" };
const nothing = () => {};
const nothingAsync = async () => undefined;
const unavailable = async () => { throw new Error("Bu işlem örnek evde yok."); };

/** The same shape as `useHouseholdData`, so the real screens can show the sample household. */
export function useDemoHousehold(summaryMonth = localDateInputValue().slice(0, 7)): ReturnType<typeof useHouseholdData> {
  const demo = useSyncExternalStore(subscribeDemo, readDemo, () => null);
  const data = demo?.data;
  const loading = !data;
  const ledger = useMemo(() => data && { expenses: data.expenses, debtPayments: data.debtPayments }, [data]);
  const summary = useMemo(() => data && summarizeMonth(data.members, data.expenses, summaryMonth), [data, summaryMonth]);

  return {
    demo: true,
    remote: false,
    // Starting over opens the screens fresh, without forms or messages from the previous try.
    scope: `demo-${demo?.resets ?? 0}`,
    session: DEMO_SESSION,
    account,
    signedOut: false,
    accountLoading: false,
    accountError: undefined,
    membershipLoading: false,
    membershipError: undefined,
    members: data?.members,
    membersLoading: loading,
    membersError: undefined,
    ledger,
    ledgerLoading: loading,
    ledgerError: undefined,
    runs: data?.runs ?? [],
    runsLoading: loading,
    runsError: undefined,
    summary,
    summaryLoading: loading,
    summaryError: undefined,
    recurring: undefined,
    recurringError: undefined,
    refreshRecurring: nothingAsync,
    households: undefined,
    householdsLoading: false,
    householdsError: undefined,
    invites: undefined,
    invitesError: undefined,
    memberInvites: undefined,
    memberInvitesError: undefined,
    updateOpen: ({ expenses, debtPayments }, runs) => changeDemo({ expenses, debtPayments, ...(runs && { runs }) }),
    updateSession: nothing,
    updateMembers: nothing,
    updateInvites: nothing,
    updateMemberInvites: nothing,
    refreshAfterWrite: nothing,
    refreshRuns: nothingAsync,
    refreshMemberInvites: nothingAsync,
    retry: nothingAsync,
    loadHistory: unavailable,
  };
}
