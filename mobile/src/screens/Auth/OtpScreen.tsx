import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import { OtpInput } from '../../components/Input';
import { Button } from '../../components/Button';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../hooks/useAuth';
import { AuthStackParamList } from '../../navigation/types';
import { UserRole } from '../../types';
import { tokens } from '../../utils/theme';
import { parseAccountLocked, AccountLockedInfo } from '../../api/client';
import { config } from '../../config';
import { useTranslation } from 'react-i18next';
import { useAuthPalette } from './authPalette';

const ADMIN_ROLES = [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR];

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'Otp'>;
  route: RouteProp<AuthStackParamList, 'Otp'>;
};

export function OtpScreen({ navigation, route }: Props) {
  const { mobileNumber } = route.params;
  const { theme } = useTheme();
  const colors = theme.colors;
  const p = useAuthPalette();
  const { verifyOtp, login } = useAuth();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lockedInfo, setLockedInfo] = useState<AccountLockedInfo | null>(null);
  const [countdown, setCountdown] = useState(60);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const verifyInFlight = useRef(false);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) { clearInterval(timerRef.current!); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  useEffect(() => {
    if (otp.length === 6 && !loading) handleVerify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp]);

  async function handleVerify() {
    if (verifyInFlight.current) return;
    if (otp.length < 6) { setError(t('otp.invalidOtp')); return; }
    verifyInFlight.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await verifyOtp(mobileNumber, otp) as {
        requiresRegistration?: boolean;
        role?: string;
        user?: unknown;
      };

      if (result.requiresRegistration) {
        if (result.role && ADMIN_ROLES.includes(result.role as UserRole)) {
          await login(mobileNumber);
          return;
        }
        navigation.replace('Terms', { mobileNumber });
      }
    } catch (err: unknown) {
      const { getErrorMessage } = await import('../../api/client');
      const locked = parseAccountLocked(err);
      if (locked) {
        setLockedInfo(locked);
        setError('');
        setOtp('');
      } else {
        const msg = getErrorMessage(err, t('otp.invalidOtp'));
        setError(msg);
        setOtp('');
      }
    } finally {
      setLoading(false);
      verifyInFlight.current = false;
    }
  }

  function handleResend() {
    if (countdown > 0) return;
    setCountdown(60);
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) { clearInterval(timerRef.current!); return 0; }
        return prev - 1;
      });
    }, 1000);
    login(mobileNumber)
      .catch(() => { /* proceed; user can retry from login screen */ });
    const masked = mobileNumber.replace(/(\+\d{2})(\d{6})(\d)/, '$1 ···· ··$3');
    showToast(`${t('otp.otpSentMessage')} ${masked}`, 'success');
  }

  const digitsOnly = mobileNumber.replace(/\D/g, '').slice(-10);
  const displayNumber = digitsOnly.length === 10
    ? `+91 ${digitsOnly.slice(0, 5)} ${digitsOnly.slice(5)}`
    : mobileNumber;

  const formatDate = (iso: string | null) => {
    if (!iso) return null;
    try {
      return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch { return null; }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: p.pageBg }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <View style={styles.content}>
          {/* Top bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel={t('back')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-back" size={24} color={p.text} />
            </TouchableOpacity>
            <Text style={[styles.step, { color: p.textSecondary }]}>Step 2 of 2</Text>
          </View>

          {/* Header */}
          <View style={[styles.iconBadge, { backgroundColor: p.primary + '1F' }]}>
            <Ionicons name="phone-portrait-outline" size={26} color={p.primary} />
          </View>
          <Text style={[styles.title, { color: p.text }]}>Enter verification code</Text>
          <Text style={[styles.subtitle, { color: p.textSecondary }]}>
            Sent by SMS to <Text style={[styles.number, { color: p.text }]}>{displayNumber}</Text>
            {' '}
            <Text style={[styles.change, { color: p.primary }]} onPress={() => navigation.goBack()}>Change</Text>
          </Text>

          {/* Account status banner — shown to suspended/banned users */}
          {lockedInfo && (
            <View style={[
              styles.lockedBanner,
              { backgroundColor: lockedInfo.status === 'banned' ? colors.error + '14' : colors.warning + '14' },
            ]}>
              <View style={styles.lockedBannerIconRow}>
                <Ionicons
                  name={lockedInfo.status === 'banned' ? 'ban-outline' : 'pause-circle-outline'}
                  size={20}
                  color={lockedInfo.status === 'banned' ? colors.error : colors.warning}
                  style={styles.lockedBannerIcon}
                />
                <Text style={[
                  styles.lockedBannerTitle,
                  { color: lockedInfo.status === 'banned' ? colors.error : colors.warning },
                ]}>
                  {lockedInfo.status === 'banned' ? t('otp.accountBanned') : t('otp.accountSuspended')}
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
                    borderColor: lockedInfo.status === 'banned' ? colors.error + '88' : colors.warning + '88',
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
                    color={lockedInfo.status === 'banned' ? colors.error : colors.warning}
                  />
                  <Text style={[styles.lockedBannerEmailLabel, {
                    color: lockedInfo.status === 'banned' ? colors.error : colors.warning,
                  }]}>{t('accountLockedModal.sendEmail')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* OTP */}
          <Text style={[styles.label, { color: p.text }]}>One-time password</Text>
          <OtpInput
            value={otp}
            onChange={setOtp}
            error={error}
            appearance={{
              activeBorder: p.primary,
              border: p.border,
              filledBg: p.surface,
              emptyBg: p.boxEmpty,
              text: p.text,
            }}
          />

          <View style={styles.resendRow}>
            {countdown === 0 ? (
              <Text style={[styles.resendInfo, { color: colors.error }]}>{t('otp.expiryExpired')}</Text>
            ) : (
              <Text style={[styles.resendInfo, { color: p.textSecondary }]}>
                {t('otp.resendIn').replace('{seconds}', String(countdown))}
              </Text>
            )}
            <TouchableOpacity onPress={handleResend} disabled={countdown > 0}>
              <Text style={[styles.resendLink, { color: countdown > 0 ? '#7A827C' : p.primary }]}>
                {t('otp.resendLink')}
              </Text>
            </TouchableOpacity>
          </View>

          <Button
            title="Verify & continue"
            onPress={handleVerify}
            disabled={otp.length < 6}
            loading={loading}
            testID="verify-otp-button"
            size="lg"
            style={{ ...styles.verifyBtn, backgroundColor: p.primary }}
            textStyle={{ color: '#FFFFFF', fontWeight: '700', fontSize: 16 }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  content: { flex: 1, paddingHorizontal: tokens.spacing6, paddingTop: tokens.spacing4, paddingBottom: tokens.spacing6 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacing6 },
  step: { fontSize: 13, fontWeight: '700' },
  iconBadge: {
    width: 52, height: 52,
    borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: tokens.spacing5,
  },
  title: { fontSize: 26, fontWeight: '700', marginBottom: tokens.spacing2 },
  subtitle: { fontSize: 15, lineHeight: 22, marginBottom: tokens.spacing6 },
  number: { fontWeight: '700' },
  change: { fontWeight: '700', textDecorationLine: 'underline' },
  label: { fontSize: 14, fontWeight: '700', marginBottom: tokens.spacing3 },
  lockedBanner: {
    borderRadius: tokens.radiusMd,
    padding: tokens.spacing4,
    marginBottom: tokens.spacing4,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  lockedBannerIconRow: { flexDirection: 'row', alignItems: 'center', marginBottom: tokens.spacing2 },
  lockedBannerIcon: { fontSize: 18, marginRight: tokens.spacing2 },
  lockedBannerTitle: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  lockedBannerReason: { fontSize: 13, marginTop: 2, flexShrink: 1 },
  lockedBannerDate: { fontSize: 12, marginTop: 2, flexShrink: 1 },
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
  resendRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: tokens.spacing4, gap: tokens.spacing2,
  },
  resendInfo: { fontSize: 14, flexShrink: 1 },
  resendLink: { fontSize: 14, fontWeight: '700' },
  verifyBtn: { marginTop: 'auto', height: 56, borderRadius: tokens.radiusMd },
});
