"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { isAuthApiError, isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { toAccountSnapshot } from "@/features/auth/client";
import { loadRecurringExpenses, type RecurringExpenses } from "@/features/recurring/data-service";
import { calculateBalances } from "./calculations";
import { loadConsistentLedger, loadConsistentRecurring } from "./consistent-ledger";
import {
  HouseholdMembershipNotFoundError,
  loadRemoteActivityHistory,
  loadRemoteHouseholdSession,
  loadRemoteMembers,
  loadRemoteMonthSummary,
  loadRemoteOpenLedger,
  loadRemoteSettlementRuns,
} from "./data-service";
import {
  forgetLocalSession, preferredHouseholdId, readLocalDebtPayments, readLocalExpenses, readLocalMembers, readLocalSession, readLocalSettlementRuns,
  saveLocalSession, SESSION_KEY, type LocalSession,
} from "./local-store";
import {
  getMyUsername, listHouseholdInvites, listMemberInvites, listReceivedInvites, type HouseholdInvite, type MemberInvite, type ReceivedInvite,
} from "./invite-service";
import { listRemoteHouseholds, type HouseholdSummary } from "./membership-service";
import { summarizeMonth, type MonthSummary } from "./month-summary";
import { RequestCache } from "./request-cache";
import type { SettlementRun } from "./types";

type Ledger = Awaited<ReturnType<typeof loadRemoteOpenLedger>>;
type Members = Awaited<ReturnType<typeof loadRemoteMembers>>;
type Runs = SettlementRun[];
type History = Awaited<ReturnType<typeof loadRemoteActivityHistory>>;

const FRESH_FOR = 60_000;
const RECHECK_AFTER_HIDDEN = 60_000;
const EMPTY_RUNS: Runs = [];
const LOCAL_ACCOUNT = { isAnonymous: false, hasGoogleIdentity: false, createdAt: null, email: null, displayName: "" };
const membershipCache = new RequestCache<LocalSession | null>((error) =>
  error instanceof HouseholdMembershipNotFoundError || isAuthSessionMissingError(error));
const householdListCache = new RequestCache<HouseholdSummary[]>();
const inviteCache = new RequestCache<HouseholdInvite[]>();
const memberInviteCache = new RequestCache<MemberInvite[]>();
const receivedInviteCache = new RequestCache<ReceivedInvite[]>();
const usernameCache = new RequestCache<string>();
const memberCache = new RequestCache<Members>();
const ledgerCache = new RequestCache<Ledger>();
const runCache = new RequestCache<Runs>();
const historyCache = new RequestCache<History>();
const monthSummaryCache = new RequestCache<MonthSummary>();
const recurringCache = new RequestCache<RecurringExpenses>();
const remote = isSupabaseConfigured();

type BrowserAuth = { user: User | null; scope: string | null; pending: boolean; error?: unknown };
// The server cannot see browser storage, so hydration starts as pending even with sample data.
const INITIAL_AUTH: BrowserAuth = { user: null, scope: null, pending: true };
const authListeners = new Set<() => void>();
let auth: BrowserAuth = remote ? INITIAL_AUTH : { ...INITIAL_AUTH, pending: false };
let authStarted = false;
let authEpoch = 0;
let hiddenSince: number | null = null;
let resumeCheck: Promise<void> | null = null;

function clearCaches() {
  membershipCache.clear();
  householdListCache.clear();
  inviteCache.clear();
  memberInviteCache.clear();
  receivedInviteCache.clear();
  usernameCache.clear();
  memberCache.clear();
  ledgerCache.clear();
  runCache.clear();
  historyCache.clear();
  monthSummaryCache.clear();
  recurringCache.clear();
}

function publishAuth(user: User | null, error?: unknown) {
  if (!auth.pending && auth.user === user && auth.error === error) return;
  const changed = auth.user?.id !== user?.id;
  const scope = user ? (changed ? `${++authEpoch}:${user.id}` : auth.scope) : null;

  auth = { user, scope, pending: false, error };
  if (changed) {
    if (scope === null || authEpoch > 1) {
      try { window.localStorage.removeItem(SESSION_KEY); } catch { /* Browser storage can be unavailable. */ }
    }
    clearCaches();
  }
  authListeners.forEach((listener) => listener());
}

