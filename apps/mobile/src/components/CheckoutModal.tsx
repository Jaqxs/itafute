import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatTzs, getTotalPriceTzs } from '../utils/format';

interface CheckoutModalProps {
  visible: boolean;
  offer: ListingWithSeller | null;
  customer?: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onOrderComplete: (order: Order) => void;
}

const PAYMENT_METHODS: { id: PaymentMethod; label: string; sub: string }[] = [
  { id: 'mpesa', label: 'M-Pesa', sub: 'Vodacom' },
  { id: 'tigopesa', label: 'Tigo Pesa', sub: 'Mixx by Yas' },
  { id: 'airtel_money', label: 'Airtel Money', sub: 'Airtel TZ' },
  { id: 'card', label: 'Card', sub: 'Visa / Mastercard' },
];

const DELIVERY_METHODS: { id: OrderDeliveryMethod; labelEn: string; labelSw: string; subEn: string; subSw: string }[] = [
  { id: 'boda', labelEn: 'Boda Boda', labelSw: 'Boda Boda', subEn: 'Same-city rider', subSw: 'Ndani ya mji' },
  { id: 'bus_upcountry', labelEn: 'Upcountry Bus', labelSw: 'Basi (Mikoani)', subEn: 'Parcel + ticket receipt', subSw: 'Kifurushi na risiti' },
  { id: 'shop_pickup', labelEn: 'Shop Pickup', labelSw: 'Chukua Dukani', subEn: 'Free pickup', subSw: 'Bila gharama ya usafiri' },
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

export function CheckoutModal({ visible, offer, customer, lang, onClose, onOrderComplete }: CheckoutModalProps) {
  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';
  const [quantity, setQuantity] = useState(1);
  const [deliveryMethod, setDeliveryMethod] = useState<OrderDeliveryMethod>('boda');
  const [schedulePreset, setSchedulePreset] = useState<DeliverySchedulePreset>('asap');
  const [customDates] = useState(() => buildUpcomingDates());
  const [customDateIso, setCustomDateIso] = useState<string>(() => buildUpcomingDates()[0]?.iso ?? '');
  const [district, setDistrict] = useState<string>('Kinondoni');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('mpesa');
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible && offer) {
      setQuantity(1);
      setDeliveryMethod('boda');
      setSchedulePreset('asap');
      setDistrict(customer?.district || offer.seller.district || 'Kinondoni');
      if (customer?.phone) setPhone(customer.phone);
      if (customer?.defaultAddress) setAddress(customer.defaultAddress);
      setPendingOrder(null);
      setErrorMsg('');
    }
  }, [visible, offer, customer]);

  if (!offer) return null;

  const maxQty = Math.max(1, offer.listing.stockQty);
  const itemSubtotal = offer.listing.basePriceTzs * quantity;
  const deliveryFee = deliveryMethod === 'shop_pickup' ? 0 : (offer.listing.deliveryFeeTzs ?? 0);
  const landedTotal = getTotalPriceTzs(itemSubtotal, deliveryFee);
  const locationChoices = deliveryMethod === 'bus_upcountry' ? TANZANIA_REGIONS : DAR_ES_SALAAM_DISTRICTS;

  async function handleCreateOrder() {
    if (!offer) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const { order } = await itafuteApi.createOrder({
        listingId: offer.listing.id,
        quantity,
        customerId: customer?.id,
        customerName: customer?.fullName,
        customerPhone: phone.trim(),
        deliveryAddress: address.trim() || `${district}, Tanzania`,
        deliveryDistrict: district,
        deliveryMethod,
        deliverySchedulePreset: schedulePreset,
        requestedDeliveryDate: schedulePreset === 'custom_date' ? customDateIso : undefined,
        paymentMethod: method,
      });
      setPendingOrder(order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.offlineBanner);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPayment() {
    if (!pendingOrder) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const { order } = await itafuteApi.confirmOrderPayment(pendingOrder.id);
      onOrderComplete(order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.offlineBanner);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Quiet Top Bar */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t.checkoutTitle}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.75}>
            <Ionicons name="close" size={20} color={TOKENS.color.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {pendingOrder ? (
            /* Step 2: Mobile Money Push Confirmation */
            <View style={styles.card}>
              <View style={styles.promptHeader}>
                <View style={[styles.statusDot, { backgroundColor: TOKENS.color.accent }]} />
                <Text style={styles.cardTitle}>{t.paymentPromptTitle}</Text>
              </View>
              <Text style={styles.promptSub}>{t.paymentPromptSub}</Text>

              <View style={styles.ledgerBox}>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>Order</Text>
                  <Text style={styles.ledgerMono}>{pendingOrder.id}</Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>Reference</Text>
                  <Text style={styles.ledgerMono}>{pendingOrder.providerRef}</Text>
                </View>
                <View style={styles.ledgerLine}>
                  <Text style={styles.ledgerKey}>Phone</Text>
                  <Text style={styles.ledgerMono}>{pendingOrder.customerPhone}</Text>
                </View>
                <View style={[styles.ledgerLine, styles.ledgerTotalRow]}>
                  <Text style={styles.ledgerTotalKey}>{t.totalWithDelivery}</Text>
                  <Text style={styles.ledgerTotalVal}>{formatTzs(pendingOrder.totalTzs)}</Text>
                </View>
              </View>

              {/* Buyer Protection Assurance */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
                <Ionicons name="shield-checkmark-outline" size={16} color={TOKENS.color.positive} />
                <Text style={{ flex: 1, fontSize: 12, color: TOKENS.color.textSecondary, lineHeight: 17 }}>
                  {sw
                    ? 'Malipo yako yanalindwa na ITAFUTE hadi utakapothibitisha kupokea bidhaa yako.'
                    : 'Protected by ITAFUTE Buyer Protection — funds are safeguarded until you confirm receipt.'}
                </Text>
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleConfirmPayment}
                disabled={submitting}
                activeOpacity={0.8}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={TOKENS.color.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>{t.confirmPayment}</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* Step 1: Order Ledger, Delivery Details & Payment Method */
            <>
              {/* Item & Quantity Ledger */}
              <View style={styles.card}>
                <View style={styles.itemRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>{offer.listing.title}</Text>
                    <Text style={styles.shopMeta}>
                      {offer.seller.shopName} · {offer.seller.district}
                    </Text>
                  </View>

                  <View style={styles.stepper}>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="remove" size={16} color={TOKENS.color.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.qtyVal}>{quantity}</Text>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="add" size={16} color={TOKENS.color.textPrimary} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.ledgerBox}>
                  <View style={styles.ledgerLine}>
                    <Text style={styles.ledgerKey}>
                      Item ({quantity} × {formatTzs(offer.listing.basePriceTzs)})
                    </Text>
                    <Text style={styles.ledgerVal}>{formatTzs(itemSubtotal)}</Text>
                  </View>
                  <View style={styles.ledgerLine}>
                    <Text style={styles.ledgerKey}>{t.deliveryLabel}</Text>
                    <Text style={styles.ledgerVal}>{formatTzs(deliveryFee)}</Text>
                  </View>
                  <View style={[styles.ledgerLine, styles.ledgerTotalRow]}>
                    <Text style={styles.ledgerTotalKey}>{t.totalWithDelivery}</Text>
                    <Text style={styles.ledgerTotalVal}>{formatTzs(landedTotal)}</Text>
                  </View>
                </View>
              </View>

              {/* Delivery Method, When to Deliver & Destination */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t.deliveryDetails}</Text>

                {/* Delivery Method */}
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

                {/* Delivery Scheduling (ASAP / Later Today / Tomorrow / Custom Date) */}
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
                  placeholderTextColor={TOKENS.color.textMuted}
                  keyboardType="phone-pad"
                />

                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder={
                    deliveryMethod === 'bus_upcountry'
                      ? sw ? 'Kituo cha Basi / Maelezo ya Kupokelea' : 'Bus terminal / parcel stand & contact name'
                      : t.addressPlaceholder
                  }
                  placeholderTextColor={TOKENS.color.textMuted}
                />

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    {deliveryMethod === 'bus_upcountry'
                      ? sw ? 'Mkoa wa Kupokelea' : 'Destination Region'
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

              {/* Payment Method Grid */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t.paymentMethodLabel}</Text>
                <View style={styles.methodGrid}>
                  {PAYMENT_METHODS.map((m) => {
                    const active = method === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[styles.methodCell, active && styles.methodCellActive]}
                        onPress={() => setMethod(m.id)}
                        activeOpacity={0.75}
                      >
                        <View style={styles.methodTop}>
                          <Text style={[styles.methodLabel, active && styles.methodLabelActive]}>
                            {m.label}
                          </Text>
                          {active ? (
                            <View style={[styles.statusDot, { backgroundColor: TOKENS.color.accent }]} />
                          ) : null}
                        </View>
                        <Text style={styles.methodSub}>{m.sub}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Buyer Protection Assurance */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
                <Ionicons name="shield-checkmark-outline" size={16} color={TOKENS.color.positive} />
                <Text style={{ flex: 1, fontSize: 12, color: TOKENS.color.textSecondary, lineHeight: 17 }}>
                  {sw
                    ? 'Malipo yako yanalindwa na ITAFUTE hadi utakapothibitisha kupokea bidhaa yako.'
                    : 'Protected by ITAFUTE Buyer Protection — funds are safeguarded until you confirm receipt.'}
                </Text>
              </View>

              {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && styles.btnDisabled]}
                onPress={handleCreateOrder}
                disabled={submitting}
                activeOpacity={0.8}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={TOKENS.color.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {t.payNow} {formatTzs(landedTotal)}
                  </Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TOKENS.color.bg,
  },
  header: {
    height: 56,
    paddingHorizontal: TOKENS.space[5],
    backgroundColor: TOKENS.color.bg,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: TOKENS.radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: TOKENS.space[5],
    gap: TOKENS.space[4],
    paddingBottom: TOKENS.space[10],
  },
  card: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[3],
  },
  cardTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOKENS.color.raised,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: 2,
    gap: TOKENS.space[2],
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: TOKENS.radius.tag,
    backgroundColor: TOKENS.color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyVal: {
    minWidth: 20,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  ledgerBox: {
    borderTopWidth: 1,
    borderColor: TOKENS.color.hairline,
    paddingTop: TOKENS.space[3],
    gap: TOKENS.space[2],
  },
  ledgerLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ledgerKey: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  ledgerVal: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  ledgerMono: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  ledgerTotalRow: {
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
    paddingTop: TOKENS.space[2],
    marginTop: TOKENS.space[1],
  },
  ledgerTotalKey: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  ledgerTotalVal: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.accent,
  },
  input: {
    height: 44,
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.control,
    paddingHorizontal: TOKENS.space[3],
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
  },
  fieldGroup: {
    gap: TOKENS.space[2],
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  chipRow: {
    gap: TOKENS.space[2],
  },
  chip: {
    height: 32,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.tag,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: TOKENS.color.textPrimary,
  },
  chipText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  chipTextActive: {
    color: TOKENS.color.white,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.space[2],
  },
  methodCell: {
    width: '48%',
    padding: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: 2,
  },
  methodCellActive: {
    backgroundColor: TOKENS.color.accentSoft,
    borderColor: TOKENS.color.accent,
  },
  methodTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  methodLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  methodLabelActive: {
    color: TOKENS.color.accent,
  },
  methodSub: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  promptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  promptSub: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.negative,
  },
  primaryBtn: {
    height: 48,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  primaryBtnText: {
    color: TOKENS.color.white,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
  },
});
