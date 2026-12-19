import React, { useCallback, useEffect, useState } from 'react';
import {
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
import {
  fetchDashboard,
  MobileAccount,
  MobileReminder,
  MobileThread,
  performThreadAction,
  sendMail,
  setRuntimeAccessKey,
} from './src/api';
import { setupAndroidPushNotifications } from './src/notifications';
import { colors } from './src/theme';

type Tab = 'priority' | 'unified' | 'reminders' | 'accounts';

export default function App() {
  const [tab, setTab] = useState<Tab>('unified');
  const [connected, setConnected] = useState(false);
  const [needsKey, setNeedsKey] = useState(false);
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [accounts, setAccounts] = useState<MobileAccount[]>([]);
  const [threads, setThreads] = useState<MobileThread[]>([]);
  const [reminders, setReminders] = useState<MobileReminder[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [selected, setSelected] = useState<MobileThread | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [fromAccountId, setFromAccountId] = useState('');

  const load = useCallback(async () => {
    const view = tab === 'priority' ? 'priority' : 'unified';
    const data = await fetchDashboard(view);
    setConnected(data.connected);
    setNeedsKey(Boolean(data.needsKey));
    setAccounts(data.accounts);
    setThreads(data.threads);
    setReminders(data.reminders);
    if (!fromAccountId && data.accounts[0]) {
      setFromAccountId(data.accounts[0].id);
    }
  }, [tab, fromAccountId]);

  useEffect(() => {
    void load();
    void setupAndroidPushNotifications();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const handleArchive = async (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
    setSelected(null);
    await performThreadAction(id, 'archive');
  };

  const handleSend = async () => {
    if (!to.trim() || !subject.trim() || !body.trim()) return;
    const ok = await sendMail({
      accountId: fromAccountId || accounts[0]?.id || '',
      to: to.trim(),
      subject: subject.trim(),
      body,
      threadId: selected?.gmailThreadId,
    });
    if (ok) {
      setComposeOpen(false);
      setTo('');
      setSubject('');
      setBody('');
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />

        <View style={styles.header}>
          <Text style={styles.brand}>MailPulse</Text>
          <Pressable
            disabled={accounts.length === 0}
            style={[styles.primaryBtn, accounts.length === 0 && { opacity: 0.35 }]}
            onPress={() => setComposeOpen(true)}
          >
            <Text style={styles.primaryBtnText}>Compose</Text>
          </Pressable>
        </View>

        {!connected ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {needsKey ? 'Unlock MailPulse' : 'Connect your Gmail accounts'}
              </Text>
              <Text style={styles.emptyDesc}>
                {needsKey
                  ? 'Enter your MailPulse access key to load your synced Gmail accounts.'
                  : 'Connect your real Gmail accounts on the web app first, then pull to refresh.'}
              </Text>
              {needsKey && (
                <View style={{ marginTop: 12, gap: 10 }}>
                  <TextInput
                    secureTextEntry
                    placeholder="Access key"
                    placeholderTextColor={colors.muted}
                    value={accessKeyInput}
                    onChangeText={setAccessKeyInput}
                    style={styles.input}
                  />
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() => {
                      setRuntimeAccessKey(accessKeyInput);
                      void load();
                    }}
                  >
                    <Text style={[styles.primaryBtnText, { textAlign: 'center', paddingVertical: 4 }]}>
                      Unlock
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        ) : tab === 'reminders' ? (
          <FlatList
            data={reminders}
            keyExtractor={(item) => item.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            contentContainerStyle={styles.listPad}
            ListEmptyComponent={<Text style={styles.emptyText}>No reminders yet.</Text>}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Text style={styles.cardSubject}>{item.title}</Text>
                <Text style={styles.meta}>{new Date(item.dueAt).toLocaleString()}</Text>
                {item.meetingUrl && (
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => void Linking.openURL(item.meetingUrl!)}
                  >
                    <Text style={styles.secondaryBtnText}>Join meeting</Text>
                  </Pressable>
                )}
              </View>
            )}
          />
        ) : tab === 'accounts' ? (
          <ScrollView contentContainerStyle={styles.listPad}>
            {accounts.map((acc) => (
              <View key={acc.id} style={styles.card}>
                <Text style={styles.cardSubject}>{acc.label}</Text>
                <Text style={styles.meta}>{acc.email}</Text>
              </View>
            ))}
            <Text style={styles.hint}>
              Add or remove Gmail accounts from the web app. Mobile stays in sync automatically.
            </Text>
          </ScrollView>
        ) : (
          <FlatList
            data={threads}
            keyExtractor={(item) => item.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            contentContainerStyle={styles.listPad}
            ListEmptyComponent={<Text style={styles.emptyText}>No emails here.</Text>}
            renderItem={({ item }) => (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sender} numberOfLines={1}>
                    {item.fromName || item.fromEmail}
                  </Text>
                  {item.priorityTier === 'P1' && (
                    <Text style={styles.impBadge}>Important</Text>
                  )}
                </View>
                <Text
                  style={[styles.cardSubject, item.isUnread && { fontWeight: '700' }]}
                  numberOfLines={2}
                >
                  {item.subject}
                </Text>
                <Text style={styles.snippet} numberOfLines={2}>
                  {item.snippet}
                </Text>
                <Text style={styles.meta}>{item.accountLabel}</Text>
              </Pressable>
            )}
          />
        )}

        <View style={styles.navBar}>
          {(
            [
              ['priority', 'Important'],
              ['unified', 'Inbox'],
              ['reminders', 'Reminders'],
              ['accounts', 'Accounts'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <Pressable key={id} style={styles.navBtn} onPress={() => setTab(id)}>
              <Text
                style={[
                  styles.navLabel,
                  tab === id && { color: colors.ink, fontWeight: '700' },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
          <SafeAreaView style={styles.root}>
            <View style={styles.header}>
              <Pressable onPress={() => setSelected(null)}>
                <Text style={{ color: colors.ink, fontWeight: '600' }}>← Back</Text>
              </Pressable>
              <View style={styles.rowCenter}>
                <Pressable
                  style={[styles.secondaryBtn, { marginRight: 8 }]}
                  onPress={() => selected && void handleArchive(selected.id)}
                >
                  <Text style={styles.secondaryBtnText}>Archive</Text>
                </Pressable>
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() => {
                    if (!selected) return;
                    setFromAccountId(selected.accountId);
                    setTo(selected.fromEmail);
                    setSubject(`Re: ${selected.subject}`);
                    setComposeOpen(true);
                  }}
                >
                  <Text style={styles.primaryBtnText}>Reply</Text>
                </Pressable>
              </View>
            </View>
            {selected && (
              <ScrollView contentContainerStyle={styles.detailPad}>
                <Text style={styles.detailTitle}>{selected.subject}</Text>
                <Text style={styles.meta}>
                  From: {selected.fromName} ({selected.fromEmail})
                </Text>
                <Text style={styles.meta}>Account: {selected.accountEmail}</Text>

                {selected.extractedEvents.map((ev, idx) => (
                  <View key={idx} style={styles.eventBox}>
                    <Text style={styles.cardSubject}>{ev.displayLabel}</Text>
                    <View style={[styles.rowCenter, { marginTop: 8 }]}>
                      {ev.meetingUrl && (
                        <Pressable
                          style={[styles.secondaryBtn, { marginRight: 8 }]}
                          onPress={() => void Linking.openURL(ev.meetingUrl!)}
                        >
                          <Text style={styles.secondaryBtnText}>Join</Text>
                        </Pressable>
                      )}
                      <Pressable
                        style={styles.primaryBtn}
                        onPress={() => void Linking.openURL(ev.calendarUrl)}
                      >
                        <Text style={styles.primaryBtnText}>Add to Calendar</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}

                <View style={styles.card}>
                  <Text style={styles.bodyText}>{selected.bodyText || selected.snippet}</Text>
                </View>
              </ScrollView>
            )}
          </SafeAreaView>
        </Modal>

        <Modal visible={composeOpen} animationType="slide" onRequestClose={() => setComposeOpen(false)}>
          <SafeAreaView style={styles.root}>
            <View style={styles.header}>
              <Pressable onPress={() => setComposeOpen(false)}>
                <Text style={{ color: colors.muted }}>Cancel</Text>
              </Pressable>
              <Text style={styles.brand}>New Email</Text>
              <Pressable style={styles.primaryBtn} onPress={() => void handleSend()}>
                <Text style={styles.primaryBtnText}>Send</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.detailPad}>
              <TextInput
                placeholder="To"
                placeholderTextColor={colors.muted}
                value={to}
                onChangeText={setTo}
                style={styles.input}
                autoCapitalize="none"
              />
              <TextInput
                placeholder="Subject"
                placeholderTextColor={colors.muted}
                value={subject}
                onChangeText={setSubject}
                style={styles.input}
              />
              <TextInput
                placeholder="Write message…"
                placeholderTextColor={colors.muted}
                value={body}
                onChangeText={setBody}
                multiline
                style={[styles.input, { height: 220, textAlignVertical: 'top' }]}
              />
            </ScrollView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.panel,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  brand: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  primaryBtnText: { color: colors.accentText, fontSize: 12, fontWeight: '600' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  secondaryBtnText: { color: colors.ink, fontSize: 12 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 20,
    width: '100%',
  },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  emptyDesc: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 6 },
  emptyText: { color: colors.muted, textAlign: 'center', marginTop: 40, fontSize: 13 },
  listPad: { padding: 12, gap: 10 },
  detailPad: { padding: 16, gap: 12 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 14,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  sender: { color: colors.muted, fontSize: 12, maxWidth: 220 },
  impBadge: {
    backgroundColor: colors.ink,
    color: colors.panel,
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  cardSubject: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: 4 },
  snippet: { color: colors.muted, fontSize: 12, marginTop: 3 },
  meta: { color: colors.muted, fontSize: 11, marginTop: 6 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  detailTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  bodyText: { color: colors.ink, fontSize: 14, lineHeight: 22 },
  eventBox: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.elevated,
    borderRadius: 10,
    padding: 12,
  },
  input: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    color: colors.ink,
    padding: 12,
    fontSize: 14,
  },
  navBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: 12,
  },
  navBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navLabel: { color: colors.muted, fontSize: 12 },
});