function subscribeAuth(listener: () => void) {
  authListeners.add(listener);
  if (remote && !authStarted) {
    authStarted = true;
    const supabase = createClient();
    supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION" || session) publishAuth(session?.user ?? null);
    });
    document.addEventListener("visibilitychange", onTabVisibility);
    onTabVisibility();
    void refreshAuth();
  }
  return () => { authListeners.delete(listener); };
}

async function refreshAuth() {
  const startedAt = auth;
  try {
    const { data, error } = await createClient().auth.getSession();
    if (startedAt === auth) publishAuth(data.session?.user ?? null, error ?? undefined);
  } catch (error) {
    if (startedAt === auth) publishAuth(null, error);
  }
}

function onTabVisibility() {
  if (document.visibilityState === "hidden") {
    hiddenSince ??= Date.now();
  } else {
    void verifyResumedSession();
  }
}

function verifyResumedSession() {
  if (!remote || document.visibilityState !== "visible") return;
  if (resumeCheck) return resumeCheck;
  if (hiddenSince === null) return;
  const hiddenFor = Date.now() - hiddenSince;
  hiddenSince = null;

  const scope = auth.scope;
  if (!scope || hiddenFor < RECHECK_AFTER_HIDDEN) return;
  resumeCheck = verifyCurrentSession(scope).finally(() => { resumeCheck = null; });
  return resumeCheck;
}

async function verifyCurrentSession(scope: string) {
  const supabase = createClient();
  try {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (auth.scope !== scope) return;
    if (error && !isAuthSessionMissingError(error) && !(isAuthApiError(error)
      && (error.status === 401 || error.code === "user_not_found" || error.code === "session_expired"))) {
      return;
    }
    if (user) {
      publishAuth(user);
      return;
    }

    // Supabase already discards a missing session. Other definitive auth failures need a local sign-out.
    if (!isAuthSessionMissingError(error)) {
      try { await supabase.auth.signOut({ scope: "local" }); }
      finally { if (auth.scope === scope) publishAuth(null); }
    } else {
      publishAuth(null);
    }
  } catch {
    // A transient failure should preserve the cached data and the current session.
  }
}

function cacheKey(scope: string | null, householdId: string | null) {
  return scope === null ? null : JSON.stringify([scope, householdId]);
}

/** Call after joining or creating a household. A returning member must not see results cached before the return. */
export function invalidateLatestHousehold() {
  clearCaches();
}

/** Call after leaving a household, so no screen can reopen it from this browser. */
export function forgetHousehold(householdId: string) {
  try { forgetLocalSession(householdId); } catch { /* Browser storage can be unavailable. */ }
  clearCaches();
}

async function readMembership(userId: string | undefined, householdId: string | null) {
  if (!userId) return null;
  try {
    return await loadRemoteHouseholdSession(userId, householdId);
  } catch (error) {
    if (!householdId && error instanceof HouseholdMembershipNotFoundError) return null;
    throw error;
  }
}

function readLocalHouseholds(): HouseholdSummary[] {
  const session = readLocalSession();
  if (!session) return [];
  const { householdId, householdName, memberId, memberName, role } = session;
  const members = readLocalMembers(session);
  const balances = calculateBalances(
    members,
    readLocalExpenses(session).filter((expense) => !expense.settlementRunId),
    readLocalDebtPayments(session).filter((payment) => !payment.settlementRunId),
  );
  return [{
    householdId, householdName, memberId, memberName, role,
    memberCount: members.filter((member) => member.active).length,
    balanceCents: balances.find((balance) => balance.memberId === memberId)?.amountCents ?? 0,
  }];
}

const readHouseholds = async () => remote ? listRemoteHouseholds() : readLocalHouseholds();

const isMembershipLost = (error: unknown) => error instanceof HouseholdMembershipNotFoundError;

