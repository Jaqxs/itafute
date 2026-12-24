import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
  TANZANIA_REGIONS,
  type CustomerProfile,
  type LanguageCode,
  type PaymentMethod,
  type ServiceBooking,
  type ServiceLocationMode,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { formatTzs } from '../utils/format';

interface ServiceBookingModalProps {
  visible: boolean;
  offer: ListingWithSeller | null;
  customer: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onBookingComplete: (booking: ServiceBooking) => void;
}

const TIME_SLOTS = [
  '09:00 AM',
  '10:30 AM',
  '12:00 PM',
  '02:00 PM',
  '04:00 PM',
  '06:00 PM',
] as const;

const LOCATION_OPTIONS: {
  id: ServiceLocationMode;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: 'in_studio', labelEn: 'At Studio / Office', labelSw: 'Ofisini / Studio', icon: 'business-outline' },
  { id: 'mobile_home', labelEn: 'Home / On-Site Visit', labelSw: 'Huduma Nyumbani', icon: 'home-outline' },
  { id: 'online', labelEn: 'Online / Remote', labelSw: 'Mtandaoni', icon: 'laptop-outline' },
];

const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'mpesa', label: 'M-Pesa' },
  { id: 'tigopesa', label: 'Mixx by Yas' },
  { id: 'airtel_money', label: 'Airtel Money' },
  { id: 'card', label: 'Card' },
];

function buildNextSevenDays(sw: boolean): { value: string; dayLabel: string; dateLabel: string }[] {
  const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const daysSw = ['Jpi', 'Jtt', 'Jnn', 'Jtn', 'Alh', 'Ijm', 'Jms'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const out: { value: string; dayLabel: string; dateLabel: string }[] = [];
  const base = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dayLabel =
      i === 0
        ? sw ? 'Leo' : 'Today'
        : i === 1
          ? sw ? 'Kesho' : 'Tomorrow'
          : (sw ? daysSw : daysEn)[d.getDay()];
    const dateLabel = `${d.getDate()} ${months[d.getMonth()]}`;
    out.push({ value: iso, dayLabel, dateLabel });
  }
  return out;
}

