import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../hooks/useAuth';
import { SHOW_WALLET } from '../../utils/paymentAccess';
import { userApi, walletApi, questionApi } from '../../api/client';
import { tokens } from '../../utils/theme';
import { VerificationStatus, UserCategory, UserRole } from '../../types';
import { REWARD_TIERS } from '../../utils/constants';
import type { WalletBalance } from '../../types';

const PRIVILEGED_ROLES = [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CURATOR];

const categoryLabels: Record<string, string> = {
  farmer: 'cat.farmer',
  fpo: 'cat.fpo',
  student: 'cat.student',
  volunteer: 'cat.volunteer',
  ngo: 'cat.ngo',
};

const categoryIcons: Record<string, string> = {
  farmer: 'leaf-outline',
  fpo: 'people-outline',
  student: 'school-outline',
  volunteer: 'hand-right-outline',
  ngo: 'business-outline',
};

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  verified:      { label: 'status.verified',      color: '#22C55E', icon: 'checkmark-circle' },
  pending:       { label: 'status.pending',       color: '#F59E0B', icon: 'time-outline' },
  manual_review: { label: 'status.manual_review', color: '#3B82F6', icon: 'eye-outline' },
  suspended:     { label: 'status.suspended',     color: '#EF4444', icon: 'alert-circle-outline' },
  banned:        { label: 'status.banned',        color: '#991B1B', icon: 'close-circle-outline' },
};

const TIER_CONFIG: Record<string, { color: string }> = {
  bronze: { color: '#CD7F32' },
  silver: { color: '#A8A8A8' },
  gold:   { color: '#F59E0B' },
};

function getRewardTier(approved: number): { label: string; tier: string } {
  if (approved >= 251) return { label: 'Gold', tier: 'gold' };
  if (approved >= 26)  return { label: 'Silver', tier: 'silver' };
  return { label: 'Bronze', tier: 'bronze' };
}

