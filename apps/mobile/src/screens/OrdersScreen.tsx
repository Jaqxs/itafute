import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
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
  type CreatorDirectBooking,
  type CreatorProfile,
  type CustomerProfile,
  type LanguageCode,
  type Order,
  type OrderDispute,
  type OrderFulfillmentStatus,
  type OrderStatus,
  type SellerProfile,
  type ServiceBooking,
} from '@itafute/shared';
import { getApiBaseUrl, itafuteApi } from '../api/client';
import { creatorApi } from '../api/creatorClient';
import { CreatorProfileModal } from '../components/CreatorProfileModal';
import { OrderDisputeModal } from '../components/OrderDisputeModal';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';
import {
  getCachedBookingPhoneHint,
  getStableFollowerKey,
  setCreatorFollowedLocal,
  setShopFollowedLocal,
} from '../utils/localPersistence';

export type OrdersSectionKey = 'orders' | 'bookings' | 'creators' | 'following';

interface OrdersScreenProps {
  lang: LanguageCode;
  customer?: CustomerProfile | null;
  initialSection?: OrdersSectionKey;
  refreshSignal: number;
  onExplore: () => void;
  onOpenShop?: (sellerId: string) => void;
  onOpenCreators?: () => void;
}

const FULFILLMENT_TRACK: { key: OrderFulfillmentStatus; en: string; sw: string }[] = [
  { key: 'accepted', en: 'Accepted', sw: 'Imepokelewa' },
  { key: 'preparing', en: 'Preparing', sw: 'Inaandaliwa' },
  { key: 'dispatched', en: 'Dispatched', sw: 'Imetumwa' },
  { key: 'delivered', en: 'Delivered', sw: 'Imefika' },
  { key: 'completed', en: 'Completed', sw: 'Imekamilika' },
];

function resolveFulfillmentStage(order: Order): OrderFulfillmentStatus {
  if (order.fulfillmentStatus && order.fulfillmentStatus !== 'new_order') {
    return order.fulfillmentStatus;
  }
  switch (order.status) {
    case 'completed':
      return 'completed';
    case 'disputed':
      return 'disputed';
    case 'cancelled':
      return 'cancelled';
    case 'delivered':
      return 'delivered';
    case 'picked_up':
    case 'dispatched':
      return 'dispatched';
    case 'ready_for_pickup':
      return 'ready_for_pickup';
    case 'preparing':
      return 'preparing';
    case 'accepted':
      return 'accepted';
    default:
      return 'new_order';
  }
}

function getTrackIndex(order: Order): number {
  if (order.paymentStatus !== 'paid' && order.paymentStatus !== 'refunded') return -1;
  const stage = resolveFulfillmentStage(order);
  switch (stage) {
    case 'new_order':
      return 0;
    case 'accepted':
      return 0;
    case 'preparing':
    case 'ready_for_pickup':
      return 1;
    case 'dispatched':
      return 2;
    case 'delivered':
      return 3;
    case 'completed':
      return 4;
    default:
      return -1;
  }
}

