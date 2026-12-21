import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { I18N_STRINGS, type LanguageCode, type Order, type OrderStatus } from '@itafute/shared';
import { getApiBaseUrl, itafuteApi } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

interface OrdersScreenProps {
  lang: LanguageCode;
  refreshSignal: number;
  onExplore: () => void;
}

const DELIVERY_STEPS: { key: OrderStatus; labelKey: string }[] = [
  { key: 'paid', labelKey: 'stepPaid' },
  { key: 'rider_assigned', labelKey: 'stepAssigned' },
  { key: 'picked_up', labelKey: 'stepPickedUp' },
  { key: 'delivered', labelKey: 'stepDelivered' },
];

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'paid':
      return 0;
    case 'rider_assigned':
      return 1;
    case 'picked_up':
      return 2;
    case 'delivered':
      return 3;
    default:
      return -1;
  }
}

function getStatusText(status: OrderStatus, t: Record<string, string>): string {
  switch (status) {
    case 'pending_payment':
      return t.statusPendingPayment;
    case 'paid':
      return t.statusPaid;
    case 'rider_assigned':
      return t.statusRiderAssigned;
    case 'picked_up':
      return t.statusPickedUp;
    case 'delivered':
      return t.statusDelivered;
    default:
      return status;
  }
}

export function OrdersScreen({ lang, refreshSignal, onExplore }: OrdersScreenProps) {
  const t = I18N_STRINGS[lang];
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadOrders = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg('');

      try {
        const { orders: list } = await itafuteApi.listOrders();
        setOrders(list);
      } catch {
        setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t.offlineBanner],
  );

  useEffect(() => {
    loadOrders();
  }, [loadOrders, refreshSignal]);

  async function handleConfirmPayment(orderId: string) {
    setBusyId(orderId);
    try {
      await itafuteApi.confirmOrderPayment(orderId);
      await loadOrders();
    } catch {
      Alert.alert('ITAFUTE', 'Could not confirm payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdvance(orderId: string) {
    setBusyId(orderId);
    try {
      await itafuteApi.advanceOrderDelivery(orderId);
      await loadOrders();
    } catch {
      Alert.alert('ITAFUTE', 'Could not update delivery step.');
    } finally {
      setBusyId(null);
    }
  }

  async function callRider(phone: string) {
    try {
      await Linking.openURL(`tel:${phone}`);
    } catch {
      Alert.alert('ITAFUTE Boda', phone);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadOrders(true)}
          tintColor={TOKENS.color.accent}
        />
      }
    >
      <View style={styles.titleBlock}>
        <Text style={styles.pageTitle}>{t.ordersTitle}</Text>
        <Text style={styles.pageSub}>{t.ordersSubtitle}</Text>
      </View>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {loading ? (
        <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[8] }} />
      ) : orders.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{t.noOrdersYet}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onExplore} activeOpacity={0.8}>
            <Text style={styles.primaryBtnText}>{t.browseListings}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.list}>
          {orders.map((order) => {
            const stepIdx = getStepIndex(order.status);
            const isDelivered = order.status === 'delivered';
            const isBusy = busyId === order.id;

            return (
              <View key={order.id} style={styles.orderCard}>
                {/* Order Meta Row */}
                <View style={styles.orderHeader}>
                  <Text style={styles.orderId}>
                    {order.id} · {order.providerRef}
                  </Text>
                  <View style={styles.statusRow}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: isDelivered
                            ? TOKENS.color.positive
                            : order.status === 'pending_payment'
                              ? TOKENS.color.textMuted
                              : TOKENS.color.accent,
                        },
                      ]}
                    />
                    <Text style={styles.statusLabel}>{getStatusText(order.status, t)}</Text>
                  </View>
                </View>

                {/* Item & Landed Total */}
                <View style={styles.itemSummary}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>
                      {order.listingTitle} × {order.quantity}
                    </Text>
                    <Text style={styles.shopMeta}>
                      {order.sellerName} → {order.deliveryDistrict}
                    </Text>
                  </View>
                  <Text style={styles.orderTotal}>{formatTzs(order.totalTzs)}</Text>
                </View>

                {/* ITAFUTE Boda 4-Step Delivery Progress Track */}
                {stepIdx >= 0 ? (
                  <View style={styles.stepperBlock}>
                    <View style={styles.stepDotsRow}>
                      {DELIVERY_STEPS.map((step, idx) => {
                        const completed = idx <= stepIdx;
                        return (
                          <React.Fragment key={step.key}>
                            <View
                              style={[
                                styles.trackDot,
                                completed && styles.trackDotDone,
                                idx === stepIdx && !isDelivered && styles.trackDotCurrent,
                              ]}
                            />
                            {idx < DELIVERY_STEPS.length - 1 ? (
                              <View
                                style={[styles.trackLine, idx < stepIdx && styles.trackLineDone]}
                              />
                            ) : null}
                          </React.Fragment>
                        );
                      })}
                    </View>
                    <View style={styles.stepLabelsRow}>
                      {DELIVERY_STEPS.map((step, idx) => (
                        <Text
                          key={step.key}
                          style={[
                            styles.stepLabel,
                            idx <= stepIdx && styles.stepLabelActive,
                            idx === 0 && { textAlign: 'left' },
                            idx === DELIVERY_STEPS.length - 1 && { textAlign: 'right' },
                          ]}
                        >
                          {t[step.labelKey]}
                        </Text>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Assigned ITAFUTE Boda Rider */}
                {order.rider ? (
                  <View style={styles.riderBox}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.riderLabel}>{t.bodaRider}</Text>
                      <Text style={styles.riderName}>{order.rider.fullName}</Text>
                      <Text style={styles.riderMeta}>
                        {order.rider.plateNumber} · {order.rider.ratingAvg.toFixed(1)}
                        {order.etaMinutes && order.etaMinutes > 0
                          ? ` · ${t.etaLabel} ${order.etaMinutes} ${t.mins}`
                          : ''}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.callBtn}
                      onPress={() => callRider(order.rider!.phone)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="call-outline" size={16} color={TOKENS.color.textPrimary} />
                      <Text style={styles.callBtnText}>{t.callRider}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* Contextual Action */}
                {order.status === 'pending_payment' ? (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => handleConfirmPayment(order.id)}
                    disabled={isBusy}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isBusy ? t.submitting : t.completePayment}
                    </Text>
                  </TouchableOpacity>
                ) : order.status === 'rider_assigned' || order.status === 'picked_up' ? (
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => handleAdvance(order.id)}
                    disabled={isBusy}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.secondaryBtnText}>
                      {isBusy ? t.submitting : t.advanceDelivery}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TOKENS.color.bg,
  },
  content: {
    padding: TOKENS.space[5],
    gap: TOKENS.space[5],
    paddingBottom: TOKENS.space[10],
  },
  titleBlock: {
    gap: TOKENS.space[1],
  },
  pageTitle: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  pageSub: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.negative,
  },
  emptyCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[6],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    alignItems: 'center',
    gap: TOKENS.space[4],
  },
  emptyTitle: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  list: {
    gap: TOKENS.space[4],
  },
  orderCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[3],
  },
  orderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[2],
  },
  orderId: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    color: TOKENS.color.textMuted,
    flexShrink: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  itemSummary: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: TOKENS.space[3],
  },
  itemTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  shopMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  orderTotal: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  stepperBlock: {
    gap: TOKENS.space[2],
    paddingTop: TOKENS.space[2],
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  stepDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  trackDotDone: {
    backgroundColor: TOKENS.color.positive,
    borderColor: TOKENS.color.positive,
  },
  trackDotCurrent: {
    backgroundColor: TOKENS.color.accent,
    borderColor: TOKENS.color.accent,
  },
  trackLine: {
    flex: 1,
    height: 2,
    backgroundColor: TOKENS.color.raised,
  },
  trackLineDone: {
    backgroundColor: TOKENS.color.positive,
  },
  stepLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  stepLabel: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    color: TOKENS.color.textMuted,
  },
  stepLabelActive: {
    color: TOKENS.color.textPrimary,
    fontWeight: '500',
  },
  riderBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[3],
    backgroundColor: TOKENS.color.bg,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: TOKENS.space[3],
  },
  riderLabel: {
    fontSize: 11,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  riderName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  riderMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textSecondary,
  },
  callBtn: {
    height: 36,
    paddingHorizontal: TOKENS.space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  callBtnText: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  primaryBtn: {
    height: 44,
    paddingHorizontal: TOKENS.space[5],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  secondaryBtn: {
    height: 40,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: TOKENS.color.textPrimary,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
  },
});
