import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
}: ProductCompareModalProps) {
  const t = I18N_STRINGS[lang];
  const [offers, setOffers] = useState<ListingWithSeller[]>([]);
  const [loading, setLoading] = useState(false);
  const [paymentInfo, setPaymentInfo] = useState<PaymentStatusResponse | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [addedListingId, setAddedListingId] = useState<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setSelectedImgIdx(0);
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

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Quiet Modal Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {isServiceItem
              ? lang === 'sw' ? 'Maelezo ya Huduma' : 'Service Provider Details'
              : t.productDetailTitle}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.75}>
            <Ionicons name="close" size={20} color={TOKENS.color.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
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

          {/* Price Comparison Ledger / Service Booking Card */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {isServiceItem
                ? lang === 'sw' ? 'Jinsi ya Kuwasiliana & Kuweka Miadi' : 'Provider Contact & Booking'
                : t.comparePrices}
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

                      {/* Read-only Social & Contact Details (stays inside ITAFUTE) */}
                      {(offer.seller.whatsappNumber || offer.seller.instagramHandle) ? (
                        <View style={{ gap: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#F7F7F7' }}>
                          {offer.seller.whatsappNumber ? (
                            <Text style={{ fontSize: 12.5, color: '#374151' }}>
                              WhatsApp / Phone: {offer.seller.whatsappNumber}
                            </Text>
                          ) : null}
                          {offer.seller.instagramHandle ? (
                            <Text style={{ fontSize: 12.5, color: '#374151' }}>
                              Instagram: {offer.seller.instagramHandle}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}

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
                    {/* Shop Header */}
                    <View style={styles.shopHeader}>
                      <TouchableOpacity
                        style={styles.shopNameRow}
                        disabled={!onOpenShop || !isRegisteredSeller}
                        onPress={() => {
                          onClose();
                          onOpenShop?.(offer.seller.id);
                        }}
                        activeOpacity={0.7}
                      >
                        {offer.seller.verificationStatus === 'verified' ? (
                          <View style={[styles.verifiedDot, { backgroundColor: TOKENS.color.positive }]} />
                        ) : null}
                        <Text style={styles.shopName} numberOfLines={1}>
                          {offer.seller.shopName}
                        </Text>
                        {onOpenShop && isRegisteredSeller ? (
                          <Ionicons name="chevron-forward" size={14} color={TOKENS.color.textMuted} />
                        ) : null}
                      </TouchableOpacity>
                      {isLowestTotal ? <Text style={styles.lowestLabel}>{t.lowestTotal}</Text> : null}
                    </View>

                    <Text style={styles.shopMeta}>
                      {offer.seller.ward ? `${offer.seller.ward}, ` : ''}
                      {offer.seller.district} · {offer.seller.ratingAvg.toFixed(1)} · {offer.listing.stockQty}{' '}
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

                    {/* Actions: In-App Direct Checkout & Visit Seller Shop (no external social redirects) */}
                    {(offer.seller.whatsappNumber || offer.seller.instagramHandle) ? (
                      <View style={{ gap: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#F7F7F7' }}>
                        {offer.seller.whatsappNumber ? (
                          <Text style={{ fontSize: 12.5, color: '#374151' }}>
                            WhatsApp / Phone: {offer.seller.whatsappNumber}
                          </Text>
                        ) : null}
                        {offer.seller.instagramHandle ? (
                          <Text style={{ fontSize: 12.5, color: '#374151' }}>
                            Instagram: {offer.seller.instagramHandle}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.actionsBlock}>
                      <TouchableOpacity
                        style={styles.buyBtn}
                        onPress={() => onCheckoutOffer(offer)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.buyBtnText}>
                          {t.buyNow} · {formatTzs(total)}
                        </Text>
                      </TouchableOpacity>

                      {onAddToCart && offer.listing.stockQty > 0 ? (
                        <TouchableOpacity
                          style={[
                            styles.secondaryBtn,
                            addedListingId === offer.listing.id && {
                              borderColor: '#059669',
                              backgroundColor: '#ECFDF5',
                            },
                          ]}
                          onPress={() => {
                            onAddToCart(offer);
                            setAddedListingId(offer.listing.id);
                            setTimeout(() => {
                              setAddedListingId((curr) => (curr === offer.listing.id ? null : curr));
                            }, 1500);
                          }}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={addedListingId === offer.listing.id ? 'checkmark-circle' : 'bag-add-outline'}
                            size={16}
                            color={addedListingId === offer.listing.id ? '#059669' : TOKENS.color.textPrimary}
                          />
                          <Text
                            style={[
                              styles.secondaryBtnText,
                              addedListingId === offer.listing.id && { color: '#059669', fontWeight: '600' },
                            ]}
                          >
                            {addedListingId === offer.listing.id
                              ? lang === 'sw'
                                ? 'Imeongezwa Kikapuni ✓'
                                : 'Added to Bag ✓'
                              : lang === 'sw'
                                ? 'Weka Kikapuni'
                                : 'Add to Bag'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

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
                            {lang === 'sw' ? `Nunua Dukani · ${offer.seller.shopName}` : `Shop ${offer.seller.shopName}`}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Quiet Phase 2 Note */}
          <View style={styles.phase2Box}>
            <Text style={styles.phase2Title}>{t.phase2Title}</Text>
            <Text style={styles.phase2Desc}>{paymentInfo?.message ?? t.phase2Desc}</Text>
          </View>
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
});
