import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { userApi } from '../../api/client';
import { AppNotification, NotificationsResponse, NotificationType, NotificationTriggerType } from '../../types';
import { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const GREEN = { bg: '#E3EFE5', fg: '#006239' };
const AMBER = { bg: '#FFF1C9', fg: '#9A6200' };
const RED = { bg: '#FCE4E1', fg: '#B42318' };
const BLUE = { bg: '#E4ECF7', fg: '#2F5D9E' };

function notifIcon(type: NotificationType): { name: keyof typeof Ionicons.glyphMap; tone: { bg: string; fg: string } } {
  switch (type) {
    case NotificationType.QUESTION_APPROVED:       return { name: 'checkmark', tone: GREEN };
    case NotificationType.QUESTION_REJECTED:       return { name: 'close', tone: RED };
    case NotificationType.QUESTION_HELD:           return { name: 'time-outline', tone: AMBER };
    case NotificationType.QUESTION_INFO_REQUESTED: return { name: 'information-circle-outline', tone: BLUE };
    case NotificationType.REWARD_CREDITED:         return { name: 'cash-outline', tone: AMBER };
    case NotificationType.WITHDRAWAL_APPROVED:     return { name: 'card-outline', tone: AMBER };
    case NotificationType.WITHDRAWAL_REJECTED:     return { name: 'card-outline', tone: RED };
    case NotificationType.REPORT_REPLY:            return { name: 'chatbubble-outline', tone: BLUE };
    case NotificationType.REPORT_CLOSED:           return { name: 'checkmark', tone: GREEN };
    case NotificationType.ACCOUNT_SUSPENDED:       return { name: 'alert-circle-outline', tone: AMBER };
    case NotificationType.ACCOUNT_BANNED:          return { name: 'shield-outline', tone: RED };
    default:                                       return { name: 'notifications-outline', tone: GREEN };
  }
}

function isToday(iso: string): boolean {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

function stamp(iso: string): string {
  const d = new Date(iso);
  if (isToday(iso)) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  const days = (Date.now() - d.getTime()) / 86_400_000;
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

type Row = { kind: 'header'; key: string; label: string } | { kind: 'item'; key: string; item: AppNotification };

// ─── Screen ───────────────────────────────────────────────────────────────────

export function NotificationScreen() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const c = theme.colors;
  const navigation = useNavigation<Nav>();

  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetch = useCallback(async (page = 1) => {
    try {
      const res = await userApi.getNotifications({ page, limit: 20 });
      const body = res.data as NotificationsResponse;
      setData((prev) => {
        if (!prev || page === 1) return body;
        return { ...body, notifications: [...prev.notifications, ...body.notifications] };
      });
    } catch {
      // surface error gracefully
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => { fetch(1); }, [fetch]);

  const onRefresh = () => { setRefreshing(true); fetch(1); };

  const onEndReached = () => {
    if (!data || loadingMore) return;
    const totalLoaded = data.notifications.length;
    if (totalLoaded >= data.total) return;
    setLoadingMore(true);
    fetch(Math.ceil(totalLoaded / 20) + 1);
  };

  const handleMarkAllRead = async () => {
    try {
      await userApi.markAllNotificationsRead();
      setData((prev) => prev ? { ...prev, unread: 0, notifications: prev.notifications.map((n) => ({ ...n, isRead: true })) } : prev);
    } catch {}
  };

  const openTarget = (item: AppNotification) => {
    if (item.triggerType === NotificationTriggerType.QUESTION && item.data?.questionId) {
      navigation.navigate('QuestionDetail', { questionId: String(item.data.questionId) });
    } else if (item.triggerType === NotificationTriggerType.WITHDRAW && item.data?.withdrawalId) {
      navigation.navigate('TransactionDetail', {
        withdrawalId: String(item.data.withdrawalId),
        initialStatus: item.data.status as string | undefined,
        initialReason: item.data.reason as string | undefined,
      });
    } else if (item.triggerType === NotificationTriggerType.REPORT && item.data?.reportId) {
      navigation.navigate('ReportDetail', { reportId: String(item.data.reportId) });
    }
  };

  const onPressItem = async (item: AppNotification) => {
    if (item.isRead) {
      openTarget(item);
      return;
    }
    try {
      await userApi.markNotificationRead(item.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              unread: Math.max(0, prev.unread - 1),
              notifications: prev.notifications.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
            }
          : prev,
      );
      openTarget(item);
    } catch {}
  };

  const rows = useMemo<Row[]>(() => {
    const list = data?.notifications ?? [];
    const today = list.filter((n) => isToday(n.createdAt));
    const earlier = list.filter((n) => !isToday(n.createdAt));
    const out: Row[] = [];
    if (today.length) {
      out.push({ kind: 'header', key: 'h-today', label: 'TODAY' });
      today.forEach((item) => out.push({ kind: 'item', key: item.id, item }));
    }
    if (earlier.length) {
      out.push({ kind: 'header', key: 'h-earlier', label: 'EARLIER' });
      earlier.forEach((item) => out.push({ kind: 'item', key: item.id, item }));
    }
    return out;
  }, [data]);

  const renderRow = ({ item: row }: { item: Row }) => {
    if (row.kind === 'header') {
      return <Text style={[styles.sectionLabel, { color: c.textSecondary }]}>{row.label}</Text>;
    }
    const n = row.item;
    const icon = notifIcon(n.notificationType);
    return (
      <TouchableOpacity
        onPress={() => onPressItem(n)}
        activeOpacity={0.7}
        style={[styles.item, { backgroundColor: n.isRead ? 'transparent' : c.surface, borderBottomColor: c.border }]}
      >
        <View style={[styles.iconWrap, { backgroundColor: icon.tone.bg }]}>
          <Ionicons name={icon.name} size={18} color={icon.tone.fg} />
        </View>
        <View style={styles.itemContent}>
          <View style={styles.itemHeader}>
            <Text style={[styles.itemTitle, { color: c.text }]} numberOfLines={2}>{n.title}</Text>
            <Text style={[styles.itemTime, { color: c.textSecondary }]}>{stamp(n.createdAt)}</Text>
          </View>
          <Text style={[styles.itemBody, { color: c.textSecondary }]}>{n.body}</Text>
        </View>
        {!n.isRead && <View style={[styles.unreadDot, { backgroundColor: c.primary }]} />}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.topBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.topBarTitle, { color: c.text }]} numberOfLines={1}>{t('notifications.title')}</Text>
        {data && data.unread > 0 ? (
          <TouchableOpacity onPress={handleMarkAllRead} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.markAllText, { color: c.primary }]}>{t('notifications.markAllRead')}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {loading ? (
        <View style={styles.loadingWrap}><ActivityIndicator size="large" color={c.primary} /></View>
      ) : (
        <FlatList
          data={rows}
          renderItem={renderRow}
          keyExtractor={(r) => r.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="notifications-outline" size={56} color={c.textTertiary} />
              <Text style={[styles.emptyTitle, { color: c.text }]}>{t('notifications.emptyTitle')}</Text>
              <Text style={[styles.emptySubtitle, { color: c.textSecondary }]}>{t('notifications.emptySubtitle')}</Text>
            </View>
          }
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.textSecondary} />}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 14 },
  backBtn: { width: 26, alignItems: 'flex-start' },
  topBarTitle: { flex: 1, fontSize: 20, fontWeight: '800' },
  markAllText: { fontSize: 14, fontWeight: '800' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 32, flexGrow: 1 },
  sectionLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  iconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemContent: { flex: 1, gap: 4 },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  itemTime: { fontSize: 12 },
  itemBody: { fontSize: 14, lineHeight: 20 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  emptySubtitle: { fontSize: 14 },
});
