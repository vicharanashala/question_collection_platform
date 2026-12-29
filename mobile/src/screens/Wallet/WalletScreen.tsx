import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Modal, ActivityIndicator, Animated, TextInput,  } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Button } from '../../components/Button';
import { Ionicons } from '@expo/vector-icons';
import { TooltipIcon } from '../../components/TooltipIcon';
import { EmptyState } from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from 'react-i18next';
import { walletApi, questionApi, getErrorMessage } from '../../api/client';
import { TranslatableTextReadOnly } from '../../components/TranslatableTextReadOnly';
import { tokens } from '../../utils/theme';
import { REWARD_TIERS } from '../../utils/constants';
import { Transaction } from '../../types';
import { formatINRFull, formatINRCompact, getBalanceFontSize, getStatFontSize } from '../../utils/currency';

// ─── Filter options ───────────────────────────────────────────────────────────

type TxType = 'all' | 'credit' | 'debit';
type TxSource = 'all' | 'reward' | 'withdrawal' | 'refund';
type TxStatus = 'all' | 'completed' | 'pending' | 'failed' | 'reversed' | 'rejected';


// ─── Transaction Detail Modal ─────────────────────────────────────────────────

interface TxDetailProps {
  tx: Transaction | null;
  visible: boolean;
  onClose: () => void;
  statusColors: Record<string, string>;
  c: ReturnType<typeof useTheme>['theme']['colors'];
}

