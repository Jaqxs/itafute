import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  DAR_ES_SALAAM_DISTRICTS,
  I18N_STRINGS,
  type CustomerProfile,
  type LanguageCode,
  type ProductRequest,
  type SellerOffer,
} from '@itafute/shared';
import { getApiBaseUrl, itafuteApi, type ListingWithSeller } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatAmountInput, formatTzs, getTotalPriceTzs, parseAmountInput } from '../utils/format';

export interface RequestPrefill {
  descriptionText?: string;
  budgetMaxTzs?: number;
  district?: string;
}

interface RequestsScreenProps {
  lang: LanguageCode;
  customer?: CustomerProfile | null;
  prefill?: RequestPrefill | null;
  onConsumePrefill: () => void;
  onSelectListing?: (item: ListingWithSeller) => void;
}

type PublicRequest = Omit<ProductRequest, 'customerId'>;
type RequestSegment = 'active' | 'new';

export function RequestsScreen({ lang, customer, prefill, onConsumePrefill, onSelectListing }: RequestsScreenProps) {
  const t = I18N_STRINGS[lang];
  const [segment, setSegment] = useState<RequestSegment>('active');
  const [descriptionText, setDescriptionText] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [district, setDistrict] = useState<string>('Kinondoni');
  const [deliveryRequired, setDeliveryRequired] = useState(true);
  const [referenceImageUrl, setReferenceImageUrl] = useState<string | undefined>(undefined);

  const [requests, setRequests] = useState<PublicRequest[]>([]);
  const [offersByReq, setOffersByReq] = useState<Record<string, SellerOffer[]>>({});
  const [matchesByReq, setMatchesByReq] = useState<Record<string, ListingWithSeller[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!prefill) return;
    if (prefill.descriptionText) setDescriptionText(prefill.descriptionText);
    if (prefill.budgetMaxTzs) setBudgetText(String(prefill.budgetMaxTzs));
    if (prefill.district && (DAR_ES_SALAAM_DISTRICTS as readonly string[]).includes(prefill.district)) {
      setDistrict(prefill.district);
    }
    setSegment('new');
    onConsumePrefill();
  }, [prefill, onConsumePrefill]);

  const loadRequests = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');

    try {
      const { requests: list } = await itafuteApi.listRequests();
      setRequests(list);

      const entries = await Promise.all(
        list.map(async (req) => {
          const [offersRes, searchRes] = await Promise.all([
            itafuteApi.listRequestOffers(req.id).catch(() => ({ offers: [] as SellerOffer[] })),
            itafuteApi
              .searchListings({
                q: req.descriptionText,
                maxPrice: req.budgetMaxTzs,
              })
              .catch(() => ({ results: [] as ListingWithSeller[] })),
          ]);
          return {
            id: req.id,
            offers: offersRes.offers,
            matches: searchRes.results.slice(0, 6),
          };
        }),
      );
      setOffersByReq(Object.fromEntries(entries.map((e) => [e.id, e.offers])));
      setMatchesByReq(Object.fromEntries(entries.map((e) => [e.id, e.matches])));
    } catch {
      setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.offlineBanner]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function pickRefPhoto() {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
      if (!res.canceled && res.assets[0]?.uri) {
        setReferenceImageUrl(res.assets[0].uri);
      }
    } catch {
      Alert.alert('ITAFUTE', 'Could not attach reference photo.');
    }
  }

  async function handleSubmit() {
    if (!descriptionText.trim()) return;
    setSubmitting(true);
    setStatusBanner('');
    setErrorMsg('');
    try {
      const budget = parseAmountInput(budgetText) || undefined;
      await itafuteApi.createRequest({
        customerId: customer?.id,
        customerPhone: customer?.phone,
        descriptionText: descriptionText.trim(),
        budgetMaxTzs: budget,
        district,
        deliveryRequired,
        referenceImageUrl,
      });
      setDescriptionText('');
      setBudgetText('');
      setReferenceImageUrl(undefined);
      setStatusBanner(t.requestPosted);
      setSegment('active');
      await loadRequests();
    } catch {
      setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcceptOffer(requestId: string, offerId: string) {
    try {
      await itafuteApi.acceptRequestOffer(requestId, offerId);
      await loadRequests();
    } catch {
      Alert.alert('ITAFUTE', 'Unable to accept quote right now.');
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
          onRefresh={() => loadRequests(true)}
          tintColor={TOKENS.color.accent}
        />
      }
    >
      {/* Page Title */}
      <View style={styles.titleBlock}>
        <Text style={styles.pageTitle}>{t.requestsTitle}</Text>
        <Text style={styles.pageSub}>{t.requestsSubtitle}</Text>
      </View>

      {/* Segmented Control (nested radius: outer 8, pad 2 -> inner 6) */}
      <View style={styles.segmentTrack}>
        <TouchableOpacity
          style={[styles.segmentCell, segment === 'active' && styles.segmentCellActive]}
          onPress={() => setSegment('active')}
          activeOpacity={0.75}
        >
          <Text style={[styles.segmentText, segment === 'active' && styles.segmentTextActive]}>
            {t.activeRequests} ({requests.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentCell, segment === 'new' && styles.segmentCellActive]}
          onPress={() => setSegment('new')}
          activeOpacity={0.75}
        >
          <Text style={[styles.segmentText, segment === 'new' && styles.segmentTextActive]}>
            {t.newRequestTitle}
          </Text>
        </TouchableOpacity>
      </View>

      {statusBanner ? (
        <View style={styles.noticeRow}>
          <View style={[styles.statusDot, { backgroundColor: TOKENS.color.positive }]} />
          <Text style={styles.noticeText}>{statusBanner}</Text>
        </View>
      ) : null}

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {segment === 'new' ? (
        <View style={styles.formCard}>
          <TextInput
            style={styles.textArea}
            value={descriptionText}
            onChangeText={setDescriptionText}
            placeholder={t.requestDescPlaceholder}
            placeholderTextColor={TOKENS.color.textMuted}
            multiline
          />

          <TextInput
            style={styles.input}
            value={budgetText}
            onChangeText={(v) => setBudgetText(formatAmountInput(v))}
            placeholder={t.budgetPlaceholder}
            placeholderTextColor={TOKENS.color.textMuted}
            keyboardType="numeric"
          />

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t.districtLabel}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {DAR_ES_SALAAM_DISTRICTS.map((d) => {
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

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t.deliveryNeeded}</Text>
            <Switch
              value={deliveryRequired}
              onValueChange={setDeliveryRequired}
              trackColor={{ false: TOKENS.color.raised, true: TOKENS.color.accent }}
              thumbColor={TOKENS.color.white}
            />
          </View>

          <View style={styles.formActions}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={pickRefPhoto} activeOpacity={0.8}>
              <Ionicons name="image-outline" size={16} color={TOKENS.color.textPrimary} />
              <Text style={styles.secondaryBtnText}>
                {referenceImageUrl ? 'Photo added' : t.attachRefPhoto}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryBtn, (!descriptionText.trim() || submitting) && styles.btnDisabled]}
              onPress={handleSubmit}
              disabled={!descriptionText.trim() || submitting}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryBtnText}>{submitting ? t.submitting : t.submitRequest}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : loading ? (
        <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[8] }} />
      ) : (
        <View style={styles.list}>
          {requests.map((req) => {
            const offers = offersByReq[req.id] ?? [];
            const isAccepted = req.status === 'accepted';
            const statusLabel = req.status.charAt(0).toUpperCase() + req.status.slice(1);

            return (
              <View key={req.id} style={styles.requestCard}>
                <View style={styles.reqHeader}>
                  <Text style={styles.reqId}>{req.id}</Text>
                  <View style={styles.statusGroup}>
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: isAccepted ? TOKENS.color.positive : TOKENS.color.accent },
                      ]}
                    />
                    <Text style={styles.statusText}>{statusLabel}</Text>
                  </View>
                </View>

                <Text style={styles.reqDesc}>{req.descriptionText}</Text>

                <Text style={styles.reqMeta}>
                  {req.district}
                  {req.budgetMaxTzs ? ` · Max ${formatTzs(req.budgetMaxTzs)}` : ''}
                  {req.deliveryRequired ? ` · ${t.deliveryLabel}` : ''}
                </Text>

                {/* Live Matching Search Results for this Request */}
                {(() => {
                  const matches = matchesByReq[req.id] ?? [];
                  return (
                    <View style={styles.matchesSection}>
                      <View style={styles.offersHeader}>
                        <Text style={styles.offersTitle}>
                          {lang === 'sw' ? 'Matokeo ya Utafutaji' : 'Matching Search Results'}
                        </Text>
                        <Text style={styles.offersCount}>{matches.length}</Text>
                      </View>
                      {matches.length === 0 ? (
                        <Text style={styles.noOffers}>
                          {lang === 'sw'
                            ? 'Hakuna bidhaa za moja kwa moja bado — maduka yatakutumia ofa hapa.'
                            : 'No direct listings matched yet — shops will send quotes below.'}
                        </Text>
                      ) : (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.matchScroll}
                        >
                          {matches.map((item) => (
                            <TouchableOpacity
                              key={item.listing.id}
                              style={styles.matchCard}
                              onPress={() => onSelectListing?.(item)}
                              activeOpacity={0.82}
                            >
                              {item.listing.imageUrls[0] ? (
                                <Image
                                  source={{ uri: item.listing.imageUrls[0] }}
                                  style={styles.matchImg}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={styles.matchImgFallback}>
                                  <Ionicons name="bag-outline" size={18} color={TOKENS.color.textMuted} />
                                </View>
                              )}
                              <View style={styles.matchBody}>
                                <Text style={styles.matchTitle} numberOfLines={2}>
                                  {item.listing.title}
                                </Text>
                                <Text style={styles.matchShop} numberOfLines={1}>
                                  {item.seller.shopName} · {item.seller.district}
                                </Text>
                                <Text style={styles.matchPrice}>
                                  {item.listing.basePriceTzs > 0
                                    ? formatTzs(item.listing.basePriceTzs)
                                    : 'TZS —'}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      )}
                    </View>
                  );
                })()}

                {/* Shop Quotes Ledger */}
                <View style={styles.offersSection}>
                  <View style={styles.offersHeader}>
                    <Text style={styles.offersTitle}>{t.sellerOffers}</Text>
                    <Text style={styles.offersCount}>{offers.length}</Text>
                  </View>

                  {offers.length === 0 ? (
                    <Text style={styles.noOffers}>{t.noOffersYet}</Text>
                  ) : (
                    offers.map((offer) => {
                      const total = getTotalPriceTzs(offer.offeredPriceTzs, offer.deliveryFeeTzs);
                      return (
                        <View key={offer.id} style={styles.offerRow}>
                          <View style={styles.offerCopy}>
                            <Text style={styles.offerSeller}>{offer.sellerName}</Text>
                            <Text style={styles.offerTotal}>{formatTzs(total)}</Text>
                            <Text style={styles.offerMeta}>
                              {formatTzs(offer.offeredPriceTzs)} + {formatTzs(offer.deliveryFeeTzs)} ·{' '}
                              {offer.etaMinutes} {t.mins}
                            </Text>
                          </View>

                          {offer.status === 'accepted' ? (
                            <View style={styles.statusGroup}>
                              <View style={[styles.statusDot, { backgroundColor: TOKENS.color.positive }]} />
                              <Text style={styles.acceptedText}>{t.offerAccepted}</Text>
                            </View>
                          ) : offer.status === 'pending' ? (
                            <TouchableOpacity
                              style={styles.acceptBtn}
                              onPress={() => handleAcceptOffer(req.id, offer.id)}
                              activeOpacity={0.8}
                            >
                              <Text style={styles.acceptBtnText}>{t.acceptOffer}</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      );
                    })
                  )}
                </View>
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
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.raised,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: 2,
    gap: 2,
  },
  segmentCell: {
    flex: 1,
    height: 36,
    borderRadius: TOKENS.radius.tag,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentCellActive: {
    backgroundColor: TOKENS.color.surface,
    ...TOKENS.shadow.subtle,
  },
  segmentText: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: TOKENS.color.textMuted,
  },
  segmentTextActive: {
    color: TOKENS.color.textPrimary,
    fontWeight: '500',
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.control,
    padding: TOKENS.space[3],
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.negative,
  },
  formCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[4],
  },
  textArea: {
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.control,
    padding: TOKENS.space[3],
    minHeight: 84,
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
    textAlignVertical: 'top',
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
    fontVariant: TOKENS.type.tabular,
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 40,
  },
  switchLabel: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
  },
  formActions: {
    flexDirection: 'row',
    gap: TOKENS.space[2],
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: TOKENS.space[2],
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.control,
  },
  secondaryBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  primaryBtn: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.color.accent,
    borderRadius: TOKENS.radius.control,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  primaryBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  list: {
    gap: TOKENS.space[4],
  },
  requestCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[2],
  },
  reqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reqId: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    color: TOKENS.color.textMuted,
  },
  statusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  reqDesc: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  reqMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  offersSection: {
    marginTop: TOKENS.space[2],
    paddingTop: TOKENS.space[3],
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
    gap: TOKENS.space[3],
  },
  offersHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  offersTitle: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  offersCount: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  noOffers: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textMuted,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[3],
    backgroundColor: TOKENS.color.bg,
    padding: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
  },
  offerCopy: {
    flex: 1,
    gap: 2,
  },
  offerSeller: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  offerTotal: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.accent,
  },
  offerMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  acceptBtn: {
    height: 36,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: {
    color: TOKENS.color.white,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
  },
  acceptedText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.positive,
  },
  matchesSection: {
    marginTop: TOKENS.space[2],
    paddingTop: TOKENS.space[3],
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
    gap: TOKENS.space[2],
  },
  matchScroll: {
    gap: 10,
    paddingVertical: 2,
  },
  matchCard: {
    width: 156,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  matchImg: {
    width: '100%',
    height: 98,
    backgroundColor: TOKENS.color.raised,
  },
  matchImgFallback: {
    width: '100%',
    height: 98,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchBody: {
    padding: 8,
    gap: 3,
  },
  matchTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    lineHeight: 16,
  },
  matchShop: {
    fontSize: 11,
    color: TOKENS.color.textMuted,
  },
  matchPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: TOKENS.color.accent,
    marginTop: 2,
  },
});