function getReadableOrderStatus(order: Order, sw: boolean, t: Record<string, string>): string {
  if (order.status === 'pending_payment' && order.paymentStatus === 'pending') {
    return t.statusPendingPayment;
  }
  if (order.paymentStatus === 'refunded') {
    return sw ? 'Imerejeshewa Pesa' : 'Refunded';
  }
  const stage = resolveFulfillmentStage(order);
  switch (stage) {
    case 'new_order':
      return sw ? 'Oda Mpya (Inalindwa)' : 'New Order · Protected';
    case 'accepted':
      return sw ? 'Imekubaliwa na Duka' : 'Accepted by Shop';
    case 'preparing':
      return sw ? 'Inaandaliwa' : 'Preparing';
    case 'ready_for_pickup':
      return sw ? 'Tayari Kuchukuliwa' : 'Ready for Pickup';
    case 'dispatched':
      return order.deliveryMethod === 'bus_upcountry'
        ? sw ? 'Imetumwa na Basi' : 'Sent via Bus'
        : sw ? 'Iko Njiani' : 'Dispatched';
    case 'delivered':
      return sw ? 'Imefika · Thibitisha' : 'Delivered · Confirm Receipt';
    case 'completed':
      return sw ? 'Imekamilika ✓' : 'Completed ✓';
    case 'disputed':
      return sw ? ' Kwenye Uchunguzi (Dispute)' : 'Under Protection Review';
    case 'cancelled':
      return sw ? 'Imeghairiwa' : 'Cancelled';
    default:
      return getStatusText(order.status, t);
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
  onOpenShop,
  onOpenCreators,
}: OrdersScreenProps) {
  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';
  const [section, setSection] = useState<OrdersSectionKey>(initialSection);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [creatorBookings, setCreatorBookings] = useState<CreatorDirectBooking[]>([]);
  const [followedCreators, setFollowedCreators] = useState<CreatorProfile[]>([]);
  const [followedShops, setFollowedShops] = useState<SellerProfile[]>([]);
  const [selectedCreator, setSelectedCreator] = useState<CreatorProfile | null>(null);
  const [disputesByOrder, setDisputesByOrder] = useState<Record<string, OrderDispute>>({});
  const [disputeModalOrder, setDisputeModalOrder] = useState<Order | null>(null);
  const [receiptPreviewUri, setReceiptPreviewUri] = useState<string | null>(null);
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
        const phoneHint = customer?.phone || getCachedBookingPhoneHint();
        const filter =
          customer || phoneHint
            ? { customerId: customer?.id, customerPhone: phoneHint }
            : undefined;
        const followerKey = getStableFollowerKey(customer);

        const [{ orders: list }, { bookings: bkgList }, dspRes, crtBkgRes, flwRes] =
          await Promise.all([
            itafuteApi.listOrders(filter),
            itafuteApi.listServiceBookings(filter),
            itafuteApi.listOrderDisputes(filter).catch(() => ({ disputes: [] as OrderDispute[] })),
            creatorApi
              .listCreatorBookings(filter)
              .catch(() => ({ bookings: [] as CreatorDirectBooking[] })),
            itafuteApi
              .getFollowing({ followerKey, customerId: customer?.id })
              .catch(() => ({
                creators: [] as CreatorProfile[],
                shops: [] as SellerProfile[],
                creatorIds: [] as string[],
                shopIds: [] as string[],
              })),
          ]);
        setOrders(list);
        setBookings(bkgList);
        setCreatorBookings(crtBkgRes.bookings);
        setFollowedCreators(flwRes.creators);
        setFollowedShops(flwRes.shops);
        const dspMap: Record<string, OrderDispute> = {};
        for (const d of dspRes.disputes) {
          if (!dspMap[d.orderId]) dspMap[d.orderId] = d;
        }
        setDisputesByOrder(dspMap);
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

  async function handleConfirmReceipt(orderId: string) {
    setBusyId(orderId);
    try {
      await itafuteApi.confirmOrderReceipt(orderId);
      await loadOrders();
      Alert.alert(
        sw ? 'Asante!' : 'Receipt Confirmed',
        sw ? 'Oda yako imekamilika rasmi.' : 'Your order is now marked Completed.',
      );
    } catch {
      Alert.alert('ITAFUTE', sw ? 'Imeshindwa kuthibitisha.' : 'Could not confirm receipt.');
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

  async function handleCancelCreatorBooking(bookingId: string) {
    setBusyId(bookingId);
    try {
      await creatorApi.updateCreatorBooking(bookingId, {
        status: 'cancelled',
        actorRole: 'customer',
      });
      await loadOrders();
    } catch {
      Alert.alert(
        'ITAFUTE',
        sw ? 'Imeshindwa kughairi miadi ya creator.' : 'Could not cancel creator booking.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenCreatorById(creatorId: string) {
    const fromFollowed = followedCreators.find((c) => c.id === creatorId);
    if (fromFollowed) {
      setSelectedCreator(fromFollowed);
      return;
    }
    try {
      const res = await creatorApi.listCreators();
      const found = res.creators.find((c) => c.id === creatorId);
      if (found) setSelectedCreator(found);
    } catch {
      // ignore
    }
  }

  async function handleUnfollowShop(sellerId: string) {
    setBusyId(`shop-${sellerId}`);
    setFollowedShops((prev) => prev.filter((s) => s.id !== sellerId));
    setShopFollowedLocal(sellerId, false);
    try {
      await itafuteApi.toggleFollowShop(sellerId, {
        followerKey: getStableFollowerKey(customer),
        followerName: customer?.fullName,
      });
    } catch {
      // Local unfollow already persisted
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnfollowCreator(creatorId: string) {
    setBusyId(`crt-${creatorId}`);
    setFollowedCreators((prev) => prev.filter((c) => c.id !== creatorId));
    setCreatorFollowedLocal(creatorId, false);
    try {
      await creatorApi.toggleFollowCreator(creatorId, {
        followerKey: getStableFollowerKey(customer),
        followerName: customer?.fullName,
      });
    } catch {
      // Local unfollow already persisted
    } finally {
      setBusyId(null);
    }
  }

  const followingCount = followedCreators.length + followedShops.length;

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

      {/* Segmented Switcher: Orders | Services | Creators | Following */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.segScrollRow}
      >
        <TouchableOpacity
          style={[styles.segPill, section === 'orders' && styles.segPillActive]}
          onPress={() => setSection('orders')}
          activeOpacity={0.8}
        >
          <Ionicons name="cube-outline" size={14} color={section === 'orders' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.segPillText, section === 'orders' && styles.segPillTextActive]}>
            {sw ? `Oda (${orders.length})` : `Orders (${orders.length})`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segPill, section === 'bookings' && styles.segPillActive]}
          onPress={() => setSection('bookings')}
          activeOpacity={0.8}
        >
          <Ionicons name="calendar-outline" size={14} color={section === 'bookings' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.segPillText, section === 'bookings' && styles.segPillTextActive]}>
            {sw ? `Huduma (${bookings.length})` : `Services (${bookings.length})`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segPill, section === 'creators' && styles.segPillActive]}
          onPress={() => setSection('creators')}
          activeOpacity={0.8}
        >
          <Ionicons name="sparkles-outline" size={14} color={section === 'creators' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.segPillText, section === 'creators' && styles.segPillTextActive]}>
            {sw ? `Creators (${creatorBookings.length})` : `Creators (${creatorBookings.length})`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segPill, section === 'following' && styles.segPillActive]}
          onPress={() => setSection('following')}
          activeOpacity={0.8}
        >
          <Ionicons name="people-outline" size={14} color={section === 'following' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.segPillText, section === 'following' && styles.segPillTextActive]}>
            {sw ? `Unaowafuata (${followingCount})` : `Following (${followingCount})`}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {loading ? (
        <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[8] }} />
      ) : section === 'creators' ? (
        creatorBookings.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {sw ? 'Huna miadi ya creators bado' : 'No creator bookings yet'}
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => (onOpenCreators ? onOpenCreators() : onExplore())}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryBtnText}>
                {sw ? 'Gundua Creators' : 'Discover Creators'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.list}>
            {creatorBookings.map((cbk) => {
              const isBusy = busyId === cbk.id;
              const statusColor =
                cbk.status === 'confirmed' || cbk.status === 'completed'
                  ? TOKENS.color.positive
                  : cbk.status === 'declined' || cbk.status === 'cancelled'
                    ? TOKENS.color.negative
                    : '#111827';
              return (
                <View key={cbk.id} style={styles.orderCard}>
                  <View style={styles.orderHeader}>
                    <Text style={styles.orderId}>
                      {cbk.id.toUpperCase()} · {cbk.preferredDate}
                    </Text>
                    <View style={styles.statusRow}>
                      <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                      <Text style={[styles.statusLabel, { color: statusColor, fontWeight: '700' }]}>
                        {cbk.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.itemSummary}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.itemTitle}>{cbk.serviceTitle}</Text>
                      <TouchableOpacity
                        onPress={() => void handleOpenCreatorById(cbk.creatorId)}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.shopMeta, { color: '#111827', fontWeight: '600' }]}>
                          {cbk.creatorName} ({cbk.creatorHandle}) →
                        </Text>
                      </TouchableOpacity>
                      {cbk.briefNotes ? (
                        <Text style={styles.shopMeta} numberOfLines={2}>
                          {sw ? 'Maelezo: ' : 'Brief: '}
                          {cbk.briefNotes}
                        </Text>
                      ) : null}
                      {cbk.creatorNote ? (
                        <Text style={[styles.shopMeta, { color: '#111827', fontWeight: '600', marginTop: 2 }]}>
                          {sw ? 'Jibu la Creator: ' : 'Creator note: '}
                          {cbk.creatorNote}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.orderTotal}>{formatTzs(cbk.agreedPriceTzs)}</Text>
                  </View>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    <TouchableOpacity
                      style={styles.callBtn}
                      onPress={() => void handleOpenCreatorById(cbk.creatorId)}
                    >
                      <Ionicons name="person-outline" size={14} color={TOKENS.color.textPrimary} />
                      <Text style={styles.callBtnText}>
                        {sw ? 'Fungua Wasifu' : 'View Creator'}
                      </Text>
                    </TouchableOpacity>

                    {cbk.status === 'pending' ? (
                      <TouchableOpacity
                        style={styles.callBtn}
                        disabled={isBusy}
                        onPress={() => void handleCancelCreatorBooking(cbk.id)}
                      >
                        <Text style={[styles.callBtnText, { color: TOKENS.color.negative }]}>
                          {isBusy ? t.submitting : sw ? 'Ghairi' : 'Cancel'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : section === 'following' ? (
        followingCount === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {sw
                ? 'Bado hujafuata duka au creator yeyote'
                : 'You are not following any shops or creators yet'}
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={onExplore} activeOpacity={0.8}>
              <Text style={styles.primaryBtnText}>
                {sw ? 'Gundua Maduka & Creators' : 'Explore Shops & Creators'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.list}>
            {followedShops.length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.followGroupHeading}>
                  {sw ? `Maduka (${followedShops.length})` : `Followed Shops (${followedShops.length})`}
                </Text>
                {followedShops.map((shop) => (
                  <View key={shop.id} style={styles.followRowCard}>
                    <TouchableOpacity
                      style={styles.followRowLeft}
                      onPress={() => onOpenShop?.(shop.id)}
                      activeOpacity={0.75}
                    >
                      {shop.avatarUrl ? (
                        <Image source={{ uri: shop.avatarUrl }} style={styles.followAvatar} />
                      ) : (
                        <View style={[styles.followAvatar, styles.followAvatarFallback]}>
                          <Text style={styles.followAvatarInitials}>
                            {shop.shopName.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {shop.shopName}
                          </Text>
                          {shop.verificationStatus === 'verified' ? (
                            <Ionicons name="checkmark-circle" size={15} color="#1D4ED8" />
                          ) : null}
                        </View>
                        <Text style={styles.shopMeta} numberOfLines={1}>
                          {shop.ward ? `${shop.ward}, ` : ''}
                          {shop.district}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.followingBadgeBtn}
                      disabled={busyId === `shop-${shop.id}`}
                      onPress={() => void handleUnfollowShop(shop.id)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.followingBadgeText}>
                        {sw ? 'Unamfuata' : 'Following'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            {followedCreators.length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.followGroupHeading}>
                  {sw
                    ? `Creators (${followedCreators.length})`
                    : `Followed Creators (${followedCreators.length})`}
                </Text>
                {followedCreators.map((crt) => (
                  <View key={crt.id} style={styles.followRowCard}>
                    <TouchableOpacity
                      style={styles.followRowLeft}
                      onPress={() => setSelectedCreator(crt)}
                      activeOpacity={0.75}
                    >
                      {crt.avatarUrl ? (
                        <Image source={{ uri: crt.avatarUrl }} style={styles.followAvatar} />
                      ) : (
                        <View style={[styles.followAvatar, styles.followAvatarFallback]}>
                          <Text style={styles.followAvatarInitials}>
                            {crt.displayName.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {crt.displayName}
                          </Text>
                          {crt.verificationStatus === 'verified' ? (
                            <Ionicons name="checkmark-circle" size={15} color="#1D4ED8" />
                          ) : null}
                        </View>
                        <Text style={styles.shopMeta} numberOfLines={1}>
                          {crt.handle} · {crt.location}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.followingBadgeBtn}
                      disabled={busyId === `crt-${crt.id}`}
                      onPress={() => void handleUnfollowCreator(crt.id)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.followingBadgeText}>
                        {sw ? 'Unamfuata' : 'Following'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )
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
                      <TouchableOpacity
                        style={styles.callBtn}
                        onPress={() => callRider(bkg.sellerPhone)}
                      >
                        <Ionicons name="call-outline" size={15} color={TOKENS.color.textPrimary} />
                        <Text style={styles.callBtnText}>{bkg.sellerPhone}</Text>
                      </TouchableOpacity>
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
            const stage = resolveFulfillmentStage(order);
            const stepIdx = getTrackIndex(order);
            const isDelivered = stage === 'delivered';
            const isCompleted = stage === 'completed';
            const isDisputed = stage === 'disputed' || Boolean(order.disputeId);
            const dispute = disputesByOrder[order.id];
            const isBusy = busyId === order.id;

            const dotColor = isCompleted
              ? TOKENS.color.positive
              : isDisputed
                ? TOKENS.color.negative
                : order.status === 'pending_payment'
                  ? TOKENS.color.textMuted
                  : TOKENS.color.accent;

            return (
              <View key={order.id} style={styles.orderCard}>
                {/* Order Meta Row */}
                <View style={styles.orderHeader}>
                  <Text style={styles.orderId}>
                    {order.id.toUpperCase()} · {order.providerRef}
                  </Text>
                  <View style={styles.statusRow}>
                    <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                    <Text style={[styles.statusLabel, isDisputed && { color: TOKENS.color.negative }]}>
                      {getReadableOrderStatus(order, sw, t)}
                    </Text>
                  </View>
                </View>

                {/* Item, Schedule & Landed Total */}
                <View style={styles.itemSummary}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.itemTitle}>
                      {order.listingTitle} × {order.quantity}
                    </Text>
                    {order.items && order.items.length > 1 ? (
                      <View style={{ gap: 2, paddingVertical: 2 }}>
                        {order.items.map((li) => (
                          <Text key={li.listingId} style={styles.shopMeta}>
                            • {li.title} × {li.quantity} ({formatTzs(li.lineTotalTzs)})
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    <Text style={styles.shopMeta}>
                      {order.sellerName} → {order.deliveryAddress || order.deliveryDistrict}
                    </Text>
                    <Text style={styles.scheduleMeta}>
                      {order.deliveryMethod === 'bus_upcountry'
                        ? sw ? 'Basi (Mikoani)' : 'Upcountry Bus'
                        : order.deliveryMethod === 'shop_pickup'
                          ? sw ? 'Kuchukua Dukani' : 'Shop Pickup'
                          : 'Boda Boda'}
                      {order.requestedDeliveryLabel
                        ? ` · ${sw ? 'Ratiba' : 'Requested'}: ${order.requestedDeliveryLabel}`
                        : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text style={styles.orderTotal}>{formatTzs(order.totalTzs)}</Text>
                    {order.paymentStatus === 'paid' && !isCompleted ? (
                      <Text style={styles.escrowTag}>
                        {sw ? 'Malipo Yanalindwa' : 'Protected'}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* 5-Milestone Order Progress Track */}
                {stepIdx >= 0 && !isDisputed ? (
                  <View style={styles.stepperBlock}>
                    <View style={styles.stepDotsRow}>
                      {FULFILLMENT_TRACK.map((step, idx) => {
                        const completed = idx <= stepIdx;
                        return (
                          <React.Fragment key={step.key}>
                            <View
                              style={[
                                styles.trackDot,
                                completed && styles.trackDotDone,
                                idx === stepIdx && !isCompleted && styles.trackDotCurrent,
                              ]}
                            />
                            {idx < FULFILLMENT_TRACK.length - 1 ? (
                              <View
                                style={[styles.trackLine, idx < stepIdx && styles.trackLineDone]}
                              />
                            ) : null}
                          </React.Fragment>
                        );
                      })}
                    </View>
                    <View style={styles.stepLabelsRow}>
                      {FULFILLMENT_TRACK.map((step, idx) => (
                        <Text
                          key={step.key}
                          style={[
                            styles.stepLabel,
                            idx <= stepIdx && styles.stepLabelActive,
                            idx === 0 && { textAlign: 'left' },
                            idx === FULFILLMENT_TRACK.length - 1 && { textAlign: 'right' },
                          ]}
                        >
                          {sw ? step.sw : step.en}
                        </Text>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Bus & Upcountry Parcel Ticket & Collection Card */}
                {order.busParcel ? (
                  <View style={styles.busBox}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.riderLabel}>
                        {sw ? 'KIFURUSHI CHA BASI / USAFIRISHAJI' : 'UPCOUNTRY BUS PARCEL'}
                      </Text>
                      <Text style={styles.riderName}>{order.busParcel.transportCompany}</Text>
                      {order.busParcel.trackingNumber ? (
                        <Text style={styles.riderMeta}>
                          {sw ? 'Risiti / Kifurushi #' : 'Ticket / Parcel #'}: {order.busParcel.trackingNumber}
                        </Text>
                      ) : null}
                      {order.busParcel.expectedArrivalDate ? (
                        <Text style={styles.shopMeta}>
                          {sw ? 'Kufika' : 'Expected arrival'}: {order.busParcel.expectedArrivalDate}
                        </Text>
                      ) : null}
                      {order.busParcel.collectionPointInfo ? (
                        <Text style={styles.shopMeta}>
                          {sw ? 'Mahali pa kuchukulia' : 'Collection point'}: {order.busParcel.collectionPointInfo}
                        </Text>
                      ) : null}
                    </View>

                    {order.busParcel.receiptImageUrl ? (
                      <TouchableOpacity
                        style={styles.receiptThumbBtn}
                        onPress={() => setReceiptPreviewUri(order.busParcel!.receiptImageUrl!)}
                        activeOpacity={0.85}
                      >
                        <Image
                          source={{ uri: order.busParcel.receiptImageUrl }}
                          style={styles.receiptThumbImg}
                        />
                        <Text style={styles.receiptThumbLabel}>
                          {sw ? 'Risiti' : 'Ticket'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {/* Assigned ITAFUTE Boda Rider */}
                {order.rider && order.deliveryMethod !== 'bus_upcountry' ? (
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

                {/* Active or Resolved Dispute Summary */}
                {dispute ? (
                  <View style={styles.disputeStatusBox}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="shield-half-outline" size={15} color="#111827" />
                      <Text style={styles.disputeBoxTitle}>
                        {dispute.resolvedAt
                          ? sw ? 'Uamuzi wa Ulinzi wa ITAFUTE' : 'Dispute Resolution'
                          : sw ? 'Ripoti ya Ulinzi Inashughulikiwa' : 'Protection Claim Active'}
                      </Text>
                    </View>
                    <Text style={styles.shopMeta}>
                      {sw ? 'Sababu' : 'Issue'}: {dispute.reason.replace(/_/g, ' ')} — "{dispute.buyerExplanation}"
                    </Text>
                    {dispute.sellerResponse ? (
                      <Text style={[styles.shopMeta, { color: '#111827' }]}>
                        {sw ? 'Jibu la Duka' : 'Shop response'}: "{dispute.sellerResponse}"
                      </Text>
                    ) : null}
                    {dispute.adminEvidenceRequestNote && !dispute.resolvedAt ? (
                      <Text style={[styles.shopMeta, { color: '#B45309', fontWeight: '600' }]}>
                        ITAFUTE: {dispute.adminEvidenceRequestNote}
                      </Text>
                    ) : null}
                    {dispute.resolvedAt ? (
                      <Text style={[styles.shopMeta, { color: TOKENS.color.positive, fontWeight: '600' }]}>
                        {dispute.resolutionNotes}
                        {dispute.refundAmountTzs
                          ? ` (${sw ? 'Rejesho' : 'Refund'}: ${formatTzs(dispute.refundAmountTzs)})`
                          : ''}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* BUYER DELIVERY CONFIRMATION PROMPT: "Have you received your order?" */}
                {!isDisputed && !isCompleted && (isDelivered || (stage === 'dispatched' && order.deliveryMethod === 'bus_upcountry')) ? (
                  <View style={styles.confirmReceiptBox}>
                    <Text style={styles.confirmPromptTitle}>
                      {sw ? 'Je, umepokea oda yako?' : 'Have you received your order?'}
                    </Text>
                    <Text style={styles.confirmPromptSub}>
                      {order.deliveryMethod === 'bus_upcountry'
                        ? sw
                          ? 'Thibitisha baada ya kuchukua kifurushi chako kituoni (hukamilika kiotomatiki saa 48 baada ya kufika).'
                          : 'Confirm once you collect your parcel (auto-completes 48h after confirmed arrival if no issue is reported).'
                        : sw
                          ? 'Thibitisha kupokea bidhaa yako (hukamilika kiotomatiki baada ya saa 24 ikiwa hakuna tatizo).'
                          : 'Confirm your delivery to complete the order (auto-completes in 24h unless a problem is reported).'}
                    </Text>
                    <View style={styles.confirmActionsRow}>
                      <TouchableOpacity
                        style={[styles.confirmYesBtn, { flex: 1.2 }]}
                        onPress={() => void handleConfirmReceipt(order.id)}
                        disabled={isBusy}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.confirmYesText}>
                          {sw ? 'Ndiyo, nimepokea' : 'Yes, I received my order'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.confirmProblemBtn, { flex: 1 }]}
                        onPress={() => setDisputeModalOrder(order)}
                        disabled={isBusy}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.confirmProblemText}>
                          {sw ? 'Kuna tatizo' : 'There’s a problem'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : order.status === 'pending_payment' ? (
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
                ) : !isCompleted && !isDisputed && order.paymentStatus === 'paid' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(order.status === 'rider_assigned' || order.status === 'picked_up') ? (
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { flex: 1 }]}
                        onPress={() => handleAdvance(order.id)}
                        disabled={isBusy}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.secondaryBtnText}>
                          {isBusy ? t.submitting : t.advanceDelivery}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      onPress={() => setDisputeModalOrder(order)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.secondaryBtnText}>
                        {sw ? 'Ripoti Tatizo' : 'Report a problem'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {/* Buyer Protection / Dispute Centre Modal */}
      <OrderDisputeModal
        visible={disputeModalOrder !== null}
        order={disputeModalOrder}
        lang={lang}
        onClose={() => setDisputeModalOrder(null)}
        onSubmitted={() => {
          setDisputeModalOrder(null);
          void loadOrders();
          Alert.alert(
            sw ? 'Ripoti Imetumwa' : 'Claim Submitted',
            sw
              ? 'Malipo ya muuzaji yamesitishwa na duka limearifiwa.'
              : 'Seller payout has been paused and the shop has been notified.',
          );
        }}
      />

      {/* Creator Profile Modal (opened from Creator Bookings or Following) */}
      <CreatorProfileModal
        visible={selectedCreator !== null}
        creator={selectedCreator}
        customer={customer}
        lang={lang}
        onBookingCreated={() => void loadOrders(true)}
        onClose={() => {
          setSelectedCreator(null);
          void loadOrders(true);
        }}
      />

      {/* Fullscreen Bus Parcel Receipt / Ticket Viewer */}
      <Modal
        visible={receiptPreviewUri !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptPreviewUri(null)}
      >
        <View style={styles.receiptLightbox}>
          <TouchableOpacity
            style={styles.receiptLightboxClose}
            onPress={() => setReceiptPreviewUri(null)}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {receiptPreviewUri ? (
            <Image
              source={{ uri: receiptPreviewUri }}
              style={{ width: '100%', height: '80%' }}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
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
  segScrollRow: {
    gap: 8,
    paddingVertical: 2,
  },
  segPill: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  segPillActive: {
    backgroundColor: '#D24400',
    borderColor: '#D24400',
  },
  segPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
  },
  segPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  followGroupHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  followRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    padding: 12,
  },
  followRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  followAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3F4F6',
  },
  followAvatarFallback: {
    backgroundColor: '#0B1F45',
    alignItems: 'center',
    justifyContent: 'center',
  },
  followAvatarInitials: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  followingBadgeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  followingBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#111827',
  },
  scheduleMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: '#374151',
    fontWeight: '500',
  },
  escrowTag: {
    fontSize: 10.5,
    fontWeight: '600',
    color: TOKENS.color.positive,
  },
  busBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#F9FAFB',
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: 12,
  },
  receiptThumbBtn: {
    width: 62,
    alignItems: 'center',
    gap: 3,
  },
  receiptThumbImg: {
    width: 58,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  receiptThumbLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#111827',
    textDecorationLine: 'underline',
  },
  disputeStatusBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    gap: 4,
  },
  disputeBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  confirmReceiptBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 13,
    gap: 8,
  },
  confirmPromptTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#111827',
  },
  confirmPromptSub: {
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  confirmActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  confirmYesBtn: {
    height: 40,
    borderRadius: 9,
    backgroundColor: '#D24400',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  confirmYesText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  confirmProblemBtn: {
    height: 40,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  confirmProblemText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#111827',
  },
  receiptLightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  receiptLightboxClose: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 24,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
});
