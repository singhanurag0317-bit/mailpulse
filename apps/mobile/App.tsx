import { MessageBody } from './src/MessageBody';
import * as Notifications from 'expo-notifications';
import { getMailboxStatus, managePhoneAlerts } from './src/api';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated, Alert, AppState,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Icon } from './src/Icon';
import {
  API_BASE_URL,
  buildGoogleCalendarUrl,
  createReminder,
  createRule,
  deleteReminder,
  deleteRule,
  disconnectAccount,
  EmailCategory,
  fetchDashboard,
  fetchThreadDetail,
  fetchThreadsPage, ApplicationCandidate,
  MailboxView,
  MobileAccount,
  MobileEvent,
  MobileReminder,
  MobileRule,
  MobileThread,
  performThreadAction,
  RuleType,
  sendMail,
  setRuntimeAccessKey,
  ThreadAction,
  toggleReminder,
  triggerSync,
} from './src/api';
import { setupAndroidPushNotifications } from './src/notifications';
import {
  categoryLabel,
  darkColors,
  formatBytes,
  formatFullTimestamp,
  formatRelativeTime,
  lightColors,
  ThemeColors,
} from './src/theme';

import { accountColors, accountColor, distinctThreads, reminderGroup, replyAddress } from './src/mailbox';
import { ApplicationsPanel } from './src/ApplicationsPanel';

type ActiveView = MailboxView | 'reminders' | 'applications';

const VIEW_TITLES: Record<ActiveView, string> = {
  priority: 'Important',
  unified: 'Inbox',
  jobs: 'Jobs & Interviews',
  work: 'Work & Clients',
  starred: 'Starred',
  snoozed: 'Snoozed',
  archived: 'Archived',
  applications: 'Applications',
  reminders: 'Reminders',
};

const NAV_ITEMS: {
  id: ActiveView;
  label: string;
  icon: React.ComponentProps<typeof Icon>['name'];
}[] = [
  { id: 'priority', label: 'Important', icon: 'bookmark' },
  { id: 'unified', label: 'Inbox', icon: 'inbox' },
  { id: 'jobs', label: 'Jobs & Interviews', icon: 'briefcase' },
  { id: 'work', label: 'Work & Clients', icon: 'layers' },
  { id: 'starred', label: 'Starred', icon: 'star' },
  { id: 'snoozed', label: 'Snoozed', icon: 'clock' },
  { id: 'archived', label: 'Archived', icon: 'archive' },
  { id: 'applications', label: 'Tracker', icon: 'check-square' },
  { id: 'reminders', label: 'Reminders', icon: 'calendar' },
];

