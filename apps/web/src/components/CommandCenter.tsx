'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, CircleAlert, Eye, EyeOff, KeyRound, Mail, LoaderCircle,
  Bell, BriefcaseBusiness, Inbox, Star, Layers, ChevronDown,
  Check,
  Circle,
  Lock,
  Menu,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  applicationCandidate,
  replyRecipient,
  ComposePayload,
  DashboardStats,
  DEFAULT_PRIORITY_RULES,
  EmailAccount,
  EmailThread,
  ExtractedEvent,
  MailboxView,
  PriorityRule,
  ReminderItem,
  scoreEmail,
  ThreadActionPayload,
} from '@mailpulse/shared';
import { ApplicationTracker } from './ApplicationTracker';
import { AccountsModal, SetupStatus } from './AccountsModal';
import { CommandPalette } from './CommandPalette';
import { ComposeModal } from './ComposeModal';
import { ReadingPane } from './ReadingPane';
import { RemindersPanel } from './RemindersPanel';
import { RulesDrawer } from './RulesDrawer';
import { Sidebar } from './Sidebar';
import { ThreadList } from './ThreadList';
import { WorkspaceHeader } from './WorkspaceHeader';
import { useWorkspaceTheme } from './WorkspaceTheme';

const VIEW_TITLES: Record<MailboxView | 'reminders' | 'applications', string> = {
  priority: 'Important',
  unified: 'Inbox',
  jobs: 'Jobs & Interviews',
  work: 'Work & Clients',
  starred: 'Starred',
  snoozed: 'Snoozed',
  archived: 'Archived',
  reminders: 'Reminders',
  applications: 'Applications',
};

