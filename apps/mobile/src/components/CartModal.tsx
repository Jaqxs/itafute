import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DAR_ES_SALAAM_DISTRICTS,
  I18N_STRINGS,
  TANZANIA_REGIONS,
  type CustomerProfile,
  type DeliverySchedulePreset,
  type LanguageCode,
  type Order,
  type OrderDeliveryMethod,
  type PaymentMethod,
  type SellerProfile,
} from '@itafute/shared';
import { itafuteApi } from '../api/client';
import { formatTzs } from '../utils/format';
import { recordCustomerPhoneHint, type CartEntry } from '../utils/localPersistence';

interface CartModalProps {
  visible: boolean;
  items: CartEntry[];
  customer?: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onUpdateQty: (listingId: string, nextQty: number) => void;
  onRemoveItem: (listingId: string) => void;
  onClearCart: () => void;
  onOpenShop?: (sellerId: string) => void;
  onOrdersCompleted: (orders: Order[]) => void;
}

const INK = '#111827';
const BODY = '#374151';
const MUTED = '#6B7280';
const LINE = '#EBEBEB';
const SOFT = '#F7F7F7';

const PAYMENT_METHODS: { id: PaymentMethod; label: string; sub: string }[] = [
  { id: 'mpesa', label: 'M-Pesa', sub: 'Vodacom' },
  { id: 'tigopesa', label: 'Tigo Pesa', sub: 'Mixx by Yas' },
  { id: 'airtel_money', label: 'Airtel Money', sub: 'Airtel TZ' },
  { id: 'card', label: 'Card', sub: 'Visa / Mastercard' },
];

const DELIVERY_METHODS: {
  id: OrderDeliveryMethod;
  labelEn: string;
  labelSw: string;
}[] = [
  { id: 'boda', labelEn: 'Boda Boda', labelSw: 'Boda Boda' },
  { id: 'bus_upcountry', labelEn: 'Upcountry Bus', labelSw: 'Basi (Mikoani)' },
  { id: 'shop_pickup', labelEn: 'Shop Pickup', labelSw: 'Chukua Dukani' },
];

const SCHEDULE_PRESETS: { id: DeliverySchedulePreset; labelEn: string; labelSw: string }[] = [
  { id: 'asap', labelEn: 'As soon as possible', labelSw: 'Haraka iwezekanavyo' },
  { id: 'later_today', labelEn: 'Later today', labelSw: 'Baadaye leo' },
  { id: 'tomorrow', labelEn: 'Tomorrow', labelSw: 'Kesho' },
  { id: 'custom_date', labelEn: 'Select another date', labelSw: 'Chagua tarehe nyingine' },
];

function buildUpcomingDates(): { iso: string; label: string }[] {
  const out: { iso: string; label: string }[] = [];
  const now = new Date();
  for (let i = 2; i <= 8; i += 1) {
    const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    out.push({ iso, label });
  }
  return out;
}

interface ShopCartGroup {
  seller: SellerProfile;
  entries: CartEntry[];
  subtotalTzs: number;
  deliveryFeeTzs: number;
}

