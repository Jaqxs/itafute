import React, { useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  I18N_STRINGS,
  type DiscoveryFeedResponse,
  type DiscoveryListingItem,
  type DiscoveryVideoItem,
  type LanguageCode,
} from '@itafute/shared';
import type { ListingWithSeller } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

interface DiscoveryFeedSectionProps {
  feed: DiscoveryFeedResponse;
  lang: LanguageCode;
  onSelectListing: (item: ListingWithSeller) => void;
  onSelectCategory: (categoryId: string) => void;
}

export function DiscoveryFeedSection({
  feed,
  lang,
  onSelectListing,
  onSelectCategory,
}: DiscoveryFeedSectionProps) {
  const t = I18N_STRINGS[lang];
  const [activeVideo, setActiveVideo] = useState<DiscoveryVideoItem | null>(null);

  async function openExternalUrl(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('ITAFUTE', url);
    }
  }

  function renderHorizontalShelf(
    title: string,
    items: DiscoveryListingItem[],
    options?: { sponsored?: boolean; onSeeAll?: () => void },
  ) {
    if (items.length === 0) return null;
    return (
      <View style={styles.shelf}>
        <View style={styles.shelfHeader}>
          <View style={styles.shelfTitleRow}>
            <Text style={styles.shelfTitle}>{title}</Text>
            {options?.sponsored ? (
              <View style={styles.sponsoredTag}>
                <Text style={styles.sponsoredTagText}>{t.sponsoredBadge}</Text>
              </View>
            ) : null}
          </View>
          {options?.onSeeAll ? (
            <TouchableOpacity style={styles.seeAllCircle} onPress={options.onSeeAll} activeOpacity={0.75}>
              <Ionicons name="chevron-forward" size={15} color={TOKENS.color.textPrimary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {items.map(({ listing, seller }) => {
            const isVideo =
              listing.mediaType === 'reel' || listing.mediaType === 'video' || Boolean(listing.videoUrl);
            const img = listing.imageUrls[0] || listing.videoThumbnailUrl;
            return (
              <TouchableOpacity
                key={`${title}-${listing.id}`}
                style={styles.miniCard}
                onPress={() => onSelectListing({ listing, seller })}
                activeOpacity={0.82}
              >
                <View style={styles.miniImageWrap}>
                  {img ? (
                    <Image source={{ uri: img }} style={styles.miniImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.miniFallback}>
                      <Ionicons name="bag-outline" size={20} color={TOKENS.color.textMuted} />
                    </View>
                  )}
                  {listing.isSponsored ? (
                    <View style={styles.miniSponsoredBadge}>
                      <Text style={styles.miniBadgeText}>{listing.sponsorLabel || t.sponsoredBadge}</Text>
                    </View>
                  ) : null}
                  {isVideo ? (
                    <View style={styles.miniVideoBadge}>
                      <Ionicons name="play" size={9} color="#FFFFFF" />
                      <Text style={styles.miniBadgeText}>
                        {listing.mediaType === 'reel' ? t.reelBadge : t.videoBadge}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.miniBody}>
                  <View style={styles.miniTitleRow}>
                    <Text style={styles.miniTitle} numberOfLines={1}>
                      {listing.title}
                    </Text>
                    <View style={styles.miniRating}>
                      <Ionicons name="star" size={12} color="#F59E0B" />
                      <Text style={styles.miniRatingText}>{seller.ratingAvg.toFixed(1)}</Text>
                    </View>
                  </View>
                  <Text style={styles.miniShop} numberOfLines={1}>
                    {seller.shopName} · {seller.district}
                  </Text>
                  <Text style={styles.miniPrice}>
                    {listing.basePriceTzs > 0 ? formatTzs(listing.basePriceTzs) : 'TZS —'}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  const hasAnyContent =
    feed.videosAndReels.length > 0 ||
    feed.newFromConnectedShops.length > 0 ||
    feed.trendingProducts.length > 0 ||
    feed.sponsoredProducts.length > 0 ||
    feed.personalizedForYou.length > 0;

  if (!hasAnyContent) return null;

  return (
    <View style={styles.wrapper}>
      {/* 1. Product Videos & Instagram Reels Carousel */}
      {feed.videosAndReels.length > 0 ? (
        <View style={styles.shelf}>
          <View style={styles.shelfHeader}>
            <View style={{ gap: 2 }}>
              <Text style={styles.shelfTitle}>{t.discoverVideosTitle}</Text>
              <Text style={styles.shelfSub}>{t.discoverVideosSub}</Text>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
            {feed.videosAndReels.map((video) => (
              <TouchableOpacity
                key={video.mediaId}
                style={styles.reelCard}
                onPress={() => setActiveVideo(video)}
                activeOpacity={0.85}
              >
                <Image source={{ uri: video.thumbnailUrl }} style={styles.reelImage} resizeMode="cover" />
                <View style={styles.reelOverlay}>
                  <View style={styles.reelTopRow}>
                    <View style={styles.reelPill}>
                      <Ionicons name="play" size={10} color="#FFFFFF" />
                      <Text style={styles.reelPillText}>
                        {video.mediaProductType === 'REELS' ? t.reelBadge : t.videoBadge}
                      </Text>
                    </View>
                    <View style={styles.reelCountPill}>
                      <Text style={styles.reelPillText}>
                        {video.products.length} {lang === 'sw' ? 'bidhaa' : video.products.length === 1 ? 'item' : 'items'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.reelBottom}>
                    <Text style={styles.reelShop} numberOfLines={1}>
                      {video.seller.shopName}
                    </Text>
                    <Text style={styles.reelCaption} numberOfLines={2}>
                      {video.products[0]?.title || video.caption}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* 2. Sponsored Products (Clearly Labelled) */}
      {renderHorizontalShelf(t.discoverSponsoredTitle, feed.sponsoredProducts, { sponsored: true })}

      {/* 3. New from Connected Shops */}
      {renderHorizontalShelf(t.discoverNewTitle, feed.newFromConnectedShops)}

      {/* 4. Trending Products */}
      {renderHorizontalShelf(t.discoverTrendingTitle, feed.trendingProducts)}

      {/* 5. Category Spotlights: Fashion, Beauty, Electronics, Home */}
      {renderHorizontalShelf(t.catFashion, feed.categorySpotlights.fashion, {
        onSeeAll: () => onSelectCategory('fashion'),
      })}
      {renderHorizontalShelf(t.catBeauty, feed.categorySpotlights.beauty, {
        onSeeAll: () => onSelectCategory('beauty'),
      })}
      {renderHorizontalShelf(t.catElectronics, feed.categorySpotlights.electronics, {
        onSeeAll: () => onSelectCategory('electronics'),
      })}
      {renderHorizontalShelf(t.catHome, feed.categorySpotlights.home, {
        onSeeAll: () => onSelectCategory('home'),
      })}

      {/* 6. Personalised Recommendations */}
      {renderHorizontalShelf(t.discoverPersonalizedTitle, feed.personalizedForYou)}

      {/* In-App Video / Reel Preview Modal with Shoppable Extracted Products */}
      <Modal
        visible={Boolean(activeVideo)}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveVideo(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {activeVideo ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalShop}>{activeVideo.seller.shopName}</Text>
                    <Text style={styles.modalSub}>
                      {activeVideo.seller.district}
                      {activeVideo.seller.instagramHandle ? ` · ${activeVideo.seller.instagramHandle}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.closeBtn}
                    onPress={() => setActiveVideo(null)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="close" size={20} color={TOKENS.color.textPrimary} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalBody}>
                  <View style={styles.videoPreviewBox}>
                    <Image
                      source={{ uri: activeVideo.thumbnailUrl }}
                      style={styles.videoPreviewImg}
                      resizeMode="cover"
                    />
                    <View style={styles.videoPreviewOverlay}>
                      {activeVideo.videoUrl ? (
                        <TouchableOpacity
                          style={styles.playBtn}
                          onPress={() => openExternalUrl(activeVideo.videoUrl!)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="play" size={24} color="#FFFFFF" />
                          <Text style={styles.playBtnText}>{t.watchVideo}</Text>
                        </TouchableOpacity>
                      ) : activeVideo.permalink ? (
                        <TouchableOpacity
                          style={styles.playBtn}
                          onPress={() => openExternalUrl(activeVideo.permalink!)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="logo-instagram" size={20} color="#FFFFFF" />
                          <Text style={styles.playBtnText}>{t.openOnInstagram}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>

                  {activeVideo.copyrightRestricted ? (
                    <Text style={styles.copyrightNote}>{t.copyrightAudioNote}</Text>
                  ) : null}

                  <Text style={styles.featuredHeading}>
                    {t.featuredInVideo} ({activeVideo.products.length})
                  </Text>

                  {activeVideo.products.map((prod) => (
                    <TouchableOpacity
                      key={prod.id}
                      style={styles.featuredProductRow}
                      onPress={() => {
                        const seller = activeVideo.seller;
                        setActiveVideo(null);
                        onSelectListing({ listing: prod, seller });
                      }}
                      activeOpacity={0.8}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.featuredTitle} numberOfLines={2}>
                          {prod.title}
                        </Text>
                        <Text style={styles.featuredMeta}>
                          {prod.categoryId}
                          {typeof prod.videoTimestampSec === 'number' ? ` · 0:${String(prod.videoTimestampSec).padStart(2, '0')}` : ''}
                          {prod.colors.length > 0 ? ` · ${prod.colors.slice(0, 2).join(', ')}` : ''}
                        </Text>
                      </View>
                      <View style={styles.featuredRight}>
                        <Text style={styles.featuredPrice}>{formatTzs(prod.basePriceTzs)}</Text>
                        <Ionicons name="chevron-forward" size={16} color={TOKENS.color.accent} />
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: TOKENS.space[5],
    marginBottom: TOKENS.space[4],
  },
  shelf: {
    gap: TOKENS.space[2],
  },
  shelfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shelfTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  shelfTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: TOKENS.color.textPrimary,
  },
  shelfSub: {
    fontSize: 12,
    color: TOKENS.color.textMuted,
  },
  seeAllCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sponsoredTag: {
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sponsoredTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: TOKENS.color.textSecondary,
  },
  shelfRow: {
    gap: TOKENS.space[3],
    paddingRight: TOKENS.space[4],
  },
  reelCard: {
    width: 156,
    height: 224,
    borderRadius: TOKENS.radius.card,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  reelImage: {
    width: '100%',
    height: '100%',
  },
  reelOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
    padding: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.34)',
  },
  reelTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(91, 33, 182, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  reelCountPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  reelPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  reelBottom: {
    gap: 2,
  },
  reelShop: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E2E8F0',
  },
  reelCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    lineHeight: 16,
  },
  miniCard: {
    width: 178,
    gap: 8,
  },
  miniImageWrap: {
    width: '100%',
    height: 168,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  miniImage: {
    width: '100%',
    height: '100%',
  },
  miniFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSponsoredBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  miniVideoBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(91, 33, 182, 0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  miniBadgeText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  miniBody: {
    paddingHorizontal: 2,
    gap: 2,
  },
  miniTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  miniRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  miniRatingText: {
    fontSize: 12,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  miniShop: {
    fontSize: 12,
    color: TOKENS.color.textMuted,
  },
  miniTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    lineHeight: 18,
  },
  miniPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: TOKENS.color.textPrimary,
    fontVariant: TOKENS.type.tabular,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '85%',
    backgroundColor: TOKENS.color.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
  },
  modalShop: {
    fontSize: 16,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
  modalSub: {
    fontSize: 12,
    color: TOKENS.color.textMuted,
  },
  closeBtn: {
    padding: 6,
  },
  modalBody: {
    padding: 18,
    gap: 14,
  },
  videoPreviewBox: {
    height: 220,
    borderRadius: TOKENS.radius.card,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  videoPreviewImg: {
    width: '100%',
    height: '100%',
  },
  videoPreviewOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TOKENS.color.accent,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  copyrightNote: {
    fontSize: 12,
    color: TOKENS.color.textSecondary,
    backgroundColor: TOKENS.color.raised,
    padding: 10,
    borderRadius: TOKENS.radius.control,
  },
  featuredHeading: {
    fontSize: 14,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
  featuredProductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    backgroundColor: TOKENS.color.raised,
  },
  featuredTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  featuredMeta: {
    fontSize: 12,
    color: TOKENS.color.textMuted,
  },
  featuredRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  featuredPrice: {
    fontSize: 13,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    fontVariant: TOKENS.type.tabular,
  },
});
