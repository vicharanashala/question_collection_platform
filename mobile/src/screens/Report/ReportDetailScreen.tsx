import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { reportsApi } from '../../api/client';
import type { Report } from '../../api/client';

const PILL: Record<string, { bg: string; fg: string }> = {
  open: { bg: '#FFF1C9', fg: '#6E4700' },
  in_progress: { bg: '#FFF1C9', fg: '#6E4700' },
  resolved: { bg: '#DCEFE0', fg: '#00552F' },
  closed: { bg: '#EFEDE4', fg: '#3F4943' },
};

function ticketNo(id: string): string {
  return `#T-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`;
}

interface Props {
  route: { params: { reportId: string } };
  navigation: { goBack: () => void };
}

export function ReportDetailScreen({ route, navigation }: Props) {
  const { reportId } = route.params;
  const { theme } = useTheme();
  const c = theme.colors;
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { user } = useAuth();

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    reportsApi
      .getMyReport(reportId)
      .then(({ data }) => { if (alive) setReport(data as Report); })
      .catch(() => { if (alive) showToast(t('report.loadError'), 'error'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId]);

  const replies = report?.replies ?? [];
  const replied = !!report && replies.length > 0 && report.status === 'open';
  const pill = report ? (replied ? PILL.resolved : PILL[report.status] ?? PILL.closed) : PILL.closed;
  const email = (user as { email?: string } | null)?.email;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.topBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.topBarTitle, { color: c.text }]}>{t('pagesUi.ticketTitle')}</Text>
      </View>

      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={c.primary} /></View>
      ) : !report ? (
        <View style={styles.centered}><Text style={{ color: c.textSecondary }}>{t('report.reportNotFound')}</Text></View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: c.textSecondary }]}>
                {ticketNo(report.id)} · {t('pagesUi.submittedOn', { date: new Date(report.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) })}
              </Text>
              <View style={[styles.pill, { backgroundColor: pill.bg }]}>
                <View style={[styles.dot, { backgroundColor: pill.fg }]} />
                <Text style={[styles.pillText, { color: pill.fg }]}>{replied ? t('pagesUi.replied') : t(`report.status.${report.status}`)}</Text>
              </View>
            </View>

            <Text style={[styles.title, { color: c.text }]}>{report.title}</Text>

            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={[styles.cardLabel, { color: c.textSecondary }]}>{t('pagesUi.descriptionCaps')}</Text>
              <Text style={[styles.cardBody, { color: c.text }]}>{report.description}</Text>
            </View>

            <Text style={[styles.section, { color: c.textSecondary }]}>{t('pagesUi.repliesCaps')}</Text>
            {replies.length === 0 ? (
              <Text style={{ color: c.textSecondary, fontSize: 14 }}>{t('report.noRepliesYet')}</Text>
            ) : (
              replies.map((r) => (
                <View key={r.id} style={styles.replyRow}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>AD</Text></View>
                  <View style={[styles.reply, { backgroundColor: c.surface, borderColor: c.border }]}>
                    <View style={styles.replyHead}>
                      <Text style={[styles.replyName, { color: c.text }]}>{t('pagesUi.supportTeam')}</Text>
                      <Text style={[styles.replyDate, { color: c.textSecondary }]}>{new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Text>
                    </View>
                    <Text style={[styles.replyBody, { color: c.text }]}>{r.message}</Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          <View style={[styles.note, { backgroundColor: '#E3EFE5' }]}>
            <Ionicons name="information-circle-outline" size={18} color="#14201A" />
            <Text style={styles.noteText}>{email ? t('pagesUi.emailNote', { email }) : t('pagesUi.emailNoteGeneric')}</Text>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  topBarTitle: { fontSize: 20, fontWeight: '800' },
  scroll: { padding: 16, paddingBottom: 24 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { flex: 1, fontSize: 13 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 24, fontWeight: '800', marginTop: 12, marginBottom: 14 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  cardLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  cardBody: { fontSize: 16, lineHeight: 24 },
  section: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, marginTop: 22, marginBottom: 12 },
  replyRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#0B3B27', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#F1F5EE', fontWeight: '800', fontSize: 13 },
  reply: { flex: 1, borderRadius: 16, borderWidth: 1, padding: 14 },
  replyHead: { flexDirection: 'row', justifyContent: 'space-between' },
  replyName: { fontSize: 14, fontWeight: '800' },
  replyDate: { fontSize: 12 },
  replyBody: { fontSize: 15, lineHeight: 22, marginTop: 6 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, padding: 14, borderRadius: 12 },
  noteText: { flex: 1, color: '#14201A', fontSize: 14, lineHeight: 20 },
});