const CATEGORIES: EmailCategory[] = [
  'INTERVIEW',
  'JOB',
  'WORK',
  'CLIENT',
  'SECURITY',
  'FINANCE',
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const c = darkMode ? darkColors : lightColors;
  const styles = useMemo(() => makeStyles(c), [c]);

  const [activeView, setActiveView] = useState<ActiveView>('unified');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [picker, setPicker] = useState(false);
  const [candidate, setCandidate] = useState<ApplicationCandidate | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [revision, refresh] = React.useReducer((v: number) => v + 1, 0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [paging, setPaging] = useState(false);
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);
  const session = useRef(0);
  const request = useRef(0);
  const [loadedKey, setLoadedKey] = useState('');
  const queryKey = JSON.stringify([activeView, selectedAccountId, searchQuery, filter]);

  const [checkingAccess, setCheckingAccess] = useState(true);
  const [connected, setConnected] = useState(false);
  const [needsKey, setNeedsKey] = useState(false);
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [authError, setAuthError] = useState('');

  const [accounts, setAccounts] = useState<MobileAccount[]>([]);
  const [threads, setThreads] = useState<MobileThread[]>([]);
  const [inboxThreads, setInboxThreads] = useState<MobileThread[]>([]);
  const [reminders, setReminders] = useState<MobileReminder[]>([]);
  const [rules, setRules] = useState<MobileRule[]>([]);

  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncBusy = useRef(false);
  const [loadingBody, setLoadingBody] = useState(false);


  // Drawers & Modals
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerAnim = useMemo(() => new Animated.Value(-290), []);
  const [selected, setSelected] = useState<MobileThread | null>(null);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [registeringPush, setRegisteringPush] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);

  // Compose state
  const [fromAccountId, setFromAccountId] = useState('');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyThreadId, setReplyThreadId] = useState<string | undefined>();
  const [sending, setSending] = useState(false);
  const [moreOpen,setMoreOpen] = useState(false);
  const [datesOpen,setDatesOpen] = useState(false);
  const [replyOpen,setReplyOpen] = useState(false);
  const [detailsId,setDetailsId] = useState<string|null>(null);
  const [quickReply, setQuickReply] = useState('');

  // Manual reminder state
  const [remTitle, setRemTitle] = useState('');
  const [remHoursOffset, setRemHoursOffset] = useState(24);

  // Rule creation state
  const [ruleType, setRuleType] = useState<RuleType>('vip_sender');
  const [ruleCategory, setRuleCategory] = useState<EmailCategory>('INTERVIEW');
  const [ruleLabel, setRuleLabel] = useState('');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleWeight, setRuleWeight] = useState('35');

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  }, []);

  // Animate sidebar drawer
  const openDrawer = () => {
    setDrawerOpen(true);
    Animated.timing(drawerAnim, {
      toValue: 0,
      duration: 210,
      useNativeDriver: true,
    }).start();
  };

  const closeDrawer = () => {
    Animated.timing(drawerAnim, {
      toValue: -290,
      duration: 180,
      useNativeDriver: true,
    }).start(() => setDrawerOpen(false));
  };

  const loadAll = useCallback(async () => {
    const token = session.current;
    const data = await fetchDashboard('unified');
    if (token !== session.current) return false;
    if (!data.connected && !data.needsKey) { setOffline(true); return false; }
    setOffline(false);
    setConnected(data.connected);
    setNeedsKey(Boolean(data.needsKey));
    setAccounts(data.accounts);
    setInboxThreads(data.threads);
    setReminders(data.reminders);
    setRules(data.rules);
    if (data.needsKey) {
      session.current++; request.current++; setLoadedKey(''); setSnoozeOpen(false);
      setThreads([]); setSelected(null); setComposeOpen(false); setAccountsOpen(false);
      setRulesOpen(false); setPicker(false); setDrawerOpen(false); setCandidate(null);
    } else {
      setSelectedAccountId(id => data.accounts.some(a => a.id === id) ? id : '');
      refresh();
    }
    return data.connected;
  }, []);

  const checkAccess = useCallback(async () => {
    setCheckingAccess(true);
    try { await loadAll(); }
    finally { setCheckingAccess(false); }
  }, [loadAll]);
  useEffect(() => { void checkAccess(); }, [checkAccess]);

  const readPage = useCallback(async (index: number) => {
    if (!connected || activeView === 'reminders' || activeView === 'applications') return;
    const id = ++request.current;
    setFailed(false);

    setPaging(index > 0);
    try {
      const result = await fetchThreadsPage(activeView, selectedAccountId, searchQuery.trim(), index, filter);
      if (id !== request.current) return;
      setThreads(prev => index ? distinctThreads(prev, result.threads) : result.threads);
      setPage(index); setHasMore(result.hasMore); setLoadedKey(queryKey);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) { setPaging(false); }
    }
  }, [connected, activeView, selectedAccountId, searchQuery, filter, queryKey]);

  useEffect(() => {
    const timer = setTimeout(() => void readPage(0), searchQuery ? 300 : 0);
    return () => { clearTimeout(timer); request.current++; };
  }, [readPage, revision, searchQuery]);

  const switchView = (view: ActiveView) => {
    setActiveView(view); setSelected(null); setSearchQuery(''); setFilter('All');
    if (view !== 'applications') setCandidate(null);
    if (drawerOpen) closeDrawer();
  };

  // Both refresh controls read Gmail first, not just the local metadata cache.
  const handleSync = async (pull = false, automatic = false) => {
    if (!connected || syncBusy.current) return;
    syncBusy.current = true;
    setSyncing(true);
    if (pull) setRefreshing(true);
    try {
      const token = session.current;
      const result = await triggerSync(automatic);
      if (token !== session.current) return;
      const reloaded = await loadAll();
      if (!automatic || !result.ok) showToast(!reloaded ? 'Could not reload inbox. Refresh to retry.' :
        result.ok ? `Gmail checked · ${result.newThreads ?? 0} new thread(s)` :
        result.error || 'Sync incomplete. Check Accounts.');
    } catch {
      setOffline(true);
      if (!automatic) showToast('Could not sync now. Check your connection.');
    } finally {
      setSyncing(false);
      setRefreshing(false);
      syncBusy.current = false;
    }
  };
  useEffect(() => {
    if (!connected) return;
    const check = () => { if (AppState.currentState === 'active') void handleSync(false, true); };
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    const timer = setInterval(check, 120000);
    return () => { clearInterval(timer); subscription.remove(); };
  }, [connected, loadAll]);

  useEffect(() => {
    if (!connected || page || paging || selected) return;
    let cancelled = false;
    const stamp = (items: MobileAccount[]) => JSON.stringify(items.map(a => [a.id,a.syncStatus,a.lastSyncedAt]));
    const timer = setInterval(async () => {
      if (AppState.currentState !== 'active' || syncBusy.current) return;
      try {
        const latest = await getMailboxStatus();
        if (!cancelled && !syncBusy.current && stamp(latest) !== stamp(accounts)) await loadAll();
      } catch { if (!cancelled) setOffline(true); }
    }, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [connected, accounts, page, paging, selected, loadAll]);

  const onRefresh = async () => {
    if (!connected) {
      setRefreshing(true);
      try { await loadAll(); } finally { setRefreshing(false); }
      return;
    }
    await handleSync(true);
  };

  const handleUnlock = async () => {
    if (unlocking) return;
    if (!accessKeyInput.trim()) {
      setAuthError('Enter your access key to continue.');
      return;
    }
    setShowKey(false);
    setUnlocking(true);
    setAuthError('');
    setRuntimeAccessKey(accessKeyInput.trim());
    try {
      const data = await fetchDashboard('unified');
      if (!data.connected) {
        setRuntimeAccessKey('');
        setAuthError(data.needsKey
          ? 'Incorrect access key. Check for extra spaces or missing characters.'
          : 'Can’t reach MailPulse. Check your connection and try again.');
        return;
      }
      setOffline(false); setConnected(data.connected);
      setNeedsKey(false);
      setAccounts(data.accounts);
      setInboxThreads(data.threads);
      setThreads(data.threads);
      setLoadedKey('');
      setReminders(data.reminders);
      setRules(data.rules);
      if (data.accounts[0]) setFromAccountId(data.accounts[0].id);
      setAccessKeyInput('');
    } catch {
      setRuntimeAccessKey('');
      setAuthError('Can’t reach MailPulse. Check your connection and try again.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = () => {
    closeDrawer();
    session.current++; request.current++;
    setLoadedKey(''); setSelectedAccountId(''); setActiveView('unified');
    setFilter('All'); setSearchQuery(''); setRules([]); setCandidate(null);
    setTo(''); setCc(''); setBody(''); setSubject(''); setQuickReply(''); setRemTitle('');
    setRuntimeAccessKey('');
    setConnected(false);
    setNeedsKey(true);
    setThreads([]);
    setInboxThreads([]);
    setAccounts([]);
    setReminders([]);
    setSelected(null);
  };

  const openThread = async (thread: MobileThread) => {
    const token = session.current;
    setSelected(thread);
    setMoreOpen(false); setDatesOpen(false); setReplyOpen(false); setDetailsId(null);
    setQuickReply('');

    if (thread.isUnread && await performThreadAction(thread.id, 'read').catch(() => false)) {
      setSelected(prev => prev?.id === thread.id ? {...prev, isUnread: false} : prev);
      setThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, isUnread: false } : t))
      );
      setInboxThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, isUnread: false } : t))
      );

    }

    if (token !== session.current) return;
    if (!thread.messages?.length) {
      setLoadingBody(true);
      try {
        const full = await fetchThreadDetail(thread.id).catch(() => null);
        if (!full) showToast('Could not load the full message. Showing preview.');
        if (full) {
          setSelected(prev => prev?.id === thread.id ? full : prev);
          setThreads((prev) => prev.map((t) => (t.id === full.id ? full : t)));
          setInboxThreads((prev) => prev.map((t) => (t.id === full.id ? full : t)));
        }
      } finally {
        setLoadingBody(false);
      }
    }
  };

  const handleAction = async (
    threadId: string,
    action: ThreadAction,
    snoozedUntil?: string
  ) => {
    const token = session.current;
    const ok = await performThreadAction(threadId, action, snoozedUntil).catch(() => false);
    if (token !== session.current) return;
    if (!ok) { showToast('Change not confirmed. Please retry.'); return; }
    const patch = (t: MobileThread): MobileThread => {
      if (t.id !== threadId) return t;
      switch (action) {
        case 'archive':
          return { ...t, isArchived: true };
        case 'unarchive':
          return { ...t, isArchived: false };
        case 'trash':
          return { ...t, isTrashed: true };
        case 'star':
          return { ...t, isStarred: true };
        case 'unstar':
          return { ...t, isStarred: false };
        case 'read':
          return { ...t, isUnread: false };
        case 'unread':
          return { ...t, isUnread: true };
        case 'snooze':
          return { ...t, isArchived: true, snoozedUntil: snoozedUntil || null };
        case 'unsnooze':
          return { ...t, isArchived: false, snoozedUntil: null };
        default:
          return t;
      }
    };

    if (action === 'archive' || action === 'trash' || action === 'snooze') {
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      setInboxThreads((prev) => prev.filter((t) => t.id !== threadId));
      setSelected(prev => prev?.id === threadId ? null : prev);
    } else {
      setThreads((prev) => prev.map(patch));
      setInboxThreads((prev) => prev.map(patch));
      if (selected?.id === threadId) setSelected((prev) => (prev ? patch(prev) : null));
    }

    refresh();

    const toastMap: Record<ThreadAction, string> = {
      archive: 'Archived',
      unarchive: 'Moved to inbox',
      trash: 'Moved to trash',
      star: 'Starred',
      unstar: 'Star removed',
      read: 'Marked read',
      unread: 'Marked unread',
      snooze: 'Snoozed',
      unsnooze: 'Snooze cleared',
    };
    showToast(toastMap[action]);
  };

  const openCompose = (opts?: {
    accountId?: string;
    to?: string;
    subject?: string;
    body?: string;
    threadId?: string;
  }) => {
    closeDrawer();
    setFromAccountId(opts?.accountId || selectedAccountId || accounts[0]?.id || '');
    setTo(opts?.to || '');
    setCc('');
    setSubject(opts?.subject || '');
    setBody(opts?.body || '');
    setReplyThreadId(opts?.threadId);
    setComposeOpen(true);
  };

  const handleSend = async () => {
    if (!to.trim() || !subject.trim() || !body.trim()) {
      showToast('Fill To, Subject, and Message');
      return;
    }
    setSending(true);
    try {
      const res = await sendMail({
        accountId: fromAccountId || accounts[0]?.id || '',
        to: to.trim(),
        cc: cc.trim() || undefined,
        subject: subject.trim(),
        body,
        threadId: replyThreadId,
      });
      if (res.ok) {
        setComposeOpen(false);
        setTo('');
        setCc('');
        setSubject('');
        setBody('');
        setReplyThreadId(undefined);
        showToast('Email sent');
      } else {
        showToast(res.error || 'Failed to send');
      }
    } catch {
      showToast('Send unconfirmed. Check Sent before retrying.');
    } finally {
      setSending(false);
    }
  };

  const handleQuickReply = async () => {
    if (!selected || !quickReply.trim()) return;
    if (!replyAddress(selected)) { showToast('Choose a recipient in Full editor.'); return; }
    setSending(true);
    try {
      const res = await sendMail({
        accountId: selected.accountId,
        to: replyAddress(selected),
        subject: selected.subject.startsWith('Re:')
          ? selected.subject
          : `Re: ${selected.subject}`,
        body: quickReply.trim(),
        threadId: selected.gmailThreadId,
      });
      if (res.ok) {
        setQuickReply('');
        showToast('Reply sent');
      } else {
        showToast(res.error || 'Reply failed');
      }
    } catch {
      showToast('Send unconfirmed. Check Sent before retrying.');
    } finally {
      setSending(false);
    }
  };

  const handleSaveEventReminder = async (thread: MobileThread, ev: MobileEvent) => {
    if (ev.needsTimezoneReview !== false || !/(?:Z|[+-]\d{2}:\d{2})$/.test(ev.dateIso)) {
      showToast('Confirm date and timezone, then add a manual reminder.'); return;
    }
    const created = await createReminder({
      threadId: thread.id,
      accountEmail: thread.accountEmail,
      title: ev.title,
      dueAt: ev.dateIso,
      meetingUrl: ev.meetingUrl,
      calendarUrl: ev.calendarUrl,
    }).catch(()=>null);
    if (created) {
      setReminders((prev) => [created, ...prev]);
      showToast('Reminder saved');
    } else {
      showToast('Could not save reminder');
    }
  };

  const handleAddManualReminder = async () => {
    if (!remTitle.trim()) return;
    const due = new Date(Date.now() + remHoursOffset * 3600_000);
    const created = await createReminder({
      title: remTitle.trim(),
      dueAt: due.toISOString(),
      calendarUrl: buildGoogleCalendarUrl(remTitle.trim(), due),
    }).catch(()=>null);
    if (created) {
      setReminders((prev) => [created, ...prev]);
      setRemTitle('');
      showToast('Reminder added');
    } else showToast('Could not add reminder');
  };

  const handleToggleReminder = async (id: string, completed: boolean) => {
    if (await toggleReminder(id, completed).catch(()=>false)) setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, completed } : r)));
    else showToast('Could not update reminder');
  };

  const handleDeleteReminder = async (id: string) => {
    if (await deleteReminder(id).catch(()=>false)) setReminders((prev) => prev.filter((r) => r.id !== id));
    else return showToast('Could not delete reminder');
    showToast('Reminder deleted');
  };

  const handleAddRule = async () => {
    if (!ruleLabel.trim() || !rulePattern.trim()) return;
    const created = await createRule({
      type: ruleType,
      category: ruleCategory,
      label: ruleLabel.trim(),
      pattern: rulePattern.trim(),
      weight: Number(ruleWeight) || 25,
    }).catch(()=>null);
    if (created) {
      setRules((prev) => [created, ...prev]);
      setRuleLabel('');
      setRulePattern('');
      showToast('Rule saved');
    } else {
      showToast('Could not save rule');
    }
  };

  const handleDeleteRule = async (id: string) => {
    if (!await deleteRule(id).catch(() => false)) return showToast('Could not remove rule');
    setRules((prev) => prev.filter((r) => r.id !== id));

    showToast('Rule removed');
  };

  const handleDisconnectAccount = async (id: string) => {
    const ok = await disconnectAccount(id).catch(() => false);
    if (!ok) return showToast('Could not disconnect account');
    if (ok) {
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      setThreads((prev) => prev.filter((t) => t.accountId !== id));
      setInboxThreads((prev) => prev.filter((t) => t.accountId !== id));
      if (selectedAccountId === id) setSelectedAccountId('');
      showToast('Account removed');
    }
  };

  // Sidebar live counts
  const counts = useMemo<Partial<Record<ActiveView, number>>>(() => {
    const scoped = inboxThreads.filter(t => !selectedAccountId || t.accountId === selectedAccountId);
    return {
      priority: scoped.filter((t) => t.priorityTier !== 'NORMAL').length || undefined,
      unified: scoped.filter((t) => t.isUnread).length || undefined,
      jobs:
        scoped.filter((t) => t.category === 'INTERVIEW' || t.category === 'JOB')
          .length || undefined,
      work:
        scoped.filter((t) => t.category === 'WORK' || t.category === 'CLIENT')
          .length || undefined,
      reminders: reminders.filter((r) => !r.completed).length || undefined,
    };
  }, [inboxThreads, reminders, selectedAccountId]);

  // Filtered threads by account + search
  const visibleThreads = loadedKey === queryKey ? threads : [];
  const dot = (id: string) => accountColors[accounts.findIndex(a => a.id === id) % accountColors.length] || accountColor(id);
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef('');
  useEffect(() => {
    if (!connected || !response) return;
    const {identifier,content} = response.notification.request;
    if (handled.current === identifier) return;
    handled.current = identifier;
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    const data = content.data;
    if (data?.kind === 'reminder') switchView('reminders');
    if (data?.kind !== 'mail' || typeof data.threadId !== 'string') return;
    const token = session.current;
    void fetchThreadDetail(data.threadId).catch(() => null).then(thread => {
      if (session.current !== token) return;
      if (thread) void openThread(thread);
      else showToast('Could not open this email. Refresh the inbox.');
    });
  }, [connected, response]);

  const manageAlerts = async (remove: boolean) => {
    setRegisteringPush(true);
    try {
      const token = await Notifications.getDevicePushTokenAsync();
      if (typeof token.data !== 'string') throw new Error();
      Alert.alert('New mail notifications', await managePhoneAlerts(token.data, remove));
    } catch {
      Alert.alert('New mail notifications', 'Check your connection and Android settings, then try again.');
    } finally { setRegisteringPush(false); }
  };
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const displayed = selectedAccount ? [selectedAccount] : accounts;
  const checkedAt = Math.min(...displayed.map(a => Date.parse(a.lastSyncedAt || '')));
  const syncLabel = displayed.some(a => a.syncStatus === 'error') ? 'Sync needs attention'
    : syncing || displayed.some(a => a.syncStatus === 'syncing') ? 'Checking Gmail…'
    : Number.isFinite(checkedAt) ? 'Last sync · ' + formatRelativeTime(new Date(checkedAt).toISOString()) : 'Waiting for first sync';
  const pendingReminders = reminders.filter((r) => !r.completed).sort((a,b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const completedReminders = reminders.filter((r) => r.completed);

  const selectedMessages = selected
    ? selected.messages?.length
      ? selected.messages
      : [
          {
            id: selected.id,
            gmailMessageId: selected.gmailThreadId,
            fromName: selected.fromName,
            fromEmail: selected.fromEmail,
            to: selected.to || [],
            subject: selected.subject,
            date: selected.lastMessageAt,
            bodyText: selected.bodyText || selected.snippet,
            attachments: selected.attachments || [],
          },
        ]
    : [];

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['left','right','bottom']}>
        <StatusBar style="light" backgroundColor="#101010" />
        <SafeAreaView edges={['top']} style={styles.mast}>

        <View style={[styles.header,styles.mast]}>
          {connected && (
            <Pressable accessibilityRole="button" accessibilityLabel="Open navigation" style={styles.toolButton} onPress={openDrawer}>
              <Icon name="menu" size={21} color="#ffffff"/>
              <Text style={styles.toolText}>Menu</Text>
            </Pressable>
          )}
          <View style={styles.logo}><Icon name="mail" size={19} color="#111111"/></View>
          <Text style={[styles.brand,{color:"#ffffff",flex:1, marginHorizontal:6}]} adjustsFontSizeToFit numberOfLines={1}>MailPulse</Text>
          {connected && (
            <Pressable accessibilityRole="button" accessibilityLabel="Refresh Gmail" accessibilityState={{busy:syncing}}
              style={styles.toolButton} disabled={syncing} onPress={() => void handleSync()}>
              {syncing ? <ActivityIndicator size="small" color="#ffffff"/> : <Icon name="refresh-cw" size={20} color="#ffffff"/>}
              <Text style={styles.toolText}>{syncing ? 'Syncing' : 'Refresh'}</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={darkMode ? 'Use light mode' : 'Use dark mode'}
            style={[styles.toolButton,{marginLeft:8}]} onPress={() => setDarkMode(v=>!v)}>
            <Icon name={darkMode ? 'sun' : 'moon'} size={20} color="#ffffff"/>
            <Text style={styles.toolText}>{darkMode ? 'Light' : 'Dark'}</Text>
          </Pressable>
        </View>
        </SafeAreaView>
        {offline && connected && <Text style={{padding:8, color:c.danger}}>Connection lost. Refresh to retry.</Text>}

        {/* Main Content */}
        {checkingAccess ? (
          <View style={styles.emptyWrap}>
            <ActivityIndicator color={c.accent} size="large" />
            <Text accessibilityLiveRegion="polite" style={[styles.emptyDesc,{marginTop:12}]}>Opening MailPulse…</Text>
          </View>
        ) : !connected ? (
          <ScrollView style={styles.mast} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            <View style={styles.hero} accessible={false} pointerEvents="none">
              <View style={styles.ribbon}/>
              <View style={[styles.ribbon, {top:'40%',transform:[{rotate:'-18deg'}]}]}/>
              <View style={styles.seal}>
                <Icon name="mail" size={49} color="#ffffff"/>
                <View style={styles.badge}><Icon name="lock" size={18} color="#111111"/></View>
              </View>
            </View>
            <View style={styles.unlockPane}>
              <Text accessibilityRole="header" style={styles.unlockHeading}>
                {needsKey ? 'Unlock MailPulse' : 'Unable to reach MailPulse'}
              </Text>
              <Text style={styles.unlockHint}>
                {needsKey ? 'Enter your access key to open your connected inboxes.' : 'Check your internet connection and try again.'}
              </Text>
              {needsKey ? (
                <>
                  <Text style={styles.keyLabel}>Access key</Text>
                  <View style={[styles.keyField,!!authError && {borderWidth:2,borderColor:c.ink}]}>
                    <Icon name="lock" size={18} color={c.muted}/>
                    <TextInput
                      accessibilityLabel="Access key" placeholder="Enter access key" placeholderTextColor={c.muted}
                      secureTextEntry={!showKey} editable={!unlocking} autoCapitalize="none" autoCorrect={false}
                      value={accessKeyInput} onChangeText={value => { setAccessKeyInput(value); setAuthError(''); }}
                      onSubmitEditing={() => void handleUnlock()} style={{flex:1,color:c.ink,fontSize:16,minHeight:50}}
                    />
                    <Pressable accessibilityRole="button" accessibilityLabel={showKey ? 'Hide access key' : 'Show access key'}
                      disabled={unlocking} onPress={() => setShowKey(v => !v)} style={styles.revealKey}>
                      <Text style={styles.keyLabel}>{showKey ? 'Hide' : 'Show'}</Text>
                    </Pressable>
                  </View>
                  {!!authError && <View style={styles.errorRow}>
                    <Icon name="x-circle" size={18} color={c.ink}/>
                    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorMessage}>{authError}</Text>
                  </View>}
                  <Pressable accessibilityRole="button" disabled={unlocking} accessibilityState={{busy:unlocking}}
                    style={styles.unlockButton} onPress={() => void handleUnlock()}>
                    {unlocking && <ActivityIndicator color={c.accentText}/>}
                    <Text style={styles.primaryBtnText}>{unlocking ? 'Checking key…' : authError && accessKeyInput.trim() ? 'Try again' : 'Unlock inbox'}</Text>
                  </Pressable>
                  <Text style={styles.keyHelp}>Your MailPulse key is separate from Gmail.</Text>
                </>
              ) : (
                <Pressable accessibilityRole="button" style={styles.primaryBtnFull} onPress={() => void checkAccess()}>
                  <Text style={styles.primaryBtnText}>Retry connection</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        ) : activeView === 'applications' ? (
          <ApplicationsPanel c={c} candidate={candidate} clear={() => setCandidate(null)}
            followUp={title => { setRemTitle(title); switchView('reminders'); }}/>
        ) : activeView === 'reminders' ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.listPad}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.ink} />
            }
          >
            <View style={styles.subHeaderRow}>
              <Text style={styles.viewTitle}>Reminders</Text>
              <Text style={styles.metaCount}>{pendingReminders.length} open</Text>
            </View>

            {/* Quick Add Reminder */}
            <View style={styles.card}>
              <TextInput
                value={remTitle}
                onChangeText={setRemTitle}
                placeholder="Add a reminder…"
                placeholderTextColor={c.muted}
                style={styles.input}
              />
              <View style={[styles.chipRow, { marginTop: 10 }]}>
                {[
                  { label: 'In 3h', hrs: 3 },
                  { label: 'Tomorrow', hrs: 24 },
                  { label: 'In 3 days', hrs: 72 },
                  { label: 'Next week', hrs: 168 },
                ].map((opt) => (
                  <Pressable
                    key={opt.hrs}
                    onPress={() => setRemHoursOffset(opt.hrs)}
                    style={[
                      styles.chip,
                      remHoursOffset === opt.hrs && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        remHoursOffset === opt.hrs && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                disabled={!remTitle.trim()}
                onPress={() => void handleAddManualReminder()}
                style={[
                  styles.primaryBtnFull,
                  { marginTop: 10 },
                  !remTitle.trim() && { opacity: 0.4 },
                ]}
              >
                <Text style={styles.primaryBtnText}>+ Add Reminder</Text>
              </Pressable>
            </View>

            {pendingReminders.length === 0 ? (
              <Text style={styles.emptyText}>
                No open reminders. Save one from an email or add it above.
              </Text>
            ) : (
              pendingReminders.map((rem) => (
                <View key={rem.id} style={styles.card}>
                  <View style={styles.rowBetweenTop}>
                    <Pressable
                      accessibilityLabel="Mark complete" onPress={() => void handleToggleReminder(rem.id, true)}
                      style={{ marginTop: 2, marginRight: 10 }}
                    >
                      <Icon name="circle" size={18} color={c.muted} />
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardSubject}>{rem.title}</Text>
                      <Text style={styles.meta}>
                        {reminderGroup(rem.dueAt, rem.completed)} · {formatFullTimestamp(rem.dueAt)}
                        {rem.accountEmail ? ` · ${rem.accountEmail}` : ''}
                      </Text>
                      <View style={[styles.rowCenter, { marginTop: 10, gap: 8, flexWrap: 'wrap' }]}>
                        {rem.meetingUrl && (
                          <Pressable
                            style={styles.secondaryBtn}
                            onPress={() => void Linking.openURL(rem.meetingUrl!)}
                          >
                            <Text style={styles.secondaryBtnText}>Join</Text>
                          </Pressable>
                        )}
                        {rem.calendarUrl && (
                          <Pressable
                            style={styles.secondaryBtn}
                            onPress={() => void Linking.openURL(rem.calendarUrl!)}
                          >
                            <Text style={styles.secondaryBtnText}>Calendar</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                    <Pressable
                      accessibilityLabel="Delete reminder" onPress={() => void handleDeleteReminder(rem.id)}
                      hitSlop={8}
                    >
                      <Icon name="trash-2" size={20} color={c.danger} />
                    </Pressable>
                  </View>
                </View>
              ))
            )}

            {completedReminders.length > 0 && (
              <View style={{ gap: 8, marginTop: 8 }}>
                <Text style={styles.sectionLabel}>
                  Completed ({completedReminders.length})
                </Text>
                {completedReminders.map((rem) => (
                  <View key={rem.id} style={[styles.card, { opacity: 0.6 }]}>
                    <View style={styles.rowBetween}>
                      <Pressable
                        style={[styles.rowCenter, { flex: 1, gap: 8 }]}
                        onPress={() => void handleToggleReminder(rem.id, false)}
                      >
                        <Icon name="check-circle" size={16} color={c.ink} />
                        <Text
                          style={[
                            styles.cardSubject,
                            { textDecorationLine: 'line-through', marginTop: 0, flex: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {rem.title}
                        </Text>
                      </Pressable>
                      <Pressable accessibilityLabel="Delete reminder" onPress={() => void handleDeleteReminder(rem.id)} hitSlop={8}>
                        <Icon name="trash-2" size={15} color={c.muted} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{paddingHorizontal:16,paddingTop:12,gap:10,backgroundColor:c.canvas}}>
              <View style={styles.inboxCap} pointerEvents="none"/>
              <View style={styles.rowBetween}>
                <Text style={[styles.viewTitle,{color:'#fff'}]}>{VIEW_TITLES[activeView]}</Text>
                <Pressable style={[styles.primaryBtn,styles.composeButton,styles.rowCenter,{gap:6}]} onPress={() => openCompose()} disabled={!accounts.length}>
                  <Icon name="edit" size={17} color="#111111"/><Text style={[styles.primaryBtnText,{color:'#111'}]}>Compose</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" accessibilityHint="Switch mailbox" onPress={() => setPicker(true)} style={styles.mailbox}>
                <View pointerEvents="none" style={styles.mailArc}/>
                <View pointerEvents="none" style={[styles.mailArc,{top:8,right:-75}]}/>
                <View style={styles.mailboxIcon}><Icon name={selectedAccount ? 'mail':'layers'} size={20} color="#ffffff"/></View>
                <View style={{flex:1}}>
                  <Text style={styles.mailboxTitle}>{selectedAccount?.email || 'All accounts · ' + accounts.length}</Text>
                  <Text style={styles.syncText}>{syncLabel}</Text>
                </View>
                <Icon name="chevron-down" size={21} color="#ffffff"/>
              </Pressable>
              <View style={styles.searchBar}>
                <Icon name="search" size={18} color={c.muted}/>
                <TextInput style={styles.searchInput} value={searchQuery} onChangeText={setSearchQuery} placeholder="Search sender, subject or text" placeholderTextColor={c.muted} maxLength={160}/>
                {!!searchQuery && <Pressable accessibilityLabel="Clear search" onPress={()=>setSearchQuery('')}><Icon name="x-circle" size={22} color={c.ink}/></Pressable>}
              </View>
              <View style={styles.filters}>
                {['All','Unread','Files'].map(f => <Pressable key={f} accessibilityState={{selected:f===filter}} onPress={()=>setFilter(f)} accessibilityRole="button" style={[styles.filter,filter===f && {borderBottomColor:c.accent}]}>
                  <Text style={[styles.chipText,filter===f && {color:c.accent,fontWeight:'700'}]}>{f}</Text>
                </Pressable>)}
              </View>
            </View>
            {failed && <Pressable style={styles.secondaryBtn} onPress={()=>void readPage(0)}><Text style={{color:c.danger}}>Mail couldn’t reload · Retry</Text></Pressable>}
            {(loadedKey !== queryKey && !failed) ? (
              <View style={styles.emptyWrap}>
                <ActivityIndicator color={c.ink} />
              </View>
            ) : (
              <FlatList
                data={visibleThreads}
                key={queryKey}
                ListFooterComponent={hasMore && loadedKey === queryKey ? <Pressable disabled={paging} style={[styles.secondaryBtn,{alignSelf:'center',margin:14}]} onPress={()=>void readPage(page+1)}><Text style={styles.secondaryBtnText}>{paging ? 'Loading…' : 'Load more mail'}</Text></Pressable> : null}
                keyExtractor={(item) => item.id}
                refreshControl={
                  <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.ink} />
                }
                contentContainerStyle={
                  visibleThreads.length === 0 ? { flexGrow: 1 } : styles.threadListPad
                }
                ListEmptyComponent={
                  <View style={styles.emptyWrap}>
                    <Icon name="inbox" size={24} color={c.muted} />
                    <Text style={[styles.emptyTitle, { marginTop: 10, fontSize: 14 }]}>
                      No emails here
                    </Text>
                    <Text style={[styles.emptyDesc, { textAlign: 'center', maxWidth: 240 }]}>
                      Nothing matches this view or filter right now.
                    </Text>
                  </View>
                }
                renderItem={({ item }) => (
                  <Pressable style={({pressed})=>[styles.threadRow,pressed && {backgroundColor:c.accentSoft}]} onPress={() => void openThread(item)}>
                    <View style={[styles.rowCenter,{gap:10}]}>
                      <View style={[styles.avatar,{backgroundColor:darkMode?c.elevated:dot(item.accountId)+'20'}]}>
                        <Text style={{color:c.ink,fontSize:16,fontWeight:'700'}}>
                          {Array.from((item.fromName || item.fromEmail || '?').trim())[0]?.toUpperCase()}
                        </Text>
                        {item.isUnread && <View style={styles.unreadDot}/>}
                      </View>
                      <View style={{flex:1}}>
                        <View style={styles.rowCenter}>
                          <Text numberOfLines={1} style={[styles.sender,item.isUnread && {fontWeight:'700'}]}>{item.fromName || item.fromEmail}</Text>
                          <Text style={[styles.timeText,item.isUnread && {color:c.accent}]}>{formatRelativeTime(item.lastMessageAt).split(',')[0]}</Text>
                        </View>
                        <Text style={styles.recipient}>{item.accountEmail}</Text>
                      </View>
                    </View>
                    <Text style={[styles.cardSubject,{marginTop:9},item.isUnread && {fontWeight:'700'}]} numberOfLines={2}>{item.subject}</Text>
                    <Text style={styles.snippet} numberOfLines={1}>{item.snippet}</Text>
                    <View style={styles.threadFooter}>
                      <View style={[styles.rowCenter, { gap: 6, flexWrap: 'wrap', flexGrow: 1, flexShrink: 1 }]}>
                        {item.priorityTier === 'P1' && (
                          <Text style={styles.impBadge}>Important</Text>
                        )}
                        {item.category !== 'GENERAL' && (
                          <Text style={styles.catBadge}>{categoryLabel(item.category)}</Text>
                        )}

                        {item.hasAttachments ? (
                          <Icon name="paperclip" size={16} color={c.muted} />
                        ) : null}
                        {item.extractedEvents?.length > 0 ? (
                          <Icon name="calendar" size={16} color={c.muted} />
                        ) : null}
                      </View>

                      <View style={[styles.rowCenter, { gap: 8 }]}>
                        <Pressable accessibilityLabel={item.isStarred ? 'Unstar' : 'Star'}
                          accessibilityRole="button" accessibilityState={{selected:item.isStarred}}
                          style={[styles.quickAction, item.isStarred && {backgroundColor:c.accent,borderColor:c.accent}]}
                          onPress={() => void handleAction(item.id, item.isStarred ? 'unstar' : 'star')}>
                          <Icon name="star" size={17} color={item.isStarred ? c.accentText : c.accent}/>
                          <Text style={[styles.actionText,item.isStarred && {color:c.accentText}]}>{item.isStarred ? 'Unstar' : 'Star'}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" style={styles.quickAction} onPress={() => void handleAction(item.id, item.isArchived ? 'unarchive' : 'archive')}>
                          <Icon name="archive" size={16} color={c.accent}/><Text style={styles.actionText}>{item.isArchived ? 'Restore' : 'Archive'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  </Pressable>
                )}
              />
            )}
          </View>
        )}

        {connected && <View style={[styles.rowBetween,{backgroundColor:c.panel,borderTopWidth:1,borderColor:c.line}]}>
          {(['unified','priority','applications','reminders'] as const).map(id => {
            const tab = NAV_ITEMS.find(n=>n.id===id)!;
            const active = id===activeView;
            const color = active ? c.accent : c.muted;
            return <Pressable key={id} accessibilityRole="tab" accessibilityState={{selected:active}} onPress={()=>switchView(id)}
              style={{flex:1,alignItems:'center',paddingVertical:8,marginVertical:5,marginHorizontal:2,borderRadius: 12,gap:4,backgroundColor:active?c.accentSoft:c.panel}}>
              <Icon name={tab.icon} color={color} size={21}/><Text style={{color,fontSize:11,fontWeight:'600'}}>{tab.label}</Text>
            </Pressable>;
          })}
        </View>}
        <Modal visible={picker} transparent animationType="fade" onRequestClose={()=>setPicker(false)}>
          <View style={styles.modalBackdrop}>
            <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={()=>setPicker(false)}/>
            <View style={[styles.sheetCard,{maxHeight:'85%',gap:10}]}>
              <Text style={styles.viewTitle}>Switch mailbox</Text>
              <ScrollView>
                {[{id:'',email:'All accounts',lastSyncedAt:null},...accounts].map(a =>
                  <Pressable key={a.id} style={[styles.accountBar,{marginVertical:4,backgroundColor:selectedAccountId===a.id?c.accentSoft:c.panel}]}
                    onPress={()=>{setSelectedAccountId(a.id);setPicker(false);setSearchQuery('');}}>
                    <View style={[styles.accountDot,{backgroundColor:a.id?dot(a.id):c.accent}]}/>
                    <View style={{flex:1}}><Text style={styles.address}>{a.email}</Text>
                    {a.lastSyncedAt && <Text style={styles.meta}>Synced {formatRelativeTime(a.lastSyncedAt)}</Text>}</View>
                    {selectedAccountId===a.id && <Icon name="check" color={c.accent} size={21}/>}
                  </Pressable>)}
              </ScrollView>
              <Pressable style={styles.primaryBtnFull} onPress={()=>{setPicker(false);setAccountsOpen(true);}}><Text style={styles.primaryBtnText}>Manage accounts</Text></Pressable>
            </View>
          </View>
        </Modal>

        {/* Slide-out Sidebar Drawer (matches laptop sidebar) */}
        {drawerOpen && (
          <View style={styles.drawerBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeDrawer} />
            <Animated.View
              style={[styles.drawerPanel, { transform: [{ translateX: drawerAnim }] }]}
            >
              <SafeAreaView style={{ flex: 1 }}>
                <View style={styles.drawerBrandRow}>
                  <View style={[styles.rowCenter, { gap: 8 }]}>
                    <Icon name="mail" size={16} color={c.ink} />
                    <Text style={styles.brand}>MailPulse</Text>
                  </View>
                  <Pressable accessibilityLabel="Close menu" onPress={closeDrawer} hitSlop={8}>
                    <Icon name="x" size={18} color={c.muted} />
                  </Pressable>
                </View>

                <View style={{ padding: 12 }}>
                  <Pressable
                    style={styles.primaryBtnFull}
                    onPress={() => openCompose()}
                    disabled={accounts.length === 0}
                  >
                    <View style={[styles.rowCenter, { justifyContent: 'center', gap: 8 }]}>
                      <Icon name="edit" size={14} color={c.accentText} />
                      <Text style={styles.primaryBtnText}>Compose</Text>
                    </View>
                  </Pressable>
                </View>

                <ScrollView style={{ flex: 1, paddingHorizontal: 8 }}>
                  {NAV_ITEMS.map((item) => {
                    const active = activeView === item.id;
                    const badge = counts[item.id];
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => void switchView(item.id)}
                        style={[styles.drawerItem, active && styles.drawerItemActive]}
                      >
                        <Icon
                          name={item.icon}
                          size={16}
                          color={active ? c.ink : c.muted}
                        />
                        <Text
                          style={[
                            styles.drawerItemText,
                            active && { color: c.ink, fontWeight: '600' },
                          ]}
                        >
                          {item.label}
                        </Text>
                        {badge !== undefined && (
                          <Text style={styles.drawerBadge}>{badge}</Text>
                        )}
                      </Pressable>
                    );
                  })}

                  <View style={styles.drawerSectionHeader}>
                    <Text style={styles.sectionLabel}>Accounts</Text>
                    <Pressable
                      onPress={() => {
                        closeDrawer();
                        setAccountsOpen(true);
                      }}
                    >
                      <Text style={styles.sectionLink}>Manage</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={() => {
                      setSelectedAccountId('');
                      switchView('unified');
                    }}
                    style={[
                      styles.drawerItem,
                      selectedAccountId === '' && styles.drawerItemActive,
                    ]}
                  >
                    <View style={styles.accountDot} />
                    <Text
                      style={[
                        styles.drawerItemText,
                        selectedAccountId === '' && { color: c.ink, fontWeight: '600' },
                      ]}
                    >
                      All Accounts
                    </Text>
                  </Pressable>

                  {accounts.map((acc) => {
                    const active = selectedAccountId === acc.id;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => {
                          setSelectedAccountId(acc.id);
                          switchView('unified');
                        }}
                        style={[styles.drawerItem, active && styles.drawerItemActive]}
                      >
                        <View style={[styles.accountDot, { backgroundColor: dot(acc.id) }]} />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.drawerItemText,
                              active && { color: c.ink, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {acc.label}
                          </Text>
                          <Text style={styles.accountEmailSub}>
                            {acc.email}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.drawerFooter}>
                  <Pressable
                    style={styles.drawerItem}
                    onPress={() => {
                      closeDrawer();
                      setRulesOpen(true);
                    }}
                  >
                    <Icon name="sliders" size={20} color={c.muted} />
                    <Text style={styles.drawerItemText}>Priority Rules</Text>
                  </Pressable>
                  <Pressable style={styles.drawerItem} onPress={handleLock}>
                    <Icon name="log-out" size={20} color={c.muted} />
                    <Text style={styles.drawerItemText}>Lock App</Text>
                  </Pressable>
                </View>
              </SafeAreaView>
            </Animated.View>
          </View>
        )}

        {/* Reading Pane Modal (full parity with web toolbar + quick reply) */}
        <Modal
          visible={Boolean(selected)}
          animationType="slide"
          onRequestClose={() => moreOpen ? setMoreOpen(false) : setSelected(null)}
        >
          <SafeAreaView style={styles.root}>
            {selected && <>
              <View style={styles.header}>
                <Pressable style={styles.secondaryBtn} onPress={()=>setSelected(null)}><Text style={styles.secondaryBtnText}>‹ Back</Text></Pressable>
                <View style={{flex:1,marginLeft:12}}><Text style={styles.meta}>Mailbox</Text><Text style={styles.address}>{selected.accountEmail}</Text></View>
              </View>
                {/* Reply / Forward row */}
                <View style={[styles.rowCenter, { gap: 7, paddingHorizontal:12, paddingVertical:8, backgroundColor:c.panel, flexWrap:"wrap" }]}>
                  <Pressable
                    style={[styles.primaryBtn,{paddingHorizontal:10}]}
                    disabled={!selected.messages?.length}
                    onPress={() =>
                      openCompose({
                        accountId: selected.accountId,
                        to: replyAddress(selected),
                        subject: selected.subject.startsWith('Re:')
                          ? selected.subject
                          : `Re: ${selected.subject}`,
                        threadId: selected.gmailThreadId,
                      })
                    }
                  >
                    <View style={[styles.rowCenter, { gap: 6 }]}>
                      <Icon name="corner-up-left" size={15} color={c.accentText} />
                      <Text style={styles.primaryBtnText}>Reply</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.secondaryBtn}
                    disabled={!selected.messages?.length}
                    onPress={() =>
                      openCompose({
                        accountId: selected.accountId,
                        to: '',
                        subject: `Fwd: ${selected.subject}`,
                        body: `\n\n--- Forwarded message ---\nFrom: ${selected.fromName} <${selected.fromEmail}>\nSubject: ${selected.subject}\n\n${selectedMessages[0]?.bodyText || selected.snippet}`,
                      })
                    }
                  >
                    <View style={[styles.rowCenter, { gap: 6 }]}>
                      <Icon name="corner-up-right" size={15} color={c.accent} />
                      <Text style={styles.secondaryBtnText}>Forward</Text>
                    </View>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{expanded:moreOpen}} style={[styles.secondaryBtn,{marginLeft:'auto',backgroundColor:c.elevated,borderColor:c.line}]} onPress={()=>setMoreOpen(v=>!v)}>
                    <Text style={styles.secondaryBtnText}>{moreOpen?'Close':'More'}</Text>
                  </Pressable>
                </View>
              {moreOpen && <View style={{padding:12,gap:8,flexDirection:"row",flexWrap:"wrap",backgroundColor:c.panel,borderTopWidth:1,borderColor:c.line}}>
                {([ [selected.isArchived?'unarchive':'archive',selected.isArchived?'Restore':'Archive'],
                    [selected.isStarred?'unstar':'star',selected.isStarred?'Unstar':'Star'],
                    [selected.isUnread?'read':'unread',selected.isUnread?'Mark read':'Mark unread'],
                    [selected.snoozedUntil?'unsnooze':'snooze',selected.snoozedUntil?'Unsnooze':'Snooze'],
                    ['trash','Trash']] as [ThreadAction,string][]).map(([action,label])=>
                  <Pressable key={action} style={styles.secondaryBtn} onPress={()=>{
                    setMoreOpen(false);
                    if (action==='trash') Alert.alert('Move to trash?',selected.subject,[{text:'Cancel'},{text:'Trash',style:'destructive',onPress:()=>void handleAction(selected.id,action)}]);
                    else if (action==='snooze') setSnoozeOpen(true);
                    else void handleAction(selected.id,action);
                  }}><Text style={[styles.secondaryBtnText,action==='trash' && {color:c.danger}]}>{label}</Text></Pressable>)}
              </View>}
            </>}

            {selected && (
              <ScrollView contentContainerStyle={styles.detailPad}>
                <View style={[styles.rowCenter, { gap: 8, flexWrap: 'wrap' }]}>
                  {selected.priorityTier === 'P1' && (
                    <Text style={styles.impBadge}>Important</Text>
                  )}
                  {selected.category !== 'GENERAL' && (
                    <Text style={styles.catBadge}>{categoryLabel(selected.category)}</Text>
                  )}

                </View>

                <Text style={styles.detailTitle}>{selected.subject}</Text>

                {selected.priorityReasons && selected.priorityReasons.length > 0 && (
                  <Text style={styles.meta}>
                    {selected.priorityReasons.join(' · ')}
                  </Text>
                )}

                {selected.applicationCandidate && <Pressable style={styles.secondaryBtn} onPress={()=>{setCandidate(selected.applicationCandidate || null);switchView('applications');}}>
                  <Text style={styles.secondaryBtnText}>Track application</Text>
                </Pressable>}
                {/* Messages */}
                {loadingBody ? (
                  <View style={[styles.card, { alignItems: 'center', paddingVertical: 24 }]}>
                    <ActivityIndicator color={c.ink} />
                    <Text style={[styles.meta, { marginTop: 8 }]}>Loading full email…</Text>
                  </View>
                ) : (
                  selectedMessages.map((msg) => (
                    <View key={msg.id} style={styles.card}>
                      <Pressable accessibilityRole="button" accessibilityState={{expanded:detailsId===msg.id}} onPress={()=>setDetailsId(v=>v===msg.id?null:msg.id)} style={[styles.msgHeader,{gap:10}]}>
                        <View style={[styles.avatar,{backgroundColor:c.accentSoft}]}>
                          <Text style={{color:c.accent,fontWeight:'700',fontSize:16}}>{(msg.fromName||msg.fromEmail||'?').slice(0,1).toUpperCase()}</Text>
                        </View>
                        <View style={{flex:1}}>
                          <Text style={{color:c.ink,fontSize:16,fontWeight:'600'}}>{msg.fromName || msg.fromEmail}</Text>
                          <Text style={styles.meta} numberOfLines={detailsId===msg.id?undefined:1}>{msg.fromEmail}</Text>
                        </View>
                        <View style={{alignItems:'flex-end'}}>
                          <Text style={styles.timeText}>{formatRelativeTime(msg.date)}</Text>
                          <Text style={[styles.meta,{color:c.accent}]}>{detailsId===msg.id?'Hide':'Details'}</Text>
                        </View>
                      </Pressable>
                      {detailsId===msg.id && <View style={{padding:10,backgroundColor:c.elevated,borderRadius: 6}}>
                        <Text style={styles.meta}>To {msg.to?.join(', ') || selected.accountEmail}</Text>
                        <Text style={styles.meta}>{new Date(msg.date).toLocaleString()}</Text>
                      </View>}
                      <MessageBody message={msg} color={c.ink} accent={c.accent} />

                      {msg.attachments?.length > 0 && (
                        <View style={styles.attSection}>
                          <Text style={styles.meta}>
                            Attachments ({msg.attachments.length})
                          </Text>
                          <View style={{ gap: 6, marginTop: 6 }}>
                            {msg.attachments.map((att) => (
                              <Pressable
                                key={att.id}
                                style={styles.attRow}
                                onPress={() =>
                                  void Linking.openURL(
                                    `${API_BASE_URL}/api/threads/${encodeURIComponent(
                                      selected.id
                                    )}/attachments/${encodeURIComponent(
                                      att.id
                                    )}?messageId=${encodeURIComponent(
                                      att.messageId || msg.gmailMessageId
                                    )}&filename=${encodeURIComponent(
                                      att.filename
                                    )}&mimeType=${encodeURIComponent(att.mimeType)}`
                                  )
                                }
                              >
                                <Icon name="paperclip" size={13} color={c.ink} />
                                <Text
                                  style={{ color: c.ink, fontSize: 12, flex: 1 }}
                                  numberOfLines={1}
                                >
                                  {att.filename}
                                </Text>
                                <Text style={styles.meta}>{formatBytes(att.sizeBytes)}</Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      )}
                    </View>
                  ))
                )}

                {/* Detected Dates & Meetings */}
                {selected.extractedEvents?.length > 0 && (
                  <View style={styles.card}>
                    <Pressable accessibilityRole="button" accessibilityState={{expanded:datesOpen}} onPress={()=>setDatesOpen(v=>!v)} style={[styles.rowCenter, { gap: 8, minHeight:44 }]}>
                      <Icon name="calendar" size={13} color={c.muted} />
                      <Text style={{ color: c.ink, fontSize: 12, fontWeight: '600' }}>
                        Dates in this email ({selected.extractedEvents.length})
                      </Text>
                      <Text style={[styles.secondaryBtnText,{marginLeft:'auto'}]}>{datesOpen?'Hide':'Show'}</Text>
                    </Pressable>
                    {datesOpen && <View style={{ gap: 8 }}>
                      {selected.extractedEvents.map((ev, idx) => (
                        <View key={idx} style={styles.eventInner}>
                          <Text style={{ color: c.ink, fontSize: 12, fontWeight: '600' }}>
                            {ev.displayLabel}
                          </Text>
                          <View style={[styles.rowCenter, { gap: 8, marginTop: 8, flexWrap: 'wrap' }]}>
                            {ev.meetingUrl && (
                              <Pressable
                                style={styles.secondaryBtn}
                                onPress={() => void Linking.openURL(ev.meetingUrl!)}
                              >
                                <Text style={styles.secondaryBtnText}>Join</Text>
                              </Pressable>
                            )}
                            <Pressable
                              style={styles.secondaryBtn}
                              onPress={() => void handleSaveEventReminder(selected, ev)}
                            >
                              <Text style={styles.secondaryBtnText}>Remind</Text>
                            </Pressable>
                            <Pressable
                              style={styles.primaryBtn}
                              onPress={() => void Linking.openURL(ev.calendarUrl)}
                            >
                              <Text style={styles.primaryBtnText}>Add to Calendar</Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>}
                  </View>
                )}

                {/* Quick Reply Box */}
                <View style={styles.card}>
                  <Pressable accessibilityRole="button" accessibilityState={{expanded:replyOpen}} onPress={()=>setReplyOpen(v=>!v)} style={[styles.rowBetween,{minHeight:44}]}>
                    <Text style={styles.secondaryBtnText}>Quick reply</Text>
                    <Text style={styles.meta}>{replyOpen?'Hide':quickReply?'Draft':'Write'}</Text>
                  </Pressable>
                  {replyOpen && <>
                  <Text style={styles.meta}>Reply from {selected.accountEmail}</Text>
                  <Text style={styles.address}>To {replyAddress(selected) || 'Choose recipient in Full editor'}</Text>
                  <TextInput
                    value={quickReply}
                    onChangeText={setQuickReply}
                    placeholder="Write a reply…"
                    placeholderTextColor={c.muted}
                    multiline
                    style={[
                      styles.input,
                      { height: 84, marginTop: 8, textAlignVertical: 'top' },
                    ]}
                  />
                  <View style={[styles.rowBetween, { marginTop: 8 }]}>
                    <Pressable
                      onPress={() =>
                        openCompose({
                          accountId: selected.accountId,
                          to: replyAddress(selected),
                          subject: selected.subject.startsWith('Re:')
                            ? selected.subject
                            : `Re: ${selected.subject}`,
                          body: quickReply,
                          threadId: selected.gmailThreadId,
                        })
                      }
                    >
                      <Text style={{ color: c.accent, fontSize: 15 }}>Full editor</Text>
                    </Pressable>
                    <Pressable
                      disabled={!quickReply.trim() || sending}
                      onPress={() => void handleQuickReply()}
                      style={[
                        styles.primaryBtn,
                        (!quickReply.trim() || sending) && { opacity: 0.4 },
                      ]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {sending ? 'Sending…' : 'Send'}
                      </Text>
                    </Pressable>
                  </View>
                  </>}
                </View>
              </ScrollView>
            )}
            {toast && <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
          </SafeAreaView>
        </Modal>

        {/* Snooze Sheet Modal */}
        <Modal
          visible={snoozeOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setSnoozeOpen(false)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setSnoozeOpen(false)}>
            <View style={styles.sheetCard}>
              <Text style={[styles.cardSubject, { marginBottom: 8 }]}>Snooze email</Text>
              {[
                { label: 'Later today', sub: '3h', hrs: 3 },
                { label: 'Tomorrow', sub: '1d', hrs: 24 },
                { label: 'In 3 days', sub: '3d', hrs: 72 },
                { label: 'Next week', sub: '7d', hrs: 168 },
              ].map((opt) => (
                <Pressable
                  key={opt.hrs}
                  style={styles.sheetRow}
                  onPress={() => {
                    setSnoozeOpen(false);
                    if (selected) {
                      const until = new Date(Date.now() + opt.hrs * 3600_000).toISOString();
                      void handleAction(selected.id, 'snooze', until);
                    }
                  }}
                >
                  <Text style={{ color: c.ink, fontSize: 14 }}>{opt.label}</Text>
                  <Text style={styles.meta}>{opt.sub}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>

        {/* Compose / Reply / Forward Modal */}
        <Modal
          visible={composeOpen}
          animationType="slide"
          onRequestClose={() => setComposeOpen(false)}
        >
          <SafeAreaView style={styles.root}>
            <View style={styles.header}>
              <Pressable onPress={() => setComposeOpen(false)}>
                <Text style={{ color: c.muted, fontSize: 13 }}>Cancel</Text>
              </Pressable>
              <Text style={styles.brand}>{replyThreadId ? 'Reply' : 'New Message'}</Text>
              <Pressable
                style={[styles.primaryBtn, sending && { opacity: 0.4 }]}
                disabled={sending}
                onPress={() => void handleSend()}
              >
                <Text style={styles.primaryBtnText}>{sending ? 'Sending…' : 'Send'}</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.detailPad}>
              <Text style={styles.sectionLabel}>From</Text>
              <Text style={styles.address}>{accounts.find(a=>a.id===fromAccountId)?.email}</Text>
              <View style={styles.chipRow}>
                {accounts.map((acc) => {
                  const active = (fromAccountId || accounts[0]?.id) === acc.id;
                  return (
                    <Pressable
                      key={acc.id}
                      disabled={!!replyThreadId} onPress={() => setFromAccountId(acc.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {acc.email}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                placeholder="To"
                placeholderTextColor={c.muted}
                value={to}
                onChangeText={setTo}
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <TextInput
                placeholder="Cc (optional)"
                placeholderTextColor={c.muted}
                value={cc}
                onChangeText={setCc}
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <TextInput
                placeholder="Subject"
                placeholderTextColor={c.muted}
                value={subject}
                onChangeText={setSubject}
                style={styles.input}
              />
              <TextInput
                placeholder="Write your email…"
                placeholderTextColor={c.muted}
                value={body}
                onChangeText={setBody}
                multiline
                style={[styles.input, { height: 220, textAlignVertical: 'top' }]}
              />
            </ScrollView>
            {toast && <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
          </SafeAreaView>
        </Modal>

        {/* Priority Rules Modal */}
        <Modal
          visible={rulesOpen}
          animationType="slide"
          onRequestClose={() => setRulesOpen(false)}
        >
          <SafeAreaView style={styles.root}>
            <View style={styles.header}>
              <Text style={styles.brand}>Priority Rules</Text>
              <Pressable accessibilityLabel="Close rules" onPress={() => setRulesOpen(false)} hitSlop={8}>
                <Icon name="x" size={18} color={c.ink} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.detailPad}>
              <View style={styles.card}>
                <Text style={[styles.cardSubject, { marginBottom: 8 }]}>Add a rule</Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      ['vip_sender', 'VIP email'],
                      ['vip_domain', 'VIP domain'],
                      ['keyword', 'Keywords'],
                    ] as [RuleType, string][]
                  ).map(([val, lbl]) => (
                    <Pressable
                      key={val}
                      onPress={() => setRuleType(val)}
                      style={[styles.chip, ruleType === val && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, ruleType === val && styles.chipTextActive]}>
                        {lbl}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={[styles.chipRow, { marginTop: 8 }]}>
                  {CATEGORIES.map((cat) => (
                    <Pressable
                      key={cat}
                      onPress={() => setRuleCategory(cat)}
                      style={[styles.chip, ruleCategory === cat && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          ruleCategory === cat && styles.chipTextActive,
                        ]}
                      >
                        {categoryLabel(cat)}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <TextInput
                  placeholder="Rule name (e.g. My Manager)"
                  placeholderTextColor={c.muted}
                  value={ruleLabel}
                  onChangeText={setRuleLabel}
                  style={[styles.input, { marginTop: 10 }]}
                />
                <View style={[styles.rowCenter, { gap: 8, marginTop: 8 }]}>
                  <TextInput
                    placeholder={
                      ruleType === 'vip_sender'
                        ? 'name@company.com'
                        : ruleType === 'vip_domain'
                          ? 'company.com'
                          : 'interview|offer|urgent'
                    }
                    placeholderTextColor={c.muted}
                    value={rulePattern}
                    onChangeText={setRulePattern}
                    autoCapitalize="none"
                    style={[styles.input, { flex: 1 }]}
                  />
                  <TextInput
                    placeholder="+35"
                    placeholderTextColor={c.muted}
                    value={ruleWeight}
                    onChangeText={setRuleWeight}
                    keyboardType="numeric"
                    style={[styles.input, { width: 64, textAlign: 'center' }]}
                  />
                </View>
                <Pressable
                  style={[styles.primaryBtnFull, { marginTop: 10 }]}
                  onPress={() => void handleAddRule()}
                >
                  <Text style={styles.primaryBtnText}>Save Rule</Text>
                </Pressable>
              </View>

              <Text style={styles.sectionLabel}>Active Rules ({rules.length})</Text>
              {rules.map((rule) => (
                <View key={rule.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View style={[styles.rowCenter, { gap: 6, flexWrap: 'wrap' }]}>
                        <Text style={{ color: c.ink, fontSize: 13, fontWeight: '600' }}>
                          {rule.label}
                        </Text>
                        <Text style={styles.catBadge}>{categoryLabel(rule.category)}</Text>
                        <Text style={styles.meta}>
                          {rule.weight >= 0 ? `+${rule.weight}` : rule.weight}
                        </Text>
                      </View>
                      <Text style={styles.meta} numberOfLines={2}>
                        {rule.pattern}
                      </Text>
                    </View>
                    <Pressable accessibilityLabel="Delete rule" onPress={() => void handleDeleteRule(rule.id)} hitSlop={8}>
                      <Icon name="trash-2" size={20} color={c.danger} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
            {toast && <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
          </SafeAreaView>
        </Modal>

        {/* Accounts Modal */}
        <Modal
          visible={accountsOpen}
          animationType="slide"
          onRequestClose={() => setAccountsOpen(false)}
        >
          <SafeAreaView style={styles.root}>
            <View style={styles.header}>
              <Text style={styles.brand}>Gmail Accounts</Text>
              <Pressable accessibilityLabel="Close accounts" onPress={() => setAccountsOpen(false)} hitSlop={8}>
                <Icon name="x" size={18} color={c.ink} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.detailPad}>
              <Pressable accessibilityRole="button" disabled={registeringPush} style={styles.secondaryBtn} onPress={async () => {
                setRegisteringPush(true);
                try {
                  Alert.alert('New mail notifications', await setupAndroidPushNotifications());
                } catch {
                  Alert.alert('New mail notifications', 'Check your Android notification settings and try again.');
                } finally {
                  setRegisteringPush(false);
                }
              }}><Text style={styles.secondaryBtnText}>{registeringPush ? 'Registering phone…' : 'Enable new mail notifications'}</Text></Pressable>
              <Text style={styles.meta}>Alerts show sender, subject and a short preview. Your Android lock screen settings control visibility.</Text>
              <Pressable accessibilityRole="button" disabled={registeringPush} style={styles.primaryBtnFull} onPress={()=>void manageAlerts(false)}>
                <Text style={styles.primaryBtnText}>Test notification</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={registeringPush} style={styles.secondaryBtn} onPress={()=>void manageAlerts(true)}>
                <Text style={styles.secondaryBtnText}>Disable alerts on this phone</Text>
              </Pressable>
              {accounts.map((acc) => (
                <View key={acc.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.ink, fontSize: 14, fontWeight: '600' }}>
                        {acc.label}
                      </Text>
                      <Text style={styles.meta}>
                        {acc.email}
                        {acc.lastSyncedAt
                          ? ` · synced ${formatRelativeTime(acc.lastSyncedAt)}`
                          : ' · never synced'}
                      </Text>
                      <Text style={styles.meta}>
                        {acc.syncStatus === 'syncing' ? 'Checking Gmail…' :
                          acc.syncStatus === 'error' ? acc.syncError || 'Sync needs attention' :
                          acc.lastSyncedAt ? 'Last Gmail sync completed' : 'Waiting for initial sync'}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel="Disconnect account" onPress={() => Alert.alert('Disconnect Gmail?',acc.email,[{text:'Cancel'},{text:'Disconnect',style:'destructive',onPress:()=>void handleDisconnectAccount(acc.id)}])}
                      hitSlop={8}
                    >
                      <Icon name="trash-2" size={20} color={c.danger} />
                    </Pressable>
                  </View>
                </View>
              ))}

              <Pressable
                style={styles.primaryBtnFull}
                onPress={() => void Linking.openURL(API_BASE_URL + '/?accounts=1')}
              >
                <Text style={styles.primaryBtnText}>Add Gmail Account on Web Portal</Text>
              </Pressable>
              <Text style={styles.meta}>
                New Gmail accounts are linked via Google OAuth on {API_BASE_URL} and appear here automatically on refresh.
              </Text>
            </ScrollView>
            {toast && <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
          </SafeAreaView>
        </Modal>

        {/* Toast Notification */}
        {toast && (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

// RN 0.76 supports CSS gradients on Android ahead of the TypeScript declaration.
// The solid background remains available when gradients are unsupported.
function sheen(from: string, to: string) {
  return { backgroundColor: to, experimental_backgroundImage: 'linear-gradient(165deg, '+from+', '+to+')' };
}

function makeStyles(c: ThemeColors) {
  const dark = c === darkColors;
  const primary = dark ? sheen('#ffffff','#dddddd') : sheen('#373737','#111111');
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.canvas },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
      paddingVertical: 7,
      backgroundColor: c.panel,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    brand: { color: c.ink, fontSize: 21, letterSpacing:-0.7, fontWeight: '800' },
    mast: {backgroundColor:'#101010',borderBottomWidth:0},
    logo: {backgroundColor:'#fff',width:31,height:31,borderRadius:10,marginLeft:7,alignItems:'center',justifyContent:'center'},
    inboxCap: {position:'absolute',top:0,right:0,left:0,height:101,backgroundColor:'#101010'},
    composeButton: sheen('#ffffff','#e4e4e4'),
    mailbox: {...sheen('#373737','#151515'),flexDirection:'row',alignItems:'center',gap:10,borderColor:'#444',borderWidth:1,borderRadius:17,padding:14,overflow:'hidden'},
    mailArc: {position:'absolute',width:174,height:63,top:-23,right:-56,borderRadius:90,transform:[{rotate:'-24deg'}],borderWidth:1,borderColor:'#ffffff33',...sheen('#ffffff03','#ffffff23')},
    hero:{height:235,alignItems:'center',justifyContent:'center',overflow:'hidden'},
    ribbon:{position:'absolute',top:21,width:'145%',height:128,borderRadius:130,transform:[{rotate:'-24deg'}],borderColor:'#ffffff55',borderWidth:1,...sheen('#ffffff04','#ffffff32')},
    seal:{...sheen('#555555','#202020'),width:94,height:94,borderRadius:28,borderWidth:1,borderColor:'#ffffff88',alignItems:'center',justifyContent:'center'},
    badge:{position:'absolute',right:-6,bottom:-5,width:34,height:34,borderRadius:17,backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},
    unlockPane:{flexGrow:1,backgroundColor:c.panel,borderTopLeftRadius:32,borderTopRightRadius:32,paddingHorizontal:24,paddingTop:34,paddingBottom:32,borderWidth:1,borderColor:c.line},
    unlockHeading:{color:c.ink,fontSize:30,fontWeight:'800',letterSpacing:-1},
    unlockHint:{fontSize:15,lineHeight:22,color:c.muted,marginTop:9,marginBottom:26},
    keyLabel:{fontSize:14,fontWeight:'600',color:c.ink},
    keyField:{flexDirection:'row',alignItems:'center',gap:9,backgroundColor:c.canvas,borderWidth:1,borderColor:c.control,borderRadius:15,paddingLeft:13,minHeight:54,marginTop:8},
    revealKey:{minHeight:48,justifyContent:'center',paddingHorizontal:12},
    errorRow:{flexDirection:'row',gap:8,marginTop:10},
    errorMessage:{color:c.ink,fontSize:14,lineHeight:20,fontWeight:'600',flex:1},
    unlockButton:{...primary,flexDirection:'row',gap:10,minHeight:53,padding:12,marginTop:20,borderRadius:15,alignItems:'center',justifyContent:'center'},
    keyHelp:{textAlign:'center',marginTop:'auto',paddingTop:38,fontSize:12,color:c.muted},
    mailboxIcon: {width:36,height:36,borderRadius: 12,alignItems:'center',justifyContent:'center',backgroundColor:'#ffffff24'},
    mailboxTitle: {fontSize:16,fontWeight:'700',color:'#ffffff'},
    syncText: {fontSize:12,color:'#ededed',marginTop:3},
    filters: {flexDirection:'row',borderBottomWidth:1,borderBottomColor:c.line},
    filter: {flex:1,minHeight:44,borderBottomWidth:3,borderBottomColor:'transparent',alignItems:'center',justifyContent:'center'},
    avatar: {height:38,width:38,borderRadius:19,alignItems:'center',justifyContent:'center'},
    recipient: {color:c.accent,fontSize:13,fontWeight:'600',marginTop:2},
    quickAction: {flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,minHeight:44,paddingHorizontal:10,borderRadius: 12,backgroundColor:c.panel,borderWidth:1,borderColor:c.line},
    actionText: {color:c.accent,fontWeight:'600',fontSize:13},
    toolText: {fontSize:11,fontWeight:'600',color:'#fff'},
    toolButton: {minWidth:44,minHeight:46,paddingVertical:5,paddingHorizontal:7,gap:3,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:'#ffffff0d',borderWidth:1,borderColor:'#ffffff22'},
    address: {color:c.accent,fontSize:15,fontWeight:'700',flexShrink:1},
    accountBar: {flexDirection:'row',alignItems:'center',gap:10,padding:12,borderRadius: 12,backgroundColor:c.accentSoft,borderWidth:1,borderColor:c.accent},
    searchBar: {flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:12,minHeight:46,borderRadius: 12,borderWidth:1,borderColor:c.line,backgroundColor:c.panel},
    searchInput: { flex: 1, color: c.ink, fontSize: 16, paddingVertical: 2 },
    listHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: c.panel,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    subHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    viewTitle: { flexShrink:1, color: c.ink, fontSize: 32, letterSpacing:-1, fontWeight: '800' },
    metaCount: { color: c.muted, fontSize: 12 },
    filterPill: {
      marginLeft: 8,
      backgroundColor: c.elevated,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    filterPillText: { color: c.ink, fontSize: 11, fontWeight: '500' },
    primaryBtn: {
      ...primary,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 12,
      minHeight: 44, justifyContent:'center',alignItems:'center',
    },
    primaryBtnFull: {
      ...primary,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 12,
      alignItems: 'center',
      minHeight: 44, justifyContent:'center',
    },
    primaryBtnText: { color: c.accentText, fontSize: 15, lineHeight:20, letterSpacing:-0.15, fontWeight: '600' },
    secondaryBtn: {
      borderWidth: 1,
      borderColor: c.control,
      backgroundColor: c.panel,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      alignSelf: 'flex-start',
      minHeight: 44, justifyContent:'center',alignItems:'center',
    },
    secondaryBtnText: { color: c.accent, fontSize: 15, lineHeight:20, letterSpacing:-0.15, fontWeight: '500' },
    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    emptyCard: {
      backgroundColor: c.panel,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 12,
      padding: 20,
      width: '100%',
    },
    emptyTitle: { color: c.ink, fontSize: 23, fontWeight: '600' },
    emptyDesc: { color: c.muted, fontSize: 13, lineHeight: 20, marginTop: 6 },
    emptyText: { color: c.muted, textAlign: 'center', marginTop: 32, fontSize: 13 },
    listPad: { padding: 12, gap: 10 },
    threadListPad: { padding:12,gap:10,paddingBottom:24 },
    detailPad: { padding: 14, gap: 12, paddingBottom: 32 },
    card: {
      backgroundColor: c.panel,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 12,
      padding: 13,
    },
    threadRow: {
      backgroundColor:c.panel, borderWidth:1, borderColor:c.line, borderRadius: 16,
      paddingHorizontal:14, paddingTop:14, paddingBottom:12,
      shadowColor:'#000', shadowOpacity:0.06, shadowOffset:{width:0,height:1}, shadowRadius:3, elevation:1,
    },
    threadFooter: {
      flexDirection: 'row', flexWrap:'wrap', gap:6,
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
    },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    rowBetweenTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    rowCenter: { flexDirection: 'row', alignItems: 'center' },
    unreadDot: { position:'absolute',bottom:0,right:-1,width:12,height:12,borderRadius:6,borderWidth:2,borderColor:c.panel,backgroundColor:c.accent },
    sender: { color: c.ink, fontWeight:'500', fontSize: 16, lineHeight:21, letterSpacing:-0.2, flex: 1 },
    timeText: { color: c.muted, fontSize: 12, lineHeight:18, fontVariant:['tabular-nums'], marginLeft: 8 },
    impBadge: {
      backgroundColor: c.accentSoft,
      color: c.accent,
      fontSize: 12,
      fontWeight: '600',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      overflow: 'hidden',
    },
    catBadge: {
      backgroundColor: c.elevated,
      color: c.ink,
      borderWidth: 1,
      borderColor: c.line,
      fontSize: 12,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 4,
      overflow: 'hidden',
    },
    cardSubject: { color: c.ink, fontSize: 16, lineHeight:21, letterSpacing:-0.2, fontWeight: '500', marginTop: 4 },
    snippet: { color: c.muted, fontSize: 14, lineHeight:20, marginTop: 4 },
    meta: { color: c.muted, fontSize: 13, marginTop: 2 },
    metaInline: { color: c.muted, fontSize: 11 },
    sectionLabel: { color: c.muted, fontSize: 15, fontWeight: '600' },
    sectionLink: { color: c.ink, fontSize: 14, fontWeight: '600' },
    detailTitle: { color: c.ink, fontSize: 24, fontWeight: '700', lineHeight: 31 },
    bodyText: { color: c.ink, fontSize: 16, lineHeight: 22, marginTop: 10 },
    msgHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      paddingBottom: 8,
    },
    eventInner: {
      backgroundColor: c.elevated,
      borderRadius: 12,
      padding: 10,
    },
    attSection: {
      borderTopWidth: 1,
      borderTopColor: c.line,
      marginTop: 12,
      paddingTop: 10,
    },
    attRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: c.elevated,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    input: {
      backgroundColor: c.canvas,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 12,
      color: c.ink,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      borderWidth: 1,
      borderColor: c.control,
      backgroundColor: c.canvas,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
      minHeight: 44, justifyContent:'center',alignItems:'center',
    },
    chipActive: { backgroundColor: c.accent, borderColor: c.accent },
    chipText: { color: c.muted, fontSize: 14, fontWeight: '500' },
    chipTextActive: { color: c.accentText },
    drawerBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: c.overlay,
      zIndex: 50,
    },
    drawerPanel: {
      width: 280,
      height: '100%',
      backgroundColor: c.panel,
      borderRightWidth: 1,
      borderRightColor: c.line,
    },
    drawerBrandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    drawerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      marginVertical: 1,
      minHeight: 44,
    },
    drawerItemActive: { backgroundColor: c.accentSoft },
    drawerItemText: { color: c.muted, fontSize: 16, lineHeight:22, letterSpacing:-0.15, flex: 1 },
    drawerBadge: { color: c.muted, fontSize: 11 },
    drawerSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingTop: 18,
      paddingBottom: 6,
    },
    accountDot: { borderWidth:1, borderColor:c.control, width: 8, height: 8, borderRadius: 4, backgroundColor: c.ink },
    accountEmailSub: { color: c.muted, fontSize: 13 },
    drawerFooter: {
      borderTopWidth: 1,
      borderTopColor: c.line,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    sheetCard: {
      backgroundColor: c.panel,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      padding: 18,
      borderTopWidth: 1,
      borderColor: c.line,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    toast: {
      position: 'absolute',
      bottom: 20,
      alignSelf: 'center',
      backgroundColor: c.ink,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
    },
    toastText: { color: c.panel, fontSize: 12, fontWeight: '500' },
  });
}
