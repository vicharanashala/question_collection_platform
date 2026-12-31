import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator, LayoutAnimation, Platform, UIManager,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../hooks/useTheme';
import { faqApi } from '../../api/client';
import { Faq } from '../../types';
import { RootStackParamList } from '../../navigation/types';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CATEGORY_KEYS = ['general', 'question', 'payment', 'account'] as const;

export function FaqsListScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();

  const [items, setItems] = useState<Faq[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await faqApi.getVisible();
      const data = res.data as Faq[];
      setItems(data);
      setOpenId((cur) => cur ?? data[0]?.id ?? null);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((f) => {
      if (activeCategory && f.category !== activeCategory) return false;
      if (!term) return true;
      return f.question.toLowerCase().includes(term) || f.answer.toLowerCase().includes(term);
    });
  }, [items, activeCategory, query]);

  const toggle = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenId((cur) => (cur === id ? null : id));
  };

  const chip = (key: string | null, label: string) => {
    const active = activeCategory === key;
    return (
      <TouchableOpacity
        key={key ?? 'all'}
        onPress={() => setActiveCategory(key)}
        style={[styles.chip, active ? { backgroundColor: '#14201A', borderColor: '#14201A' } : { backgroundColor: c.surface, borderColor: c.border }]}
      >
        <Text style={[styles.chipText, { color: active ? '#fff' : c.text }]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.topBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.topBarTitle, { color: c.text }]}>{t('faq.title')}</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={c.primary} />}
      >
        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="search-outline" size={18} color={c.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('pagesUi.searchHelp')}
            placeholderTextColor={c.textSecondary}
            style={[styles.searchInput, { color: c.text }]}
            returnKeyType="search"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chip(null, t('pagesUi.all'))}
          {CATEGORY_KEYS.map((k) => chip(k, t(`faqCategory.${k}`)))}
        </ScrollView>

        {loading ? (
          <ActivityIndicator size="large" color={c.primary} style={{ marginTop: 40 }} />
        ) : visible.length === 0 ? (
          <Text style={[styles.empty, { color: c.textSecondary }]}>{t('faq.emptyTitle')}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            {visible.map((f, i) => {
              const open = openId === f.id;
              return (
                <View key={f.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }}>
                  <TouchableOpacity onPress={() => toggle(f.id)} activeOpacity={0.7} style={styles.q}>
                    <Text style={[styles.qText, { color: c.text }]}>{f.question}</Text>
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={open ? c.primary : c.textSecondary} />
                  </TouchableOpacity>
                  {open && <Text style={[styles.answer, { color: c.textSecondary }]}>{f.answer}</Text>}
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.help}>
          <Text style={styles.helpTitle}>{t('pagesUi.stillNeedHelp')}</Text>
          <Text style={styles.helpBody}>{t('pagesUi.stillNeedHelpBody')}</Text>
          <TouchableOpacity style={styles.helpBtn} onPress={() => navigation.navigate('ReportScreen')} activeOpacity={0.85}>
            <Text style={styles.helpBtnText}>{t('pagesUi.raiseTicket')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  topBarTitle: { fontSize: 20, fontWeight: '800' },
  scroll: { padding: 16, paddingBottom: 40 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 16, padding: 0 },
  chips: { gap: 8, paddingVertical: 14 },
  chip: { height: 38, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '800' },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  q: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 16 },
  qText: { flex: 1, fontSize: 15, fontWeight: '800' },
  answer: { paddingHorizontal: 16, paddingBottom: 16, fontSize: 14, lineHeight: 22 },
  help: { backgroundColor: '#0B3B27', borderRadius: 16, padding: 18, marginTop: 20 },
  helpTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  helpBody: { color: '#C4D6CA', fontSize: 14, lineHeight: 20, marginTop: 6 },
  helpBtn: { height: 48, borderRadius: 12, backgroundColor: '#F2B544', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  helpBtnText: { color: '#2B1D00', fontSize: 15, fontWeight: '800' },
});
