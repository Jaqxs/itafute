import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
  subEn: string;
  subSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'in_studio',
    labelEn: 'At Studio / Shop',
    labelSw: 'Studio / Ofisini',
    subEn: 'Visit provider',
    subSw: 'Ofisini kwa mtaalamu',
    icon: 'business-outline',
  },
  {
    id: 'mobile_home',
    labelEn: 'Home / On-Site',
    labelSw: 'Nyumbani / Eneo',
    subEn: 'Comes to you',
    subSw: 'Anakuja ulipo',
    icon: 'home-outline',
  },
  {
    id: 'by_appointment',
    labelEn: 'By Appointment',
    labelSw: 'Kwa Miadi',
    subEn: 'Reserved slot',
    subSw: 'Muda maalum',
    icon: 'calendar-outline',
  },
  {
    id: 'project_based',
    labelEn: 'Project / Site',
    labelSw: 'Kwa Mradi',
    subEn: 'Survey or contract',
    subSw: 'Ukaguzi / mkataba',
    icon: 'construct-outline',
  },
  {
    id: 'online',
    labelEn: 'Online / Remote',
    labelSw: 'Mtandaoni',
    subEn: 'Video or phone',
    subSw: 'Simu au video',
    icon: 'laptop-outline',
  },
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
  const pricingUnit =
    offer.listing.pricingModel === 'hourly'
      ? sw ? ' / saa' : ' / hr'
      : offer.listing.pricingModel === 'daily'
        ? sw ? ' / siku' : ' / day'
        : '';
  const rateCaption =
    baseRate > 0
      ? offer.listing.pricingModel === 'starting_from'
        ? sw ? 'Kuanzia' : 'Starting from'
        : offer.listing.pricingModel === 'hourly'
          ? sw ? 'Kwa saa' : 'Hourly rate'
          : offer.listing.pricingModel === 'daily'
            ? sw ? 'Kwa siku' : 'Daily rate'
            : sw ? 'Gharama' : 'Service rate'
      : sw ? 'Makadirio' : 'Quote';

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
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.root}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.75}>
              <Ionicons name="chevron-back" size={20} color="#0B1F45" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>
              {sw ? 'Weka Miadi ya Huduma' : 'Book Appointment'}
            </Text>
            <View style={{ width: 36 }} />
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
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
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={styles.providerName} numberOfLines={1}>{offer.seller.shopName}</Text>
                    <Text style={styles.serviceTitle} numberOfLines={2}>{offer.listing.title}</Text>
                    <Text style={styles.providerLoc} numberOfLines={1}>
                      {offer.seller.ward ? `${offer.seller.ward}, ` : ''}
                      {offer.seller.district}
                      {offer.listing.serviceDuration ? ` · ${offer.listing.serviceDuration}` : ''}
                    </Text>
                  </View>
                  <View style={styles.rateTag}>
                    <Text style={styles.rateTagCaption}>{rateCaption}</Text>
                    <Text style={styles.rateTagVal} numberOfLines={1}>
                      {baseRate > 0 ? `${formatTzs(baseRate)}${pricingUnit}` : sw ? 'Omba Bei' : 'Custom quote'}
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
                    {sw ? 'Chagua Muda *' : 'Select Time *'}
                  </Text>
                  <View style={styles.slotGrid}>
                    {TIME_SLOTS.map((slot) => {
                      const active = timeSlot === slot;
                      return (
                        <TouchableOpacity
                          key={slot}
                          style={[styles.slotCard, active && styles.slotCardActive]}
                          onPress={() => setTimeSlot(slot)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name="time-outline"
                            size={14}
                            color={active ? '#FFFFFF' : '#6B7280'}
                          />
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
                  <View style={styles.locModesGrid}>
                    {LOCATION_OPTIONS.map((opt) => {
                      const active = locationMode === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[styles.locModeCard, active && styles.locModeCardActive]}
                          onPress={() => setLocationMode(opt.id)}
                          activeOpacity={0.8}
                        >
                          <View style={[styles.locIconWrap, active && styles.locIconWrapActive]}>
                            <Ionicons
                              name={opt.icon}
                              size={15}
                              color={active ? '#FFFFFF' : '#D24400'}
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                            <Text style={[styles.locModeText, active && styles.locModeTextActive]} numberOfLines={1}>
                              {sw ? opt.labelSw : opt.labelEn}
                            </Text>
                            <Text style={styles.locModeSub} numberOfLines={1}>
                              {sw ? opt.subSw : opt.subEn}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {(locationMode === 'mobile_home' || locationMode === 'project_based') ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.sectionLabel}>
                      {locationMode === 'project_based'
                        ? sw ? 'Mkoa & Eneo la Mradi' : 'Region & Project Site Location'
                        : sw ? 'Mkoa & Anwani Yako *' : 'Region & Street Address *'}
                    </Text>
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
              </>
            )}
          </ScrollView>

          {!createdBooking ? (
            <View style={styles.stickyFooter}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.footerDateLine} numberOfLines={1}>
                  {days.find((d) => d.value === selectedDate)?.dayLabel ?? selectedDate} · {timeSlot}
                </Text>
                <Text style={styles.footerRateLine} numberOfLines={1}>
                  {baseRate > 0 ? `${formatTzs(baseRate)}${pricingUnit}` : sw ? 'Makadirio baada ya kuthibitisha' : 'Custom quote'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.footerSubmitBtn, submitting && { opacity: 0.65 }]}
                onPress={handleSubmitBooking}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {sw ? 'Tuma Miadi' : 'Confirm Booking'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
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
    height: 54,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0B1F45',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FAF0E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 20,
    paddingBottom: 36,
    gap: 20,
  },
  serviceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#0B1F45',
  },
  providerName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.75)',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  serviceTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  providerLoc: {
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.8)',
  },
  rateTag: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#D24400',
    alignItems: 'flex-end',
  },
  rateTagCaption: {
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  rateTagVal: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 1,
  },
  fieldGroup: {
    gap: 9,
  },
  sectionLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1F45',
  },
  rowGap: {
    gap: 8,
  },
  dateCard: {
    minWidth: 74,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    alignItems: 'center',
    gap: 2,
  },
  dateCardActive: {
    backgroundColor: '#D24400',
    borderColor: '#D24400',
  },
  dateDayText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
  },
  dateNumText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1F45',
  },
  dateTextActive: {
    color: '#FFFFFF',
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotCard: {
    width: '31.5%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  slotCardActive: {
    backgroundColor: '#D24400',
    borderColor: '#D24400',
  },
  slotText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
  },
  slotTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  locModesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  locModeCard: {
    width: '48.5%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  locModeCardActive: {
    backgroundColor: '#FFF4EE',
    borderColor: '#D24400',
    borderWidth: 1.5,
  },
  locIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FAF0E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locIconWrapActive: {
    backgroundColor: '#D24400',
  },
  locModeText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0B1F45',
  },
  locModeTextActive: {
    fontWeight: '700',
  },
  locModeSub: {
    fontSize: 10.5,
    color: '#6B7280',
  },
  regionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  regionChipActive: {
    backgroundColor: '#D24400',
    borderColor: '#D24400',
  },
  regionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  regionChipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    height: 46,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: '#111827',
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    lineHeight: 18,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#D24400',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stickyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  footerDateLine: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1F45',
  },
  footerRateLine: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  footerSubmitBtn: {
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#D24400',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    height: 48,
    borderRadius: 999,
    backgroundColor: '#0B1F45',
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
