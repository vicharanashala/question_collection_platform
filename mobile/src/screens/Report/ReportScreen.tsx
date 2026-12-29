import React, { useState, useCallback } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { useToast } from '../../components/Toast';
import { reportsApi } from '../../api/client';
import type { Report } from '../../api/client';

const PILL: Record<string, { bg: string; fg: string }> = {
  open: { bg: '#FFF1C9', fg: '#6E4700' },
  in_progress: { bg: '#FFF1C9', fg: '#6E4700' },
  resolved: { bg: '#DCEFE0', fg: '#00552F' },
  closed: { bg: '#EFEDE4', fg: '#3F4943' },
};

export function ticketNo(id: string): string {
  return `#T-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`;
}

export function ReportScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [myReports, setMyReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');

  const fetchMyReports = useCallback(async () => {
    try {
      const { data } = await reportsApi.getMyReports();
      setMyReports(data.items);
    } catch {
      showToast(t('report.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [t, showToast]);

  useFocusEffect(useCallback(() => { fetchMyReports(); }, [fetchMyReports]));

  const handleSubmit = async () => {
    if (title.trim().length < 5) { setFormError(t('report.titleMinLength')); return; }
    if (description.trim().length < 10) { setFormError(t('report.descriptionMinLength')); return; }
    setSubmitting(true);
    setFormError('');
    try {
      await reportsApi.create({ title: title.trim(), description: description.trim(), category: 'other' });
      showToast(t('report.submitSuccess'), 'success');
      setTitle('');
      setDescription('');
      fetchMyReports();
    } catch {
      setFormError(t('report.submitError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.topBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.topBarTitle, { color: c.text }]}>{t('pagesUi.supportTitle')}</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.cardTitle, { color: c.text }]}>{t('pagesUi.raiseTitle')}</Text>
            <Text style={[styles.cardSub, { color: c.textSecondary }]}>{t('pagesUi.raiseSub')}</Text>

            <Text style={[styles.label, { color: c.text }]}>{t('pagesUi.subject')}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={120}
              placeholder={t('pagesUi.subjectPlaceholder')}
              placeholderTextColor={c.textSecondary}
              style={[styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
            />

            <Text style={[styles.label, { color: c.text }]}>{t('pagesUi.description')}</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              maxLength={2000}
              multiline
              textAlignVertical="top"
              placeholder={t('pagesUi.descriptionPlaceholder')}
              placeholderTextColor={c.textSecondary}
              style={[styles.input, styles.textarea, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
            />

            {!!formError && <Text style={[styles.error, { color: c.error }]}>{formError}</Text>}

            <TouchableOpacity style={[styles.submit, { backgroundColor: c.primary, opacity: submitting ? 0.7 : 1 }]} onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}>
              {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>{t('pagesUi.submitTicket')}</Text>}
            </TouchableOpacity>
          </View>

          <Text style={[styles.section, { color: c.textSecondary }]}>{t('pagesUi.yourTicketsCaps')}</Text>
          {loading ? (
            <ActivityIndicator color={c.primary} style={{ marginTop: 20 }} />
          ) : myReports.length === 0 ? (
            <Text style={[styles.empty, { color: c.textSecondary }]}>{t('pagesUi.noTickets')}</Text>
          ) : (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, padding: 0 }]}>
              {myReports.map((r, i) => {
                const replied = (r.replies?.length ?? 0) > 0 && r.status === 'open';
                const pill = PILL[r.status] ?? PILL.closed;
                return (
                  <TouchableOpacity
                    key={r.id}
                    activeOpacity={0.7}
                    onPress={() => navigation.navigate('ReportDetail', { reportId: r.id })}
                    style={[styles.ticket, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}
                  >
                    <View style={styles.ticketHead}>
                      <Text style={[styles.ticketTitle, { color: c.text }]} numberOfLines={2}>{r.title}</Text>
                      <View style={[styles.pill, { backgroundColor: replied ? PILL.resolved.bg : pill.bg }]}>
                        <View style={[styles.dot, { backgroundColor: replied ? PILL.resolved.fg : pill.fg }]} />
                        <Text style={[styles.pillText, { color: replied ? PILL.resolved.fg : pill.fg }]}>
                          {replied ? t('pagesUi.replied') : t(`report.status.${r.status}`)}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.ticketDesc, { color: c.textSecondary }]} numberOfLines={2}>{r.description}</Text>
                    <Text style={[styles.ticketMeta, { color: c.textSecondary }]}>
                      {t('pagesUi.submittedOn', { date: new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })} · {ticketNo(r.id)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  topBarTitle: { fontSize: 20, fontWeight: '800' },
  scroll: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 16, borderWidth: 1, padding: 18 },
  cardTitle: { fontSize: 20, fontWeight: '800' },
  cardSub: { fontSize: 14, marginTop: 4, marginBottom: 6 },
  label: { fontSize: 14, fontWeight: '800', marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, height: 52, fontSize: 16 },
  textarea: { height: 96, paddingTop: 12 },
  error: { fontSize: 13, marginTop: 10 },
  submit: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  section: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, marginTop: 22, marginBottom: 10, marginLeft: 4 },
  empty: { textAlign: 'center', marginTop: 16, fontSize: 14 },
  ticket: { padding: 16, gap: 6 },
  ticketHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  ticketTitle: { flex: 1, fontSize: 16, fontWeight: '800' },
  ticketDesc: { fontSize: 14, lineHeight: 20 },
  ticketMeta: { fontSize: 12, marginTop: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 12, fontWeight: '800' },
});