export function CartModal({
  visible,
  items,
  customer,
  lang,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenShop,
  onOrdersCompleted,
}: CartModalProps) {
  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';

  const [step, setStep] = useState<'bag' | 'checkout' | 'confirm_pay'>('bag');
  const [deliveryMethod, setDeliveryMethod] = useState<OrderDeliveryMethod>('boda');
  const [schedulePreset, setSchedulePreset] = useState<DeliverySchedulePreset>('asap');
  const [customDates] = useState(() => buildUpcomingDates());
  const [customDateIso, setCustomDateIso] = useState<string>(() => buildUpcomingDates()[0]?.iso ?? '');
  const [district, setDistrict] = useState<string>('Kinondoni');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mpesa');
  const [pendingOrders, setPendingOrders] = useState<Order[]>([]);
  const [providerRef, setProviderRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible) {
      setStep('bag');
      setPendingOrders([]);
      setProviderRef('');
      setErrorMsg('');
      setDistrict(customer?.district || items[0]?.offer.seller.district || 'Kinondoni');
      if (customer?.phone) setPhone(customer.phone);
      if (customer?.defaultAddress) setAddress(customer.defaultAddress);
    }
  }, [visible]);

  const shopGroups = useMemo<ShopCartGroup[]>(() => {
    const map = new Map<string, { seller: SellerProfile; entries: CartEntry[] }>();
    for (const entry of items) {
      const sid = entry.offer.seller.id;
      const existing = map.get(sid) ?? { seller: entry.offer.seller, entries: [] };
      existing.entries.push(entry);
      map.set(sid, existing);
    }

    const groups: ShopCartGroup[] = [];
    for (const g of map.values()) {
      const subtotalTzs = g.entries.reduce((sum, e) => {
        const unit = e.offer.listing.discountPriceTzs ?? e.offer.listing.basePriceTzs;
        return sum + unit * e.quantity;
      }, 0);
      const deliveryFeeTzs =
        deliveryMethod === 'shop_pickup'
          ? 0
          : Math.max(0, ...g.entries.map((e) => e.offer.listing.deliveryFeeTzs ?? 0));
      groups.push({
        seller: g.seller,
        entries: g.entries,
        subtotalTzs,
        deliveryFeeTzs,
      });
    }
    return groups;
  }, [items, deliveryMethod]);

  const totalUnits = useMemo(
    () => items.reduce((sum, e) => sum + e.quantity, 0),
    [items],
  );
  const itemsSubtotalTzs = useMemo(
    () => shopGroups.reduce((sum, g) => sum + g.subtotalTzs, 0),
    [shopGroups],
  );
  const totalDeliveryTzs = useMemo(
    () => shopGroups.reduce((sum, g) => sum + g.deliveryFeeTzs, 0),
    [shopGroups],
  );
  const grandTotalTzs = itemsSubtotalTzs + totalDeliveryTzs;
  const locationChoices =
    deliveryMethod === 'bus_upcountry' ? TANZANIA_REGIONS : DAR_ES_SALAAM_DISTRICTS;

  async function handlePlaceCartOrders() {
    if (items.length === 0) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await itafuteApi.createCartOrders({
        items: items.map((e) => ({
          listingId: e.offer.listing.id,
          quantity: e.quantity,
        })),
        customerId: customer?.id,
        customerName: customer?.fullName,
        customerPhone: phone.trim(),
        deliveryAddress: address.trim() || `${district}, Tanzania`,
        deliveryDistrict: district,
        deliveryMethod,
        deliverySchedulePreset: schedulePreset,
        requestedDeliveryDate: schedulePreset === 'custom_date' ? customDateIso : undefined,
        paymentMethod,
      });
      recordCustomerPhoneHint(phone.trim());
      setPendingOrders(res.orders);
      setProviderRef(res.payment.providerRef);
      setStep('confirm_pay');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.offlineBanner);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmBatchPayment() {
    if (pendingOrders.length === 0) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await itafuteApi.confirmBatchOrderPayments(pendingOrders.map((o) => o.id));
      onClearCart();
      onOrdersCompleted(res.orders);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.offlineBanner);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        {/* Minimalist Top Bar */}
        <View style={styles.header}>
          {step === 'checkout' ? (
            <TouchableOpacity
              onPress={() => {
                setErrorMsg('');
                setStep('bag');
              }}
              style={styles.iconCircle}
              activeOpacity={0.75}
            >
              <Ionicons name="chevron-back" size={19} color={INK} />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 34 }} />
          )}

          <Text style={styles.headerTitle}>
            {step === 'bag'
              ? sw
                ? `Kikapu (${totalUnits})`
                : `Shopping Bag (${totalUnits})`
              : step === 'checkout'
                ? sw
                  ? 'Kamilisha Oda'
                  : 'Cart Checkout'
                : sw
                  ? 'Thibitisha Malipo'
                  : 'Confirm Payment'}
          </Text>

          <TouchableOpacity onPress={onClose} style={styles.iconCircle} activeOpacity={0.75}>
            <Ionicons name="close" size={19} color={INK} />
          </TouchableOpacity>
        </View>

        {step === 'confirm_pay' ? (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={styles.card}>
              <View style={styles.rowCenter}>
                <View style={styles.accentDot} />
                <Text style={styles.sectionTitle}>{t.paymentPromptTitle}</Text>
              </View>
              <Text style={styles.mutedText}>{t.paymentPromptSub}</Text>

              <View style={styles.ledgerBox}>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>
                    {sw ? 'Maduka / Oda' : 'Shop Orders'}
                  </Text>
                  <Text style={styles.ledgerVal}>
                    {pendingOrders.map((o) => o.id.toUpperCase()).join(', ')}
                  </Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>Reference</Text>
                  <Text style={styles.ledgerVal}>{providerRef}</Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>{sw ? 'Simu' : 'Phone'}</Text>
                  <Text style={styles.ledgerVal}>{phone.trim()}</Text>
                </View>
                <View style={[styles.ledgerLine, styles.ledgerTotalRow]}>
                  <Text style={styles.ledgerTotalKey}>{t.totalWithDelivery}</Text>
                  <Text style={styles.ledgerTotalVal}>
                    {formatTzs(pendingOrders.reduce((s, o) => s + o.totalTzs, 0))}
                  </Text>
                </View>
              </View>

              <View style={styles.protectionRow}>
                <Ionicons name="shield-checkmark-outline" size={16} color="#059669" />
                <Text style={styles.protectionText}>
                  {sw
                    ? 'Malipo yako yanalindwa na ITAFUTE hadi utakapothibitisha kupokea bidhaa zako.'
                    : 'Protected by ITAFUTE Buyer Protection — funds remain safeguarded until you confirm receipt.'}
                </Text>
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

              <TouchableOpacity
                style={styles.darkBtn}
                onPress={handleConfirmBatchPayment}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.darkBtnText}>{t.confirmPayment}</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="bag-handle-outline" size={28} color={MUTED} />
            </View>
            <Text style={styles.emptyTitle}>
              {sw ? 'Kikapu chako kiko tupu' : 'Your shopping bag is empty'}
            </Text>
            <Text style={styles.emptySub}>
              {sw
                ? 'Ongeza bidhaa nyingi kutoka duka moja au maduka tofauti na ulipe kwa pamoja.'
                : 'Add multiple items from the same shop or across shops and check out together.'}
            </Text>
            <TouchableOpacity style={[styles.darkBtn, { paddingHorizontal: 24 }]} onPress={onClose}>
              <Text style={styles.darkBtnText}>
                {sw ? 'Endelea Kununua' : 'Continue Shopping'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : step === 'bag' ? (
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              <View style={styles.bagTopRow}>
                <Text style={styles.bagSummaryMeta}>
                  {sw
                    ? `${totalUnits} bidhaa · ${shopGroups.length} ${shopGroups.length === 1 ? 'duka' : 'maduka'}`
                    : `${totalUnits} ${totalUnits === 1 ? 'item' : 'items'} · ${shopGroups.length} ${shopGroups.length === 1 ? 'shop' : 'shops'}`}
                </Text>
                <TouchableOpacity onPress={onClearCart} activeOpacity={0.7}>
                  <Text style={styles.clearLink}>{sw ? 'Ondoa zote' : 'Clear all'}</Text>
                </TouchableOpacity>
              </View>

              {shopGroups.map((group) => (
                <View key={group.seller.id} style={styles.card}>
                  {/* Shop Header */}
                  <TouchableOpacity
                    style={styles.shopHeaderRow}
                    disabled={!onOpenShop || group.seller.id.startsWith('idx-')}
                    onPress={() => {
                      onClose();
                      onOpenShop?.(group.seller.id);
                    }}
                    activeOpacity={0.75}
                  >
                    <View style={styles.rowCenter}>
                      <Ionicons name="storefront-outline" size={16} color={INK} />
                      <Text style={styles.shopTitle} numberOfLines={1}>
                        {group.seller.shopName}
                      </Text>
                      {group.seller.verificationStatus === 'verified' ? (
                        <Ionicons name="checkmark-circle" size={15} color="#1D4ED8" />
                      ) : null}
                    </View>
                    <Text style={styles.shopDistrict}>{group.seller.district}</Text>
                  </TouchableOpacity>

                  {/* Line Items inside this Shop */}
                  {group.entries.map((entry, idx) => {
                    const prod = entry.offer.listing;
                    const unit = prod.discountPriceTzs ?? prod.basePriceTzs;
                    const maxStock = Math.max(1, prod.stockQty || 20);
                    return (
                      <View
                        key={prod.id}
                        style={[
                          styles.itemRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 12 },
                        ]}
                      >
                        {prod.imageUrls?.[0] ? (
                          <Image source={{ uri: prod.imageUrls[0] }} style={styles.thumb} />
                        ) : (
                          <View style={[styles.thumb, styles.thumbFallback]}>
                            <Ionicons name="cube-outline" size={18} color={MUTED} />
                          </View>
                        )}

                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={styles.itemTitle} numberOfLines={2}>
                            {prod.title}
                          </Text>
                          <Text style={styles.unitPriceText}>
                            {formatTzs(unit)} {sw ? 'kwa moja' : 'each'}
                          </Text>

                          <View style={styles.itemControlsRow}>
                            <View style={styles.stepper}>
                              <TouchableOpacity
                                style={styles.stepBtn}
                                onPress={() =>
                                  entry.quantity <= 1
                                    ? onRemoveItem(prod.id)
                                    : onUpdateQty(prod.id, entry.quantity - 1)
                                }
                                activeOpacity={0.75}
                              >
                                <Ionicons
                                  name={entry.quantity <= 1 ? 'trash-outline' : 'remove'}
                                  size={14}
                                  color={entry.quantity <= 1 ? '#DC2626' : INK}
                                />
                              </TouchableOpacity>
                              <Text style={styles.qtyText}>{entry.quantity}</Text>
                              <TouchableOpacity
                                style={styles.stepBtn}
                                onPress={() =>
                                  onUpdateQty(prod.id, Math.min(maxStock, entry.quantity + 1))
                                }
                                activeOpacity={0.75}
                              >
                                <Ionicons name="add" size={14} color={INK} />
                              </TouchableOpacity>
                            </View>

                            <Text style={styles.lineTotalText}>
                              {formatTzs(unit * entry.quantity)}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}

                  {/* Per-Shop Single Delivery Fee Note */}
                  <View style={styles.shopFooterRow}>
                    <Text style={styles.shopDeliveryNote}>
                      {sw
                        ? 'Gharama moja tu ya usafiri kwa duka hili'
                        : 'Single combined delivery fee for this shop'}
                    </Text>
                    <Text style={styles.shopDeliveryVal}>
                      {group.deliveryFeeTzs > 0 ? formatTzs(group.deliveryFeeTzs) : sw ? 'Bure' : 'Free'}
                    </Text>
                  </View>
                </View>
              ))}

              {/* Summary Ledger */}
              <View style={styles.ledgerBox}>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>
                    {sw ? `Bidhaa (${totalUnits})` : `Items (${totalUnits})`}
                  </Text>
                  <Text style={styles.ledgerVal}>{formatTzs(itemsSubtotalTzs)}</Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>
                    {sw
                      ? `Usafiri (${shopGroups.length} ${shopGroups.length === 1 ? 'duka' : 'maduka'})`
                      : `Delivery (${shopGroups.length} ${shopGroups.length === 1 ? 'shop' : 'shops'})`}
                  </Text>
                  <Text style={styles.ledgerVal}>{formatTzs(totalDeliveryTzs)}</Text>
                </View>
                <View style={[styles.ledgerLine, styles.ledgerTotalRow]}>
                  <Text style={styles.ledgerTotalKey}>{t.totalWithDelivery}</Text>
                  <Text style={styles.ledgerTotalVal}>{formatTzs(grandTotalTzs)}</Text>
                </View>
              </View>
            </ScrollView>

            <View style={styles.footerBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.footerLabel}>{t.totalWithDelivery}</Text>
                <Text style={styles.footerAmount}>{formatTzs(grandTotalTzs)}</Text>
              </View>
              <TouchableOpacity
                style={[styles.darkBtn, { paddingHorizontal: 22 }]}
                onPress={() => setStep('checkout')}
                activeOpacity={0.85}
              >
                <Text style={styles.darkBtnText}>
                  {sw ? 'Endelea Kulipa' : 'Checkout'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          /* Step 2: Delivery, Schedule & Payment Method */
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t.deliveryDetails}</Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    {sw ? 'Njia ya Usafirishaji' : 'Delivery method'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {DELIVERY_METHODS.map((dm) => {
                      const active = deliveryMethod === dm.id;
                      return (
                        <TouchableOpacity
                          key={dm.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => {
                            setDeliveryMethod(dm.id);
                            if (dm.id === 'bus_upcountry' && !TANZANIA_REGIONS.includes(district as never)) {
                              setDistrict('Arusha');
                            }
                          }}
                          activeOpacity={0.75}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {sw ? dm.labelSw : dm.labelEn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    {sw ? 'Unataka ifike lini?' : 'When do you want delivery?'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {SCHEDULE_PRESETS.map((sp) => {
                      const active = schedulePreset === sp.id;
                      return (
                        <TouchableOpacity
                          key={sp.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setSchedulePreset(sp.id)}
                          activeOpacity={0.75}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {sw ? sp.labelSw : sp.labelEn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {schedulePreset === 'custom_date' ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                      {customDates.map((cd) => {
                        const active = customDateIso === cd.iso;
                        return (
                          <TouchableOpacity
                            key={cd.iso}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setCustomDateIso(cd.iso)}
                            activeOpacity={0.75}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {cd.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                </View>

                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder={t.phonePlaceholder}
                  placeholderTextColor={MUTED}
                  keyboardType="phone-pad"
                />

                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder={
                    deliveryMethod === 'bus_upcountry'
                      ? sw
                        ? 'Kituo cha Basi / Maelezo ya Kupokelea'
                        : 'Bus terminal / parcel stand & contact name'
                      : t.addressPlaceholder
                  }
                  placeholderTextColor={MUTED}
                />

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    {deliveryMethod === 'bus_upcountry'
                      ? sw
                        ? 'Mkoa wa Kupokelea'
                        : 'Destination Region'
                      : t.districtLabel}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {locationChoices.map((d) => {
                      const active = district === d;
                      return (
                        <TouchableOpacity
                          key={d}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setDistrict(d)}
                          activeOpacity={0.75}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{d}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t.paymentMethodLabel}</Text>
                <View style={styles.methodGrid}>
                  {PAYMENT_METHODS.map((m) => {
                    const active = paymentMethod === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[styles.methodCell, active && styles.methodCellActive]}
                        onPress={() => setPaymentMethod(m.id)}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.methodLabel, active && styles.methodLabelActive]}>
                          {m.label}
                        </Text>
                        <Text style={styles.methodSub}>{m.sub}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.ledgerBox}>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>
                    {sw ? `Bidhaa (${totalUnits})` : `Items (${totalUnits})`}
                  </Text>
                  <Text style={styles.ledgerVal}>{formatTzs(itemsSubtotalTzs)}</Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>{t.deliveryLabel}</Text>
                  <Text style={styles.ledgerVal}>{formatTzs(totalDeliveryTzs)}</Text>
                </View>
                <View style={[styles.ledgerLine, styles.ledgerTotalRow]}>
                  <Text style={styles.ledgerTotalKey}>{t.totalWithDelivery}</Text>
                  <Text style={styles.ledgerTotalVal}>{formatTzs(grandTotalTzs)}</Text>
                </View>
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
            </ScrollView>

            <View style={styles.footerBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.footerLabel}>
                  {sw
                    ? `${shopGroups.length} ${shopGroups.length === 1 ? 'oda ya duka' : 'oda za maduka'}`
                    : `${shopGroups.length} ${shopGroups.length === 1 ? 'shop order' : 'shop orders'}`}
                </Text>
                <Text style={styles.footerAmount}>{formatTzs(grandTotalTzs)}</Text>
              </View>
              <TouchableOpacity
                style={[styles.darkBtn, { paddingHorizontal: 22 }]}
                onPress={handlePlaceCartOrders}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.darkBtnText}>
                    {sw ? 'Tuma Oda' : 'Place Order'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: INK,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 18,
    gap: 14,
    paddingBottom: 32,
  },
  bagTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bagSummaryMeta: {
    fontSize: 13,
    color: MUTED,
    fontWeight: '500',
  },
  clearLink: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 12,
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  shopHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    gap: 8,
  },
  shopTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: INK,
    flexShrink: 1,
  },
  shopDistrict: {
    fontSize: 12,
    color: MUTED,
  },
  itemRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: SOFT,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
    lineHeight: 19,
  },
  unitPriceText: {
    fontSize: 12,
    color: MUTED,
  },
  itemControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 999,
    backgroundColor: SOFT,
  },
  stepBtn: {
    width: 30,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: INK,
  },
  lineTotalText: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },
  shopFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  shopDeliveryNote: {
    fontSize: 12,
    color: MUTED,
  },
  shopDeliveryVal: {
    fontSize: 12.5,
    fontWeight: '600',
    color: BODY,
  },
  ledgerBox: {
    backgroundColor: SOFT,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  ledgerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ledgerKey: {
    fontSize: 13,
    color: MUTED,
  },
  ledgerVal: {
    fontSize: 13,
    fontWeight: '600',
    color: INK,
  },
  ledgerTotalRow: {
    paddingTop: 8,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  ledgerTotalKey: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },
  ledgerTotalVal: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: LINE,
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  footerLabel: {
    fontSize: 11.5,
    color: MUTED,
  },
  footerAmount: {
    fontSize: 17,
    fontWeight: '700',
    color: INK,
  },
  darkBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '600',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: INK,
  },
  emptySub: {
    fontSize: 13.5,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  mutedText: {
    fontSize: 13,
    color: MUTED,
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: BODY,
  },
  chipRow: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: SOFT,
    borderWidth: 1,
    borderColor: LINE,
  },
  chipActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: BODY,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 12,
    fontSize: 14,
    color: INK,
    backgroundColor: '#FFFFFF',
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  methodCell: {
    width: '48%',
    padding: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: SOFT,
    gap: 2,
  },
  methodCellActive: {
    borderColor: INK,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
  },
  methodLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: BODY,
  },
  methodLabelActive: {
    color: INK,
    fontWeight: '700',
  },
  methodSub: {
    fontSize: 11.5,
    color: MUTED,
  },
  accentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: INK,
  },
  protectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  protectionText: {
    flex: 1,
    fontSize: 12,
    color: MUTED,
    lineHeight: 17,
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
  },
});