/** An error that `isFinal` accepts stays until the cache is cleared, instead of being checked again. */
function useResource<T>(
  cache: RequestCache<T>, key: string | null, read: () => Promise<T>, wanted: boolean, isFinal?: (error: unknown) => boolean,
) {
  const snapshot = useSyncExternalStore(cache.subscribe, () => cache.get(key), () => cache.get(null));
  const enabled = wanted && !isFinal?.(snapshot.error);
  const refresh = useCallback((force = false) => {
    if (!key || !enabled) return;
    const load = () => cache.load(key, read, FRESH_FOR, force).then(() => undefined, () => undefined);
    const scope = auth.scope;
    const verification = verifyResumedSession();
    if (!verification) return load();
    return verification.then(() => {
      if (auth.scope === scope) return load();
    });
  }, [cache, enabled, key, read]);

  useEffect(() => {
    if (!enabled || !key) return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    // Sent by public/sw.js when someone taps a notification about the page that is already open.
    const refreshChanged = ({ data }: MessageEvent) => {
      if (data === "household-changed") void refresh(true);
    };
    void refresh();
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    navigator.serviceWorker?.addEventListener("message", refreshChanged);
    return () => {
      window.removeEventListener("focus", refreshVisible);
      window.removeEventListener("online", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
      navigator.serviceWorker?.removeEventListener("message", refreshChanged);
    };
  }, [enabled, key, refresh]);

  return { ...snapshot, refresh, loading: enabled && Boolean(key) && snapshot.value === undefined && snapshot.error === undefined };
}

const useBrowserAuth = () => useSyncExternalStore(subscribeAuth, () => auth, () => INITIAL_AUTH);

/** Invites sent to this account. Stays undefined for sample data and signed-out visitors. */
export function useReceivedInvites() {
  const { scope } = useBrowserAuth();
  const key = cacheKey(scope, null);
  const query = useResource(receivedInviteCache, key, listReceivedInvites, remote);

  function removeReceivedInvite(inviteId: string) {
    if (!key || auth.scope !== scope) return;
    const current = receivedInviteCache.get(key).value;
    if (current) receivedInviteCache.set(key, current.filter((invite) => invite.id !== inviteId), FRESH_FOR);
  }

  return {
    receivedInvites: query.value,
    receivedInvitesLoading: query.loading,
    receivedInvitesError: query.error,
    refreshReceivedInvites: query.refresh,
    removeReceivedInvite,
  };
}

/** Only accounts with Google have a username. */
export function useUsername() {
  const { user, scope } = useBrowserAuth();
  const key = cacheKey(scope, null);
  const available = user ? toAccountSnapshot(user).hasGoogleIdentity : false;
  const query = useResource(usernameCache, key, getMyUsername, available);

  function updateUsername(username: string) {
    if (key && auth.scope === scope) usernameCache.set(key, username, FRESH_FOR);
  }

  return { username: query.value, usernameLoading: query.loading, usernameError: query.error, refreshUsername: query.refresh, updateUsername };
}

type Options = {
  membership?: boolean; members?: boolean; ledger?: boolean; runs?: boolean | "local"; households?: boolean; invites?: boolean;
  /** YYYY-MM */
  summaryMonth?: string;
  /** Not available for example data. */
  recurring?: boolean;
};

export function useHouseholdData(requestedId: string | null, {
  membership = true, members = false, ledger = false, runs = false, households = false, invites = false, summaryMonth, recurring = false,
}: Options = {}) {
  const browserAuth = useBrowserAuth();
  const { user, scope, pending } = browserAuth;
  const stored = useMemo(() => pending || (remote && (requestedId || !scope)) ? null : readLocalSession(), [pending, requestedId, scope]);
  const preferredId = preferredHouseholdId(requestedId, stored);
  const preferredKey = cacheKey(scope, preferredId);

  const userId = user?.id;
  const loadPreferred = useCallback(() => readMembership(userId, preferredId), [preferredId, userId]);
  // A stored selection can outlive its membership. Explicit links stay pinned to their requested household.
  // Checking a lost selection again would close the household shown instead, along with its open forms.
  const isStored = !requestedId && Boolean(preferredId);
  const preferred = useResource(membershipCache, preferredKey, loadPreferred, membership, isStored ? isMembershipLost : undefined);
  const fallBack = isStored && isMembershipLost(preferred.error);
  const defaultKey = cacheKey(scope, null);
  const loadLatest = useCallback(() => readMembership(userId, null), [userId]);
  const latest = useResource(membershipCache, defaultKey, loadLatest, membership && fallBack);
  const selected = fallBack ? latest : preferred;
  const session = remote ? selected.value ?? null : stored;
  const sessionKey = cacheKey(remote ? scope : "local", session?.householdId ?? null);

  useEffect(() => {
    if (!remote || !session || !scope || auth.scope !== scope) return;
    try { saveLocalSession(session); } catch { /* The in-memory cache still works. */ }
    const explicitKey = cacheKey(scope, session.householdId)!;
    if (explicitKey !== (fallBack ? defaultKey : preferredKey) && !membershipCache.get(explicitKey).value) {
      membershipCache.set(explicitKey, session, FRESH_FOR);
    }
  }, [defaultKey, fallBack, preferredKey, scope, session]);

  const readMembers = useCallback(async () =>
    session ? remote ? loadRemoteMembers(session) : readLocalMembers(session) : [], [session]);
  const readLedger = useCallback(async () => {
    if (!session || !sessionKey) return { expenses: [], debtPayments: [] };
    return remote
      ? loadConsistentLedger(sessionKey, memberCache, () => loadRemoteOpenLedger(session), readMembers, FRESH_FOR)
      : { expenses: readLocalExpenses(session), debtPayments: readLocalDebtPayments(session) };
  }, [readMembers, session, sessionKey]);
  const readRuns = useCallback(async () =>
    session ? remote ? loadRemoteSettlementRuns(session) : readLocalSettlementRuns(session) : [], [session]);

  const memberQuery = useResource(memberCache, sessionKey, readMembers, Boolean(session) && members);
  const ledgerQuery = useResource(ledgerCache, sessionKey, readLedger, Boolean(session) && ledger);
  const runQuery = useResource(runCache, sessionKey, readRuns, Boolean(session) && (runs === true || (runs === "local" && !remote)));
  const summaryKey = sessionKey && summaryMonth ? JSON.stringify([sessionKey, summaryMonth]) : null;
  const readSummary = useCallback(async () => {
    if (!session || !summaryMonth) throw new Error("Ev oturumu sona erdi.");
    return remote
      ? loadRemoteMonthSummary(session, summaryMonth)
      : summarizeMonth(readLocalMembers(session), readLocalExpenses(session), summaryMonth);
  }, [session, summaryMonth]);
  const summaryQuery = useResource(monthSummaryCache, summaryKey, readSummary, Boolean(summaryKey));
  const readRecurring = useCallback(async () => {
    if (!session || !sessionKey) throw new Error("Ev oturumu sona erdi.");
    return loadConsistentRecurring(sessionKey, memberCache, () => loadRecurringExpenses(session.householdId), readMembers, FRESH_FOR);
  }, [readMembers, session, sessionKey]);
  const recurringQuery = useResource(recurringCache, sessionKey, readRecurring, remote && Boolean(session) && recurring);
  const householdListKey = cacheKey(remote ? scope : "local", null);
  const householdQuery = useResource(householdListCache, householdListKey, readHouseholds, households);
  const inviteHouseholdId = remote && session?.role === "owner" ? session.householdId : null;
  const readInvites = useCallback(async () => inviteHouseholdId ? listHouseholdInvites(inviteHouseholdId) : [], [inviteHouseholdId]);
  const inviteQuery = useResource(inviteCache, sessionKey, readInvites, Boolean(inviteHouseholdId) && invites);
  const readMemberInvites = useCallback(async () => inviteHouseholdId ? listMemberInvites(inviteHouseholdId) : [], [inviteHouseholdId]);
  const memberInviteQuery = useResource(memberInviteCache, sessionKey, readMemberInvites, Boolean(inviteHouseholdId) && invites);
  const account = useMemo(() => remote ? user && toAccountSnapshot(user) : LOCAL_ACCOUNT, [user]);
  const authorized = () => !remote || (scope !== null && auth.scope === scope);

  /** The household list and monthly summaries are totals of the records changed here. A departure can pause recurring expenses. */
  function expireTotals() {
    monthSummaryCache.clear();
    if (sessionKey) recurringCache.expire(sessionKey);
    if (householdListKey) householdListCache.expire(householdListKey);
  }

  function updateOpen(value: Ledger & { members: Members }, localRuns?: Runs) {
    if (!sessionKey || !authorized()) return;
    const { members, ...ledger } = value;
    memberCache.set(sessionKey, members, FRESH_FOR);
    ledgerCache.set(sessionKey, ledger, FRESH_FOR);
    expireTotals();
    if (localRuns) runCache.set(sessionKey, localRuns, FRESH_FOR);
  }

  function updateSession(next: LocalSession) {
    if (!authorized() || !session || session.householdId !== next.householdId) return;
    const explicitKey = cacheKey(scope, next.householdId);
    if (explicitKey) membershipCache.set(explicitKey, next, FRESH_FOR);
    if (defaultKey && latest.value?.householdId === next.householdId) membershipCache.set(defaultKey, next, FRESH_FOR);
    expireTotals();
  }

  function updateMembers(update: (members: Members) => Members) {
    if (!sessionKey || !authorized()) return;
    const current = memberCache.get(sessionKey).value;
    if (current) memberCache.set(sessionKey, update(current), FRESH_FOR);
    expireTotals();
  }

  function updateInvites(update: (invites: HouseholdInvite[]) => HouseholdInvite[]) {
    if (!sessionKey || !authorized()) return;
    const current = inviteCache.get(sessionKey).value;
    if (current) inviteCache.set(sessionKey, update(current), FRESH_FOR);
  }

  function updateMemberInvites(update: (invites: MemberInvite[]) => MemberInvite[]) {
    if (!sessionKey || !authorized()) return;
    const current = memberInviteCache.get(sessionKey).value;
    if (current) memberInviteCache.set(sessionKey, update(current), FRESH_FOR);
  }

  function refreshAfterWrite(closed?: { expenseIds: string[]; paymentIds: string[] }) {
    if (!sessionKey || !authorized()) return;
    const current = ledgerCache.get(sessionKey).value;
    if (closed && current) {
      const expenseIds = new Set(closed.expenseIds);
      const paymentIds = new Set(closed.paymentIds);
      ledgerCache.set(sessionKey, {
        expenses: current.expenses.filter((expense) => !expenseIds.has(expense.id)),
        debtPayments: current.debtPayments.filter((payment) => !paymentIds.has(payment.id)),
      }, 0);
    } else {
      ledgerCache.expire(sessionKey);
    }
    expireTotals();
    void ledgerQuery.refresh(true);
    if (closed) {
      runCache.expire(sessionKey);
      historyCache.invalidate(sessionKey);
      void runQuery.refresh(true);
    }
  }

  async function refreshRecurring() {
    if (!sessionKey || !authorized()) return;
    recurringCache.expire(sessionKey);
    await recurringQuery.refresh(true);
  }

  function loadHistory() {
    if (!session || !sessionKey || !authorized()) return Promise.reject(new Error("Ev oturumu sona erdi."));
    return historyCache.load(sessionKey, () => loadRemoteActivityHistory(session), FRESH_FOR, historyCache.get(sessionKey).error !== undefined);
  }

  async function retry() {
    if (browserAuth.error) return refreshAuth();
    await Promise.all([selected.refresh(true), memberQuery.refresh(true), ledgerQuery.refresh(true), runQuery.refresh(true), householdQuery.refresh(true), inviteQuery.refresh(true), memberInviteQuery.refresh(true), summaryQuery.refresh(true), recurringQuery.refresh(true)]);
  }

  return {
    demo: false as boolean,
    remote, session, account, updateOpen, updateSession, updateMembers, updateInvites, updateMemberInvites, refreshAfterWrite, retry, loadHistory,
    scope: remote ? scope : "local",
    signedOut: remote && !browserAuth.pending && !user && !browserAuth.error,
    accountLoading: browserAuth.pending,
    accountError: browserAuth.error,
    membershipLoading: browserAuth.pending || selected.loading,
    membershipError: browserAuth.error ?? selected.error,
    members: memberQuery.value,
    membersLoading: memberQuery.loading,
    membersError: memberQuery.error,
    households: householdQuery.value,
    householdsLoading: browserAuth.pending || householdQuery.loading,
    householdsError: browserAuth.error ?? householdQuery.error,
    invites: inviteQuery.value,
    invitesError: inviteQuery.error,
    memberInvites: memberInviteQuery.value,
    memberInvitesError: memberInviteQuery.error,
    refreshMemberInvites: memberInviteQuery.refresh,
    ledger: ledgerQuery.value,
    ledgerLoading: ledgerQuery.loading,
    ledgerError: ledgerQuery.error,
    summary: summaryQuery.value,
    summaryLoading: summaryQuery.loading,
    summaryError: summaryQuery.error,
    recurring: recurringQuery.value,
    recurringError: recurringQuery.error,
    refreshRecurring,
    runs: runQuery.value ?? EMPTY_RUNS,
    runsLoading: runQuery.loading,
    runsError: runQuery.error,
    refreshRuns: runQuery.refresh,
  };
}
