import React, { useState } from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Linking, TouchableOpacity, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../../components/Button';
import { AnnaDathaMark } from '../../components/auth/AnnaDathaMark';
import { AuthWaves } from '../../components/auth/AuthWaves';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../hooks/useAuth';
import { AuthStackParamList } from '../../navigation/types';
import { tokens } from '../../utils/theme';
import { useTranslation } from 'react-i18next';
import { parseAccountLocked, AccountLockedInfo } from '../../api/client';
import { config } from '../../config';
import { useAuthPalette } from './authPalette';

type Props = { navigation: NativeStackNavigationProp<AuthStackParamList, 'LoginPhone'> };

function formatDate(iso: string | null) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'long', year: 'numeric',
    });
  } catch { return null; }
}

export function LoginPhoneScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const p = useAuthPalette();
  const { login } = useAuth();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [mobile, setMobile] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(false);
  const [lockedInfo, setLockedInfo] = useState<AccountLockedInfo | null>(null);

  const validMobile = /^[6-9]\d{9}$/.test(mobile);

  function handleChangeText(text: string) {
    const newMobile = text.replace(/\D/g, '');
    setMobile(newMobile);
    setLockedInfo(null);
    const newValid = /^[6-9]\d{9}$/.test(newMobile);
    const isShort = newMobile.length > 0 && !newValid;
    setError(isShort ? t('errors.invalidPhone') : '');
  }

  async function handleRequestOtp() {
    if (!validMobile) { setError(t('errors.invalidPhone')); return; }
    setError('');
    setLoading(true);
    try {
      await login(`+91${mobile}`);
      navigation.navigate('Otp', { mobileNumber: `+91${mobile}` });
    } catch (err: unknown) {
      const locked = parseAccountLocked(err);
      if (locked) {
        setLockedInfo(locked);
        setError('');
      } else {
        const { getErrorMessage } = await import('../../api/client');
        showToast(getErrorMessage(err, 'Unable to send OTP. Please try again.'), 'error');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: p.brandDark }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* Brand header */}
          <View style={styles.header}>
            <AuthWaves />
            <View style={styles.brandRow}>
              <AnnaDathaMark size={40} variant="light" />
              <Text style={styles.brand}>{t('app.name')}</Text>
            </View>
            <Text style={styles.headline}>Submit questions.{'\n'}Earn rewards.</Text>
            <Text style={styles.headlineSub}>Unique questions earn ₹1–₹10 each, in 22 Indian languages.</Text>
          </View>

          {/* Sheet */}
          <View style={[styles.sheet, { backgroundColor: p.pageBg }]}>
            <Text style={[styles.title, { color: p.text }]}>Welcome back</Text>
            <Text style={[styles.subtitle, { color: p.textSecondary }]}>Sign in with your mobile number.</Text>

            {/* Suspended / Banned inline banner */}
            {lockedInfo && (
              <View style={[
                styles.lockedBanner,
                { backgroundColor: lockedInfo.status === 'banned' ? c.error + '18' : c.warning + '18' },
              ]}>
                <View style={styles.lockedBannerHeader}>
                  <Ionicons
                    name={lockedInfo.status === 'banned' ? 'ban' : 'pause-circle'}
                    size={20}
                    color={lockedInfo.status === 'banned' ? c.error : c.warning}
                  />
                  <Text style={[
                    styles.lockedBannerTitle,
                    { color: lockedInfo.status === 'banned' ? c.error : c.warning },
                  ]}>
                    {lockedInfo.status === 'banned'
                      ? t('otp.accountBanned')
                      : t('otp.accountSuspended')}
                  </Text>
                </View>
                {lockedInfo.reason && (
                  <Text style={[styles.lockedBannerReason, { color: p.text }]}>
                    {t('otp.reason')}: {lockedInfo.reason}
                  </Text>
                )}
                {(lockedInfo.suspendedAt ?? lockedInfo.bannedAt) && (
                  <Text style={[styles.lockedBannerDate, { color: p.textSecondary }]}>
                    {t('otp.since')}: {formatDate(lockedInfo.suspendedAt ?? lockedInfo.bannedAt)}
                  </Text>
                )}
                <View style={styles.lockedBannerEmailRow}>
                  <Text style={[styles.lockedBannerContactLabel, { color: p.textSecondary }]}>{t('accountLockedModal.ifYouBelieveThis')}</Text>
                  <TouchableOpacity
                    style={[styles.lockedBannerEmailBtn, {
                      borderColor: lockedInfo.status === 'banned' ? c.error + '88' : c.warning + '88',
                    }]}
                    onPress={() => {
                      if (!config.support.email) return;
                      const subject = encodeURIComponent(lockedInfo.status === 'banned'
                        ? t('otp.contactSupportBannedSubject')
                        : t('otp.contactSupportSuspendedSubject'));
                      Linking.openURL(`mailto:${config.support.email}?subject=${subject}`).catch(() => {});
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name="mail-outline"
                      size={14}
                      color={lockedInfo.status === 'banned' ? c.error : c.warning}
                    />
                    <Text style={[styles.lockedBannerEmailLabel, {
                      color: lockedInfo.status === 'banned' ? c.error : c.warning,
                    }]}>{t('accountLockedModal.sendEmail')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Mobile number */}
            <Text style={[styles.label, { color: p.text }]}>{t('loginPhone.mobileNumber')}</Text>
            <View
              style={[
                styles.phoneRow,
                {
                  backgroundColor: p.surface,
                  borderColor: error ? c.error : focused ? p.primary : p.border,
                  borderWidth: focused ? 1.5 : 1,
                },
              ]}
            >
              <View style={[styles.countryCode, { backgroundColor: p.surfaceMuted, borderRightColor: p.border }]}>
                <Text style={[styles.countryCodeText, { color: p.text }]}>+91</Text>
              </View>
              <TextInput
                style={[styles.phoneInput, { color: p.text }]}
                placeholder={t('auth.mobileNumberPlaceholder')}
                placeholderTextColor={p.textTertiary}
                keyboardType="phone-pad"
                maxLength={10}
                value={mobile}
                onChangeText={handleChangeText}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
              />
            </View>
            {!!error && <Text style={[styles.errorText, { color: c.error }]}>{error}</Text>}

            <Button
              title={t('auth.sendOtp')}
              onPress={handleRequestOtp}
              disabled={!validMobile}
              loading={loading}
              testID="send-otp-button"
              icon="arrow-forward"
              iconPosition="right"
              size="lg"
              style={{ ...styles.sendBtn, backgroundColor: p.primary }}
              textStyle={{ color: '#FFFFFF', fontWeight: '700', fontSize: 16 }}
            />

            {/* Legal */}
            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: p.textSecondary }]}>
                {t('loginPhone.footerTerms')}{' '}
                <Text style={[styles.link, { color: p.primary }]} onPress={() => navigation.navigate('TermsOfService')}>{t('profile.termsOfService')}</Text>
                {' '}{t('and')}{' '}
                <Text style={[styles.link, { color: p.primary }]} onPress={() => navigation.navigate('PrivacyPolicy')}>{t('profile.privacyPolicy')}</Text>
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },

  // Header
  header: {
    paddingHorizontal: tokens.spacing6,
    paddingTop: tokens.spacing4,
    paddingBottom: 44,
    overflow: 'hidden',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { fontSize: 19, fontWeight: '700', color: '#F1F5EE' },
  headline: { marginTop: tokens.spacing6, fontSize: 28, lineHeight: 34, fontWeight: '700', color: '#F1F5EE' },
  headlineSub: { marginTop: tokens.spacing2, fontSize: 15, lineHeight: 22, color: '#C4D6CA' },

  // Sheet
  sheet: {
    flexGrow: 1,
    marginTop: -28,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: tokens.spacing6,
    paddingTop: tokens.spacing8,
    paddingBottom: tokens.spacing6,
  },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { marginTop: 4, marginBottom: tokens.spacing6, fontSize: 15, lineHeight: 22 },
  label: { fontSize: 14, fontWeight: '700', marginBottom: tokens.spacing2 },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: 58,
    borderRadius: tokens.radiusMd,
    overflow: 'hidden',
  },
  countryCode: {
    paddingHorizontal: tokens.spacing5,
    justifyContent: 'center',
    borderRightWidth: 1,
  },
  countryCodeText: { fontSize: 16, fontWeight: '700' },
  phoneInput: { flex: 1, paddingHorizontal: tokens.spacing4, fontSize: 17 },
  errorText: { fontSize: 12, marginTop: tokens.spacing2 },
  sendBtn: { marginTop: tokens.spacing5, height: 56, borderRadius: tokens.radiusMd },

  // Locked banner
  lockedBanner: {
    borderRadius: tokens.radiusMd,
    padding: tokens.spacing4,
    marginBottom: tokens.spacing4,
  },
  lockedBannerHeader: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2, marginBottom: tokens.spacing2 },
  lockedBannerTitle: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  lockedBannerReason: { fontSize: 13, marginBottom: 2, flexShrink: 1 },
  lockedBannerDate: { fontSize: 12, marginBottom: tokens.spacing1 },
  lockedBannerEmailRow: { marginTop: tokens.spacing2 },
  lockedBannerContactLabel: { fontSize: 11, marginBottom: tokens.spacing2 },
  lockedBannerEmailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing1,
    paddingVertical: 5,
    paddingHorizontal: tokens.spacing3,
    borderRadius: tokens.radiusFull,
    borderWidth: 1,
  },
  lockedBannerEmailLabel: { fontSize: 12, fontWeight: '700' },

  // Footer
  footer: { marginTop: 'auto', paddingTop: tokens.spacing8, paddingHorizontal: tokens.spacing2 },
  footerText: { fontSize: 12, lineHeight: 18, flexShrink: 1, textAlign: 'center' },
  link: { fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
});