export function CommandCenter() {
  const { toggle: toggleTheme } = useWorkspaceTheme();
  const [mode, setMode] = useState<'setup' | 'live'>('setup');
  const [setupStatus, setSetupStatus] = useState<SetupStatus>({
    supabaseConfigured: false,
    googleOAuthConfigured: false,
    encryptionKeyConfigured: false,
  });
  const [loaded, setLoaded] = useState(false);

  const [locked, setLocked] = useState(false);
  const [accessRequired, setAccessRequired] = useState(false);
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [checkingKey, setCheckingKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [authError, setAuthError] = useState('');

  // Zero hardcoded fake data — populated exclusively from real backend
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [rules, setRules] = useState<PriorityRule[]>(DEFAULT_PRIORITY_RULES);
  const [allThreads, setAllThreads] = useState<EmailThread[]>([]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(timer); }, []);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);

  const [activeView, setActiveView] = useState<MailboxView | 'reminders' | 'applications'>('unified');
  const [filter, setFilter] = useState<'All' | 'Unread' | 'Files'>('All');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [loadingBody, setLoadingBody] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('Refresh Gmail');
  const inboxBusy = useRef(false);
  const lastSyncAttempt = useRef(0);
  const accountSnapshot = useRef<EmailAccount[]>([]);
  useEffect(() => { accountSnapshot.current = accounts; }, [accounts]);
  const [searchQuery, setSearchQuery] = useState('');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<Partial<ComposePayload> | undefined>();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  }, []);

  const loadLiveData = useCallback(async () => {
    const read = async (path: string) => {
      const res = await fetch(path, { cache: 'no-store' });
      if (res.status === 401) { setLocked(true); throw new Error('Session expired'); }
      if (!res.ok) throw new Error('Request failed');
      return res.json();
    };
    try {
      const health = await read('/api/health');
      const nextMode = health.mode === 'live' ? 'live' : 'setup';
      setMode(nextMode);
      setSetupStatus({
        supabaseConfigured: Boolean(health.supabaseConfigured),
        googleOAuthConfigured: Boolean(health.googleOAuthConfigured),
        encryptionKeyConfigured: Boolean(health.encryptionKeyConfigured),
      });

      setAccessRequired(Boolean(health.accessKeyRequired));
      if (health.accessKeyRequired) {
        const unlockStatus = await fetch('/api/auth/unlock').then((r) => r.json());
        if (!unlockStatus.unlocked) {
          setLocked(true);
          setLoaded(true);
          return;
        }
      }
      setLocked(false);

      if (nextMode !== 'live') {
        setAccounts([]);
        setAllThreads([]);
        setReminders([]);
        setLoaded(true);
        return;
      }

      const [accRes, thrRes, ruleRes, remRes] = await Promise.all([
        read('/api/accounts'),
        read('/api/threads?view=all&limit=500'),
        read('/api/rules'),
        read('/api/reminders'),
      ]);

      setAccounts(accRes.accounts || []);
      setAllThreads(thrRes.threads || []);
      if (ruleRes.rules) setRules(ruleRes.rules);
      setReminders(remRes.reminders || []);
    } catch {
      showToast('Could not load inbox data. Retry when connected.');
    } finally {
      setLoaded(true);
    }
  }, [showToast]);

  useEffect(() => {
    void loadLiveData();
  }, [loadLiveData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get('oauth');
    if (oauth === 'connected') {
      showToast('Gmail account connected');
      window.history.replaceState({}, '', '/inbox');
    } else if (oauth) {
      showToast(`Google sign-in: ${oauth}`);
      window.history.replaceState({}, '', '/inbox');
    }
  }, [showToast]);

  const stats = useMemo<DashboardStats>(() => {
    const active = allThreads.filter((t) => !t.isArchived && !t.isTrashed && (!t.snoozedUntil || Date.parse(t.snoozedUntil) <= now));
    return {
      totalUnread: active.filter((t) => t.isUnread).length,
      p1Count: active.filter((t) => t.priorityTier === 'P1').length,
      p2Count: active.filter((t) => t.priorityTier === 'P2').length,
      jobsCount: active.filter((t) => t.category === 'INTERVIEW' || t.category === 'JOB')
        .length,
      workCount: active.filter((t) => t.category === 'WORK' || t.category === 'CLIENT')
        .length,
      snoozedCount: allThreads.filter(t => !t.isTrashed && t.snoozedUntil && (t.isArchived || Date.parse(t.snoozedUntil) > now)).length,
      pendingReminders: reminders.filter((r) => !r.completed).length,
    };
  }, [allThreads, reminders, now]);

  const visibleThreads = useMemo(() => {
    if (activeView === 'reminders' || activeView === 'applications') return [];
    let list = allThreads.filter((t) => !t.isTrashed);
    if (['unified', 'priority', 'jobs', 'work'].includes(activeView)) {
      list = list.filter(t => !t.snoozedUntil || Date.parse(t.snoozedUntil) <= now);
    }
    if (selectedAccountId) list = list.filter((t) => t.accountId === selectedAccountId);

    switch (activeView) {
      case 'priority':
        list = list.filter((t) => !t.isArchived && t.priorityTier !== 'NORMAL');
        break;
      case 'jobs':
        list = list.filter(
          (t) => !t.isArchived && (t.category === 'INTERVIEW' || t.category === 'JOB')
        );
        break;
      case 'work':
        list = list.filter(
          (t) => !t.isArchived && (t.category === 'WORK' || t.category === 'CLIENT')
        );
        break;
      case 'starred':
        list = list.filter((t) => t.isStarred);
        break;
      case 'snoozed':
        list = list.filter(t => t.snoozedUntil && (t.isArchived || Date.parse(t.snoozedUntil) > now));
        break;
      case 'archived':
        list = list.filter((t) => t.isArchived);
        break;
      default:
        list = list.filter((t) => !t.isArchived);
    }

    if (filter === 'Unread') list = list.filter(t => t.isUnread);
    if (filter === 'Files') list = list.filter(t => t.hasAttachments);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((t) =>
        `${t.subject} ${t.fromName} ${t.fromEmail} ${t.snippet} ${t.category} ${t.accountEmail}`
          .toLowerCase()
          .includes(q)
      );
    }

    return list.map(t => t.snoozedUntil && !t.isArchived && Date.parse(t.snoozedUntil) <= now ? {...t,snoozedUntil:null} : t).sort((a, b) =>
      activeView === 'priority'
        ? b.priorityScore - a.priorityScore ||
          new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        : new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }, [allThreads, activeView, selectedAccountId, searchQuery, now, filter]);

  const applicationCandidates = useMemo(() => allThreads
    .filter(t => !t.isTrashed)
    .flatMap(t => {
      const c = applicationCandidate(t.id, t.subject, t.snippet);
      return c ? [c] : [];
    }), [allThreads]);

  const selectedThread = useMemo(
    () => {
      const t = allThreads.find((t) => t.id === selectedThreadId);
      if (!t) return null;
      return t.snoozedUntil && !t.isArchived && Date.parse(t.snoozedUntil) <= now ? {...t,snoozedUntil:null} : t;
    },
    [allThreads, selectedThreadId, now]
  );

  const handleThreadAction = useCallback(
    async (threadId: string, payload: ThreadActionPayload) => {
      // Reflect only a confirmed provider and metadata write, not an optimistic guess.
      try {
        const res = await fetch(`/api/threads/${threadId}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        if (res.status === 401) { setLocked(true); throw new Error('Session expired. Unlock again.'); }
        if (!res.ok) { const error = await res.json().catch(() => ({})); throw new Error(error.error || 'Action failed.'); }
        const { updates } = await res.json();
        setAllThreads(prev => prev.map(t => t.id === threadId ? {
          ...t,
          ...(typeof updates.is_archived === 'boolean' ? { isArchived: updates.is_archived } : {}),
          ...(typeof updates.is_trashed === 'boolean' ? { isTrashed: updates.is_trashed } : {}),
          ...(typeof updates.is_starred === 'boolean' ? { isStarred: updates.is_starred } : {}),
          ...(typeof updates.is_unread === 'boolean' ? { isUnread: updates.is_unread } : {}),
          ...(Object.hasOwn(updates, 'snoozed_until') ? { snoozedUntil: updates.snoozed_until } : {}),
        } : t));
        if (['archive','trash','snooze'].includes(payload.action)) {
          setSelectedThreadId(prev => prev === threadId ? null : prev);
        }
      } catch (err) { showToast(err instanceof Error ? err.message : 'Action failed. Refresh and retry.'); }
    }, [showToast]
  );

  const handleSelectThread = useCallback(async (thread: EmailThread) => {
    setSelectedThreadId(thread.id);
    if (thread.isUnread) await handleThreadAction(thread.id, { action: 'read' });
  }, [handleThreadAction]);

  // When a new reply changes the selected thread's revision, reload its body
  // without implicitly marking the new mail as read.
  const selectedRevisionId = selectedThread?.id;
  const selectedRevisionAt = selectedThread?.lastMessageAt;
  const selectedRevisionCount = selectedThread?.messageCount;
  const selectedHasBody = Boolean(selectedThread?.messages?.length);
  useEffect(() => {
    if (!selectedRevisionId || selectedHasBody || locked) {
      setLoadingBody(false);
      return;
    }
    const controller = new AbortController();
    setLoadingBody(true);
    void (async () => {
      try {
        const res = await fetch(`/api/threads/${selectedRevisionId}`, { cache: 'no-store', signal: controller.signal });
        if (res.status === 401) setLocked(true);
        if (!res.ok) throw new Error('Could not load full email; showing cached preview.');
        const data = (await res.json()) as { thread: EmailThread };
        if (controller.signal.aborted) return;
        setAllThreads(prev => prev.map(t => t.id === selectedRevisionId &&
          t.lastMessageAt === selectedRevisionAt && t.messageCount === selectedRevisionCount
          ? { ...t, messages: data.thread.messages } : t));
      } catch {
        if (!controller.signal.aborted) showToast('Could not load full email; showing cached preview.');
      } finally {
        if (!controller.signal.aborted) setLoadingBody(false);
      }
    })();
    return () => controller.abort();
  }, [selectedRevisionId, selectedRevisionAt, selectedRevisionCount, selectedHasBody, locked, showToast]);

  // Refresh metadata without reinitializing rules, reminders, or the reading pane.
  const refreshCachedInbox = useCallback(async (): Promise<EmailAccount[]> => {
    const [accRes, thrRes] = await Promise.all([
      fetch('/api/accounts', { cache: 'no-store' }),
      fetch('/api/threads?view=all&limit=500', { cache: 'no-store' }),
    ]);
    if (accRes.status === 401 || thrRes.status === 401) {
      setLocked(true);
      throw new Error('Session expired. Unlock again.');
    }
    if (!accRes.ok || !thrRes.ok) throw new Error('Could not reload inbox data.');
    const [acc, thr] = await Promise.all([accRes.json(), thrRes.json()]);
    const nextAccounts: EmailAccount[] = acc.accounts || [];
    accountSnapshot.current = nextAccounts;
    setAccounts(nextAccounts);
    setAllThreads(previous => {
      const old = new Map(previous.map(thread => [thread.id, thread]));
      return (thr.threads as EmailThread[] || []).map(thread => {
        const cached = old.get(thread.id);
        // Keep fetched bodies only while the cached message revision matches.
        return cached?.messages && cached.lastMessageAt === thread.lastMessageAt &&
          cached.messageCount === thread.messageCount
          ? { ...thread, messages: cached.messages }
          : thread;
      });
    });
    return nextAccounts;
  }, []);

  const handleSync = useCallback(async (automatic = false) => {
    if (mode !== 'live') {
      if (!automatic) setAccountsOpen(true);
      return;
    }
    if (inboxBusy.current) return;
    inboxBusy.current = true;
    lastSyncAttempt.current = Date.now();
    setSyncing(true);
    setSyncMessage('Checking Gmail…');
    try {
      const res = await fetch('/api/sync' + (automatic ? '?automatic=1' : ''), { method: 'POST', cache: 'no-store' });
      if (res.status === 401) setLocked(true);
      const summary = await res.json().catch(() => ({}));
      // Refresh even if some accounts failed; successful accounts may have new mail.
      await refreshCachedInbox();
      const message = res.ok && summary.ok
        ? `Gmail checked · ${summary.newThreads ?? 0} new thread(s)`
        : summary.error || `Sync incomplete · ${summary.failedAccounts ?? 'Some'} account(s) need attention`;
      setSyncMessage(message);
      if (!automatic) showToast(message);
    } catch (err) {
      const message = err instanceof Error && err.message === 'Could not reload inbox data.'
        ? 'Could not reload the inbox. Refresh to retry.'
        : 'Sync failed. Check your connection and retry.';
      setSyncMessage(message);
      if (!automatic) showToast(message);
    } finally {
      setSyncing(false);
      inboxBusy.current = false;
    }
  }, [mode, refreshCachedInbox, showToast]);

  // Poll while the authorized app is visible. If the background scheduler has
  // already updated the accounts, only fetch cached metadata; otherwise sync.
  useEffect(() => {
    if (!loaded || locked || mode !== 'live' || !accounts.length) return;
    const tick = async () => {
      if (document.visibilityState !== 'visible' || inboxBusy.current) return;
      inboxBusy.current = true;
      let current = accountSnapshot.current;
      try {
        current = await refreshCachedInbox();
      } catch {
        setSyncMessage('Could not reload inbox. Refresh to retry.');
        return;
      } finally {
        inboxBusy.current = false;
      }
      const now = Date.now();
      const interval = 2 * 60_000;
      if (now - lastSyncAttempt.current < interval) return;
      const stale = current.some(account =>
        account.syncStatus !== 'ok' || !account.lastSyncedAt ||
        !Number.isFinite(Date.parse(account.lastSyncedAt)) ||
        now - Date.parse(account.lastSyncedAt) >= interval);
      if (stale) void handleSync(true);
    };
    void tick();
    const timer = window.setInterval(tick, 30_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [loaded, locked, mode, accounts.length, refreshCachedInbox, handleSync]);

  const handleSend = useCallback(async (payload: ComposePayload): Promise<boolean> => {
    try {
      const res = await fetch('/api/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to send email. Draft retained.');
        return false;
      }
      showToast('Email sent');
      return true;
    } catch {
      showToast('Send outcome unknown. Check Sent mail before retrying; draft retained.');
      return false;
    }
  }, [showToast]);

  const handleAddRule = useCallback(
    async (rule: Omit<PriorityRule, 'id' | 'createdAt'>) => {
      const res = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Could not save rule');
        return;
      }
      const data = await res.json();
      const nextRules = [data.rule as PriorityRule, ...rules];
      setRules(nextRules);
      setAllThreads((prev) =>
        prev.map((t) => {
          const s = scoreEmail(
            {
              fromEmail: t.fromEmail,
              fromName: t.fromName,
              subject: t.subject,
              snippet: t.snippet,
              isStarred: t.isStarred,
              isGmailImportant: t.isGmailImportant,
              labels: t.labels,
              hasAttachments: t.hasAttachments,
            },
            nextRules
          );
          return {
            ...t,
            priorityScore: s.score,
            priorityTier: s.tier,
            category: s.category,
            priorityReasons: s.reasons,
          };
        })
      );
      showToast('Rule saved');
    },
    [rules, showToast]
  );

  const handleDeleteRule = useCallback(
    async (id: string) => {
      await fetch(`/api/rules?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setRules((prev) => prev.filter((r) => r.id !== id));
      showToast('Rule removed');
    },
    [showToast]
  );

  const handleSaveReminder = useCallback(
    async (thread: EmailThread, ev: ExtractedEvent) => {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId: thread.id,
          accountEmail: thread.accountEmail,
          title: ev.title,
          dueAt: ev.dateIso,
          meetingUrl: ev.meetingUrl,
          calendarUrl: ev.calendarUrl,
        }),
      });
      if (!res.ok) {
        showToast('Could not save reminder');
        return;
      }
      const data = await res.json();
      setReminders((prev) => [data.reminder, ...prev]);
      showToast('Reminder saved');
    },
    [showToast]
  );

  const handleToggleReminder = useCallback(async (id: string, completed: boolean) => {
    try {
      const res = await fetch('/api/reminders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, completed }),
      });
      if (!res.ok) throw new Error('Reminder update failed');
      setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, completed } : r)));
      return true;
    } catch {
      showToast('Could not update reminder');
      return false;
    }
  }, [showToast]);

  const handleDeleteReminder = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/reminders?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Reminder deletion failed');
      setReminders((prev) => prev.filter((r) => r.id !== id));
      return true;
    } catch {
      showToast('Could not delete reminder');
      return false;
    }
  }, [showToast]);

  const handleCreateManualReminder = useCallback(
    async (data: { title: string; dueAt: string; calendarUrl: string; threadId?: string }) => {
      try {
        const res = await fetch('/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (!res.ok) throw new Error('Reminder create failed');
        const json = await res.json();
        if (!json.reminder?.id) throw new Error('Reminder create unconfirmed');
        setReminders((prev) => [json.reminder, ...prev]);
        showToast('Reminder added');
        return true;
      } catch {
        showToast('Could not create reminder. Your draft is retained.');
        return false;
      }
    },
    [showToast]
  );

  const handleDisconnectAccount = useCallback(
    async (id: string) => {
      await fetch(`/api/accounts?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      setAllThreads((prev) => prev.filter((t) => t.accountId !== id));
      showToast('Account removed');
    },
    [showToast]
  );

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkingKey) return;
    const key = accessKeyInput.trim();
    if (!key) {
      setAuthError('Enter your access key to continue.');
      return;
    }
    setShowKey(false);
    setCheckingKey(true);
    setAuthError('');
    try {
      const res = await fetch('/api/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      if (!res.ok) {
        setAuthError(res.status === 401
          ? 'Incorrect access key. Check for extra spaces or missing characters.'
          : 'MailPulse could not verify your key. Try again later.');
        return;
      }
      setAccessKeyInput('');
      setLocked(false);
      void loadLiveData();
    } catch {
      setAuthError('Can’t reach MailPulse. Check your connection and try again.');
    } finally {
      setCheckingKey(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setComposeOpen(false);
        setRulesOpen(false);
        setAccountsOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (inInput || locked || composeOpen || paletteOpen) return;

      const key = e.key.toLowerCase();
      if (key === 'c' && accounts.length > 0) {
        e.preventDefault();
        setComposeInitial(undefined);
        setComposeOpen(true);
      } else if (key === 'j' && visibleThreads.length > 0) {
        const idx = visibleThreads.findIndex((t) => t.id === selectedThreadId);
        const next = visibleThreads[Math.min(visibleThreads.length - 1, idx + 1)];
        if (next) void handleSelectThread(next);
      } else if (key === 'k' && visibleThreads.length > 0) {
        const idx = visibleThreads.findIndex((t) => t.id === selectedThreadId);
        const prev = visibleThreads[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        if (prev) void handleSelectThread(prev);
      } else if (key === 'r' && selectedThread?.messages?.length) {
        const to = replyRecipient(selectedThread);
        if (to) {
          e.preventDefault();
          setComposeInitial({ accountId: selectedThread.accountId, to,
            subject: /^re:/i.test(selectedThread.subject) ? selectedThread.subject : `Re: ${selectedThread.subject}`,
            threadId: selectedThread.gmailThreadId, body: '' });
          setComposeOpen(true);
        }
      } else if (key === 'e' && selectedThread) {
        void handleThreadAction(selectedThread.id, { action: 'archive' });
      } else if (key === 's' && selectedThread) {
        void handleThreadAction(selectedThread.id, {
          action: selectedThread.isStarred ? 'unstar' : 'star',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    locked,
    composeOpen,
    paletteOpen,
    accounts.length,
    visibleThreads,
    selectedThreadId,
    selectedThread,
    handleSelectThread,
    handleThreadAction,
  ]);

  useEffect(() => {
    if (loaded && !locked && new URLSearchParams(window.location.search).get('accounts') === '1') {
      setAccountsOpen(true);
      window.history.replaceState(null,'',window.location.pathname);
    }
  }, [loaded,locked]);
  useEffect(() => { setFilter('All'); }, [activeView]);
  const selectedMailbox = accounts.find(a => a.id === selectedAccountId);
  const displayed = selectedMailbox ? [selectedMailbox] : accounts;
  const checkedAt = Math.min(...displayed.map(a => Date.parse(a.lastSyncedAt || '')));
  const syncLabel = displayed.some(a => a.syncStatus === 'error') ? 'Sync needs attention'
    : syncing || displayed.some(a => a.syncStatus === 'syncing') ? 'Checking Gmail…'
    : Number.isFinite(checkedAt) ? 'Last sync · ' + new Date(checkedAt).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : 'Waiting for first sync';
  if (!loaded && !locked) {
    return <div className="flex h-dvh flex-col bg-canvas text-ink">
      <WorkspaceHeader />
      <div role="status" className="m-auto text-sm text-muted">Opening MailPulse…</div>
    </div>;
  }
  if (locked) {
    return (
      <div className="flex h-dvh flex-col bg-canvas">
        <WorkspaceHeader />
        <main className="unlock-page">
          <form onSubmit={handleUnlock} className="unlock-card" aria-busy={checkingKey}>
            <div className="unlock-art" aria-hidden="true">
              <span className="glass-seal"><Mail size={49} strokeWidth={1.5}/><Lock size={34}/></span>
            </div>
            <div className="p-6 sm:p-8">
              <h1 className="text-3xl font-bold tracking-tight">Unlock MailPulse</h1>
              <p className="mt-2 mb-6 text-[15px] text-muted">Enter your access key to open your connected inboxes.</p>
              <label htmlFor="access-key" className="text-sm font-semibold">Access key</label>
              <div className="key-entry mt-2 flex items-center gap-2 rounded-xl border border-[var(--control)] bg-canvas pl-3">
                <KeyRound size={18} aria-hidden="true"/>
                <input id="access-key" type={showKey ? 'text' : 'password'} autoComplete="current-password"
                  placeholder="Enter access key" autoCapitalize="none" spellCheck={false} readOnly={checkingKey}
                  aria-invalid={!!authError} aria-describedby={authError ? 'access-error' : undefined}
                  value={accessKeyInput} onChange={(e) => {setAccessKeyInput(e.target.value); setAuthError('');}}
                  className="h-[52px] min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
                <button type="button" disabled={checkingKey} aria-label={showKey ? 'Hide access key' : 'Show access key'}
                  className="grid h-12 w-12 place-items-center" onClick={() => setShowKey(v => !v)}>
                  {showKey ? <EyeOff size={19}/> : <Eye size={19}/>}
                </button>
              </div>
              {authError && <p id="access-error" role="alert" className="mt-2 flex gap-2 text-sm font-medium">
                <CircleAlert className="mt-0.5 shrink-0" size={17}/>{authError}
              </p>}
              <button type="submit" disabled={checkingKey} className="btn-primary mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 font-semibold">
                {checkingKey ? 'Checking key…' : authError && accessKeyInput.trim() ? 'Try again' : 'Unlock inbox'}
                {checkingKey ? <LoaderCircle className="animate-spin" size={18}/> : <ArrowRight size={18}/>}
              </button>
              <p className="mt-5 text-center text-xs text-muted">Your MailPulse key is separate from Gmail.</p>
              <Link href="/demo" className="mt-4 block text-center text-sm underline underline-offset-4">Try the sample inbox</Link>
            </div>
          </form>
        </main>
      </div>
    );
  }

  const showSetupScreen = loaded && (mode !== 'live' || accounts.length === 0) && activeView !== 'reminders' && activeView !== 'applications';

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <WorkspaceHeader
        leading={<button
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="icon-button flex-col gap-0.5 px-1.5 py-1 text-[11px] font-semibold md:hidden"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          <span className="sm:hidden">Menu</span>
        </button>}
        actions={<>
          <button
            onClick={() => void handleSync()}
            disabled={syncing}
            title={syncMessage} aria-label="Refresh"
            className="icon-button text-accent flex-col sm:flex-row items-center gap-0.5 sm:gap-1 rounded-lg p-1.5 sm:p-2 text-[11px] sm:text-xs font-semibold disabled:opacity-40"
          >
            <RefreshCw className={`h-[18px] w-[18px] ${syncing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => setActiveView('reminders')}
            title="Reminders" aria-label="Reminders"
            className="icon-button hidden sm:inline-flex"
          >
            <Bell className="h-[18px] w-[18px]" />
          </button>
          <button
            onClick={() => setAccountsOpen(true)}
            title="Accounts" aria-label="Accounts"
            className="icon-button hidden sm:inline-flex"
          >
            <Users className="h-[18px] w-[18px]" />
          </button>
          {accessRequired && (
            <button
              type="button"
              title="Lock MailPulse" aria-label="Lock MailPulse"
              className="icon-button"
              onClick={async () => {
                try {
                  const res = await fetch('/api/auth/unlock', { method: 'DELETE' });
                  if (!res.ok) throw new Error('Lock failed');
                  window.location.reload();
                } catch {
                  showToast('Could not lock MailPulse. Please try again.');
                }
              }}
            >
              <Lock className="h-[18px] w-[18px]" />
            </button>
          )}
        </>}
      >
        <div className="mx-auto hidden sm:flex min-w-0 w-full max-w-lg items-center gap-2.5 rounded-lg border border-line bg-canvas px-3 py-2 focus-within:border-ink/35">
          <Search className="h-4 w-4 text-muted" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search mail…"
            aria-label="Search mail across all accounts"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden items-center gap-0.5 sm:flex"
            title="Quick search"
          >
            <span className="kbd">Ctrl</span>
            <span className="kbd">K</span>
          </button>
        </div>

      </WorkspaceHeader>

      {/* Main layout */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="hidden md:flex">
          <Sidebar
            activeView={activeView}
            selectedAccountId={selectedAccountId}
            accounts={accounts}
            stats={stats}
            onSelectView={(v) => {
              setActiveView(v);
              setSelectedThreadId(null);
            }}
            onSelectAccount={id=>{setSelectedAccountId(id);setSelectedThreadId(null);}}
            onOpenCompose={() => {
              setComposeInitial(undefined);
              setComposeOpen(true);
            }}
            onOpenRules={() => setRulesOpen(true)}
            onOpenAccounts={() => setAccountsOpen(true)}
          />
        </div>

        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-black/40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div onClick={(e) => e.stopPropagation()} className="h-full">
              <Sidebar
                activeView={activeView}
                selectedAccountId={selectedAccountId}
                accounts={accounts}
                stats={stats}
                onSelectView={(v) => {
                  setActiveView(v);
                  setSelectedThreadId(null);
                  setMobileMenuOpen(false);
                }}
                onSelectAccount={(id) => {
                  setSelectedAccountId(id);setSelectedThreadId(null);
                  setMobileMenuOpen(false);
                }}
                onOpenCompose={() => {
                  setMobileMenuOpen(false);
                  setComposeInitial(undefined);
                  setComposeOpen(true);
                }}
                onOpenRules={() => {
                  setMobileMenuOpen(false);
                  setRulesOpen(true);
                }}
                onOpenAccounts={() => {
                  setMobileMenuOpen(false);
                  setAccountsOpen(true);
                }}
              />
            </div>
          </div>
        )}

        {activeView === 'applications' ? (
          <ApplicationTracker candidates={applicationCandidates} onCreateFollowUp={handleCreateManualReminder} onOpenThread={(id) => {
            const source = allThreads.find(t => t.id === id);
            if (!source) { showToast('Source is not in the loaded inbox.'); return; }
            setSelectedAccountId(''); setSearchQuery('');
            setActiveView(source.isArchived ? 'archived' : 'unified'); void handleSelectThread(source);
          }} />
        ) : activeView === 'reminders' ? (
          <RemindersPanel
            reminders={reminders}
            isConnected={mode === 'live'}
            onToggle={handleToggleReminder}
            onDelete={handleDeleteReminder}
            onCreate={handleCreateManualReminder}
          />
        ) : showSetupScreen ? (
          <main className="flex flex-1 items-center justify-center overflow-y-auto bg-canvas p-6">
            <div className="w-full max-w-md rounded-xl border border-line bg-panel p-6 shadow-sm space-y-5">
              <div>
                <h1 className="text-lg font-semibold">Connect your Gmail accounts</h1>
                <p className="mt-1 text-sm text-muted">
                  Connect a Supabase database and Google account to see your emails here, or explore the sample inbox without connecting anything.
                </p>
              </div>

              <Link href="/demo" prefetch={false} className="inline-flex rounded-md border border-line px-4 py-2 text-sm font-medium underline-offset-4 hover:underline">
                Try the sample inbox
              </Link>

              <div className="space-y-2.5 rounded-lg border border-line bg-canvas p-4">
                <SetupStep
                  done={setupStatus.supabaseConfigured}
                  title="1. Add Supabase credentials"
                  desc="Paste SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local"
                />
                <SetupStep
                  done={setupStatus.googleOAuthConfigured}
                  title="2. Add Google OAuth credentials"
                  desc="Enable Gmail API and paste GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET & GOOGLE_REDIRECT_URI"
                />
                <SetupStep
                  done={setupStatus.encryptionKeyConfigured}
                  title="3. Add encryption key"
                  desc="Set TOKEN_ENCRYPTION_KEY to protect your Gmail tokens"
                />
                <SetupStep
                  done={accounts.length > 0}
                  title="4. Sign in with your Gmail IDs"
                  desc="Link each Gmail account (2–5 accounts supported) via Google OAuth"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mode === 'live' ? (
                  <button
                    onClick={() => setAccountsOpen(true)}
                    className="btn-primary flex-1 rounded-md px-4 py-2 text-sm font-medium"
                  >
                    Connect Gmail Account
                  </button>
                ) : (
                  <button
                    onClick={() => setAccountsOpen(true)}
                    className="btn-primary flex-1 rounded-md px-4 py-2 text-sm font-medium"
                  >
                    View Setup Status
                  </button>
                )}
                <button
                  onClick={() => void loadLiveData()}
                  className="rounded-md border border-line px-4 py-2 text-sm text-muted hover:bg-elevated hover:text-ink"
                >
                  Recheck
                </button>
              </div>

              <p className="text-[11px] text-muted">
                Full $0/month instructions are saved in <span className="font-mono">SETUP_FREE_CLOUD.md</span>.
              </p>
            </div>
          </main>
        ) : (
          <div className="flex min-w-0 flex-1 overflow-hidden">
            <div
              className={`${
                selectedThread ? 'hidden lg:flex' : 'flex'
              } h-full w-full min-w-0 lg:w-auto`}
            >
              <ThreadList
                threads={visibleThreads}
                selectedThreadId={selectedThreadId}
                title={VIEW_TITLES[activeView]}
                onCompose={()=>{setComposeInitial(undefined);setComposeOpen(true);}}
                toolbar={<div className="space-y-2.5 px-4">
                  <div className="mailbox-banner flex items-center gap-2.5 p-3.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/15"><Layers className="h-5 w-5"/></span>
                    <div className="relative min-w-0 flex-1">
                      <p className="break-all font-bold">{accounts.find(a=>a.id===selectedAccountId)?.email || 'All accounts · '+accounts.length}</p>
                      <p className="mt-0.5 text-xs text-[#ededed]" role="status">{syncLabel}</p>
                    </div>
                    <ChevronDown className="relative h-5 w-5 shrink-0"/>
                    <select aria-label="Switch mailbox" value={selectedAccountId}
                      onChange={e=>{setSelectedAccountId(e.target.value);setSelectedThreadId(null);setSearchQuery('');}}
                      className="absolute inset-0 h-full w-full cursor-pointer bg-panel text-ink opacity-0">
                      <option value="">All accounts · {accounts.length}</option>
                      {accounts.map(a=><option key={a.id} value={a.id}>{a.email}</option>)}
                    </select>
                  </div>
                  <div className="relative sm:hidden">
                    <Search className="absolute left-3 top-3 h-5 w-5 text-muted"/>
                    <input type="search" aria-label="Search mail" placeholder="Search sender, subject or text"
                      value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}
                      className="min-h-[46px] w-full rounded-[14px] border border-line bg-panel pl-10 pr-2 text-base"/>
                  </div>
                  <div className="flex border-b border-line">{(['All','Unread','Files'] as const).map(f=>
                    <button key={f} aria-pressed={filter===f} onClick={()=>{setFilter(f);setSelectedThreadId(null);}}
                      className={'min-h-11 flex-1 border-b-[3px] text-sm '+(filter===f?'font-bold border-accent text-accent':'font-medium border-transparent text-muted hover:text-ink')}>{f}</button>
                  )}</div>
                </div>}
                hasAccounts={accounts.length > 0}
                onSelectThread={(t) => void handleSelectThread(t)}
                onQuickAction={(id, action) => void handleThreadAction(id, { action })}
                onOpenAccounts={() => setAccountsOpen(true)}
              />
            </div>

            <div className={`${selectedThread ? 'flex' : 'hidden lg:flex'} h-full min-w-0 flex-1`}>
              <ReadingPane
                key={selectedThread?.id || 'none'}
                thread={selectedThread}
                loadingBody={loadingBody}
                onAction={(id, p) => void handleThreadAction(id, p)}
                onBackMobile={() => setSelectedThreadId(null)}
                onReply={(thread, replyMode) => {
                  setComposeInitial({
                    accountId: thread.accountId,
                    to: replyMode === 'reply' ? replyRecipient(thread) : '',
                    subject:
                      replyMode === 'reply'
                        ? thread.subject.startsWith('Re:')
                          ? thread.subject
                          : `Re: ${thread.subject}`
                        : `Fwd: ${thread.subject}`,
                    body:
                      replyMode === 'forward'
                        ? `\n\n--- Forwarded message ---\nFrom: ${thread.fromName} <${thread.fromEmail}>\nSubject: ${thread.subject}\n\n${thread.messages?.[0]?.bodyText || thread.snippet}`
                        : '',
                    threadId: replyMode === 'reply' ? thread.gmailThreadId : undefined,
                  });
                  setComposeOpen(true);
                }}
                onQuickInlineSend={async (thread, text) => {
                  return handleSend({
                    accountId: thread.accountId,
                    to: replyRecipient(thread),
                    subject: thread.subject.startsWith('Re:')
                      ? thread.subject
                      : `Re: ${thread.subject}`,
                    body: text,
                    threadId: thread.gmailThreadId,
                  });
                }}
                onSaveReminder={(thread, ev) => void handleSaveReminder(thread, ev)}
              />
            </div>
          </div>
        )}
      </div>

      {loaded && accounts.length > 0 && !selectedThread && !mobileMenuOpen && (
        <nav aria-label="Mailbox shortcuts" className="flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
          {([
            ['unified','Inbox',Inbox], ['priority','Important',Star],
            ['applications','Tracker',BriefcaseBusiness], ['reminders','Reminders',Bell]
          ] as const).map(([view,label,Icon])=>(
            <button key={view} aria-current={activeView===view?'page':undefined}
              onClick={()=>{setActiveView(view);setSelectedThreadId(null);setSearchQuery('');setFilter('All');}}
              className={'mx-0.5 my-1 rounded-2xl flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold '+(activeView===view?'bg-[var(--accent-soft)] text-[var(--accent)]':'text-muted')}>
              <Icon className="h-5 w-5"/>{label}
            </button>
          ))}
        </nav>
      )}
      <ComposeModal
        open={composeOpen}
        accounts={accounts}
        initial={composeInitial}
        onClose={() => setComposeOpen(false)}
        onSend={handleSend}
      />

      <RulesDrawer
        open={rulesOpen}
        isConnected={mode === 'live'}
        rules={rules}
        onClose={() => setRulesOpen(false)}
        onAddRule={(r) => void handleAddRule(r)}
        onDeleteRule={(id) => void handleDeleteRule(id)}
      />

      <AccountsModal
        open={accountsOpen}
        mode={mode}
        setupStatus={setupStatus}
        accounts={accounts}
        onClose={() => setAccountsOpen(false)}
        onDisconnect={(id) => void handleDisconnectAccount(id)}
      />

      <CommandPalette
        open={paletteOpen}
        threads={allThreads}
        onClose={() => setPaletteOpen(false)}
        onSelectView={(v) => {
          setActiveView(v);
          setSelectedThreadId(null);
        }}
        onSelectThread={(t) => {
          setActiveView('unified');
          void handleSelectThread(t);
        }}
        onAction={(action) => {
          if (action === 'compose' && accounts.length > 0) {
            setComposeInitial(undefined);
            setComposeOpen(true);
          } else if (action === 'rules') setRulesOpen(true);
          else if (action === 'accounts') setAccountsOpen(true);
          else if (action === 'sync') void handleSync();
          else if (action === 'theme') toggleTheme();
        }}
      />

      {toast && (
        <div role="status" className="fixed bottom-4 right-4 z-50 rounded-lg border border-line bg-panel px-3.5 py-2 text-xs text-ink shadow-md">
          {toast}
        </div>
      )}
    </div>
  );
}

function SetupStep({ done, title, desc }: { done: boolean; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-2.5">
      {done ? (
        <Check className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
      ) : (
        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
      )}
      <div>
        <div className={`text-xs font-medium ${done ? 'text-ink line-through opacity-70' : 'text-ink'}`}>
          {title}
        </div>
        <div className="text-[11px] text-muted">{desc}</div>
      </div>
    </div>
  );
}
