import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import type {
  CustomerProfile,
  LanguageCode,
  ProductListing,
  ProviderReview,
  SellerProfile,
  ServiceMainCategory,
  ServiceProfession,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { formatTzs } from '../utils/format';

interface ServiceProviderProfileModalProps {
  visible: boolean;
  sellerId: string | null;
  customer?: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onBookService: (offer: ListingWithSeller) => void;
}

export function ServiceProviderProfileModal({
  visible,
  sellerId,
  customer,
  lang,
  onClose,
  onBookService,
}: ServiceProviderProfileModalProps) {
  const sw = lang === 'sw';
  const [loading, setLoading] = useState(false);
  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [mainCategories, setMainCategories] = useState<ServiceMainCategory[]>([]);
  const [professions, setProfessions] = useState<ServiceProfession[]>([]);
  const [listings, setListings] = useState<ProductListing[]>([]);
  const [reviews, setReviews] = useState<ProviderReview[]>([]);
  const [requiresHealthcareVerification, setRequiresHealthcareVerification] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewName, setReviewName] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!sellerId) return;
    setLoading(true);
    try {
      const data = await itafuteApi.getProviderProfile(sellerId);
      setSeller(data.seller);
      setMainCategories(data.mainCategories);
      setProfessions(data.professions);
      setListings(data.listings);
      setReviews(data.reviews);
      setRequiresHealthcareVerification(data.requiresHealthcareVerification);
    } catch {
      setSeller(null);
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useEffect(() => {
    if (visible && sellerId) {
      setReviewOpen(false);
      setReportOpen(false);
      setReviewName(customer?.fullName ?? '');
      void loadProfile();
    }
  }, [visible, sellerId, customer?.fullName, loadProfile]);

  function handleBook(listing?: ProductListing) {
    if (!seller) return;
    const targetListing: ProductListing = listing ?? listings[0] ?? {
      id: `lst-prof-${seller.id}`,
      sellerId: seller.id,
      categoryId: mainCategories[0]?.id ?? 'cat-other',
      vertical: 'service',
      title: `${seller.shopName} — ${professions.map((p) => (sw ? p.nameSw : p.nameEn)).join(' · ') || (sw ? 'Huduma' : 'Service')}`,
      description: seller.bio ?? '',
      basePriceTzs: seller.startingPriceTzs ?? 0,
      pricingModel: 'starting_from',
      serviceLocationMode: seller.workLocationType === 'fixed_location' ? 'in_studio' : 'mobile_home',
      status: 'active',
      source: 'manual',
      colors: [],
      sizes: [],
      stockQty: 1,
      imageUrls: seller.portfolioImageUrls?.length ? seller.portfolioImageUrls : seller.avatarUrl ? [seller.avatarUrl] : [],
      deliveryFeeTzs: 0,
    };
    onClose();
    onBookService({ listing: targetListing, seller });
  }

  async function handleSubmitReview() {
    if (!seller || !reviewComment.trim()) return;
    setReviewSubmitting(true);
    try {
      const res = await itafuteApi.submitProviderReview(seller.id, {
        customerName: reviewName.trim() || customer?.fullName || 'ITAFUTE Customer',
        customerPhone: customer?.phone,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [res.review, ...prev]);
      setSeller((prev) =>
        prev ? { ...prev, ratingAvg: res.ratingAvg, reviewsCount: res.reviewsCount } : prev,
      );
      setReviewComment('');
      setReviewOpen(false);
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function handleSubmitReport() {
    if (!seller || !reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      await itafuteApi.reportProvider(seller.id, {
        reporterPhone: customer?.phone,
        reason: reportReason.trim(),
      });
      setReportReason('');
      setReportOpen(false);
      Alert.alert(
        sw ? 'Taarifa Imepokelewa' : 'Report Submitted',
        sw
          ? 'Timu ya ITAFUTE itakagua akaunti hii hivi karibuni.'
          : 'The ITAFUTE team will review this listing shortly.',
      );
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportSubmitting(false);
    }
  }

  const workModeLabel =
    seller?.workLocationType === 'fixed_location'
      ? sw ? 'Hufanya kazi ofisini / studio' : 'Works from fixed location'
      : seller?.workLocationType === 'travels_to_customer'
        ? sw ? 'Humfuata mteja alipo' : 'Travels to customer'
        : sw ? 'Ofisini & humfuata mteja' : 'Fixed location & travels to customer';

  const initials = (seller?.shopName ?? 'P').slice(0, 2).toUpperCase();
  const locationText = [seller?.ward, seller?.districtName, seller?.region || seller?.district]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(', ');

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        {/* Minimalist Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconCircle} activeOpacity={0.75}>
            <Ionicons name="close" size={20} color="#111827" />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {sw ? 'Wasifu wa Mtaalamu' : 'Provider Profile'}
          </Text>
          <TouchableOpacity
            onPress={() => setReportOpen((v) => !v)}
            style={styles.iconCircle}
            activeOpacity={0.75}
          >
            <Ionicons name="flag-outline" size={18} color="#6B7280" />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="small" color="#111827" />
          </View>
        ) : !seller ? (
          <View style={styles.centered}>
            <Text style={styles.mutedText}>
              {sw ? 'Taarifa hazikupatikana.' : 'Provider profile not found.'}
            </Text>
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {/* Identity Hero */}
              <View style={styles.heroRow}>
                {seller.avatarUrl ? (
                  <Image source={{ uri: seller.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>{initials}</Text>
                  </View>
                )}
                <View style={styles.heroInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.providerName}>{seller.shopName}</Text>
                    {seller.verificationStatus === 'verified' ? (
                      <Ionicons name="checkmark-circle" size={18} color="#111827" />
                    ) : null}
                  </View>
                  <Text style={styles.categoryLine} numberOfLines={2}>
                    {mainCategories.map((c) => (sw ? c.nameSw : c.nameEn)).join(' · ') ||
                      (sw ? 'Mtoa Huduma' : 'Service Provider')}
                  </Text>
                  <View style={styles.metaLine}>
                    <Ionicons name="star" size={13} color="#111827" />
                    <Text style={styles.metaStrong}>
                      {seller.ratingAvg > 0 ? seller.ratingAvg.toFixed(1) : sw ? 'Mpya' : 'New'}
                    </Text>
                    <Text style={styles.metaMuted}>
                      ({reviews.length} {reviews.length === 1 ? (sw ? 'maoni' : 'review') : sw ? 'maoni' : 'reviews'})
                    </Text>
                    <Text style={styles.metaMuted}>·</Text>
                    <View
                      style={[
                        styles.availDot,
                        { backgroundColor: seller.availabilityStatus === 'busy' ? '#D97706' : '#059669' },
                      ]}
                    />
                    <Text style={styles.metaMuted}>
                      {seller.availabilityStatus === 'busy'
                        ? sw ? 'Yuko bize' : 'Busy'
                        : sw ? 'Anapatikana' : 'Available'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Regulated Healthcare Credential Notice */}
              {requiresHealthcareVerification ? (
                <View
                  style={[
                    styles.credentialBox,
                    seller.credentialVerified ? styles.credentialVerified : styles.credentialPending,
                  ]}
                >
                  <Ionicons
                    name={seller.credentialVerified ? 'shield-checkmark-outline' : 'alert-circle-outline'}
                    size={17}
                    color={seller.credentialVerified ? '#065F46' : '#92400E'}
                  />
                  <Text
                    style={[
                      styles.credentialText,
                      { color: seller.credentialVerified ? '#065F46' : '#92400E' },
                    ]}
                  >
                    {seller.credentialVerified
                      ? sw
                        ? `Leseni ya afya imethibitishwa${seller.credentialLicenseNumber ? ` (${seller.credentialLicenseNumber})` : ''}.`
                        : `Healthcare credential verified${seller.credentialLicenseNumber ? ` (${seller.credentialLicenseNumber})` : ''}.`
                      : sw
                        ? 'Huduma ya afya — uthibitisho wa leseni unasubiriwa na Admin.'
                        : 'Regulated healthcare service — credential verification pending review.'}
                  </Text>
                </View>
              ) : null}

              {/* Report Listing Drawer */}
              {reportOpen ? (
                <View style={styles.inlineCard}>
                  <Text style={styles.inlineCardTitle}>
                    {sw ? 'Ripoti akaunti hii' : 'Report this listing'}
                  </Text>
                  <TextInput
                    style={styles.textArea}
                    multiline
                    value={reportReason}
                    onChangeText={setReportReason}
                    placeholder={sw ? 'Eleza tatizo...' : 'Describe the issue...'}
                    placeholderTextColor="#9CA3AF"
                  />
                  <View style={styles.inlineActions}>
                    <TouchableOpacity onPress={() => setReportOpen(false)} style={styles.ghostBtn}>
                      <Text style={styles.ghostBtnText}>{sw ? 'Ghairi' : 'Cancel'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleSubmitReport}
                      disabled={reportSubmitting || !reportReason.trim()}
                      style={[styles.darkSmallBtn, !reportReason.trim() && { opacity: 0.4 }]}
                    >
                      <Text style={styles.darkSmallBtnText}>
                        {reportSubmitting ? '...' : sw ? 'Tuma' : 'Submit'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* Key Facts */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{sw ? 'Maelezo' : 'About'}</Text>
                <Text style={styles.bodyText}>
                  {seller.bio?.trim() ||
                    (sw
                      ? 'Mtoa huduma aliyesajiliwa ITAFUTE. Wasiliana moja kwa moja kwa bei au miadi.'
                      : 'Registered service provider on ITAFUTE. Contact directly for a quote or appointment.')}
                </Text>

                <View style={styles.factList}>
                  <View style={styles.factRow}>
                    <Ionicons name="location-outline" size={17} color="#111827" />
                    <Text style={styles.factText}>{locationText || 'Tanzania'}</Text>
                  </View>
                  <View style={styles.factRow}>
                    <Ionicons name="navigate-outline" size={17} color="#111827" />
                    <Text style={styles.factText}>{workModeLabel}</Text>
                  </View>
                  {seller.availabilityHours ? (
                    <View style={styles.factRow}>
                      <Ionicons name="time-outline" size={17} color="#111827" />
                      <Text style={styles.factText}>{seller.availabilityHours}</Text>
                    </View>
                  ) : null}
                  {seller.startingPriceTzs && seller.startingPriceTzs > 0 ? (
                    <View style={styles.factRow}>
                      <Ionicons name="pricetag-outline" size={17} color="#111827" />
                      <Text style={styles.factText}>
                        {sw ? 'Kuanzia' : 'Starting from'} {formatTzs(seller.startingPriceTzs)}
                      </Text>
                    </View>
                  ) : null}
                  {(seller.phone || seller.whatsappNumber) ? (
                    <View style={styles.factRow}>
                      <Ionicons name="call-outline" size={17} color="#111827" />
                      <Text style={styles.factText}>
                        WhatsApp / Phone: {seller.whatsappNumber || seller.phone}
                      </Text>
                    </View>
                  ) : null}
                  {seller.instagramHandle ? (
                    <View style={styles.factRow}>
                      <Ionicons name="logo-instagram" size={17} color="#111827" />
                      <Text style={styles.factText}>
                        Instagram: {seller.instagramHandle}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Professions & Additional Services */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {sw ? 'Huduma Anazotoa' : 'Services Offered'}
                </Text>
                <View style={styles.chipWrap}>
                  {professions.map((p) => (
                    <View key={p.id} style={styles.chip}>
                      <Text style={styles.chipText}>{sw ? p.nameSw : p.nameEn}</Text>
                    </View>
                  ))}
                  {(seller.additionalServices ?? []).map((svc, idx) => (
                    <View key={`${svc}-${idx}`} style={[styles.chip, styles.chipSubtle]}>
                      <Text style={styles.chipText}>{svc}</Text>
                    </View>
                  ))}
                </View>

                {seller.areasCovered?.length ? (
                  <View style={{ marginTop: 12, gap: 6 }}>
                    <Text style={styles.subLabel}>
                      {sw ? 'Maeneo Anayohudumia' : 'Areas Covered'}
                    </Text>
                    <Text style={styles.mutedText}>{seller.areasCovered.join(' · ')}</Text>
                  </View>
                ) : null}
              </View>

              {/* Portfolio Photos */}
              {seller.portfolioImageUrls?.length ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>{sw ? 'Kazi zilizopita' : 'Portfolio'}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                      {seller.portfolioImageUrls.map((uri, i) => (
                        <Image key={`${uri}-${i}`} source={{ uri }} style={styles.portfolioImg} />
                      ))}
                    </ScrollView>
                  </View>
                </>
              ) : null}

              {/* Bookable Services List */}
              {listings.length > 0 ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>{sw ? 'Huduma & Bei' : 'Packages & Rates'}</Text>
                    {listings.map((lst) => (
                      <TouchableOpacity
                        key={lst.id}
                        style={styles.listingRow}
                        onPress={() => handleBook(lst)}
                        activeOpacity={0.75}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={styles.listingTitle} numberOfLines={2}>
                            {lst.title}
                          </Text>
                          {lst.description ? (
                            <Text style={styles.mutedText} numberOfLines={2}>
                              {lst.description}
                            </Text>
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text style={styles.listingPrice}>
                            {lst.basePriceTzs > 0 ? formatTzs(lst.basePriceTzs) : sw ? 'Makadirio' : 'Quote'}
                          </Text>
                          <Text style={styles.bookLink}>{sw ? 'Weka Miadi' : 'Book'}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              {/* Reviews */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    {sw ? `Maoni (${reviews.length})` : `Reviews (${reviews.length})`}
                  </Text>
                  <TouchableOpacity onPress={() => setReviewOpen((v) => !v)} activeOpacity={0.7}>
                    <Text style={styles.actionTextLink}>
                      {reviewOpen ? (sw ? 'Funga' : 'Close') : sw ? '+ Andika Maoni' : '+ Write a review'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {reviewOpen ? (
                  <View style={styles.inlineCard}>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <TouchableOpacity key={star} onPress={() => setReviewRating(star)}>
                          <Ionicons
                            name={star <= reviewRating ? 'star' : 'star-outline'}
                            size={24}
                            color="#111827"
                          />
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      style={styles.input}
                      value={reviewName}
                      onChangeText={setReviewName}
                      placeholder={sw ? 'Jina lako' : 'Your name'}
                      placeholderTextColor="#9CA3AF"
                    />
                    <TextInput
                      style={styles.textArea}
                      multiline
                      value={reviewComment}
                      onChangeText={setReviewComment}
                      placeholder={sw ? 'Huduma ilikuwaje?' : 'Share your experience...'}
                      placeholderTextColor="#9CA3AF"
                    />
                    <TouchableOpacity
                      style={[styles.darkSmallBtn, { alignSelf: 'flex-end' }, !reviewComment.trim() && { opacity: 0.4 }]}
                      onPress={handleSubmitReview}
                      disabled={reviewSubmitting || !reviewComment.trim()}
                    >
                      <Text style={styles.darkSmallBtnText}>
                        {reviewSubmitting ? '...' : sw ? 'Tuma Maoni' : 'Post Review'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {reviews.length === 0 ? (
                  <Text style={styles.mutedText}>
                    {sw ? 'Hakuna maoni bado. Kuwa wa kwanza kutoa maoni.' : 'No reviews yet. Be the first to review.'}
                  </Text>
                ) : (
                  reviews.map((rev) => (
                    <View key={rev.id} style={styles.reviewItem}>
                      <View style={styles.reviewTop}>
                        <Text style={styles.reviewAuthor}>{rev.customerName}</Text>
                        <Text style={styles.reviewMeta}>
                          {'★'.repeat(rev.rating)} · {rev.createdAt.slice(0, 10)}
                        </Text>
                      </View>
                      <Text style={styles.bodyText}>{rev.comment}</Text>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>

            {/* Fixed Bottom Action Bar — In-App Direct Booking */}
            <View style={styles.bottomBar}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#111827' }}>
                  {seller.startingPriceTzs && seller.startingPriceTzs > 0
                    ? formatTzs(seller.startingPriceTzs)
                    : sw ? 'Makadirio' : 'Custom Quote'}
                </Text>
                <Text style={{ fontSize: 11.5, color: '#6B7280' }}>
                  {sw ? 'Weka miadi ndani ya ITAFUTE' : 'Book directly on ITAFUTE'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.bookCtaBtn, { flex: 1.2 }]}
                onPress={() => handleBook()}
                activeOpacity={0.85}
              >
                <Text style={styles.bookCtaText}>
                  {seller.startingPriceTzs && seller.startingPriceTzs > 0
                    ? sw ? 'Weka Miadi' : 'Book Service'
                    : sw ? 'Omba Makadirio / Miadi' : 'Request Quote'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    height: 54,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F7F7F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 20, paddingBottom: 32 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#F7F7F7' },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 22, fontWeight: '700', color: '#FFFFFF' },
  heroInfo: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  providerName: { fontSize: 20, fontWeight: '700', color: '#111827', letterSpacing: -0.3 },
  categoryLine: { fontSize: 13.5, color: '#6B7280' },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  metaStrong: { fontSize: 13, fontWeight: '600', color: '#111827' },
  metaMuted: { fontSize: 13, color: '#6B7280' },
  availDot: { width: 7, height: 7, borderRadius: 3.5 },
  credentialBox: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  credentialVerified: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  credentialPending: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  credentialText: { flex: 1, fontSize: 12.5, fontWeight: '500', lineHeight: 17 },
  divider: { height: 1, backgroundColor: '#EBEBEB', marginVertical: 18 },
  section: { gap: 10 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#111827' },
  subLabel: { fontSize: 13, fontWeight: '600', color: '#111827' },
  bodyText: { fontSize: 14, color: '#374151', lineHeight: 20 },
  mutedText: { fontSize: 13.5, color: '#6B7280', lineHeight: 19 },
  factList: { gap: 9, marginTop: 4 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  factText: { flex: 1, fontSize: 13.5, color: '#111827' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  chipSubtle: { backgroundColor: '#F7F7F7' },
  chipText: { fontSize: 12.5, fontWeight: '500', color: '#111827' },
  portfolioImg: { width: 150, height: 112, borderRadius: 12, backgroundColor: '#F7F7F7' },
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  listingTitle: { fontSize: 14.5, fontWeight: '600', color: '#111827' },
  listingPrice: { fontSize: 14, fontWeight: '700', color: '#111827' },
  bookLink: { fontSize: 12.5, fontWeight: '600', color: '#6B7280', textDecorationLine: 'underline' },
  actionTextLink: { fontSize: 13, fontWeight: '600', color: '#111827', textDecorationLine: 'underline' },
  inlineCard: {
    marginTop: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F7F7F7',
    gap: 10,
  },
  inlineCardTitle: { fontSize: 14, fontWeight: '600', color: '#111827' },
  starsRow: { flexDirection: 'row', gap: 8 },
  input: {
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#111827',
  },
  textArea: {
    minHeight: 72,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    paddingHorizontal: 12,
    paddingTop: 10,
    fontSize: 14,
    color: '#111827',
    textAlignVertical: 'top',
  },
  inlineActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  ghostBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  ghostBtnText: { fontSize: 13, fontWeight: '600', color: '#6B7280' },
  darkSmallBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#111827',
  },
  darkSmallBtnText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  reviewItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 4,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: 13.5, fontWeight: '600', color: '#111827' },
  reviewMeta: { fontSize: 12, color: '#6B7280' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  iconActionBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  bookCtaBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookCtaText: { fontSize: 14.5, fontWeight: '600', color: '#FFFFFF' },
});
