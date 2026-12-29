import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { userApi } from '../../api/client';
import type { LeaderboardEntry, LeaderboardResponse } from '../../types';

const DARK = '#0B3B27';
const AMBER = '#F2B544';
const PAGE = 5;

function getInitials(name?: string) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

const BADGE: Record<number, { bg: string; fg: string }> = {
  1: { bg: AMBER, fg: '#2B1D00' },
  2: { bg: '#C9CCC5', fg: '#14201A' },
  3: { bg: '#D9A06A', fg: '#2B1100' },
};

function PodiumSlot({ entry, rank, size, base }: { entry?: LeaderboardEntry; rank: 1 | 2 | 3; size: number; base: number }) {
  const { t } = useTranslation();
  if (!entry) return <View style={{ flex: 1 }} />;
  return (
    <View style={styles.slot}>
      <View>
        <View style={[styles.podiumAvatar, { width: size, height: size, borderRadius: size / 2, borderColor: rank === 1 ? AMBER : '#D9D4C2' }]}>
          <Text style={[styles.podiumInitials, { fontSize: size / 3.4 }]}>{getInitials(entry.name)}</Text>
        </View>
        <View style={[styles.rankBadge, { backgroundColor: BADGE[rank].bg }]}>
          <Text style={[styles.rankBadgeText, { color: BADGE[rank].fg }]}>{rank}</Text>
        </View>
      </View>
      <Text style={styles.podiumName} numberOfLines={1}>{entry.name}</Text>
      <Text style={styles.podiumSub}>{t('pagesUi.approvedCount', { count: entry.totalQuestions })}</Text>
      <View style={[styles.podiumBase, { height: base }]} />
    </View>
  );
}

export function LeaderboardScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  const [response, setResponse] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await userApi.getLeaderboard({ limit: 100 });
      setResponse(res.data as LeaderboardResponse);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchLeaderboard(); }, [fetchLeaderboard]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLeaderboard();
  }, [fetchLeaderboard]);

  const entries = response?.entries ?? [];
  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);
  const yourEntry = useMemo<LeaderboardEntry | null>(() => {
    if (!response?.userRank) return null;
    return entries.find((e) => e.isCurrentUser) ?? {
      rank: response.userRank, userId: 'me', name: '', totalQuestions: response.userTotalQuestions ?? 0, medal: null, isCurrentUser: true,
    };
  }, [response, entries]);

  const renderRow = ({ item }: { item: LeaderboardEntry }) => (
    <View style={[styles.row, { borderBottomColor: c.border }, item.isCurrentUser && { backgroundColor: '#E3EFE5' }]}>
      <Text style={[styles.rowRank, { color: c.textSecondary }]}>#{item.rank}</Text>
      <View style={styles.rowAvatar}><Text style={styles.rowInitials}>{getInitials(item.name)}</Text></View>
      <Text style={[styles.rowName, { color: c.text }]} numberOfLines={1}>{item.name}</Text>
      {item.isCurrentUser && <View style={[styles.youTag, { backgroundColor: c.primary }]}><Text style={styles.youText}>{t('pagesUi.you')}</Text></View>}
      <Text style={[styles.rowScore, { color: c.text }]}>{item.totalQuestions}</Text>
    </View>
  );

  const header = (
    <View>
      <View style={styles.podiumWrap}>
        {top3.length === 0 ? (
          <Text style={styles.emptyDark}>{t('leaderboard.emptyTitle')}</Text>
        ) : (
          <View style={styles.podiumRow}>
            <PodiumSlot entry={top3[1]} rank={2} size={64} base={64} />
            <PodiumSlot entry={top3[0]} rank={1} size={78} base={100} />
            <PodiumSlot entry={top3[2]} rank={3} size={64} base={44} />
          </View>
        )}
      </View>

      {yourEntry && (
        <View style={[styles.yourCard, { borderColor: c.primary, backgroundColor: '#E3EFE5' }]}>
          <Text style={[styles.rowRank, { color: c.textSecondary }]}>#{yourEntry.rank}</Text>
          <View style={styles.rowAvatar}><Text style={styles.rowInitials}>{getInitials(yourEntry.name || t('pagesUi.you'))}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowName, { color: '#14201A' }]}>{yourEntry.name || t('pagesUi.you')}</Text>
            <Text style={[styles.rowSub, { color: c.textSecondary }]}>{t('pagesUi.approvedCount', { count: yourEntry.totalQuestions })}</Text>
          </View>
          <View style={[styles.youTag, { backgroundColor: c.primary }]}><Text style={styles.youText}>{t('pagesUi.you')}</Text></View>
        </View>
      )}

      <View style={styles.listHead}>
        <Text style={[styles.listHeadLabel, { color: c.textSecondary }]}>{t('pagesUi.allParticipantsCaps')}</Text>
        {!!response?.total && <Text style={[styles.rowSub, { color: c.textSecondary }]}>{t('pagesUi.competing', { count: response.total })}</Text>}
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color="#F1F5EE" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>{t('leaderboard.title')}</Text>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}><ActivityIndicator size="large" color={c.primary} /></View>
      ) : (
        <FlatList
          data={rest.slice(0, shown)}
          keyExtractor={(item) => item.userId}
          renderItem={renderRow}
          ListHeaderComponent={header}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
          ListFooterComponent={
            shown < rest.length ? (
              <TouchableOpacity
                onPress={() => setShown((s) => s + PAGE)}
                style={[styles.loadMore, { borderColor: c.border, backgroundColor: c.surface }]}
              >
                <Text style={[styles.loadMoreText, { color: c.text }]}>{t('notifications.loadMore')}</Text>
              </TouchableOpacity>
            ) : null
          }
          contentContainerStyle={{ paddingBottom: 32 }}
          style={{ backgroundColor: c.background }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DARK },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: DARK },
  topBarTitle: { color: '#F1F5EE', fontSize: 20, fontWeight: '800' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  podiumWrap: { backgroundColor: DARK, paddingHorizontal: 16, paddingTop: 12 },
  podiumRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  emptyDark: { color: '#C4D6CA', textAlign: 'center', paddingVertical: 48 },
  slot: { flex: 1, alignItems: 'center' },
  podiumAvatar: { backgroundColor: '#F1F5EE', borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  podiumInitials: { color: DARK, fontWeight: '800' },
  rankBadge: { position: 'absolute', bottom: -8, alignSelf: 'center', width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rankBadgeText: { fontSize: 11, fontWeight: '800' },
  podiumName: { marginTop: 14, color: '#fff', fontSize: 14, fontWeight: '800', maxWidth: '100%' },
  podiumSub: { color: '#C4D6CA', fontSize: 11, marginTop: 2 },
  podiumBase: { marginTop: 10, width: '100%', backgroundColor: 'rgba(255,255,255,0.1)', borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  yourCard: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, padding: 12, borderRadius: 12, borderWidth: 2 },
  listHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 },
  listHeadLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowRank: { width: 40, fontSize: 14, fontWeight: '800' },
  rowAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EFEDE4', alignItems: 'center', justifyContent: 'center' },
  rowInitials: { fontSize: 13, fontWeight: '800', color: '#14201A' },
  rowName: { flex: 1, fontSize: 15, fontWeight: '800' },
  rowSub: { fontSize: 12 },
  rowScore: { fontSize: 15, fontWeight: '800' },
  youTag: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  youText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  loadMore: { marginHorizontal: 16, marginTop: 16, height: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { fontSize: 15, fontWeight: '800' },
});