function TxDetailModal({ tx, visible, onClose, statusColors, c, onRevoke }: TxDetailProps & { onRevoke?: () => void }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [question, setQuestion] = useState<Record<string, unknown> | null>(null);
  const [loadingQ, setLoadingQ] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [selectedLang, setSelectedLang] = useState('');
  const [wd, setWd] = useState<Record<string, unknown> | null>(null);
  const [loadingWd, setLoadingWd] = useState(false);

  useEffect(() => {
    if (!tx || !visible) { setQuestion(null); setWd(null); return; }
    // For reward transactions, fetch the referenced question
    if (tx.source === 'reward' && tx.referenceId) {
      setLoadingQ(true);
      questionApi.get(tx.referenceId as string)
        .then((res) => setQuestion(res.data as Record<string, unknown>))
        .catch(() => setQuestion(null))
        .finally(() => setLoadingQ(false));
    } else {
      setQuestion(null);
    }
    // For withdrawal transactions, fetch full withdrawal details
    if (tx.source === 'withdrawal' && tx.referenceId) {
      setLoadingWd(true);
      walletApi.getWithdrawal(tx.referenceId as string)
        .then((res) => setWd(res.data as Record<string, unknown>))
        .catch(() => setWd(null))
        .finally(() => setLoadingWd(false));
    } else {
      setWd(null);
    }
  }, [tx, visible]);

  async function handleRevokeWithdrawal() {
    if (!tx?.referenceId) return;
    setRevoking(true);
    try {
      await walletApi.cancelWithdrawal(tx.referenceId as string);
      showToast(t('wallet.withdrawalRevoked'), 'success');
      onRevoke?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('wallet.failed');
      showToast(msg, 'error');
    } finally {
      setRevoking(false);
    }
  }

  if (!tx) return null;

  const isCredit = tx.type === 'credit';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={txModalStyles.overlay}>
        <View style={[txModalStyles.sheet, { backgroundColor: c.surface }]}>
          {/* Header */}
          <View style={txModalStyles.handleBar} />
          <View style={txModalStyles.header}>
            <Text style={[txModalStyles.headerTitle, { color: c.text }]}>
              {t('wallet.txDetail')}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={22} color={c.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={txModalStyles.body} showsVerticalScrollIndicator={false}>
            {/* Amount + Status */}
            <View style={[txModalStyles.amountCard, { backgroundColor: isCredit ? c.success + '12' : c.error + '12' }]}>
              <Text style={[txModalStyles.amountLabel, { color: isCredit ? c.success : c.error }]}>
                {isCredit ? t('wallet.credit') : t('wallet.debit')}
              </Text>
              <Text style={[txModalStyles.amountValue, { color: isCredit ? c.success : c.error }]}>
                {isCredit ? '+' : '−'}₹{Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Text>
              <View style={[txModalStyles.statusPill, { backgroundColor: (statusColors[tx.status] ?? c.textTertiary) + '22' }]}>
                <Text style={[txModalStyles.statusText, { color: statusColors[tx.status] ?? c.textTertiary }]}>
                  {tx.status.charAt(0).toUpperCase() + tx.status.slice(1)}
                </Text>
              </View>
            </View>

            {/* Meta rows */}
            <View style={txModalStyles.metaSection}>
              <TxMetaRow label={t('wallet.txSource')} value={
                tx.source.charAt(0).toUpperCase() + tx.source.slice(1).replace(/_/g, ' ')
              } c={c} />
              <TxMetaRow label={t('wallet.txType')} value={
                tx.type.charAt(0).toUpperCase() + tx.type.slice(1)
              } c={c} />
              <TxMetaRow label={t('wallet.txDate')} value={
                new Date(tx.createdAt).toLocaleString('en-IN', {
                  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                })
              } c={c} />
              <TxMetaRow label={t('wallet.txBalanceAfter')} value={
                `₹${Number(tx.balanceAfter).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
              } c={c} />
              {tx.rejectionReason ? (
                <View style={txModalStyles.rejectionRow}>
                  <Text style={[txModalStyles.rejectionLabel, { color: c.error }]}>
                    {t('wallet.rejectionReason')}
                  </Text>
                  <Text style={[txModalStyles.rejectionValue, { color: c.error }]} selectable>
                    {tx.rejectionReason}
                  </Text>
                </View>
              ) : tx.description ? (
                <TxMetaRow label={t('wallet.txDescription')} value={tx.description} c={c} />
              ) : null}
            </View>

            {/* Reward source — question details */}
            {tx.source === 'reward' && (
              <View style={[txModalStyles.questionSection, { borderColor: c.border }]}>
                <View style={txModalStyles.questionSectionHeader}>
                  <Ionicons name="chatbubble-outline" size={16} color={c.primary} />
                  <Text style={[txModalStyles.questionSectionTitle, { color: c.text }]}>
                    {t('wallet.relatedQuestion')}
                  </Text>
                </View>
                {loadingQ ? (
                  <ActivityIndicator size="small" color={c.primary} style={{ marginVertical: tokens.spacing3 }} />
                ) : question ? (
                  <View style={txModalStyles.questionGrid}>
                    {/* questionText — translatable */}
                    {question.questionText ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.questionText')}
                        </Text>
                        <TranslatableTextReadOnly
                          text={question.questionText as string}
                          selectedLang={selectedLang}
                          onLangChange={setSelectedLang}
                        />
                      </View>
                    ) : null}

                    {/* Static fields */}
                    {question.language ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.questionLanguage')}
                        </Text>
                        <Text style={[txModalStyles.questionValue, { color: c.text }]} numberOfLines={1}>
                          {question.language as string}
                        </Text>
                      </View>
                    ) : null}
                    {question.cropType ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.questionCrop')}
                        </Text>
                        <Text style={[txModalStyles.questionValue, { color: c.text }]} numberOfLines={1}>
                          {question.cropType as string}
                        </Text>
                      </View>
                    ) : null}
                    {question.season ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.questionSeason')}
                        </Text>
                        <Text style={[txModalStyles.questionValue, { color: c.text }]} numberOfLines={1}>
                          {question.season as string}
                        </Text>
                      </View>
                    ) : null}
                    {question.state ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.questionState')}
                        </Text>
                        <Text style={[txModalStyles.questionValue, { color: c.text }]} numberOfLines={1}>
                          {question.state as string}
                        </Text>
                      </View>
                    ) : null}

                    {/* approvalReason — translatable */}
                    {(question as Record<string, unknown>).approvalReason ? (
                      <View style={txModalStyles.questionRow}>
                        <Text style={[txModalStyles.questionLabel, { color: c.textTertiary }]}>
                          {t('wallet.approvalReason')}
                        </Text>
                        <TranslatableTextReadOnly
                          text={(question as Record<string, unknown>).approvalReason as string}
                          selectedLang={selectedLang}
                          onLangChange={setSelectedLang}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <Text style={[txModalStyles.questionNA, { color: c.textTertiary }]}>
                    {t('wallet.questionNotAvailable')}
                  </Text>
                )}
              </View>
            )}

            {/* Withdrawal payout details */}
            {tx.source === 'withdrawal' && (
              <View style={[txModalStyles.questionSection, { borderColor: c.border }]}>
                <View style={txModalStyles.questionSectionHeader}>
                  <Ionicons name="cash-outline" size={16} color={c.primary} />
                  <Text style={[txModalStyles.questionSectionTitle, { color: c.text }]}>{t('walletScreen.payoutDetails')}</Text>
                </View>
                {loadingWd ? (
                  <ActivityIndicator size="small" color={c.primary} />
                ) : wd ? (
                  <View style={{ gap: tokens.spacing2 }}>
                    {/* Payout method badge */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2 }}>
                      <View style={[txModalStyles.methodBadge, { backgroundColor: c.primary + '15' }]}>
                        <Text style={[txModalStyles.methodBadgeText, { color: c.primary }]}>
                          {(wd['payoutMethod'] as string)?.toUpperCase()}
                        </Text>
                      </View>
                      {wd['status'] && (
                        <View style={[{ backgroundColor: (statusColors[wd['status'] as string] ?? c.textTertiary) + '20', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }]}>
                          <Text style={{ fontSize: 11, fontWeight: '600', color: statusColors[wd['status'] as string] ?? c.textTertiary }}>
                            {(wd['status'] as string)?.toUpperCase()}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* UPI or Bank details */}
                    {(wd['payoutMethod'] === 'upi' || wd['payoutMethod'] === 'UPI') ? (
                      <View style={txModalStyles.payoutRow}>
                        <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('wallet.withdrawal.upiId')}</Text>
                        <Text style={[txModalStyles.payoutValue, { color: c.text }]} selectable>
                          {String((wd['payoutDetails'] && (wd['payoutDetails'] as Record<string,unknown>)['upiId']) ?? '—')}
                        </Text>
                      </View>
                    ) : (
                      <>
                        <View style={txModalStyles.payoutRow}>
                          <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('wallet.withdrawal.accountNumber')}</Text>
                          <Text style={[txModalStyles.payoutValue, { color: c.text }]} selectable>
                            {String((wd['payoutDetails'] as Record<string,unknown>)?.['accountNumber'] ?? (wd['payoutDetails'] as Record<string,unknown>)?.['account_number'] ?? '—')}
                          </Text>
                        </View>
                        <View style={txModalStyles.payoutRow}>
                          <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('walletScreen.ifsc')}</Text>
                          <Text style={[txModalStyles.payoutValue, { color: c.text }]} selectable>
                            {String((wd['payoutDetails'] as Record<string,unknown>)?.['ifsc'] ?? (wd['payoutDetails'] as Record<string,unknown>)?.['ifscCode'] ?? '—')}
                          </Text>
                        </View>
                        {(wd['payoutDetails'] as Record<string,unknown>)?.['bankName'] && (
                          <View style={txModalStyles.payoutRow}>
                            <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('walletScreen.bank')}</Text>
                            <Text style={[txModalStyles.payoutValue, { color: c.text }]}>
                              {String((wd['payoutDetails'] as Record<string,unknown>)['bankName'])}
                            </Text>
                          </View>
                        )}
                      </>
                    )}

                    {/* Rejection reason */}
                    {wd['rejectionReason'] && (
                      <View style={[txModalStyles.payoutRow, { flexDirection: 'column', alignItems: 'flex-start' }]}>
                        <Text style={[txModalStyles.payoutLabel, { color: c.error }]}>{t('notifications.rejectionReason')}</Text>
                        <Text style={[txModalStyles.payoutValue, { color: c.error }]} selectable>
                          {String(wd['rejectionReason'])}
                        </Text>
                      </View>
                    )}

                    {/* Processed at */}
                    {wd['processedAt'] && (
                      <View style={txModalStyles.payoutRow}>
                        <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('withdrawalDetailModal.processed')}</Text>
                        <Text style={[txModalStyles.payoutValue, { color: c.text }]}>
                          {new Date(wd['processedAt'] as string).toLocaleString('en-IN', {
                            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                          })}
                        </Text>
                      </View>
                    )}

                    {/* UTR Number — shown only when payment is completed */}
                    {(wd['utrNumber'] || wd['razorpayPayoutId']) && wd.status === 'completed' && (
                      <>
                        {wd['utrNumber'] && (
                          <View style={txModalStyles.payoutRow}>
                            <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('wallet.utrNumber')}</Text>
                            <Text style={[txModalStyles.payoutValue, { color: c.text }]} selectable>
                              {String(wd['utrNumber'])}
                            </Text>
                          </View>
                        )}
                        {wd['razorpayPayoutId'] && (
                          <View style={txModalStyles.payoutRow}>
                            <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('wallet.razorpayPayoutId')}</Text>
                            <Text style={[txModalStyles.payoutValue, { color: c.text }]} selectable>
                              {String(wd['razorpayPayoutId'])}
                            </Text>
                          </View>
                        )}
                      </>
                    )}

                    {/* Withdrawal ID */}
                    <View style={txModalStyles.payoutRow}>
                      <Text style={[txModalStyles.payoutLabel, { color: c.textTertiary }]}>{t('walletScreen.withdrawalId')}</Text>
                      <Text style={[txModalStyles.payoutValue, { color: c.text, fontSize: 11 }]} selectable>
                        {String(wd['id'] ?? tx.referenceId)}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text style={{ color: c.textSecondary, fontSize: 13 }}>
                    {tx.referenceId ? `ID: ${tx.referenceId}` : '—'}
                  </Text>
                )}
              </View>
            )}
          </ScrollView>

          {/* Retry disclaimer — only for withdrawals where payment failed/rejected (not for completed or reversed) */}
          {tx.source === 'withdrawal' && wd && (tx.status === 'failed' || tx.status === 'rejected') && (
            <View style={{ backgroundColor: c.surfaceHighlight ?? '#FEF3E7', borderRadius: 10, padding: 12, marginBottom: 16 }}>
              <Text style={{ color: c.textSecondary, fontSize: 12, lineHeight: 18 }}>
                {String((wd.retryCount as number) ?? 0) > 0
                  ? `Your payment was attempted but could not be completed (Attempt ${(wd.retryCount as number) + 1}). We will retry the transaction and finalize your withdrawal shortly. You will be notified once the process is complete.`
                  : t('walletScreen.yourPaymentWasAttempted')}
              </Text>
            </View>
          )}

          {/* Reversal disclaimer — for payouts that were reversed (money returned to wallet) */}
          {tx.source === 'withdrawal' && wd && tx.status === 'reversed' && (
            <View style={{ backgroundColor: c.surfaceHighlight ?? '#FEF3E7', borderRadius: 10, padding: 12, marginBottom: 16 }}>
              <Text style={{ color: c.textSecondary, fontSize: 12, lineHeight: 18 }}>{t('walletScreen.yourPaymentWasReversed')}</Text>
            </View>
          )}

          {/* Cancel withdrawal button — only for pending withdrawal transactions */}
          {tx.source === 'withdrawal' && wd?.status === 'pending' && (
            <View style={[txModalStyles.footer, txModalStyles.footerFullWidth, { flexDirection: 'column' }]}>
              <Button
                title={t('wallet.cancelWithdrawal')}
                variant="destructive"
                loading={revoking}
                onPress={handleRevokeWithdrawal}
              />
            </View>
          )}

          {/* Close button — all other transactions */}
          {!(tx.source === 'withdrawal' && wd?.status === 'pending') && (
            <View style={[txModalStyles.footer, txModalStyles.footerFullWidth, { flexDirection: 'column' }]}>
              <Button title={t('common.cancel')} variant="outline" onPress={onClose} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function TxMetaRow({ label, value, c }: { label: string; value: string; c: ReturnType<typeof useTheme>['theme']['colors'] }) {
  return (
    <View style={txModalStyles.metaRow}>
      <Text style={[txModalStyles.metaLabel, { color: c.textTertiary }]}>{label}</Text>
      <Text style={[txModalStyles.metaValue, { color: c.text }]} selectable>{value}</Text>
    </View>
  );
}

const txModalStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: tokens.radiusXl,
    borderTopRightRadius: tokens.radiusXl,
    maxHeight: '88%',
    paddingBottom: tokens.spacing6,
  },
  handleBar: {
    width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: tokens.spacing3,
    backgroundColor: '#aaa', marginBottom: tokens.spacing2,
  },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: tokens.spacing5, marginBottom: tokens.spacing4,
  },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  body: { paddingHorizontal: tokens.spacing5 },
  amountCard: {
    borderRadius: tokens.radiusLg, padding: tokens.spacing5,
    alignItems: 'center', marginBottom: tokens.spacing5,
  },
  amountLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.05 * 12, textTransform: 'uppercase' },
  amountValue: { fontSize: 36, fontWeight: '800', marginVertical: tokens.spacing2 },
  statusPill: { borderRadius: 20, paddingHorizontal: tokens.spacing3, paddingVertical: 4 },
  statusText: { fontSize: 12, fontWeight: '600' },
  metaSection: { marginBottom: tokens.spacing4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: tokens.spacing3, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#eee' },
  rejectionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: tokens.radiusMd,
    padding: tokens.spacing3,
    marginTop: tokens.spacing1,
    marginBottom: tokens.spacing2,
  },
  rejectionLabel: { fontSize: 12, fontWeight: '700', flex: 1 },
  rejectionValue: { fontSize: 13, fontWeight: '500', flex: 2, textAlign: 'right' },
  metaLabel: { fontSize: 13, flex: 1, paddingRight: tokens.spacing3 },
  metaValue: { fontSize: 13, flex: 2, textAlign: 'right', fontWeight: '500' },
  questionSection: { borderWidth: 1, borderRadius: tokens.radiusLg, padding: tokens.spacing4, marginBottom: tokens.spacing4 },
  questionSectionHeader: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2, marginBottom: tokens.spacing3 },
  questionSectionTitle: { fontSize: 14, fontWeight: '700' },
  questionGrid: { gap: tokens.spacing3 },
  questionRow: { gap: 2 },
  questionLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.05 * 11 },
  questionValue: { fontSize: 14 },
  questionNA: { fontSize: 13, fontStyle: 'italic' },
  withdrawalId: { fontSize: 12, fontFamily: 'monospace' },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  payoutLabel: { fontSize: 12, fontWeight: '600' },
  payoutValue: { fontSize: 13, fontWeight: '500' },
  methodBadge: { borderRadius: tokens.radiusSm, paddingHorizontal: 8, paddingVertical: 3 },
  methodBadgeText: { fontSize: 10, fontWeight: '700' },
  footer: { paddingHorizontal: tokens.spacing5, paddingTop: tokens.spacing4, flexDirection: 'row', gap: tokens.spacing3, paddingBottom: tokens.spacing2 },
  footerFullWidth: { flexDirection: 'column' },
});

// ─── Filter Pill ──────────────────────────────────────────────────────────────

interface FilterPillProps {
  label: string;
  active: boolean;
  onPress: () => void;
  c: ReturnType<typeof useTheme>['theme']['colors'];
}

function FilterPill({ label, active, onPress, c }: FilterPillProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        filterStyles.pill,
        { backgroundColor: active ? c.primary : c.surface, borderColor: active ? c.primary : c.border },
      ]}
    >
      <Text style={[filterStyles.pillText, { color: active ? '#fff' : c.text }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const filterStyles = StyleSheet.create({
  pill: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: tokens.spacing3,
    paddingVertical: 6,
  },
  pillText: { fontSize: 13, fontWeight: '600' },
});

// ─── Shimmer Withdraw Card ────────────────────────────────────────────────────

// ─── Main WalletScreen ────────────────────────────────────────────────────────

export function WalletScreen() {
  const navigation = useNavigation();
  const { theme, isDark } = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [balance, setBalance] = useState<number | null>(null);
  const [minWithdrawal, setMinWithdrawal] = useState<number>(50);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filter state
  const [filterType, setFilterType] = useState<TxType>('all');
  const [filterSource, setFilterSource] = useState<TxSource>('all');
  const [filterStatus, setFilterStatus] = useState<TxStatus>('all');
  const [showFilters, setShowFilters] = useState(false);

  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [approvedCount, setApprovedCount] = useState(0);

  const fetchData = useCallback(async () => {
    try {
      const [balanceRes, configRes, statsRes, detailsRes] = await Promise.allSettled([
        walletApi.getBalance(),
        walletApi.getWalletConfig(),
        questionApi.getStats(),
        walletApi.getPaymentDetails(),
      ]);
      if (statsRes.status === 'fulfilled') setApprovedCount(Number(statsRes.value.data?.totalApproved ?? 0));
      if (detailsRes.status === 'fulfilled') setPaymentDetails(detailsRes.value.data as PaymentDetailItem[]);

      if (balanceRes.status === 'fulfilled') {
        setBalance(balanceRes.value.data.balance);
      }
      if (configRes.status === 'fulfilled') {
        setMinWithdrawal(configRes.value.data.minWithdrawalAmount ?? 50);
      }

      // Load all pages so stats (totalEarned, withdrawn) are accurate
      const allTx: Transaction[] = [];
      let page = 1;
      const PAGE = 50;
      let hasMore = true;
      while (hasMore) {
        const res = await walletApi.getTransactions({ page, limit: PAGE });
        const items: Transaction[] = res.data.transactions ?? [];
        allTx.push(...items);
        hasMore = items.length === PAGE;
        page++;
      }
      setAllTransactions(allTx);
    } catch (err) {
      console.warn('[Wallet] Failed to load:', getErrorMessage(err, 'Failed to load wallet data. Please try again.'));
    }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }

  // ─── Withdraw amount ─────────────────────────────────────────────────────
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Payout form state (inside confirmation modal)
  const [payoutMethod, setPayoutMethod] = useState<'upi' | 'bank_transfer'>('upi');
  const [upiId, setUpiId] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [payoutError, setPayoutError] = useState('');

  // Payment detail selection
  type PaymentDetailStatus = 'pending' | 'in_progress' | 'verified' | 'failed';
  interface PaymentDetailItem {
    id: string;
    payoutMethod: 'upi' | 'bank_transfer';
    status: PaymentDetailStatus;
    displayValue: string;
    bankName: string | null;
    ifsc: string | null;
    accountHolderName: string | null;
    verifiedAt: string | null;
  }
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetailItem[]>([]);
  const [selectedPaymentDetailId, setSelectedPaymentDetailId] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const parsedAmount = parseFloat(withdrawAmount);
  const isValidAmount = !isNaN(parsedAmount) && parsedAmount >= minWithdrawal && parsedAmount <= (balance ?? 0);

  async function loadPaymentDetails() {
    setLoadingDetails(true);
    try {
      const res = await walletApi.getPaymentDetails();
      const items = res.data as PaymentDetailItem[];
      setPaymentDetails(items);
      // Auto-select the first verified item
      const verified = items.find((i) => i.status === 'verified');
      setSelectedPaymentDetailId(verified?.id ?? null);
    } catch {
      showToast(t('wallet.loadPaymentDetailsError'), 'error');
    } finally {
      setLoadingDetails(false);
    }
  }

  function showWithdrawConfirm() {
    if ((balance ?? 0) < minWithdrawal) {
      showToast(t('wallet.minWithdrawalError', { amount: minWithdrawal }), 'warning');
      return;
    }
    resetWithdrawForm();
    loadPaymentDetails().then(() => setConfirmOpen(true));
  }

  function resetWithdrawForm() {
    setWithdrawAmount('');
    setPayoutError('');
    setSelectedPaymentDetailId(null);
    setPaymentDetails([]);
    setUpiId('');
    setAccountNumber('');
    setIfsc('');
    setAccountHolderName('');
  }

  async function handleWithdraw() {
    const selected = paymentDetails.find((d) => d.id === selectedPaymentDetailId);
    if (!selected) {
      setPayoutError(t('wallet.paymentMethodRequired'));
      return;
    }
    if (selected.status !== 'verified') {
      setPayoutError(`${t('wallet.paymentMethodNotVerified')} (${selected.status})`);
      return;
    }
    setWithdrawing(true);
    setConfirmOpen(false);
    try {
      await walletApi.withdraw({
        amount: parsedAmount,
        paymentDetailId: selectedPaymentDetailId!,
      });
      showToast(t('wallet.success'), 'success');
      resetWithdrawForm();
      fetchData();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('wallet.failed');
      showToast(msg, 'error');
    } finally {
      setWithdrawing(false);
    }
  }

  // ─── Filtered transactions ──────────────────────────────────────────────────

  const filteredTransactions = useMemo(() => {
    const seen = new Set<string>();
    return allTransactions.filter((tx) => {
      if (seen.has(tx.id)) return false;
      seen.add(tx.id);
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (filterSource !== 'all' && tx.source !== filterSource) return false;
      if (filterStatus !== 'all' && tx.status !== filterStatus) return false;
      return true;
    });
  }, [allTransactions, filterType, filterSource, filterStatus]);

  const hasActiveFilters = filterType !== 'all' || filterSource !== 'all' || filterStatus !== 'all';

  function clearFilters() {
    setFilterType('all');
    setFilterSource('all');
    setFilterStatus('all');
  }

  const statusColors: Record<string, string> = {
    completed: c.success,
    pending: c.warning,
    failed: c.error,
    reversed: c.textTertiary,
    rejected: c.error,
  };

  if (loading) return null;

  // Quick stats
  const totalEarned = allTransactions
    .filter((tx) => tx.type === 'credit' && tx.status === 'completed' && tx.source === 'reward')
    .reduce((sum, tx) => sum + Number(tx.amount), 0);
  const totalWithdrawn = allTransactions
    .filter((tx) => tx.source === 'withdrawal' && tx.status === 'completed')
    .reduce((sum, tx) => sum + Number(tx.amount), 0);
  const pendingCount = allTransactions.filter((tx) => tx.status === 'pending').length;

  const verifiedCount = paymentDetails.filter((d) => d.status === 'verified').length;
  const primaryMethod = paymentDetails.find((d) => d.status === 'verified') ?? paymentDetails[0];
  const tierIdx = (() => {
    for (let i = REWARD_TIERS.length - 1; i >= 0; i--) if (approvedCount >= REWARD_TIERS[i].min) return i;
    return 0;
  })();
  const tierNames = [t('home.bronze'), t('home.silver'), t('home.gold')];
  const SOURCE_FILTERS: { key: TxSource; label: string }[] = [
    { key: 'all', label: t('wallet.filterAll') },
    { key: 'reward', label: 'Rewards' },
    { key: 'withdrawal', label: 'Withdrawals' },
  ];
  const money = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const quickAmounts = Array.from(new Set([minWithdrawal, minWithdrawal * 2].filter((a) => a <= (balance ?? 0))));
  const GREEN = '#0B3B27';
  const SOFT = '#E3EFE5';
  const pillColors: Record<string, { bg: string; fg: string }> = {
    completed: { bg: '#DCEFE0', fg: '#00552F' },
    pending: { bg: '#FFF1C9', fg: '#6E4700' },
    failed: { bg: '#FCE4E1', fg: '#8A1C13' },
    reversed: { bg: '#EFEDE4', fg: '#3F4943' },
    rejected: { bg: '#FCE4E1', fg: '#8A1C13' },
  };

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.container, { backgroundColor: isDark ? c.background : '#F6F5EF' }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[styles.title, { color: c.text }]}>{t('wallet.title')}</Text>
        </View>

        {/* Balance card */}
        <View style={nw.balanceCard}>
          <Text style={nw.balanceLabel}>{t('wallet.availableBalance')}</Text>
          <Text style={nw.balanceAmount}>{money(balance ?? 0)}</Text>
          <View style={nw.statsRow}>
            <View>
              <Text style={nw.statLabel}>Total earned</Text>
              <Text style={nw.statValue}>{money(totalEarned)}</Text>
            </View>
            <View style={{ marginLeft: 32 }}>
              <Text style={nw.statLabel}>{t('admin.withdrawn')}</Text>
              <Text style={nw.statValue}>{money(totalWithdrawn)}</Text>
            </View>
          </View>
          <TouchableOpacity style={nw.withdrawBtn} onPress={showWithdrawConfirm} disabled={withdrawing} activeOpacity={0.85}>
            <Ionicons name="arrow-up" size={16} color="#2B1D00" />
            <Text style={nw.withdrawBtnText}>{t('wallet.withdraw')}</Text>
          </TouchableOpacity>
          <Text style={nw.minNote}>Minimum withdrawal ₹{minWithdrawal.toLocaleString('en-IN')}</Text>
        </View>

        {/* Payout method */}
        <TouchableOpacity
          style={[nw.card, nw.payoutRow, { backgroundColor: c.surface, borderColor: c.border }]}
          onPress={() => (navigation as any).navigate('PaymentDetails')}
          activeOpacity={0.8}
        >
          <View style={nw.payoutIcon}>
            <Ionicons name={primaryMethod?.payoutMethod === 'bank_transfer' ? 'business-outline' : 'phone-portrait-outline'} size={18} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nw.smallMuted, { color: c.textSecondary }]}>{t('walletScreen.paymentMethod')}</Text>
            <Text style={[nw.payoutText, { color: c.text }]} numberOfLines={1}>
              {primaryMethod
                ? primaryMethod.payoutMethod === 'upi'
                  ? `UPI · ${primaryMethod.displayValue}`
                  : `${primaryMethod.bankName ?? 'Bank'} · ${primaryMethod.displayValue}`
                : t('walletScreen.noPaymentMethodsFound')}
            </Text>
          </View>
          {primaryMethod?.status === 'verified' && (
            <View style={[nw.pill, { backgroundColor: '#DCEFE0' }]}>
              <View style={[nw.dot, { backgroundColor: '#00552F' }]} />
              <Text style={[nw.pillText, { color: '#00552F' }]}>Verified</Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={16} color={c.textTertiary} style={{ marginLeft: 6 }} />
        </TouchableOpacity>

        {/* Reward tier */}
        <Text style={[nw.sectionTitle, { color: c.text }]}>Reward tier</Text>
        <View style={nw.tierRow}>
          {REWARD_TIERS.map((tier, i) => {
            const current = i === tierIdx;
            const caption = i < tierIdx ? 'DONE' : current ? "YOU'RE HERE" : 'NEXT';
            return (
              <View
                key={tier.min}
                style={[nw.tierCard, { backgroundColor: current ? SOFT : c.surface, borderColor: current ? c.primary : c.border }]}
              >
                <Text style={[nw.tierCaption, { color: current ? c.primary : c.textSecondary }]}>{caption}</Text>
                <Text style={[nw.tierName, { color: current ? '#14201A' : c.text }]}>{tierNames[i]}</Text>
                <Text style={{ color: current ? '#14201A' : c.text }}>
                  <Text style={nw.tierReward}>₹{tier.reward}</Text>
                  <Text style={nw.tierPer}>/Q</Text>
                </Text>
                <Text style={[nw.tierRange, { color: c.textSecondary }]}>
                  {i === 0 ? `${tier.min}–${tier.max} approved` : `${tier.min}–${tier.max}`}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Transactions */}
        <Text style={[nw.sectionTitle, { color: c.text }]}>{t('wallet.transactionHistory')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
          {SOURCE_FILTERS.map((f) => {
            const active = filterSource === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFilterSource(f.key)}
                style={[nw.filterPill, active ? { backgroundColor: '#14201A', borderColor: '#14201A' } : { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Text style={[nw.filterText, { color: active ? '#fff' : c.text }]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {filteredTransactions.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            iconColor={c.textTertiary}
            title={t('wallet.noTransactions')}
            message={t('wallet.noTransactionsDesc')}
          />
        ) : (
          <View style={[nw.card, { backgroundColor: c.surface, borderColor: c.border, padding: 0, overflow: 'hidden' }]}>
            {filteredTransactions.map((tx, idx) => {
              const credit = tx.type === 'credit';
              const pc = pillColors[tx.status] ?? pillColors.reversed;
              return (
                <TouchableOpacity
                  key={tx.id}
                  activeOpacity={0.7}
                  onPress={() => setSelectedTx(tx)}
                  style={[nw.txRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}
                >
                  <View style={[nw.txIcon, { backgroundColor: credit ? SOFT : '#EFEDE4' }]}>
                    <Ionicons name={credit ? 'arrow-down' : 'arrow-up'} size={15} color={credit ? c.primary : '#14201A'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[nw.txTitle, { color: c.text }]}>
                      {tx.source.charAt(0).toUpperCase() + tx.source.slice(1).replace(/_/g, ' ')}
                    </Text>
                    <Text style={[nw.txSub, { color: c.textSecondary }]} numberOfLines={1}>
                      {tx.description ?? new Date(tx.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[nw.txAmount, { color: credit ? c.primary : c.text }]}>
                      {credit ? '+' : '−'}₹{Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </Text>
                    <Text style={[nw.txStatus, { color: pc.fg }]}>{tx.status.charAt(0).toUpperCase() + tx.status.slice(1)}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Withdraw money sheet */}
      <Modal visible={confirmOpen} transparent animationType="slide" onRequestClose={() => setConfirmOpen(false)}>
        <View style={nw.overlay}>
          <ScrollView
            style={[nw.sheet, { backgroundColor: isDark ? c.surface : '#F6F5EF' }]}
            contentContainerStyle={{ padding: 20, paddingBottom: 28 }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={nw.handle} />
            <View style={nw.sheetHeader}>
              <Text style={[nw.sheetTitle, { color: c.text }]}>Withdraw money</Text>
              <TouchableOpacity onPress={() => setConfirmOpen(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close" size={22} color={c.text} />
              </TouchableOpacity>
            </View>

            <Text style={[nw.fieldLabel, { color: c.text }]}>Amount</Text>
            <View style={[nw.amountBox, { borderColor: c.primary, backgroundColor: isDark ? c.background : '#fff' }]}>
              <Text style={[nw.amountRupee, { color: c.text }]}>₹</Text>
              <TextInput
                style={[nw.amountInput, { color: c.text }]}
                placeholder={String(minWithdrawal)}
                placeholderTextColor={c.textTertiary}
                keyboardType="numeric"
                value={withdrawAmount}
                onChangeText={(v) => setWithdrawAmount(v.replace(/[^0-9.]/g, ''))}
                maxLength={8}
                autoFocus
              />
            </View>
            <Text style={[nw.smallMuted, { color: c.textSecondary, marginTop: 6 }]}>
              Available {money(balance ?? 0)} · minimum ₹{minWithdrawal.toLocaleString('en-IN')}
            </Text>
            {!isValidAmount && withdrawAmount.length > 0 && (
              <Text style={[nw.errorText, { color: c.error }]}>{t('walletScreen.minMax', { value1: minWithdrawal.toLocaleString('en-IN'), value3: (balance ?? 0).toLocaleString('en-IN') })}</Text>
            )}

            <View style={nw.quickRow}>
              {quickAmounts.map((a) => {
                const on = parsedAmount === a;
                return (
                  <TouchableOpacity key={a} onPress={() => setWithdrawAmount(String(a))} style={[nw.quickChip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? SOFT : c.surface }]}>
                    <Text style={[nw.quickText, { color: on ? c.primary : c.text }]}>₹{a}</Text>
                  </TouchableOpacity>
                );
              })}
              {(balance ?? 0) > 0 && (
                <TouchableOpacity
                  onPress={() => setWithdrawAmount(String(balance ?? 0))}
                  style={[nw.quickChip, { borderColor: parsedAmount === balance ? c.primary : c.border, backgroundColor: parsedAmount === balance ? SOFT : c.surface }]}
                >
                  <Text style={[nw.quickText, { color: parsedAmount === balance ? c.primary : c.text }]}>All ₹{(balance ?? 0).toLocaleString('en-IN')}</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={[nw.fieldLabel, { color: c.text, marginTop: 18 }]}>Pay to</Text>
            {loadingDetails ? (
              <ActivityIndicator size="small" color={c.primary} style={{ marginVertical: 16 }} />
            ) : paymentDetails.length === 0 ? (
              <View style={[nw.card, { borderColor: c.warning + '66', backgroundColor: c.warning + '14', marginTop: 8 }]}>
                <Text style={{ color: c.warning, fontWeight: '700', textAlign: 'center' }}>{t('walletScreen.noPaymentMethodsFound')}</Text>
              </View>
            ) : (
              paymentDetails.map((detail) => {
                const verified = detail.status === 'verified';
                const selected = selectedPaymentDetailId === detail.id;
                return (
                  <TouchableOpacity
                    key={detail.id}
                    disabled={!verified}
                    onPress={() => { setSelectedPaymentDetailId(detail.id); setPayoutError(''); }}
                    style={[nw.payOption, { borderColor: selected ? c.primary : c.border, borderWidth: selected ? 2 : 1, backgroundColor: selected ? SOFT : c.surface, opacity: verified ? 1 : 0.75 }]}
                  >
                    <View style={[nw.radio, { borderColor: selected ? c.primary : c.border }]}>
                      {selected && <View style={[nw.radioDot, { backgroundColor: c.primary }]} />}
                    </View>
                    <Ionicons name={detail.payoutMethod === 'upi' ? 'phone-portrait-outline' : 'business-outline'} size={16} color={c.textSecondary} style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[nw.payTitle, { color: selected ? '#14201A' : c.text }]}>{detail.payoutMethod === 'upi' ? 'UPI' : detail.bankName ?? 'Bank'}</Text>
                      <Text style={[nw.smallMuted, { color: c.textSecondary }]} numberOfLines={1}>
                        {detail.payoutMethod === 'upi' ? detail.displayValue : `A/c ${detail.displayValue}`}
                      </Text>
                    </View>
                    <View style={[nw.pill, { backgroundColor: verified ? '#DCEFE0' : '#FFF1C9' }]}>
                      <View style={[nw.dot, { backgroundColor: verified ? '#00552F' : '#6E4700' }]} />
                      <Text style={[nw.pillText, { color: verified ? '#00552F' : '#6E4700' }]}>{verified ? 'Verified' : 'Verification pending'}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
            <TouchableOpacity
              onPress={() => { setConfirmOpen(false); (navigation as any).navigate('PaymentDetails'); }}
              style={{ marginTop: 12 }}
            >
              <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>+ Add payment method</Text>
            </TouchableOpacity>

            {payoutError ? <Text style={[nw.errorText, { color: c.error }]}>{payoutError}</Text> : null}

            <Text style={[nw.smallMuted, { color: c.textSecondary, textAlign: 'center', marginTop: 24 }]}>
              Usually reaches your account within 24 hours.
            </Text>
            <TouchableOpacity
              style={[nw.submitBtn, { backgroundColor: isValidAmount && selectedPaymentDetailId ? c.primary : c.textTertiary }]}
              onPress={handleWithdraw}
              disabled={!isValidAmount || !selectedPaymentDetailId || withdrawing}
              activeOpacity={0.85}
            >
              {withdrawing ? <ActivityIndicator size="small" color="#fff" /> : (
                <Text style={nw.submitText}>{isValidAmount ? `Withdraw ₹${parsedAmount}` : 'Withdraw'}</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Transaction Detail Modal */}
      <TxDetailModal
        tx={selectedTx}
        visible={selectedTx !== null}
        onClose={() => setSelectedTx(null)}
        statusColors={statusColors}
        c={c}
        onRevoke={fetchData}
      />
    </SafeAreaView>
  );
}

const nw = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14 },
  balanceCard: { backgroundColor: '#0B3B27', borderRadius: 20, padding: 20, marginBottom: 14 },
  balanceLabel: { color: '#C4D6CA', fontSize: 13 },
  balanceAmount: { color: '#F1F5EE', fontSize: 40, fontWeight: '800', marginTop: 6 },
  statsRow: { flexDirection: 'row', marginTop: 14 },
  statLabel: { color: '#C4D6CA', fontSize: 11 },
  statValue: { color: '#F1F5EE', fontSize: 14, fontWeight: '700', marginTop: 2 },
  withdrawBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F2B544', borderRadius: 12, height: 46, marginTop: 18 },
  withdrawBtnText: { color: '#2B1D00', fontSize: 15, fontWeight: '800' },
  minNote: { color: '#C4D6CA', fontSize: 11, textAlign: 'center', marginTop: 10 },
  payoutRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  payoutIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#E3EFE5', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  payoutText: { fontSize: 14, fontWeight: '700', marginTop: 1 },
  smallMuted: { fontSize: 11 },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  pillText: { fontSize: 10, fontWeight: '700' },
  sectionTitle: { fontSize: 17, fontWeight: '800', marginBottom: 10 },
  tierRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  tierCard: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 10 },
  tierCaption: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  tierName: { fontSize: 13, fontWeight: '700', marginTop: 3, marginBottom: 4 },
  tierReward: { fontSize: 18, fontWeight: '800' },
  tierPer: { fontSize: 10 },
  tierRange: { fontSize: 10, marginTop: 4 },
  filterPill: { height: 34, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  filterText: { fontSize: 13, fontWeight: '700' },
  txRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  txIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontSize: 14, fontWeight: '700' },
  txSub: { fontSize: 12, marginTop: 2 },
  txAmount: { fontSize: 14, fontWeight: '800' },
  txStatus: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#C9CCC5', marginBottom: 14 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  sheetTitle: { fontSize: 20, fontWeight: '800' },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  amountBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderRadius: 14, paddingHorizontal: 14, height: 56 },
  amountRupee: { fontSize: 24, fontWeight: '800', marginRight: 4 },
  amountInput: { flex: 1, fontSize: 24, fontWeight: '800', padding: 0 },
  errorText: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  quickChip: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  quickText: { fontSize: 13, fontWeight: '700' },
  payOption: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, padding: 12, marginTop: 8 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  payTitle: { fontSize: 13, fontWeight: '700' },
  submitBtn: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: tokens.spacing5, paddingBottom: tokens.spacing8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacing4 },
  title: { fontSize: 26, fontWeight: '800' },

  // Balance hero card
  balanceGradientCard: {
    borderRadius: tokens.radiusLg,
    marginBottom: tokens.spacing4,
    overflow: 'hidden',
  },
  balanceCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: tokens.spacing5,
  },
  balanceLeft: { flex: 1 },
  balanceRight: { alignItems: 'flex-end' },
  balanceLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: tokens.spacing2 },
  balanceLabel: { fontSize: 12, fontWeight: '600', opacity: 0.85 },
  balanceAmount: { fontWeight: '800', letterSpacing: -0.5, marginBottom: 2 },
  balanceCurrency: { fontSize: 11, opacity: 0.65 },
  withdrawCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: tokens.spacing4,
    paddingVertical: 10,
    borderRadius: 22,
  },
  withdrawCtaText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  balanceMinAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: tokens.spacing3,
    paddingVertical: 8,
    borderRadius: 14,
  },
  balanceMinAlertText: { color: 'rgba(255,255,255,0.9)', fontSize: 11, fontWeight: '600' },

  // Quick stats
  statsRow: { flexDirection: 'row', gap: tokens.spacing2, marginBottom: tokens.spacing4 },
  statCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusLg,
    paddingVertical: tokens.spacing3,
    paddingHorizontal: tokens.spacing2,
    borderWidth: 1,
    gap: 2,
  },
  statCardIcon: { marginBottom: 4 },
  statValue: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  statLabel: { fontSize: 10, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },

  // Info note
  infoNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing2,
    borderRadius: tokens.radiusMd,
    borderWidth: 1,
    padding: tokens.spacing3,
    marginBottom: tokens.spacing4,
  },
  infoNoteText: { fontSize: 12, flex: 1 },

  // Transactions
  section: { marginTop: tokens.spacing1 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing2, marginBottom: tokens.spacing3, flexWrap: 'wrap' },
  sectionTitle: { fontSize: 17, fontWeight: '700', flex: 1 },
  filterToggleBtn: {
    width: 34, height: 34, borderRadius: 17,
    justifyContent: 'center', alignItems: 'center',
    position: 'relative',
  },
  filterBadge: {
    position: 'absolute', top: 4, right: 4,
    width: 8, height: 8, borderRadius: 4,
  },
  filterPanel: {
    borderWidth: 1, borderRadius: tokens.radiusLg,
    padding: tokens.spacing4, marginBottom: tokens.spacing3,
  },
  filterGroupLabel: {
    fontSize: 11, fontWeight: '700', letterSpacing: 0.05 * 11,
    textTransform: 'uppercase', marginBottom: tokens.spacing2,
  },
  filterPills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing2 },
  txRow: {
    borderRadius: tokens.radiusMd,
    padding: tokens.spacing3,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: tokens.spacing2,
    gap: tokens.spacing3,
  },
  txIconWrap: {
    width: 36, height: 36,
    borderRadius: tokens.radius,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  txLeft: { flex: 1 },
  txSource: { fontSize: 14, fontWeight: '600' },
  txDate: { fontSize: 11, marginTop: 2 },
  txRight: { alignItems: 'flex-end' },
  txAmount: { fontSize: 14, fontWeight: '700' },
  txStatus: { fontSize: 11, marginTop: 2 },
});

const confirmModalStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: tokens.spacing5 },
  sheet: {
    width: '100%', maxWidth: 340,
    borderRadius: tokens.radiusXl,
    paddingVertical: tokens.spacing6,
    paddingHorizontal: tokens.spacing5,
    alignItems: 'center',
  },
  iconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#e0f2ef',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: tokens.spacing4,
  },
  title: { fontSize: 18, fontWeight: '700', marginBottom: tokens.spacing4, textAlign: 'center' },
  balanceLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 4 },
  balanceValue: { fontSize: 22, fontWeight: '800', marginBottom: tokens.spacing4 },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1.5, borderRadius: tokens.radiusMd,
    paddingHorizontal: tokens.spacing3, height: 50,
    width: '100%', marginBottom: 6,
  },
  inputRupee: { fontSize: 18, fontWeight: '700', marginRight: 4 },
  input: { flex: 1, fontSize: 20, fontWeight: '700', paddingVertical: 0 },
  errorText: { fontSize: 12, fontWeight: '500', marginBottom: tokens.spacing3 },
  sectionLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: tokens.spacing2, alignSelf: 'flex-start' },
  payoutMethodRow: { flexDirection: 'row', gap: tokens.spacing2, width: '100%', marginBottom: tokens.spacing3 },
  payoutMethodBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1.5, borderRadius: tokens.radiusMd, height: 46,
  },
  payoutMethodLabel: { fontSize: 14, fontWeight: '700' },
  bankFields: { width: '100%', gap: tokens.spacing2 },
  message: { fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: tokens.spacing5 },
  actions: { flexDirection: 'row', gap: tokens.spacing3, width: '100%' },
  btn: { flex: 1, height: 46, borderRadius: tokens.radiusLg, alignItems: 'center', justifyContent: 'center' },
  btnCancel: { borderWidth: 1 },
  btnCancelText: { fontSize: 15, fontWeight: '600' },
  btnConfirm: {},
  btnConfirmText: { fontSize: 15, fontWeight: '700' },

  // Payment detail selector
  noDetailsBox: { borderWidth: 1.5, borderRadius: tokens.radiusMd, padding: tokens.spacing3, alignItems: 'center', width: '100%' , marginBottom: tokens.spacing3 },
  noDetailsText: { fontSize: 14, fontWeight: '700' },
  noDetailsSub: { fontSize: 12, marginTop: 2 },
  pdList: { width: '100%', gap: tokens.spacing2, marginBottom: tokens.spacing3 },
  pdItem: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1.5, borderRadius: tokens.radiusMd,
    padding: tokens.spacing3, gap: tokens.spacing2,
  },
  pdValue: { fontSize: 14, fontWeight: '700' },
  pdBank: { fontSize: 11, marginTop: 1 },
  noVerified: { fontSize: 13, textAlign: 'center', fontStyle: 'italic', marginVertical: tokens.spacing3 },
});