export function ProfileScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { user, logout } = useAuth();
  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [totalQuestions, setTotalQuestions] = useState<number | null>(null);
  const [totalApproved, setTotalApproved] = useState<number | null>(null);
  const [userCrops, setUserCrops] = useState<{ id: string; cropName: string; season: string | null }[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);


  const fetchAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const results = await Promise.allSettled([
        userApi.getProfile(),
        SHOW_WALLET ? walletApi.getBalance() : Promise.reject(new Error('wallet hidden')),
        questionApi.list({ page: 1, limit: 1 }),
        questionApi.getStats(),
      ]);

      if (results[0].status === 'fulfilled') {
        const crops = results[0].value.data?.crops ?? [];
        setUserCrops(crops.map((name: string) => ({ id: name, cropName: name, season: null })));
      }
      if (results[1].status === 'fulfilled') {
        setWalletBalance((results[1].value.data as WalletBalance).balance);
      }
      if (results[2].status === 'fulfilled') {
        const d = results[2].value.data as { total?: number };
        setTotalQuestions(d.total ?? null);
      }
      if (results[3].status === 'fulfilled') {
        const d = results[3].value.data as { totalApproved?: number };
        setTotalApproved(d.totalApproved ?? null);
      }
    } catch { /* non-fatal */ }
    finally { setLoadingData(false); }
  }, []);

  useFocusEffect(useCallback(() => { fetchAll(); }, [fetchAll]));

  function handleLogoutPress() {
    setShowLogoutConfirm(true);
  }

  async function handleLogoutConfirm() {
    setShowLogoutConfirm(false);
    await logout();
  }

  const statusColor = user?.verificationStatus ? (STATUS_CONFIG[user.verificationStatus]?.color ?? c.textTertiary) : null;

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Hero card ─────────────────────────────────────── */}
        <View style={[styles.heroCard, { backgroundColor: c.surface, ...tokens.shadowMd }]}>
          <View style={styles.heroTop}>
            {/* Avatar */}
            <View style={[styles.avatarRing, { borderColor: c.primary + '40' }]}>
              <View style={[styles.avatarCircle, { backgroundColor: c.primary }]}>
                <Text style={[styles.avatarInitial, { color: c.primaryForeground }]}>
                  {user?.name ? user.name.charAt(0).toUpperCase() : '?'}
                </Text>
              </View>
              {user?.verificationStatus === VerificationStatus.VERIFIED && (
                <View style={[styles.avatarBadge, { backgroundColor: c.success, borderColor: c.surface }]}>
                  <Ionicons name="checkmark" size={8} color={c.surface} />
                </View>
              )}
            </View>

            {/* Name + meta */}
            <View style={styles.heroInfo}>
              <Text style={[styles.heroName, { color: c.text }]} numberOfLines={1}>
                {user?.name ?? t('cat.farmer')}
              </Text>
              {user?.mobileNumber && (
                <View style={styles.heroContactRow}>
                  <Ionicons name="call-outline" size={11} color={c.textSecondary} />
                  <Text style={[styles.heroContactText, { color: c.textSecondary }]}>{user.mobileNumber}</Text>
                </View>
              )}
              {!PRIVILEGED_ROLES.includes(user?.role as UserRole) && user?.category && (
                <View style={[styles.categoryBadge, { backgroundColor: c.primary + '15' }]}>
                  <Ionicons
                    name={(categoryIcons[user.category] ?? 'leaf-outline') as keyof typeof Ionicons.glyphMap}
                    size={10}
                    color={c.primary}
                  />
                  <Text style={[styles.categoryText, { color: c.primary }]}>
                    {t(categoryLabels[user.category] ?? '')}
                  </Text>
                </View>
              )}
            </View>

            {/* Verification pill — top right */}
            {statusColor && user && (
              <View style={[styles.verificationPill, { backgroundColor: statusColor + '18' }]}>
                <Ionicons
                  name={(STATUS_CONFIG[user.verificationStatus!]?.icon ?? 'help-circle') as keyof typeof Ionicons.glyphMap}
                  size={11}
                  color={statusColor}
                />
                <Text style={[styles.verificationText, { color: statusColor }]}>
                  {t(STATUS_CONFIG[user.verificationStatus!]?.label ?? user.verificationStatus ?? '')}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* ── Tier card ─────────────────────────────────────── */}
        {totalApproved != null && (
          (() => {
            const { label, tier } = getRewardTier(totalApproved);
            const tierColor = TIER_CONFIG[tier].color;

            // thresholds: bronze 0–25, silver 26–250, gold 251+
            const nextTierThresholds: Record<string, number> = { bronze: 26, silver: 251, gold: Infinity };
            const currentMin: Record<string, number> = { bronze: 0, silver: 26, gold: 251 };
            const next = nextTierThresholds[tier];
            const progress = next === Infinity ? 1 : Math.min((totalApproved - currentMin[tier]) / (next - currentMin[tier]), 1);

            return (
              <View style={[styles.tierCard, { backgroundColor: c.surface, ...tokens.shadowMd }]}>
                {/* Header row */}
                <View style={styles.tierHeader}>
                  <View style={[styles.tierIconWrap, { backgroundColor: tierColor + '20' }]}>
                    <Ionicons name="medal" size={20} color={tierColor} />
                  </View>
                  <View style={styles.tierMeta}>
                    <Text style={[styles.tierLabel, { color: tierColor }]}>{t('profileScreen.member', { label })}</Text>
                    <Text style={[styles.tierApproved, { color: c.textSecondary }]}>{t('profileScreen.approvedQuestions', { totalApproved })}</Text>
                  </View>
                  {tier !== 'gold' && (
                    <View style={[styles.nextTierPill, { backgroundColor: tierColor + '15' }]}>
                      <Text style={[styles.nextTierText, { color: tierColor }]}>
                        {next - totalApproved} to {tier === 'bronze' ? t('home.silver') : t('home.gold')}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Progress bar */}
                {tier !== 'gold' && (
                  <View style={styles.tierProgressWrap}>
                    <View style={[styles.tierProgressTrack, { backgroundColor: tierColor + '20' }]}>
                      <View
                        style={[
                          styles.tierProgressFill,
                          { width: `${Math.round(progress * 100)}%`, backgroundColor: tierColor },
                        ]}
                      />
                    </View>
                    <Text style={[styles.tierProgressLabel, { color: c.textTertiary }]}>
                      {next - totalApproved} more to {tier === 'bronze' ? t('home.silver') : t('home.gold')}
                    </Text>
                  </View>
                )}

                {/* Tier milestones */}
                <View style={[styles.tierMilestones, { borderTopColor: c.borderSubtle }]}>
                  {(['bronze', 'silver', 'gold'] as const).map((t) => {
                    const reached = totalApproved >= (t === 'bronze' ? 0 : t === 'silver' ? 26 : 251);
                    const mc = TIER_CONFIG[t].color;
                    return (
                      <View key={t} style={styles.tierMilestone}>
                        <View style={[styles.milestoneDot, { backgroundColor: reached ? mc : c.borderSubtle }]}>
                          {reached && <Ionicons name="checkmark" size={8} color="#fff" />}
                        </View>
                        <Text style={[styles.milestoneLabel, { color: reached ? mc : c.textTertiary }]}>
                          {t.charAt(0).toUpperCase() + t.slice(1)}
                        </Text>
                        <Text style={[styles.milestoneThreshold, { color: c.textTertiary }]}>
                          {t === 'bronze' ? '0' : t === 'silver' ? '26' : '251'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })()
        )}

        {/* ── Stats row ─────────────────────────────────────── */}
        <View style={styles.statsRow}>
          {SHOW_WALLET && (
            <View style={[styles.statCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
              {loadingData
                ? <View style={styles.statLoading}><ActivityIndicator size="small" color={c.primary} /></View>
                : <>
                    <Ionicons name="wallet-outline" size={18} color={c.primary} style={styles.statIcon} />
                    <Text style={[styles.statValue, { color: c.text }]}>₹{walletBalance ?? 0}</Text>
                    <Text style={[styles.statLabel, { color: c.textSecondary }]}>{t('profile.wallet')}</Text>
                  </>
              }
            </View>
          )}
          <View style={[styles.statCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
            {loadingData
              ? <View style={styles.statLoading}><ActivityIndicator size="small" color={c.primary} /></View>
              : <>
                  <Ionicons name="help-circle-outline" size={18} color={c.primary} style={styles.statIcon} />
                  <Text style={[styles.statValue, { color: c.text }]}>{totalQuestions ?? '—'}</Text>
                  <Text style={[styles.statLabel, { color: c.textSecondary }]}>{t('profile.questions')}</Text>
                </>
            }
          </View>
          <View style={[styles.statCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
            {loadingData
              ? <View style={styles.statLoading}><ActivityIndicator size="small" color={c.primary} /></View>
              : <>
                  <Ionicons name="calendar-outline" size={18} color={c.primary} style={styles.statIcon} />
                  <Text style={[styles.statValue, { color: c.text }]}>
                    {user?.createdAt
                      ? new Date(user.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                      : '—'}
                  </Text>
                  <Text style={[styles.statLabel, { color: c.textSecondary }]}>{t('profile.memberSince')}</Text>
                </>
            }
          </View>
        </View>

        {/* ── Account details ───────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconWrap, { backgroundColor: c.primary + '15' }]}>
              <Ionicons name="person-outline" size={14} color={c.primary} />
            </View>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t('profile.account')}</Text>
            {/* <TouchableOpacity
              style={[styles.editBtn, { backgroundColor: c.primary + '14' }]}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('EditProfile')}
            >
              <Ionicons name="pencil-outline" size={11} color={c.primary} />
              <Text style={[styles.editBtnText, { color: c.primary }]}>{t('profile.editProfile')}</Text>
            </TouchableOpacity> */}
          </View>

          {/* Personal Info */}
          <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
            <View style={styles.accountCardHeader}>
              <Ionicons name="person-circle-outline" size={13} color={c.primary} />
              <Text style={[styles.accountCardTitle, { color: c.primary }]}>{t('profile.personalInfo')}</Text>
            </View>
            <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
              {user?.username && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="at-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('username')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.username}</Text>
                </View>
              )}
              {user?.category && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="pricetag-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.category')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{t(categoryLabels[user.category] ?? user.category)}</Text>
                </View>
              )}
              {user?.gender && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="male-female-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.gender')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text, textTransform: 'capitalize' }]}>{user.gender}</Text>
                </View>
              )}
              {user?.age && (
                <View style={[styles.accountRow, styles.accountRowLast]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="calendar-number-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.age')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.age} {t('profile.years')}</Text>
                </View>
              )}
            </View>
          </View>

          {/* Location */}
          <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
            <View style={styles.accountCardHeader}>
              <Ionicons name="location-outline" size={13} color={c.primary} />
              <Text style={[styles.accountCardTitle, { color: c.primary }]}>{t('profile.location')}</Text>
            </View>
            <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
              {user?.state && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="map-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.state')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.state}</Text>
                </View>
              )}
              {user?.district && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="business-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.district')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.district}</Text>
                </View>
              )}
              {user?.block && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="grid-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.block')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.block}</Text>
                </View>
              )}
              {user?.village && (
                <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="home-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.village')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.village}</Text>
                </View>
              )}
              {user?.kvk && (
                <View style={[styles.accountRow, styles.accountRowLast]}>
                  <View style={styles.accountRowLeft}>
                    <Ionicons name="school-outline" size={13} color={c.textTertiary} />
                    <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.kvk')}</Text>
                  </View>
                  <Text style={[styles.accountValue, { color: c.text }]}>{user.kvk}</Text>
                </View>
              )}
            </View>
          </View>

          {/* Education — students only */}
          {user?.category === 'student' && (
            <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
              <View style={styles.accountCardHeader}>
                <Ionicons name="school-outline" size={13} color={c.primary} />
                <Text style={[styles.accountCardTitle, { color: c.primary }]}>{t('profile.education')}</Text>
              </View>
              <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
                {user?.courseName && (
                  <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="book-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.course')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.courseName}</Text>
                  </View>
                )}
                {user?.collegeName && (
                  <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="business-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.college')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.collegeName}</Text>
                  </View>
                )}
                {user?.universityName && (
                  <View style={[styles.accountRow, styles.accountRowLast]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="ribbon-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.university')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.universityName}</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Farming — farmers only */}
          {user?.category === 'farmer' && (
            <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
              <View style={styles.accountCardHeader}>
                <Ionicons name="leaf-outline" size={13} color={c.primary} />
                <Text style={[styles.accountCardTitle, { color: c.primary }]}>{t('profile.farming')}</Text>
              </View>
              <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
                {user?.farmSize && (
                  <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="resize-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.farmSize')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.farmSize} {t('profile.acres')}</Text>
                  </View>
                )}
                {user?.cropType && (
                  <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="grid-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.crop')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.cropType}</Text>
                  </View>
                )}
                {user?.season && (
                  <View style={[styles.accountRow, styles.accountRowLast]}>
                    <View style={styles.accountRowLeft}>
                      <Ionicons name="partly-sunny-outline" size={13} color={c.textTertiary} />
                      <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.season')}</Text>
                    </View>
                    <Text style={[styles.accountValue, { color: c.text }]}>{user.season}</Text>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>

        {/* ── Organisation details ──────────────────────────── */}
        {(() => {
          const u = user as any;
          const hasAny = !!(u.organisationType || u.organizationName || u.organizationRole ||
            u.numberOfFarmers != null || u.organizationState || u.organizationDistrict ||
            u.organizationBlock || u.organizationVillage);
          if (!hasAny) return false;
          return (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIconWrap, { backgroundColor: c.primary + '15' }]}>
                  <Ionicons name="business-outline" size={14} color={c.primary} />
                </View>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('profile.organisationDetails')}</Text>
              </View>

              {/* Org Info */}
              <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
                <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
                  {u.organisationType && (
                    <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                      <View style={styles.accountRowLeft}>
                        <Ionicons name="grid-outline" size={13} color={c.textTertiary} />
                        <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.orgType')}</Text>
                      </View>
                      <Text style={[styles.accountValue, { color: c.text }]}>{u.organisationType}</Text>
                    </View>
                  )}
                  {u.organizationName && (
                    <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                      <View style={styles.accountRowLeft}>
                        <Ionicons name="business-outline" size={13} color={c.textTertiary} />
                        <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.orgName')}</Text>
                      </View>
                      <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationName}</Text>
                    </View>
                  )}
                  {u.organizationRole && (
                    <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                      <View style={styles.accountRowLeft}>
                        <Ionicons name="ribbon-outline" size={13} color={c.textTertiary} />
                        <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.orgRole')}</Text>
                      </View>
                      <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationRole}</Text>
                    </View>
                  )}
                  {u.numberOfFarmers != null && (
                    <View style={[styles.accountRow, styles.accountRowLast]}>
                      <View style={styles.accountRowLeft}>
                        <Ionicons name="people-outline" size={13} color={c.textTertiary} />
                        <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.members')}</Text>
                      </View>
                      <Text style={[styles.accountValue, { color: c.text }]}>{u.numberOfFarmers}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Org Location */}
              {(u.organizationState || u.organizationDistrict || u.organizationBlock || u.organizationVillage) && (
                <View style={[styles.accountCard, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
                  <View style={styles.accountCardHeader}>
                    <Ionicons name="location-outline" size={13} color={c.primary} />
                    <Text style={[styles.accountCardTitle, { color: c.primary }]}>{t('profile.organisationLocation')}</Text>
                  </View>
                  <View style={[styles.accountRows, { borderTopColor: c.borderSubtle }]}>
                    {u.organizationState && (
                      <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                        <View style={styles.accountRowLeft}>
                          <Ionicons name="map-outline" size={13} color={c.textTertiary} />
                          <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.state')}</Text>
                        </View>
                        <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationState}</Text>
                      </View>
                    )}
                    {u.organizationDistrict && (
                      <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                        <View style={styles.accountRowLeft}>
                          <Ionicons name="business-outline" size={13} color={c.textTertiary} />
                          <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.district')}</Text>
                        </View>
                        <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationDistrict}</Text>
                      </View>
                    )}
                    {u.organizationBlock && (
                      <View style={[styles.accountRow, { borderBottomColor: c.borderSubtle }]}>
                        <View style={styles.accountRowLeft}>
                          <Ionicons name="grid-outline" size={13} color={c.textTertiary} />
                          <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.block')}</Text>
                        </View>
                        <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationBlock}</Text>
                      </View>
                    )}
                    {u.organizationVillage && (
                      <View style={[styles.accountRow, styles.accountRowLast]}>
                        <View style={styles.accountRowLeft}>
                          <Ionicons name="home-outline" size={13} color={c.textTertiary} />
                          <Text style={[styles.accountLabel, { color: c.textTertiary }]}>{t('profile.village')}</Text>
                        </View>
                        <Text style={[styles.accountValue, { color: c.text }]}>{u.organizationVillage}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          );
        })()}

        {/* ── Crops ──────────────────────────────────────────── */}
        {userCrops.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t('profile.crops')}</Text>
            <View style={styles.cropTags}>
              {userCrops.map((crop) => (
                <View key={crop.id} style={[styles.cropTag, { backgroundColor: c.primary + '14', borderColor: c.primary + '30' }]}>
                  <Ionicons name="leaf-outline" size={11} color={c.primary} />
                  <Text style={[styles.cropTagText, { color: c.primary }]}>{crop.cropName}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ── Actions ───────────────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconWrap, { backgroundColor: c.primary + '15' }]}>
              <Ionicons name="flash-outline" size={14} color={c.primary} />
            </View>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t('profile.actions')}</Text>
          </View>
          <View style={[styles.card, { backgroundColor: c.surface, ...tokens.shadowSm }]}>
            {SHOW_WALLET && (
              <TouchableOpacity
                style={styles.actionRow}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('PaymentDetails')}
              >
                <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="wallet-outline" size={16} color={c.primary} />
                </View>
                <Text style={[styles.actionLabel, { color: c.text }]}>{t('profile.paymentMethods')}</Text>
                <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('ReportScreen')}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                <Ionicons name="flag-outline" size={16} color={c.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: c.text }]}>{t('report.title')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('FaqsList')}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                <Ionicons name="help-circle-outline" size={16} color={c.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: c.text }]}>{t('profile.helpAndFeedback')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('TermsOfService')}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                <Ionicons name="document-text-outline" size={16} color={c.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: c.text }]}>{t('profile.termsOfService')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('PrivacyPolicy')}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                <Ionicons name="shield-checkmark-outline" size={16} color={c.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: c.text }]}>{t('profile.privacyPolicy')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={() => {
                const email = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;
                if (email) Linking.openURL(`mailto:${email}`).catch(() => {});
              }}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.primary + '18' }]}>
                <Ionicons name="mail-outline" size={16} color={c.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: c.text }]}>{t('profile.contactAdmin')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textTertiary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: c.borderSubtle }]} />

            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              onPress={handleLogoutPress}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: c.error + '15' }]}>
                <Ionicons name="log-out-outline" size={16} color={c.error} />
              </View>
              <Text style={[styles.actionLabel, { color: c.error }]}>{t('profile.signOut')}</Text>
            </TouchableOpacity>
          </View>
        </View>

      </ScrollView>

      <ConfirmModal
        visible={showLogoutConfirm}
        title={t('profile.signOut')}
        message={t('profile.signOutConfirm')}
        confirmLabel={t('profile.signOutAction')}
        variant="danger"
        onConfirm={handleLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
      />
    </SafeAreaView>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingBottom: tokens.spacing10 + 20 },

  // ── Shared
  section: { paddingHorizontal: tokens.spacing4, marginBottom: tokens.spacing5 },
  sectionTitle: { fontSize: 14, fontWeight: '700', flex: 1 },
  sectionTitleRow: {
    flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2,
    marginBottom: tokens.spacing3, paddingLeft: 2,
  },
  countBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: tokens.spacing2 + 2, paddingVertical: 2,
    borderRadius: tokens.radiusFull,
  },
  countText: { fontSize: 11, fontWeight: '700' },

  card: {
    borderRadius: tokens.radiusLg,
    padding: tokens.spacing4,
    overflow: 'hidden',
  },

  divider: { height: 1, marginVertical: tokens.spacing1 },
  dividerLine: { height: 1, marginTop: tokens.spacing3 },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing2,
    marginBottom: tokens.spacing3,
    height: 28,
  },
  sectionIconWrap: {
    width: 26, height: 26,
    borderRadius: tokens.radius,
    alignItems: 'center', justifyContent: 'center',
  },
  groupLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: tokens.spacing3,
  },
  fieldGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  fieldCell: {
    width: '50%',
    paddingVertical: tokens.spacing1 + 1,
    paddingRight: tokens.spacing2,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 2,
  },
  fieldValue: {
    fontSize: 13,
    fontWeight: '700',
  },

  // ── Account section (new)
  editBtn: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: tokens.spacing3,
    paddingVertical: tokens.spacing1 + 1,
    borderRadius: tokens.radiusFull,
    gap: 4,
  },
  editBtnText: { fontSize: 12, fontWeight: '700' },

  accountCard: {
    borderRadius: tokens.radiusMd,
    marginBottom: tokens.spacing3,
    overflow: 'hidden',
  },
  accountCardHeader: {
    flexDirection: 'row', alignItems: 'center',
    gap: tokens.spacing2,
    paddingHorizontal: tokens.spacing4,
    paddingTop: tokens.spacing4,
    paddingBottom: tokens.spacing3,
  },
  accountCardTitle: {
    fontSize: 13, fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  accountRows: {
    borderTopWidth: 1,
    borderTopColor: 'transparent', // overridden inline via [styles.accountRows, { borderTopColor: c.borderSubtle }]
  },
  accountRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing4,
    paddingVertical: tokens.spacing3,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent', // overridden inline via [styles.accountRow, { borderBottomColor: c.borderSubtle }]
  },
  accountRowLast: { borderBottomWidth: 0 },
  accountRowLeft: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2 },
  accountLabel: { fontSize: 13, fontWeight: '500' },
  accountValue: { fontSize: 13, fontWeight: '600', textAlign: 'right', flex: 1, marginLeft: tokens.spacing3 },

  // ── Hero
  heroCard: {
    marginHorizontal: tokens.spacing4,
    marginTop: tokens.spacing4,
    marginBottom: tokens.spacing4,
    borderRadius: tokens.radiusLg,
    overflow: 'hidden',
  },

  // ── Tier card
  tierCard: {
    marginHorizontal: tokens.spacing4,
    marginBottom: tokens.spacing4,
    borderRadius: tokens.radiusLg,
    padding: tokens.spacing4,
    overflow: 'hidden',
  },
  tierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing3,
  },
  tierIconWrap: {
    width: 44, height: 44,
    borderRadius: tokens.radiusMd,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  tierMeta: { flex: 1 },
  tierLabel: { fontSize: 17, fontWeight: '800' },
  tierApproved: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  nextTierPill: {
    paddingHorizontal: tokens.spacing2 + 2,
    paddingVertical: 4,
    borderRadius: tokens.radiusFull,
    flexShrink: 0,
  },
  nextTierText: { fontSize: 11, fontWeight: '700' },
  tierProgressWrap: { marginTop: tokens.spacing3 },
  tierProgressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  tierProgressFill: {
    height: '100%',
    borderRadius: 3,
  },
  tierProgressLabel: {
    fontSize: 11, fontWeight: '500', marginTop: tokens.spacing1 + 1,
    textAlign: 'center',
  },
  tierMilestones: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: tokens.spacing3,
    paddingTop: tokens.spacing3,
    borderTopWidth: 1,
    borderTopColor: 'transparent', // overridden inline via [styles.tierMilestones, { borderTopColor: c.borderSubtle }]
  },
  tierMilestone: { alignItems: 'center', flex: 1 },
  milestoneDot: {
    width: 20, height: 20,
    borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 4,
  },
  milestoneLabel: { fontSize: 11, fontWeight: '700' },
  milestoneThreshold: { fontSize: 10, fontWeight: '500', marginTop: 1 },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: tokens.spacing4,
    gap: tokens.spacing3,
  },
  avatarRing: {
    width: 60, height: 60,
    borderRadius: tokens.radiusFull,
    borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  avatarCircle: {
    width: 54, height: 54,
    borderRadius: tokens.radiusFull,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitial: { fontSize: 24, fontWeight: '800' },
  avatarBadge: {
    position: 'absolute',
    bottom: -1, right: -1,
    width: 18, height: 18,
    borderRadius: tokens.radiusFull,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2,
  },
  heroInfo: { flex: 1, gap: 3 },
  heroName: { fontSize: 20, fontWeight: '800' },
  heroContactRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroContactText: { fontSize: 12, fontWeight: '500' },
  categoryBadge: {
    flexDirection: 'row', alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: tokens.spacing2 + 2,
    paddingVertical: 3,
    borderRadius: tokens.radiusFull,
    gap: 4,
  },
  categoryText: { fontSize: 11, fontWeight: '600' },
  verificationPill: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: tokens.spacing2 + 2,
    paddingVertical: 4,
    borderRadius: tokens.radiusFull,
    gap: 4,
    flexShrink: 0,
  },
  verificationText: { fontSize: 11, fontWeight: '700' },

  // ── Stats
  statsRow: {
    flexDirection: 'row',
    marginHorizontal: tokens.spacing4,
    gap: tokens.spacing2,
    marginBottom: tokens.spacing5,
  },
  statCard: {
    flex: 1,
    borderRadius: tokens.radiusMd,
    paddingVertical: tokens.spacing4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIcon: { marginBottom: tokens.spacing1 },
  statValue: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  statLabel: { fontSize: 10, fontWeight: '500', marginTop: 2, textAlign: 'center' },
  statLoading: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // ── Crops
  cropTags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing2 },
  cropTag: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: tokens.spacing3,
    paddingVertical: tokens.spacing1 + 2,
    borderRadius: tokens.radiusFull,
    borderWidth: 1,
    gap: 4,
  },
  cropTagText: { fontSize: 12, fontWeight: '600' },

  // ── Actions
  actionRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: tokens.spacing3 + 1,
    gap: tokens.spacing3,
  },
  actionIconWrap: {
    width: 34, height: 34,
    borderRadius: tokens.radius,
    alignItems: 'center', justifyContent: 'center',
  },
  actionLabel: { fontSize: 15, fontWeight: '600', flex: 1 },
});