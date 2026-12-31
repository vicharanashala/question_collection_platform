import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useTheme } from '../../hooks/useTheme';
import { tokens } from '../../utils/theme';
import { Button } from '../../components/Button';
import { AnnaDathaMark } from '../../components/auth/AnnaDathaMark';
import { useAuthPalette } from './authPalette';
import { config } from '../../config';
import { useAuth } from '../../hooks/useAuth';
import { VerificationStatus } from '../../types';

type StepState = 'done' | 'current' | 'locked';

function ProgressRow({ state, title, hint, palette }: {
  state: StepState;
  title: string;
  hint: string;
  palette: ReturnType<typeof useAuthPalette>;
}) {
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.rowIcon,
          state === 'done' && { backgroundColor: palette.primary },
          state === 'current' && { borderWidth: 2, borderColor: palette.amber, backgroundColor: palette.surface },
          state === 'locked' && { backgroundColor: palette.surfaceMuted },
        ]}
      >
        {state === 'done' && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
        {state === 'current' && <Ionicons name="time-outline" size={16} color={palette.amberText} />}
        {state === 'locked' && <Ionicons name="lock-closed-outline" size={14} color={palette.textTertiary} />}
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: state === 'locked' ? palette.textTertiary : palette.text }]}>{title}</Text>
        <Text style={[styles.rowHint, { color: palette.textSecondary }]}>{hint}</Text>
      </View>
    </View>
  );
}

/** "+919876543210" → "+91 98765 43210". */
function formatMobile(mobile?: string | null) {
  const digits = (mobile ?? '').replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : '';
}

export function VerificationPendingScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const p = useAuthPalette();
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { refreshProfile, user, logout } = useAuth();
  const mobileLabel = formatMobile(user?.mobileNumber);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [checking, setChecking] = useState(false);

  async function handleCheckVerification() {
    setChecking(true);
    try {
      // AuthProvider routes into the main app once the refreshed user is verified.
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  }

  async function handleLogout() {
    setShowLogoutConfirm(false);
    // Navigate to Auth stack (contains LoginPhone) at the root level before auth state clears
    // This ensures the user lands on LoginPhone even if the PendingStack unmounts
    navigation.getParent()?.reset({
      index: 0,
      routes: [{ name: 'Auth' }],
    });
    await logout();
  }

  function handleLogoutPress() {
    setShowLogoutConfirm(true);
  }

  function handleContactAdmin() {
    if (!config.support.email) return;
    const subject = encodeURIComponent(t('verificationPending.accountVerificationHelp'));
    const body = encodeURIComponent(
      `Hello,\n\nI have registered on the Farmer Question Platform and my account is pending verification. Please verify my account.\n\nThank you.`,
    );
    Linking.openURL(`mailto:${config.support.email}?subject=${subject}&body=${body}`).catch(() => {});
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: p.pageBg }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <AnnaDathaMark size={36} variant="dark" />
            <Text style={[styles.brand, { color: p.text }]}>{t('app.name')}</Text>
          </View>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogoutPress}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
          >
            <Ionicons name="log-out-outline" size={18} color={p.textSecondary} />
            <Text style={[styles.logoutText, { color: p.textSecondary }]}>Log out</Text>
          </TouchableOpacity>
        </View>

        {/* Status */}
        <View style={[styles.glow, { backgroundColor: p.amberSoft + '88' }]}>
          <View style={[styles.iconWrap, { backgroundColor: p.amberSoft }]}>
            <Ionicons name="hourglass-outline" size={30} color={p.amberText} />
          </View>
        </View>
        <Text style={[styles.title, { color: p.text }]}>{t('verificationPending.welcomeHeading')}</Text>
        <Text style={[styles.subtitle, { color: p.textSecondary }]}>
          You can submit questions once an admin verifies your account.
        </Text>

        {/* Progress */}
        <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }]}>
          <ProgressRow
            palette={p}
            state="done"
            title={t('verificationPending.accountCreated')}
            hint={mobileLabel ? `Signed in with ${mobileLabel}` : t('verificationPending.detailsSaved')}
          />
          <ProgressRow palette={p} state="done" title="Profile submitted" hint={t('verificationPending.detailsSaved')} />
          <ProgressRow palette={p} state="current" title="Admin review" hint={t('verificationPending.pendingCardHint')} />
          <ProgressRow palette={p} state="locked" title="Start asking questions" hint="Earn rewards for every approved question." />
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          <Button
            title="Check verification status"
            onPress={handleCheckVerification}
            loading={checking}
            icon="refresh"
            iconPosition="left"
            size="lg"
            testID="check-verification-button"
            style={{ ...styles.checkBtn, backgroundColor: p.primary }}
            textStyle={{ color: '#FFFFFF', fontWeight: '700', fontSize: 16 }}
          />
          <Text style={[styles.help, { color: p.textSecondary }]}>
            Questions?{' '}
            <Text style={[styles.helpLink, { color: p.primary }]} onPress={handleContactAdmin}>Visit Help</Text>
          </Text>
        </View>
      </ScrollView>

      <ConfirmModal
        visible={showLogoutConfirm}
        title={t('profile.signOut')}
        message={t('profile.signOutConfirm')}
        confirmLabel={t('profile.signOutAction')}
        cancelLabel={t('profile.signOutCancel')}
        variant="default"
        onConfirm={handleLogout}
        onClose={() => setShowLogoutConfirm(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: tokens.spacing6, paddingTop: tokens.spacing4, paddingBottom: tokens.spacing6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { fontSize: 18, fontWeight: '700' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logoutText: { fontSize: 14, fontWeight: '700' },
  glow: {
    alignSelf: 'center',
    width: 110,
    height: 110,
    borderRadius: tokens.radiusFull,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: tokens.spacing8,
    marginBottom: tokens.spacing5,
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: tokens.radiusFull,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center', marginBottom: tokens.spacing2 },
  subtitle: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: tokens.spacing6, paddingHorizontal: tokens.spacing4 },
  card: { borderWidth: 1, borderRadius: 20, padding: tokens.spacing5, gap: tokens.spacing4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spacing3 },
  rowIcon: { width: 32, height: 32, borderRadius: tokens.radiusFull, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowHint: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  actions: { marginTop: 'auto', paddingTop: tokens.spacing8 },
  checkBtn: { height: 56, borderRadius: tokens.radiusMd },
  help: { marginTop: tokens.spacing3, fontSize: 13, textAlign: 'center' },
  helpLink: { fontWeight: '700', textDecorationLine: 'underline' },
});
