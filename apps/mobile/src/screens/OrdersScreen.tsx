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
import {
  I18N_STRINGS,
  type CustomerProfile,
  type LanguageCode,
  type Order,
  type OrderStatus,
  type ServiceBooking,
} from '@itafute/shared';
import { getApiBaseUrl, itafuteApi } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

interface OrdersScreenProps {
  lang: LanguageCode;
  customer?: CustomerProfile | null;
  initialSection?: 'orders' | 'bookings';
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

export function OrdersScreen({
  lang,
  customer,
  initialSection = 'orders',
  refreshSignal,
  onExplore,
}: OrdersScreenProps) {
  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';
  const [section, setSection] = useState<'orders' | 'bookings'>(initialSection);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const loadOrders = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg('');

      try {
        const filter = customer ? { customerId: customer.id, customerPhone: customer.phone } : undefined;
        const [{ orders: list }, { bookings: bkgList }] = await Promise.all([
          itafuteApi.listOrders(filter),
          itafuteApi.listServiceBookings(filter),
        ]);
        setOrders(list);
        setBookings(bkgList);
      } catch {
        setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t.offlineBanner, customer],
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

  async function handlePayBooking(booking: ServiceBooking) {
    setBusyId(booking.id);
    try {
      await itafuteApi.payServiceBooking(booking.id, {
        paymentMethod: 'mpesa',
        customerPhone: booking.customerPhone,
      });
      await loadOrders();
    } catch {
      Alert.alert('ITAFUTE', sw ? 'Imeshindwa kuthibitisha malipo ya miadi.' : 'Could not complete booking payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelBooking(bookingId: string) {
    setBusyId(bookingId);
    try {
      await itafuteApi.updateServiceBooking(bookingId, { status: 'cancelled', actorRole: 'customer' });
      await loadOrders();
    } catch {
      Alert.alert('ITAFUTE', sw ? 'Imeshindwa kughairi miadi.' : 'Could not cancel appointment.');
    } finally {
      setBusyId(null);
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
        <Text style={styles.pageTitle}>
          {sw ? 'Oda na Miadi' : 'Orders & Bookings'}
        </Text>
        <Text style={styles.pageSub}>
          {customer
            ? `${customer.fullName} (${customer.phone})`
            : sw
              ? 'Fuatilia oda za bidhaa na miadi ya huduma zako mahali pamoja.'
              : 'Track your product deliveries and service appointments in one place.'}
        </Text>
      </View>

      {/* Segmented Switcher: Product Orders | Service Bookings */}
      <View style={styles.segTrack}>
        <TouchableOpacity
          style={[styles.segBtn, section === 'orders' && styles.segBtnActive]}
          onPress={() => setSection('orders')}
          activeOpacity={0.8}
        >
          <Ionicons name="cube-outline" size={15} color={section === 'orders' ? '#0F172A' : '#64748B'} />
          <Text style={[styles.segText, section === 'orders' && styles.segTextActive]}>
            {sw ? `Oda (${orders.length})` : `Orders (${orders.length})`}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segBtn, section === 'bookings' && styles.segBtnActive]}
          onPress={() => setSection('bookings')}
          activeOpacity={0.8}
        >
          <Ionicons name="calendar-outline" size={15} color={section === 'bookings' ? '#6D28D9' : '#64748B'} />
          <Text style={[styles.segText, section === 'bookings' && { color: '#6D28D9', fontWeight: '700' }]}>
            {sw ? `Miadi (${bookings.length})` : `Bookings (${bookings.length})`}
          </Text>
        </TouchableOpacity>
      </View>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {loading ? (
        <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[8] }} />
      ) : section === 'bookings' ? (
        bookings.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {sw ? 'Huna miadi ya huduma bado' : 'No service bookings yet'}
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={onExplore} activeOpacity={0.8}>
              <Text style={styles.primaryBtnText}>
                {sw ? 'Gundua Huduma' : 'Explore Services'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.list}>
            {bookings.map((bkg) => {
              const rate = bkg.quotedPriceTzs ?? bkg.agreedPriceTzs;
              const isBusy = busyId === bkg.id;
              const statusColor =
                bkg.status === 'confirmed' || bkg.status === 'completed'
                  ? TOKENS.color.positive
                  : bkg.status === 'cancelled'
                    ? TOKENS.color.negative
                    : '#6D28D9';
              return (
                <View key={bkg.id} style={styles.orderCard}>
                  <View style={styles.orderHeader}>
                    <Text style={styles.orderId}>
                      {bkg.id.toUpperCase()} · {bkg.preferredDate} · {bkg.preferredTimeSlot}
                    </Text>
                    <View style={styles.statusRow}>
                      <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                      <Text style={[styles.statusLabel, { color: statusColor, fontWeight: '700' }]}>
                        {bkg.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.itemSummary}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.itemTitle}>{bkg.serviceTitle}</Text>
                      <Text style={styles.shopMeta}>
                        {bkg.sellerName} ·{' '}
                        {bkg.locationMode === 'mobile_home'
                          ? sw ? 'Huduma Nyumbani' : 'Home Visit'
                          : bkg.locationMode === 'online'
                            ? sw ? 'Mtandaoni' : 'Online'
                            : sw ? 'Studio / Ofisini' : 'At Studio'}{' '}
                        ({bkg.district})
                      </Text>
                      {bkg.serviceAddress ? (
                        <Text style={styles.shopMeta}>{bkg.serviceAddress}</Text>
                      ) : null}
                      {bkg.providerNote ? (
                        <Text style={[styles.shopMeta, { color: '#5B21B6', fontWeight: '600', marginTop: 2 }]}>
                          {sw ? 'Ujumbe wa Mtoa Huduma: ' : 'Provider note: '}
                          {bkg.providerNote}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.orderTotal}>
                        {rate > 0 ? formatTzs(rate) : sw ? 'Inasubiri Bei' : 'Quote Pending'}
                      </Text>
                      {bkg.paymentStatus === 'paid' ? (
                        <Text style={{ fontSize: 11, fontWeight: '700', color: TOKENS.color.positive }}>
                          PAID
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    {bkg.sellerPhone ? (
                      <>
                        <TouchableOpacity
                          style={styles.callBtn}
                          onPress={() => callRider(bkg.sellerPhone)}
                        >
                          <Ionicons name="call-outline" size={15} color={TOKENS.color.textPrimary} />
                          <Text style={styles.callBtnText}>{sw ? 'Piga Simu' : 'Call'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.callBtn}
                          onPress={() => {
                            const clean = bkg.sellerPhone.replace(/[^\d]/g, '');
                            const norm = clean.startsWith('0') ? `255${clean.slice(1)}` : clean;
                            Linking.openURL(
                              `https://wa.me/${norm}?text=${encodeURIComponent(`Habari! Following up on ITAFUTE booking ${bkg.id.toUpperCase()} (${bkg.serviceTitle}).`)}`,
                            ).catch(() => {});
                          }}
                        >
                          <Ionicons name="logo-whatsapp" size={15} color="#059669" />
                          <Text style={[styles.callBtnText, { color: '#059669' }]}>WhatsApp</Text>
                        </TouchableOpacity>
                      </>
                    ) : null}

                    {rate > 0 && bkg.paymentStatus !== 'paid' && bkg.status !== 'cancelled' ? (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { height: 36, paddingHorizontal: 14 }]}
                        disabled={isBusy}
                        onPress={() => handlePayBooking(bkg)}
                      >
                        <Text style={styles.primaryBtnText}>
                          {isBusy ? t.submitting : `${sw ? 'Lipa' : 'Pay'} · ${formatTzs(rate)}`}
                        </Text>
                      </TouchableOpacity>
                    ) : null}

                    {bkg.status === 'pending' ? (
                      <TouchableOpacity
                        style={styles.callBtn}
                        disabled={isBusy}
                        onPress={() => handleCancelBooking(bkg.id)}
                      >
                        <Text style={[styles.callBtnText, { color: TOKENS.color.negative }]}>
                          {sw ? 'Ghairi' : 'Cancel'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )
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
  segTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  segText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  segTextActive: {
    color: '#0F172A',
    fontWeight: '700',
  },
});