export function ServiceBookingModal({
  visible,
  offer,
  customer,
  lang,
  onClose,
  onBookingComplete,
}: ServiceBookingModalProps) {
  const sw = lang === 'sw';
  const days = useMemo(() => buildNextSevenDays(sw), [sw]);

  const [selectedDate, setSelectedDate] = useState(days[1]?.value ?? days[0].value);
  const [timeSlot, setTimeSlot] = useState<string>('10:30 AM');
  const [locationMode, setLocationMode] = useState<ServiceLocationMode>('in_studio');
  const [district, setDistrict] = useState<string>('Dar es Salaam');
  const [serviceAddress, setServiceAddress] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mpesa');

  const [createdBooking, setCreatedBooking] = useState<ServiceBooking | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible && offer) {
      setCreatedBooking(null);
      setErrorMsg('');
      setSelectedDate(days[1]?.value ?? days[0].value);
      setTimeSlot('10:30 AM');
      setLocationMode(offer.listing.serviceLocationMode ?? 'in_studio');
      setDistrict(customer?.district || offer.seller.district || 'Dar es Salaam');
      setServiceAddress(customer?.defaultAddress ?? '');
      setCustomerName(customer?.fullName ?? '');
      setCustomerPhone(customer?.phone ?? '');
      setNotes('');
    }
  }, [visible, offer, customer, days]);

  if (!offer) return null;

  const baseRate = offer.listing.basePriceTzs;

  async function handleSubmitBooking() {
    if (!offer) return;
    setErrorMsg('');
    if (!customerName.trim() || customerPhone.replace(/[^\d]/g, '').length < 9) {
      setErrorMsg(
        sw
          ? 'Jaza jina lako na namba sahihi ya simu ili mtoa huduma awasiliane nawe.'
          : 'Enter your name and a valid phone number so the provider can confirm.',
      );
      return;
    }
    if (locationMode === 'mobile_home' && !serviceAddress.trim()) {
      setErrorMsg(
        sw
          ? 'Taja mtaa au anwani ambapo huduma itatolewa.'
          : 'Enter your street or address for the home/on-site visit.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await itafuteApi.createServiceBooking({
        listingId: offer.listing.id,
        serviceTitle: offer.listing.title,
        categoryId: offer.listing.categoryId,
        sellerId: offer.seller.id,
        sellerName: offer.seller.shopName,
        sellerPhone: offer.seller.whatsappNumber,
        customerId: customer?.id,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        preferredDate: selectedDate,
        preferredTimeSlot: timeSlot,
        locationMode,
        serviceAddress: locationMode === 'mobile_home' ? serviceAddress.trim() : undefined,
        district,
        notes: notes.trim() || undefined,
        agreedPriceTzs: baseRate,
      });
      setCreatedBooking(res.booking);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Could not submit booking.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // keep plain text
      }
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayNow() {
    if (!createdBooking) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await itafuteApi.payServiceBooking(createdBooking.id, {
        paymentMethod,
        customerPhone: createdBooking.customerPhone,
      });
      onBookingComplete(res.booking);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <KeyboardAvoidingView
          style={styles.root}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {sw ? 'Weka Miadi ya Huduma' : 'Book Service Appointment'}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#0F172A" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {createdBooking ? (
              <View style={styles.confirmCard}>
                <View style={styles.successIconWrap}>
                  <Ionicons name="checkmark-circle" size={38} color="#059669" />
                </View>
                <Text style={styles.confirmTitle}>
                  {sw ? 'Miadi Imetumwa!' : 'Appointment Requested!'}
                </Text>
                <Text style={styles.confirmSub}>
                  {sw
                    ? `${createdBooking.sellerName} amepokea ombi lako na utapata arifa mara atakapothibitisha.`
                    : `${createdBooking.sellerName} has been notified and you will receive an alert once confirmed.`}
                </Text>

                <View style={styles.summaryLedger}>
                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerKey}>{sw ? 'Namba' : 'Reference'}</Text>
                    <Text style={styles.ledgerVal}>{createdBooking.id.toUpperCase()}</Text>
                  </View>
                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerKey}>{sw ? 'Huduma' : 'Service'}</Text>
                    <Text style={styles.ledgerVal} numberOfLines={1}>{createdBooking.serviceTitle}</Text>
                  </View>
                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerKey}>{sw ? 'Tarehe & Muda' : 'Date & Time'}</Text>
                    <Text style={styles.ledgerVal}>
                      {createdBooking.preferredDate} · {createdBooking.preferredTimeSlot}
                    </Text>
                  </View>
                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerKey}>{sw ? 'Gharama' : 'Service Rate'}</Text>
                    <Text style={styles.ledgerVal}>
                      {createdBooking.agreedPriceTzs > 0
                        ? formatTzs(createdBooking.agreedPriceTzs)
                        : sw ? 'Inasubiri Makadirio' : 'Awaiting Provider Quote'}
                    </Text>
                  </View>
                </View>

                {createdBooking.agreedPriceTzs > 0 ? (
                  <View style={styles.payBox}>
                    <Text style={styles.sectionLabel}>
                      {sw ? 'Lipa Sasa Kuthibitisha Haraka (Hiari)' : 'Pay Now to Instant-Confirm (Optional)'}
                    </Text>
                    <View style={styles.payMethodsRow}>
                      {PAYMENT_METHODS.map((pm) => {
                        const active = paymentMethod === pm.id;
                        return (
                          <TouchableOpacity
                            key={pm.id}
                            style={[styles.payPill, active && styles.payPillActive]}
                            onPress={() => setPaymentMethod(pm.id)}
                          >
                            <Text style={[styles.payPillText, active && styles.payPillTextActive]}>
                              {pm.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
                    <TouchableOpacity
                      style={styles.primaryBtn}
                      onPress={handlePayNow}
                      disabled={submitting}
                    >
                      {submitting ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          {sw ? 'Lipa na Thibitisha' : 'Pay & Confirm'} · {formatTzs(createdBooking.agreedPriceTzs)}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => onBookingComplete(createdBooking)}
                >
                  <Text style={styles.secondaryBtnText}>
                    {sw ? 'Angalia Miadi Zangu' : 'View My Bookings'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Provider & Service Banner */}
                <View style={styles.serviceBanner}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.providerName}>{offer.seller.shopName}</Text>
                    <Text style={styles.serviceTitle} numberOfLines={2}>{offer.listing.title}</Text>
                    <Text style={styles.providerLoc}>
                      {offer.seller.ward ? `${offer.seller.ward}, ` : ''}
                      {offer.seller.district}
                      {offer.listing.serviceDuration ? ` · ${offer.listing.serviceDuration}` : ''}
                    </Text>
                  </View>
                  <View style={styles.rateTag}>
                    <Text style={styles.rateTagCaption}>
                      {baseRate > 0 ? (sw ? 'Gharama' : 'Rate') : sw ? 'Makadirio' : 'Quote'}
                    </Text>
                    <Text style={styles.rateTagVal}>
                      {baseRate > 0 ? formatTzs(baseRate) : sw ? 'Bure' : 'Custom'}
                    </Text>
                  </View>
                </View>

                {/* Date Picker */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>
                    {sw ? 'Chagua Siku *' : 'Select Preferred Date *'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
                    {days.map((d) => {
                      const active = selectedDate === d.value;
                      return (
                        <TouchableOpacity
                          key={d.value}
                          style={[styles.dateCard, active && styles.dateCardActive]}
                          onPress={() => setSelectedDate(d.value)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.dateDayText, active && styles.dateTextActive]}>
                            {d.dayLabel}
                          </Text>
                          <Text style={[styles.dateNumText, active && styles.dateTextActive]}>
                            {d.dateLabel}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Time Slot Picker */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>
                    {sw ? 'Chagua Muda *' : 'Select Time Slot *'}
                  </Text>
                  <View style={styles.wrapRow}>
                    {TIME_SLOTS.map((slot) => {
                      const active = timeSlot === slot;
                      return (
                        <TouchableOpacity
                          key={slot}
                          style={[styles.slotPill, active && styles.slotPillActive]}
                          onPress={() => setTimeSlot(slot)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.slotText, active && styles.slotTextActive]}>{slot}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Location Mode */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>
                    {sw ? 'Mahali pa Huduma *' : 'Where do you need the service? *'}
                  </Text>
                  <View style={styles.locModesCol}>
                    {LOCATION_OPTIONS.map((opt) => {
                      const active = locationMode === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[styles.locModeCard, active && styles.locModeCardActive]}
                          onPress={() => setLocationMode(opt.id)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={18}
                            color={active ? '#1D4ED8' : '#475569'}
                          />
                          <Text style={[styles.locModeText, active && styles.locModeTextActive]}>
                            {sw ? opt.labelSw : opt.labelEn}
                          </Text>
                          {active ? (
                            <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" style={{ marginLeft: 'auto' }} />
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {locationMode === 'mobile_home' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.sectionLabel}>{sw ? 'Mkoa & Anwani Yako *' : 'Region & Street Address *'}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
                      {TANZANIA_REGIONS.slice(0, 12).map((reg) => {
                        const active = district === reg;
                        return (
                          <TouchableOpacity
                            key={reg}
                            style={[styles.regionChip, active && styles.regionChipActive]}
                            onPress={() => setDistrict(reg)}
                          >
                            <Text style={[styles.regionChipText, active && styles.regionChipTextActive]}>
                              {reg}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                    <TextInput
                      style={styles.input}
                      value={serviceAddress}
                      onChangeText={setServiceAddress}
                      placeholder={sw ? 'Mf. Sinza Mori, karibu na Big Bon' : 'e.g. Mikocheni B, Rose Garden Road'}
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                ) : null}

                {/* Customer Contact Details */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>{sw ? 'Jina Lako *' : 'Your Full Name *'}</Text>
                  <TextInput
                    style={styles.input}
                    value={customerName}
                    onChangeText={setCustomerName}
                    placeholder={sw ? 'Mf. Neema Joseph' : 'e.g. Neema Joseph'}
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>{sw ? 'Namba ya Simu / WhatsApp *' : 'Phone / WhatsApp Number *'}</Text>
                  <TextInput
                    style={styles.input}
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    placeholder="+255 7XX XXX XXX"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.sectionLabel}>
                    {sw ? 'Maelezo ya Ziada (Hiari)' : 'Service Notes / Requirements (Optional)'}
                  </Text>
                  <TextInput
                    style={[styles.input, { height: 80, textAlignVertical: 'top', paddingTop: 12 }]}
                    multiline
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={
                      sw
                        ? 'Eleza kwa ufupi unachohitaji (mf. AC 2 za ukutani, au idadi ya wageni)...'
                        : 'Share key details (e.g. 2 split AC units, number of guests, style)...'
                    }
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                <TouchableOpacity
                  style={[styles.primaryBtn, submitting && { opacity: 0.65 }]}
                  onPress={handleSubmitBooking}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {sw ? 'Tuma Ombi la Miadi' : 'Request Appointment'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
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
    height: 56,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 20,
    paddingBottom: 48,
    gap: 18,
  },
  serviceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  providerName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  serviceTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  providerLoc: {
    fontSize: 12.5,
    color: '#64748B',
  },
  rateTag: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'flex-end',
  },
  rateTagCaption: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  rateTagVal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  fieldGroup: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  rowGap: {
    gap: 8,
  },
  dateCard: {
    minWidth: 78,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 2,
  },
  dateCardActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  dateDayText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  dateNumText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  dateTextActive: {
    color: '#FFFFFF',
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  slotPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  slotText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  slotTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  locModesCol: {
    gap: 8,
  },
  locModeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  locModeCardActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  locModeText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
  },
  locModeTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  regionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  regionChipActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  regionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  regionChipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    height: 48,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: '#0F172A',
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    lineHeight: 18,
  },
  primaryBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    height: 48,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  confirmCard: {
    paddingVertical: 12,
    gap: 16,
  },
  successIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  confirmTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  confirmSub: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
  },
  summaryLedger: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 10,
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  ledgerKey: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '500',
  },
  ledgerVal: {
    fontSize: 13.5,
    color: '#0F172A',
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  payBox: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
  },
  payMethodsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  payPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  payPillActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  payPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  payPillTextActive: {
    color: '#FFFFFF',
  },
});
