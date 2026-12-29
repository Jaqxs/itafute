import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getCategoryLabel, I18N_STRINGS, type LanguageCode } from '@itafute/shared';
import { itafuteApi, type ListingWithSeller, type PaymentStatusResponse } from '../api/client';
import { TOKENS } from '../theme/tokens';
import {
  formatTzs,
  getCategoryAccent,
  getColorHex,
  getTotalPriceTzs,
} from '../utils/format';

interface ProductCompareModalProps {
  visible: boolean;
  item: ListingWithSeller | null;
  lang: LanguageCode;
  onClose: () => void;
  onCheckoutOffer: (offer: ListingWithSeller) => void;
  onAddToCart?: (offer: ListingWithSeller) => void;
  onBookService?: (offer: ListingWithSeller) => void;
  onOpenShop?: (sellerId: string) => void;
  onSelectProduct?: (nextItem: ListingWithSeller) => void;
}

export function ProductCompareModal({
  visible,
  item,
  lang,
  onClose,
  onCheckoutOffer,
  onAddToCart,
  onBookService,
  onOpenShop,
  onSelectProduct,
}: ProductCompareModalProps) {
  const t = I18N_STRINGS[lang];
  const [offers, setOffers] = useState<ListingWithSeller[]>([]);
  const [recommendedSameShop, setRecommendedSameShop] = useState<ListingWithSeller[]>([]);
  const [recommendedOtherShops, setRecommendedOtherShops] = useState<ListingWithSeller[]>([]);
  const [loading, setLoading] = useState(false);
  const [paymentInfo, setPaymentInfo] = useState<PaymentStatusResponse | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [addedListingId, setAddedListingId] = useState<string | null>(null);
  const [recLoading, setRecLoading] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    setImgFailed(false);
    setSelectedImgIdx(0);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [item?.listing.id]);

  useEffect(() => {
    if (!visible || !item) return;

    let cancelled = false;
    setLoading(true);

    const load = async () => {
      try {
        if (item.listing.canonicalGroupId) {
          const data = await itafuteApi.comparePrices(item.listing.canonicalGroupId);
          if (!cancelled) {
            setOffers(data.offers.length > 0 ? data.offers : [item]);
          }
        } else {
          setOffers([item]);
        }
      } catch {
        if (!cancelled) setOffers([item]);
      } finally {
        if (!cancelled) setLoading(false);
      }

      try {
        const pay = await itafuteApi.getPaymentStatus();
        if (!cancelled) setPaymentInfo(pay);
      } catch {
        // Ignore offline payment status
      }

      setRecLoading(true);
      try {
        const rec = await itafuteApi.getRecommendedProducts(item.listing.id, {
          title: item.listing.title,
          categoryId: item.listing.categoryId,
          sellerId: item.seller.id,
          brand: item.listing.brand,
          basePriceTzs: item.listing.basePriceTzs,
        });
        if (!cancelled && (rec.sameShop.length > 0 || rec.otherShops.length > 0)) {
          setRecommendedSameShop(rec.sameShop);
          setRecommendedOtherShops(rec.otherShops);
          setRecLoading(false);
          return;
        }
      } catch {
        // Fall through to client-side fallback using existing endpoints
      }

      try {
        const [shopListRes, catSearchRes] = await Promise.all([
          item.seller.id && !item.seller.id.startsWith('idx-')
            ? itafuteApi.listSellerListings(item.seller.id).catch(() => ({ listings: [] }))
            : Promise.resolve({ listings: [] }),
          itafuteApi
            .searchListings({
              category: item.listing.categoryId || undefined,
              q: item.listing.categoryId ? undefined : item.listing.title.split(' ').slice(0, 2).join(' '),
              registeredOnly: true,
            })
            .catch(() => ({ results: [] as ListingWithSeller[] })),
        ]);
        if (!cancelled) {
          const sameShopFallback: ListingWithSeller[] = shopListRes.listings
            .filter(
              (l) =>
                l.id !== item.listing.id &&
                l.status === 'active' &&
                l.stockQty > 0 &&
                (l.vertical ?? 'product') === (item.listing.vertical ?? 'product'),
            )
            .slice(0, 8)
            .map((l) => ({ listing: l, seller: item.seller }));

          const sameIds = new Set(sameShopFallback.map((x) => x.listing.id));
          const otherShopsFallback = catSearchRes.results
            .filter(
              (r) =>
                r.listing.id !== item.listing.id &&
                r.seller.id !== item.seller.id &&
                !sameIds.has(r.listing.id) &&
                r.listing.stockQty > 0,
            )
            .slice(0, 12);

          setRecommendedSameShop(sameShopFallback);
          setRecommendedOtherShops(otherShopsFallback);
        }
      } catch {
        if (!cancelled) {
          setRecommendedSameShop([]);
          setRecommendedOtherShops([]);
        }
      } finally {
        if (!cancelled) setRecLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [visible, item]);

  if (!item) return null;

  const isServiceItem = item.listing.vertical === 'service';
  const accent = getCategoryAccent(item.listing.categoryId);
  const allImages = item.listing.imageUrls.filter(Boolean);
  const heroImage = allImages[selectedImgIdx] ?? allImages[0];
  const lowestTotal = offers.reduce((min, o) => {
    const total = getTotalPriceTzs(o.listing.basePriceTzs, o.listing.deliveryFeeTzs);
    return total < min ? total : min;
  }, Number.POSITIVE_INFINITY);
  const primaryOffer = offers[0] ?? item;
  const primaryIsRegistered = !primaryOffer.seller.id.startsWith('idx-');

  function triggerAddToCart(offerToAdd: ListingWithSeller) {
    if (!onAddToCart) return;
    onAddToCart(offerToAdd);
    setAddedListingId(offerToAdd.listing.id);
    setTimeout(() => {
      setAddedListingId((curr) => (curr === offerToAdd.listing.id ? null : curr));
    }, 1500);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Quiet Full-Page Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.75}>
            <Ionicons name="chevron-back" size={22} color={TOKENS.color.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {isServiceItem
              ? lang === 'sw' ? 'Maelezo ya Huduma' : 'Service Provider Details'
              : t.productDetailTitle}
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Unobstructed Product Photo Gallery */}
          <View style={styles.mediaCard}>
            {heroImage && !imgFailed ? (
              <Image
                source={{ uri: heroImage }}
                style={styles.heroImage}
                resizeMode="cover"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <View style={styles.heroFallback}>
                <Ionicons
                  name={accent.icon as keyof typeof Ionicons.glyphMap}
                  size={28}
                  color={TOKENS.color.textMuted}
                />
              </View>
            )}
          </View>

          {allImages.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
            >
              {allImages.map((imgUri, idx) => (
                <TouchableOpacity
                  key={`${idx}-${imgUri.slice(0, 24)}`}
                  onPress={() => {
                    setImgFailed(false);
                    setSelectedImgIdx(idx);
                  }}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 10,
                    overflow: 'hidden',
                    borderWidth: 2,
                    borderColor: selectedImgIdx === idx ? TOKENS.color.accent : '#E2E8F0',
                  }}
                >
                  <Image source={{ uri: imgUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}

          {/* Product Details */}
          <View style={styles.summaryBlock}>
            {item.listing.brand ? <Text style={styles.brandLabel}>{item.listing.brand}</Text> : null}
            <Text style={styles.productTitle}>{item.listing.title}</Text>
            <Text style={styles.description}>{item.listing.description}</Text>

            <View style={styles.attributesRow}>
              {item.listing.colors.map((c) => (
                <View key={c} style={styles.attrTag}>
                  <View style={[styles.colorDot, { backgroundColor: getColorHex(c) }]} />
                  <Text style={styles.attrText}>{c}</Text>
                </View>
              ))}
              {item.listing.sizes.map((s) => (
                <View key={s} style={styles.attrTag}>
                  <Text style={styles.attrText}>{s}</Text>
                </View>
              ))}
              {(item.listing.specsSummary ?? []).map((spec) => (
                <View key={spec} style={styles.attrTag}>
                  <Text style={styles.attrText}>{spec}</Text>
                </View>
              ))}
            </View>

            {/* Authenticity & Trust Breakdown */}
            {item.listing.authenticityScore ? (
              <View style={styles.trustCard}>
                <View style={styles.trustTop}>
                  <Text style={styles.trustTitle}>
                    {lang === 'sw' ? 'Alama ya uhakika' : 'Authenticity & trust score'}
                  </Text>
                  <Text style={styles.trustFigure}>{item.listing.authenticityScore}/100</Text>
                </View>
                <View style={styles.trustTrack}>
                  <View
                    style={[
                      styles.trustFill,
                      {
                        width: `${item.listing.authenticityScore}%`,
                        backgroundColor:
                          item.listing.authenticityScore >= 75
                            ? TOKENS.color.positive
                            : item.listing.authenticityScore >= 60
                              ? TOKENS.color.accent
                              : TOKENS.color.negative,
                      },
                    ]}
                  />
                </View>
                {(item.listing.trustSignals ?? []).length > 0 ? (
                  <Text style={styles.trustSignalsText}>
                    {(item.listing.trustSignals ?? []).join(' · ')}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Shop & Pricing / Service Booking Section */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {isServiceItem
                ? lang === 'sw' ? 'Jinsi ya Kuwasiliana & Kuweka Miadi' : 'Provider Contact & Booking'
                : offers.length > 1
                  ? lang === 'sw' ? 'Chagua Duka & Bei' : 'Available Shops & Pricing'
                  : lang === 'sw' ? 'Duka & Bei' : 'Shop & Pricing'}
            </Text>
            {!isServiceItem ? (
              <Text style={styles.sectionCount}>
                {offers.length} {t.offersCount}
              </Text>
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[6] }} />
          ) : (
            <View style={styles.ledgerStack}>
              {offers.map((offer) => {
                const total = getTotalPriceTzs(offer.listing.basePriceTzs, offer.listing.deliveryFeeTzs);
                const isLowestTotal = total === lowestTotal && offers.length > 1;
                const isRegisteredSeller = !offer.seller.id.startsWith('idx-');

                if (isServiceItem) {
                  return (
                    <View key={offer.listing.id} style={styles.offerCard}>
                      <View style={styles.shopHeader}>
                        <View style={styles.shopNameRow}>
                          {offer.seller.verificationStatus === 'verified' ? (
                            <View style={[styles.verifiedDot, { backgroundColor: TOKENS.color.positive }]} />
                          ) : null}
                          <Text style={styles.shopName} numberOfLines={1}>
                            {offer.seller.shopName}
                          </Text>
                        </View>
                        <Text style={[styles.lowestLabel, { color: '#64748B' }]}>
                          {getCategoryLabel(offer.listing.categoryId, lang)}
                        </Text>
                      </View>

                      <Text style={styles.shopMeta}>
                        {offer.seller.ward ? `${offer.seller.ward}, ` : ''}
                        {offer.seller.district} · ★ {offer.seller.ratingAvg.toFixed(1)}
                        {offer.listing.serviceDuration ? ` · ${offer.listing.serviceDuration}` : ''}
                      </Text>

                      <View style={styles.priceGrid}>
                        <View style={styles.priceCol}>
                          <Text style={styles.colLabel}>{lang === 'sw' ? 'Gharama ya Huduma' : 'Service Rate'}</Text>
                          <Text style={styles.colTotal}>
                            {offer.listing.basePriceTzs > 0
                              ? formatTzs(offer.listing.basePriceTzs)
                              : lang === 'sw' ? 'Wasiliana kwa makadirio' : 'Request custom quote'}
                          </Text>
                        </View>
                        {offer.listing.availabilityNote ? (
                          <View style={[styles.priceCol, styles.priceColRight]}>
                            <Text style={styles.colLabel}>{lang === 'sw' ? 'Saa za Kazi' : 'Hours'}</Text>
                            <Text style={styles.colFigure}>{offer.listing.availabilityNote}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.actionsBlock}>
                        <TouchableOpacity
                          style={styles.buyBtn}
                          onPress={() => (onBookService ? onBookService(offer) : onCheckoutOffer(offer))}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.buyBtnText}>
                            {lang === 'sw' ? 'Weka Miadi ya Huduma' : 'Book Service Directly'}
                            {offer.listing.basePriceTzs > 0 ? ` · ${formatTzs(offer.listing.basePriceTzs)}` : ''}
                          </Text>
                        </TouchableOpacity>

                        {onOpenShop && isRegisteredSeller ? (
                          <TouchableOpacity
                            style={styles.secondaryBtn}
                            onPress={() => {
                              onClose();
                              onOpenShop(offer.seller.id);
                            }}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="storefront-outline" size={16} color={TOKENS.color.textPrimary} />
                            <Text style={styles.secondaryBtnText}>
                              {lang === 'sw' ? 'Fungua Duka / Wasifu' : 'Visit Shop & Services'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </View>
                  );
                }

                return (
                  <View
                    key={offer.listing.id}
                    style={[styles.offerCard, isLowestTotal && styles.offerCardWinning]}
                  >
                    {/* Shop Header + Direct Storefront Pill */}
                    <View style={styles.shopHeader}>
                      <TouchableOpacity
                        style={styles.shopNameRow}
                        disabled={!onOpenShop || !isRegisteredSeller}
                        onPress={() => {
                          onClose();
                          onOpenShop?.(offer.seller.id);
                        }}
                        activeOpacity={0.75}
                      >
                        {offer.seller.verificationStatus === 'verified' ? (
                          <Ionicons name="checkmark-circle" size={16} color="#1D4ED8" />
                        ) : null}
                        <Text style={styles.shopName} numberOfLines={1}>
                          {offer.seller.shopName}
                        </Text>
                        {isLowestTotal ? (
                          <View style={styles.bestPriceBadge}>
                            <Text style={styles.bestPriceText}>
                              {lang === 'sw' ? 'Bei Nafuu' : 'Best Price'}
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>

                      {onOpenShop && isRegisteredSeller ? (
                        <TouchableOpacity
                          style={styles.visitShopPill}
                          onPress={() => {
                            onClose();
                            onOpenShop(offer.seller.id);
                          }}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="storefront-outline" size={13} color="#111827" />
                          <Text style={styles.visitShopPillText}>
                            {lang === 'sw' ? 'Duka' : 'Visit Shop'}
                          </Text>
                          <Ionicons name="chevron-forward" size={12} color="#6B7280" />
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <Text style={styles.shopMeta}>
                      {offer.seller.ward ? `${offer.seller.ward}, ` : ''}
                      {offer.seller.district} · ★ {offer.seller.ratingAvg.toFixed(1)} · {offer.listing.stockQty}{' '}
                      {t.inStock}
                    </Text>

                    {/* 3-Column Tabular Price Breakdown */}
                    <View style={styles.priceGrid}>
                      <View style={styles.priceCol}>
                        <Text style={styles.colLabel}>Item</Text>
                        <Text style={styles.colFigure}>{formatTzs(offer.listing.basePriceTzs)}</Text>
                      </View>
                      <View style={styles.priceCol}>
                        <Text style={styles.colLabel}>{t.deliveryLabel}</Text>
                        <Text style={styles.colFigure}>{formatTzs(offer.listing.deliveryFeeTzs ?? 0)}</Text>
                      </View>
                      <View style={[styles.priceCol, styles.priceColRight]}>
                        <Text style={styles.colLabel}>{t.totalWithDelivery}</Text>
                        <Text style={[styles.colTotal, isLowestTotal && styles.colTotalAccent]}>
                          {formatTzs(total)}
                        </Text>
                      </View>
                    </View>

                    {offer.seller.returnPolicy ? (
                      <Text style={styles.policyText}>
                        {t.returnPolicy}: {offer.seller.returnPolicy}
                      </Text>
                    ) : null}

                    {/* Clean Split Action Row: Add to Bag + Buy Now */}
                    <View style={styles.splitActionRow}>
                      {onAddToCart && offer.listing.stockQty > 0 ? (
                        <TouchableOpacity
                          style={[
                            styles.bagBtn,
                            addedListingId === offer.listing.id && styles.bagBtnAdded,
                          ]}
                          onPress={() => triggerAddToCart(offer)}
                          activeOpacity={0.82}
                        >
                          <Ionicons
                            name={addedListingId === offer.listing.id ? 'checkmark-circle' : 'bag-add-outline'}
                            size={17}
                            color={addedListingId === offer.listing.id ? '#059669' : '#111827'}
                          />
                          <Text
                            style={[
                              styles.bagBtnText,
                              addedListingId === offer.listing.id && styles.bagBtnTextAdded,
                            ]}
                          >
                            {addedListingId === offer.listing.id
                              ? lang === 'sw'
                                ? 'Imeongezwa'
                                : 'Added ✓'
                              : lang === 'sw'
                                ? 'Kikapuni'
                                : 'Add to Bag'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        style={[
                          styles.buyNowBtn,
                          offer.listing.stockQty <= 0 && { opacity: 0.45 },
                        ]}
                        disabled={offer.listing.stockQty <= 0}
                        onPress={() => onCheckoutOffer(offer)}
                        activeOpacity={0.86}
                      >
                        <Text style={styles.buyNowBtnText}>
                          {offer.listing.stockQty <= 0
                            ? lang === 'sw'
                              ? 'Imeisha'
                              : 'Out of Stock'
                            : `${t.buyNow} · ${formatTzs(total)}`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Recommended Products: Priority 1 (Same Shop) -> Priority 2 (Other Shops Matching Criteria) */}
          {(recLoading || recommendedSameShop.length > 0 || recommendedOtherShops.length > 0) ? (
            <View style={styles.recSection}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  {lang === 'sw' ? 'Bidhaa Zinazopendekezwa' : 'Recommended Products'}
                </Text>
                {!recLoading ? (
                  <Text style={styles.sectionCount}>
                    {recommendedSameShop.length + recommendedOtherShops.length}
                  </Text>
                ) : null}
              </View>

              {recLoading ? (
                <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: 12 }} />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.recRow}
                >
                {[
                  ...recommendedSameShop.map((r) => ({ item: r, isSameShop: true })),
                  ...recommendedOtherShops.map((r) => ({ item: r, isSameShop: false })),
                ].map(({ item: rec, isSameShop }) => {
                  const thumb = rec.listing.imageUrls[0] || rec.listing.videoThumbnailUrl;
                  return (
                    <TouchableOpacity
                      key={`rec-${rec.listing.id}`}
                      style={styles.recCard}
                      onPress={() => {
                        if (onSelectProduct) {
                          onSelectProduct(rec);
                        } else {
                          onCheckoutOffer(rec);
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <View style={styles.recImgWrap}>
                        {thumb ? (
                          <Image source={{ uri: thumb }} style={styles.recImg} resizeMode="cover" />
                        ) : (
                          <View style={styles.recImgFallback}>
                            <Ionicons name="cube-outline" size={20} color="#9CA3AF" />
                          </View>
                        )}
                        <View
                          style={[
                            styles.recSourceBadge,
                            isSameShop ? styles.recSourceSame : styles.recSourceOther,
                          ]}
                        >
                          <Text
                            style={[
                              styles.recSourceText,
                              isSameShop && { color: '#FFFFFF' },
                            ]}
                            numberOfLines={1}
                          >
                            {isSameShop
                              ? lang === 'sw'
                                ? 'Duka Hili'
                                : 'Same Shop'
                              : rec.seller.shopName}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.recBody}>
                        <Text style={styles.recTitle} numberOfLines={2}>
                          {rec.listing.title}
                        </Text>
                        <Text style={styles.recShop} numberOfLines={1}>
                          {rec.seller.shopName} · ★ {rec.seller.ratingAvg.toFixed(1)}
                        </Text>
                        <Text style={styles.recPrice}>
                          {formatTzs(rec.listing.basePriceTzs)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
                </ScrollView>
              )}
            </View>
          ) : null}

          {/* Quiet Phase 2 Note */}
          <View style={styles.phase2Box}>
            <Text style={styles.phase2Title}>{t.phase2Title}</Text>
            <Text style={styles.phase2Desc}>{paymentInfo?.message ?? t.phase2Desc}</Text>
          </View>
        </ScrollView>

        {/* Bottom Trust & Storefront Bar */}
        {!isServiceItem ? (
          <View style={styles.stickyBar}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <View style={styles.shieldCircle}>
                <Ionicons name="shield-checkmark-outline" size={17} color="#059669" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.stickyTrustTitle} numberOfLines={1}>
                  {lang === 'sw' ? 'Ulinzi wa Mnunuzi' : 'ITAFUTE Buyer Protection'}
                </Text>
                <Text style={styles.stickySub} numberOfLines={1}>
                  {primaryOffer.seller.shopName} · {primaryOffer.seller.district}
                </Text>
              </View>
            </View>

            {onOpenShop && primaryIsRegistered ? (
              <TouchableOpacity
                style={styles.stickyShopBtn}
                onPress={() => {
                  onClose();
                  onOpenShop(primaryOffer.seller.id);
                }}
                activeOpacity={0.86}
              >
                <Ionicons name="storefront-outline" size={15} color="#FFFFFF" />
                <Text style={styles.stickyBuyText}>
                  {lang === 'sw' ? 'Tembelea Duka' : 'Visit Shop'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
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
  scrollContent: {
    padding: TOKENS.space[5],
    gap: TOKENS.space[5],
    paddingBottom: TOKENS.space[10],
  },
  mediaCard: {
    width: '100%',
    height: 224,
    borderRadius: TOKENS.radius.card,
    overflow: 'hidden',
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBlock: {
    gap: TOKENS.space[2],
  },
  brandLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  productTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: TOKENS.color.textSecondary,
  },
  attributesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.space[2],
    marginTop: TOKENS.space[1],
  },
  attrTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    paddingHorizontal: TOKENS.space[2],
    paddingVertical: TOKENS.space[1],
    borderRadius: TOKENS.radius.tag,
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  attrText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.textSecondary,
    textTransform: 'capitalize',
  },
  trustCard: {
    marginTop: TOKENS.space[2],
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: TOKENS.space[3],
    gap: TOKENS.space[2],
  },
  trustTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trustTitle: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  trustFigure: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: TOKENS.type.mono,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  trustTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: TOKENS.color.raised,
    overflow: 'hidden',
  },
  trustFill: {
    height: 4,
    borderRadius: 2,
  },
  trustSignalsText: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  sectionCount: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  ledgerStack: {
    gap: TOKENS.space[3],
  },
  offerCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[3],
  },
  offerCardWinning: {
    borderColor: TOKENS.color.hairlineStrong,
  },
  shopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[2],
  },
  shopNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
    flex: 1,
  },
  verifiedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  shopName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
    flexShrink: 1,
  },
  lowestLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.accent,
  },
  shopMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
    marginTop: -TOKENS.space[2],
  },
  priceGrid: {
    flexDirection: 'row',
    paddingVertical: TOKENS.space[3],
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[2],
  },
  priceCol: {
    flex: 1,
    gap: 2,
  },
  priceColRight: {
    alignItems: 'flex-end',
  },
  colLabel: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  colFigure: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textSecondary,
  },
  colTotal: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  colTotalAccent: {
    color: TOKENS.color.accent,
  },
  policyText: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  actionsBlock: {
    gap: TOKENS.space[2],
  },
  buyBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.color.accent,
    borderRadius: TOKENS.radius.control,
  },
  buyBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
  },
  actionRow: {
    flexDirection: 'row',
    gap: TOKENS.space[2],
  },
  primaryBtn: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: TOKENS.space[2],
    backgroundColor: TOKENS.color.textPrimary,
    borderRadius: TOKENS.radius.control,
  },
  primaryBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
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
    color: TOKENS.color.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  phase2Box: {
    padding: TOKENS.space[4],
    borderRadius: TOKENS.radius.card,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    backgroundColor: TOKENS.color.raised,
    gap: TOKENS.space[1],
  },
  phase2Title: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  phase2Desc: {
    fontSize: 12,
    lineHeight: 18,
    color: TOKENS.color.textSecondary,
  },
  bestPriceBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  bestPriceText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#059669',
  },
  visitShopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  visitShopPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#111827',
  },
  contactStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F7F7F7',
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  contactText: {
    fontSize: 12,
    color: '#4B5563',
  },
  splitActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  bagBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bagBtnAdded: {
    borderColor: '#059669',
    backgroundColor: '#ECFDF5',
  },
  bagBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#111827',
  },
  bagBtnTextAdded: {
    color: '#059669',
  },
  buyNowBtn: {
    flex: 1.35,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buyNowBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: TOKENS.type.tabular,
  },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
  },
  stickySub: {
    fontSize: 11.5,
    color: '#6B7280',
  },
  shieldCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyTrustTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  stickyShopBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#111827',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  stickyBuyText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  recSection: {
    gap: 10,
    marginTop: 4,
  },
  recRow: {
    gap: 10,
    paddingVertical: 2,
  },
  recCard: {
    width: 152,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    overflow: 'hidden',
  },
  recImgWrap: {
    width: '100%',
    height: 118,
    backgroundColor: '#F3F4F6',
    position: 'relative',
  },
  recImg: {
    width: '100%',
    height: '100%',
  },
  recImgFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recSourceBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    maxWidth: 136,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  recSourceSame: {
    backgroundColor: '#111827',
  },
  recSourceOther: {
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  recSourceText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#111827',
  },
  recBody: {
    padding: 10,
    gap: 3,
  },
  recTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#111827',
    lineHeight: 17,
  },
  recShop: {
    fontSize: 11,
    color: '#6B7280',
  },
  recPrice: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    marginTop: 2,
  },
});
