import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  CreatorProfile,
  DiscoveryFeedResponse,
  DiscoveryVideoItem,
  LanguageCode,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { creatorApi } from '../api/creatorClient';
import { formatTzs } from '../utils/format';

interface CreatorDiscoveryFeedScreenProps {
  lang: LanguageCode;
  onSelectListing: (item: ListingWithSeller) => void;
  onClose: () => void;
}

type ExploreFilter = 'all' | 'reels' | 'creators' | 'shops' | 'fashion' | 'beauty' | 'electronics';

type MosaicTile =
  | {
      id: string;
      kind: 'creator';
      isVideo: boolean;
      thumb: string;
      badgeLabel: string;
      searchText: string;
      category: string;
      creator: CreatorProfile;
      videoUrl?: string;
    }
  | {
      id: string;
      kind: 'reel';
      isVideo: true;
      thumb: string;
      badgeLabel: string;
      searchText: string;
      category: string;
      video: DiscoveryVideoItem;
    }
  | {
      id: string;
      kind: 'product';
      isVideo: boolean;
      thumb: string;
      badgeLabel: string;
      searchText: string;
      category: string;
      item: ListingWithSeller;
    };

const SCREEN_W = Dimensions.get('window').width;
const GAP = 2;
const CELL = Math.floor((SCREEN_W - GAP * 2) / 3);
const TALL_H = CELL * 2 + GAP;

const INK = '#0F172A';
const MUTED = '#64748B';
const ACCENT = '#6D28D9';
const BLUE = '#1D4ED8';
const SURFACE = '#F1F5F9';

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function CreatorDiscoveryFeedScreen({
  lang,
  onSelectListing,
  onClose,
}: CreatorDiscoveryFeedScreenProps) {
  const sw = lang === 'sw';
  const [searchQ, setSearchQ] = useState('');
  const [filter, setFilter] = useState<ExploreFilter>('all');
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [discoveryFeed, setDiscoveryFeed] = useState<DiscoveryFeedResponse | null>(null);
  const [shopProducts, setShopProducts] = useState<ListingWithSeller[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [activeCreator, setActiveCreator] = useState<CreatorProfile | null>(null);
  const [activeReel, setActiveReel] = useState<DiscoveryVideoItem | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [crtRes, discRes, searchRes] = await Promise.all([
        creatorApi.listCreators({ sort: 'featured' }).catch(() => ({ creators: [] as CreatorProfile[] })),
        itafuteApi.getDiscoveryFeed({}).catch(() => null),
        itafuteApi
          .searchListings({ sort: 'recommended', registeredOnly: true })
          .catch(() => ({ results: [] as ListingWithSeller[] })),
      ]);
      setCreators(crtRes.creators);
      setDiscoveryFeed(discRes);
      setShopProducts(searchRes.results);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openExternal(url?: string) {
    if (!url) {
      Alert.alert('Video', 'No external video URL attached yet.');
      return;
    }
    Linking.openURL(url).catch(() => Alert.alert('Link', url));
  }

  // Build unified pool of real joined Creators, Seller Reels, and Registered Shop Products
  const tiles = useMemo<MosaicTile[]>(() => {
    const creatorTiles: MosaicTile[] = creators.map((c) => ({
      id: `crt-${c.id}`,
      kind: 'creator',
      isVideo: Boolean(c.sampleVideoUrl || c.portfolio.some((p) => p.kind === 'video')),
      thumb: c.portfolio[0]?.thumbnailUrl ?? c.avatarUrl,
      badgeLabel: c.handle,
      searchText: `${c.handle} ${c.displayName} ${c.bio} ${c.location} ${c.categories.join(' ')}`.toLowerCase(),
      category: c.categories[0] ?? 'lifestyle',
      creator: c,
      videoUrl: c.sampleVideoUrl ?? c.instagramUrl ?? c.tiktokUrl,
    }));

    const reelTiles: MosaicTile[] = (discoveryFeed?.videosAndReels ?? []).map((v) => ({
      id: `reel-${v.mediaId}`,
      kind: 'reel',
      isVideo: true,
      thumb: v.thumbnailUrl,
      badgeLabel: v.seller.shopName,
      searchText: `${v.seller.shopName} ${v.caption} ${v.products.map((p) => p.title).join(' ')}`.toLowerCase(),
      category: v.products[0]?.categoryId ?? 'fashion',
      video: v,
    }));

    const productTiles: MosaicTile[] = shopProducts.map((item) => ({
      id: `prod-${item.listing.id}`,
      kind: 'product',
      isVideo: item.listing.mediaType === 'reel' || item.listing.mediaType === 'video',
      thumb:
        item.listing.imageUrls[0] ||
        item.listing.videoThumbnailUrl ||
        'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500',
      badgeLabel: formatTzs(item.listing.basePriceTzs),
      searchText: `${item.listing.title} ${item.listing.description} ${item.seller.shopName} ${item.seller.district} ${item.listing.categoryId}`.toLowerCase(),
      category: item.listing.categoryId.toLowerCase(),
      item,
    }));

    // Interleave cleanly so every 5-tile Instagram mosaic block has variety
    const combined: MosaicTile[] = [];
    const maxLen = Math.max(reelTiles.length, creatorTiles.length, productTiles.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (productTiles[i]) combined.push(productTiles[i]);
      if (creatorTiles[i]) combined.push(creatorTiles[i]);
      if (reelTiles[i]) combined.push(reelTiles[i]);
    }

    const q = searchQ.trim().toLowerCase();
    return combined.filter((t) => {
      if (q && !t.searchText.includes(q)) return false;
      if (filter === 'reels') return t.isVideo;
      if (filter === 'creators') return t.kind === 'creator';
      if (filter === 'shops') return t.kind === 'product' || t.kind === 'reel';
      if (filter === 'fashion' || filter === 'beauty' || filter === 'electronics') {
        return t.category.includes(filter);
      }
      return true;
    });
  }, [creators, discoveryFeed, shopProducts, searchQ, filter]);

  // Group into Instagram Explore 5-tile mosaic blocks (4 squares + 1 tall 2-row vertical tile)
  const mosaicBlocks = useMemo(() => {
    const blocks: Array<{
      index: number;
      tallOnRight: boolean;
      squares: MosaicTile[];
      tall?: MosaicTile;
    }> = [];

    let cursor = 0;
    let blockIdx = 0;
    while (cursor < tiles.length) {
      const slice = tiles.slice(cursor, cursor + 5);
      if (slice.length === 5) {
        // Pick a video/creator tile for the tall 2-row slot whenever available
        const preferredIdx = slice.findIndex((t) => t.isVideo || t.kind === 'creator');
        const tallIdx = preferredIdx >= 0 ? preferredIdx : 4;
        const tall = slice[tallIdx];
        const squares = slice.filter((_, i) => i !== tallIdx);
        blocks.push({
          index: blockIdx,
          tallOnRight: blockIdx % 2 === 0,
          squares,
          tall,
        });
      } else {
        blocks.push({
          index: blockIdx,
          tallOnRight: true,
          squares: slice,
          tall: undefined,
        });
      }
      cursor += 5;
      blockIdx += 1;
    }
    return blocks;
  }, [tiles]);

  function handlePressTile(tile: MosaicTile) {
    if (tile.kind === 'product') {
      onSelectListing(tile.item);
    } else if (tile.kind === 'reel') {
      setActiveReel(tile.video);
    } else {
      setActiveCreator(tile.creator);
    }
  }

  function renderTile(tile: MosaicTile, isTall: boolean) {
    return (
      <TouchableOpacity
        key={tile.id}
        style={[
          styles.tile,
          {
            width: CELL,
            height: isTall ? TALL_H : CELL,
          },
        ]}
        onPress={() => handlePressTile(tile)}
        activeOpacity={0.88}
      >
        <Image source={{ uri: tile.thumb }} style={styles.tileImg} resizeMode="cover" />

        {/* Top-right Instagram-style minimal type icon */}
        <View style={styles.topRightIcon}>
          {tile.isVideo ? (
            <Ionicons name="play" size={14} color="#FFFFFF" />
          ) : tile.kind === 'product' ? (
            <Ionicons name="bag-handle" size={13} color="#FFFFFF" />
          ) : (
            <Ionicons name="person" size={13} color="#FFFFFF" />
          )}
        </View>

        {/* Subtle bottom-left micro-label */}
        <View style={styles.bottomLabelWrap}>
          <Text style={styles.bottomLabelText} numberOfLines={1}>
            {tile.badgeLabel}
          </Text>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.root}>
      {/* Instagram Search Page Top Bar */}
      <View style={styles.searchHeader}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.75}>
          <Ionicons name="chevron-back" size={23} color={INK} />
        </TouchableOpacity>
        <View style={styles.searchPill}>
          <Ionicons name="search" size={17} color={MUTED} />
          <TextInput
            style={styles.searchInput}
            value={searchQ}
            onChangeText={setSearchQ}
            placeholder={sw ? 'Tafuta reels, creators, maduka...' : 'Search reels, creators, shops...'}
            placeholderTextColor="#94A3B8"
            returnKeyType="search"
          />
          {searchQ ? (
            <TouchableOpacity onPress={() => setSearchQ('')}>
              <Ionicons name="close-circle" size={17} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Slim Instagram Category Chips */}
      <View style={styles.chipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {(
            [
              { id: 'all', label: sw ? 'Zote' : 'For You' },
              { id: 'reels', label: 'Reels' },
              { id: 'creators', label: 'Creators' },
              { id: 'shops', label: sw ? 'Maduka' : 'Shops' },
              { id: 'fashion', label: 'Fashion' },
              { id: 'beauty', label: 'Beauty' },
              { id: 'electronics', label: 'Electronics' },
            ] as const
          ).map((c) => {
            const active = filter === c.id;
            return (
              <TouchableOpacity
                key={c.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilter(c.id)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={INK} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData();
              }}
              tintColor={INK}
            />
          }
        >
          {tiles.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="grid-outline" size={32} color={MUTED} />
              <Text style={styles.emptyTitle}>
                {sw ? 'Hakuna Reels au Bidhaa Bado' : 'No Reels, Creators, or Products Yet'}
              </Text>
              <Text style={styles.emptySub}>
                {sw
                  ? 'Hapa huonekana Reels za maduka, video za creators na bidhaa za maduka yaliyosajiliwa ITAFUTE tu.'
                  : 'This Explore grid displays Reels, creator videos, and products from registered ITAFUTE shops and creators.'}
              </Text>
            </View>
          ) : (
            <View style={{ gap: GAP }}>
              {mosaicBlocks.map((block) => {
                if (!block.tall) {
                  return (
                    <View key={`blk-${block.index}`} style={styles.flatRow}>
                      {block.squares.map((t) => renderTile(t, false))}
                    </View>
                  );
                }

                const quadGrid = (
                  <View style={styles.quadWrap}>
                    <View style={styles.pairRow}>
                      {renderTile(block.squares[0], false)}
                      {renderTile(block.squares[1], false)}
                    </View>
                    <View style={styles.pairRow}>
                      {renderTile(block.squares[2], false)}
                      {renderTile(block.squares[3], false)}
                    </View>
                  </View>
                );

                return (
                  <View key={`blk-${block.index}`} style={styles.mosaicRow}>
                    {block.tallOnRight ? (
                      <>
                        {quadGrid}
                        {renderTile(block.tall, true)}
                      </>
                    ) : (
                      <>
                        {renderTile(block.tall, true)}
                        {quadGrid}
                      </>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      {/* FULL-SCREEN REEL & TAGGED PRODUCTS MODAL */}
      <Modal
        visible={activeReel !== null}
        animationType="slide"
        onRequestClose={() => setActiveReel(null)}
      >
        {activeReel ? (
          <View style={styles.reelModalRoot}>
            <Image source={{ uri: activeReel.thumbnailUrl }} style={styles.reelBgImg} resizeMode="cover" />
            <View style={styles.reelTopBar}>
              <TouchableOpacity style={styles.reelCloseBtn} onPress={() => setActiveReel(null)}>
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.reelTopShop}>{activeReel.seller.shopName}</Text>
              <View style={{ width: 36 }} />
            </View>

            <TouchableOpacity
              style={styles.reelCenterPlay}
              onPress={() => openExternal(activeReel.videoUrl ?? activeReel.permalink)}
            >
              <Ionicons name="play" size={34} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={styles.reelBottomSheet}>
              <Text style={styles.reelAuthor}>
                {activeReel.seller.shopName} · {activeReel.seller.district}
              </Text>
              <Text style={styles.reelCaption} numberOfLines={3}>
                {activeReel.caption}
              </Text>

              {activeReel.products.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 10 }}>
                  {activeReel.products.map((prod) => (
                    <TouchableOpacity
                      key={prod.id}
                      style={styles.reelProductPill}
                      onPress={() => {
                        const target = { listing: prod, seller: activeReel.seller };
                        setActiveReel(null);
                        onSelectListing(target);
                      }}
                    >
                      <Ionicons name="bag-handle" size={14} color={BLUE} />
                      <Text style={styles.reelProductTitle} numberOfLines={1}>
                        {prod.title}
                      </Text>
                      <Text style={styles.reelProductPrice}>{formatTzs(prod.basePriceTzs)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          </View>
        ) : null}
      </Modal>

      {/* FULL-SCREEN CREATOR PROFILE PAGE */}
      <Modal
        visible={activeCreator !== null}
        animationType="slide"
        onRequestClose={() => setActiveCreator(null)}
      >
        {activeCreator ? (
          <View style={styles.fullProfileRoot}>
            {/* Top Bar */}
            <View style={styles.profileTopBar}>
              <TouchableOpacity onPress={() => setActiveCreator(null)} style={styles.profileIconBtn}>
                <Ionicons name="chevron-back" size={22} color={INK} />
              </TouchableOpacity>
              <Text style={styles.profileTopTitle}>Creator Profile</Text>
              <View style={{ width: 36 }} />
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 38 }}>
              {/* Cover Banner */}
              {activeCreator.portfolio[0]?.thumbnailUrl || activeCreator.avatarUrl ? (
                <Image
                  source={{ uri: activeCreator.portfolio[0]?.thumbnailUrl || activeCreator.avatarUrl }}
                  style={styles.coverBanner}
                />
              ) : (
                <View style={[styles.coverBanner, { backgroundColor: '#EDE9FE' }]} />
              )}

              <View style={styles.profileBody}>
                {/* Overlapping Avatar + Name + Handle + Location */}
                <View style={styles.profileHeaderRow}>
                  <View style={styles.profileAvatarRing}>
                    {activeCreator.avatarUrl ? (
                      <Image source={{ uri: activeCreator.avatarUrl }} style={styles.profileAvatarImg} />
                    ) : (
                      <View style={[styles.profileAvatarImg, styles.avatarFallback]}>
                        <Text style={styles.avatarFallbackText}>
                          {activeCreator.displayName.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    {activeCreator.verificationStatus === 'verified' ? (
                      <View style={styles.profileVerifyBadge}>
                        <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </View>

                  <View style={{ flex: 1, marginTop: 12 }}>
                    <View style={styles.rowCenter}>
                      <Text style={styles.profileName} numberOfLines={1}>
                        {activeCreator.displayName}
                      </Text>
                      {activeCreator.verificationStatus === 'verified' ? (
                        <Ionicons name="checkmark-circle" size={16} color={ACCENT} />
                      ) : null}
                    </View>
                    <Text style={styles.creatorSub}>
                      {activeCreator.handle} · {activeCreator.categories.map((c) => c[0].toUpperCase() + c.slice(1)).join(' · ')}
                    </Text>
                    <Text style={styles.creatorSub}>{activeCreator.location}, Tanzania</Text>
                  </View>
                </View>

                {/* 4-Column Stats Bar */}
                <View style={styles.statsBarCard}>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{formatCount(activeCreator.followersCount)}</Text>
                    <Text style={styles.statsBarLbl}>Followers</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{activeCreator.engagementRate}%</Text>
                    <Text style={styles.statsBarLbl}>Engagement</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{activeCreator.ratingAvg} ★</Text>
                    <Text style={styles.statsBarLbl}>Rating</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{activeCreator.completedCampaigns}</Text>
                    <Text style={styles.statsBarLbl}>Campaigns</Text>
                  </View>
                </View>

                {/* About */}
                <Text style={styles.profileSectionTitle}>About</Text>
                <Text style={styles.creatorBio}>{activeCreator.bio}</Text>

                {/* Watch Sample Video CTA */}
                {activeCreator.sampleVideoUrl ? (
                  <TouchableOpacity
                    style={styles.watchBtn}
                    onPress={() => openExternal(activeCreator.sampleVideoUrl)}
                  >
                    <Ionicons name="play-circle" size={18} color="#FFFFFF" />
                    <Text style={styles.watchBtnText}>Watch Creator Sample Video</Text>
                  </TouchableOpacity>
                ) : null}

                {/* All Social Accounts */}
                {(activeCreator.instagramUrl ||
                  activeCreator.tiktokUrl ||
                  activeCreator.youtubeUrl ||
                  activeCreator.twitterUrl ||
                  activeCreator.facebookUrl) ? (
                  <>
                    <Text style={styles.profileSectionTitle}>Social Media Accounts</Text>
                    <View style={styles.socialRow}>
                      {activeCreator.instagramUrl ? (
                        <TouchableOpacity
                          style={styles.socialBtn}
                          onPress={() => openExternal(activeCreator.instagramUrl)}
                        >
                          <Ionicons name="logo-instagram" size={14} color={ACCENT} />
                          <Text style={styles.socialBtnText}>Instagram</Text>
                        </TouchableOpacity>
                      ) : null}
                      {activeCreator.tiktokUrl ? (
                        <TouchableOpacity
                          style={styles.socialBtn}
                          onPress={() => openExternal(activeCreator.tiktokUrl)}
                        >
                          <Ionicons name="musical-notes-outline" size={14} color={INK} />
                          <Text style={styles.socialBtnText}>TikTok</Text>
                        </TouchableOpacity>
                      ) : null}
                      {activeCreator.youtubeUrl ? (
                        <TouchableOpacity
                          style={styles.socialBtn}
                          onPress={() => openExternal(activeCreator.youtubeUrl)}
                        >
                          <Ionicons name="logo-youtube" size={14} color="#DC2626" />
                          <Text style={styles.socialBtnText}>YouTube</Text>
                        </TouchableOpacity>
                      ) : null}
                      {activeCreator.twitterUrl ? (
                        <TouchableOpacity
                          style={styles.socialBtn}
                          onPress={() => openExternal(activeCreator.twitterUrl)}
                        >
                          <Text style={styles.socialBtnText}>X / Twitter</Text>
                        </TouchableOpacity>
                      ) : null}
                      {activeCreator.facebookUrl ? (
                        <TouchableOpacity
                          style={styles.socialBtn}
                          onPress={() => openExternal(activeCreator.facebookUrl)}
                        >
                          <Ionicons name="logo-facebook" size={14} color={BLUE} />
                          <Text style={styles.socialBtnText}>Facebook</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </>
                ) : null}

                {/* Services & Rates — Elevated Editorial Cards */}
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.profileSectionTitle}>Services & Rates</Text>
                  <View style={styles.protectedPill}>
                    <Ionicons name="shield-checkmark" size={12} color="#15803D" />
                    <Text style={styles.protectedPillText}>ITAFUTE Protected</Text>
                  </View>
                </View>
                <View style={styles.servicesList}>
                  {[
                    {
                      icon: 'videocam' as const,
                      iconBg: '#EDE9FE',
                      iconColor: '#6D28D9',
                      title: 'Reel / TikTok Video',
                      subtitle: '15–60s vertical video · Original hook & edit',
                      tag: 'Most Popular',
                      price: activeCreator.startingPriceTzs,
                      featured: false,
                    },
                    {
                      icon: 'play-circle' as const,
                      iconBg: '#EFF6FF',
                      iconColor: '#1D4ED8',
                      title: 'Instagram Story Set',
                      subtitle: '1–3 frames · Product demo + clickable link',
                      tag: null,
                      price: Math.round(activeCreator.startingPriceTzs * 0.45),
                      featured: false,
                    },
                    {
                      icon: 'images' as const,
                      iconBg: '#FEF3C7',
                      iconColor: '#B45309',
                      title: 'Feed Photo Post',
                      subtitle: 'High-res lifestyle shots · Brand tag & caption',
                      tag: null,
                      price: Math.round(activeCreator.startingPriceTzs * 0.65),
                      featured: false,
                    },
                    {
                      icon: 'sparkles' as const,
                      iconBg: '#6D28D9',
                      iconColor: '#FFFFFF',
                      title: 'Full Campaign Package',
                      subtitle: '1 Reel + 2 Stories + Photo post · Best ROI',
                      tag: 'Best Value',
                      price: Math.round(activeCreator.startingPriceTzs * 2.2),
                      featured: true,
                    },
                  ].map((srv) => (
                    <View
                      key={srv.title}
                      style={[styles.serviceCard, srv.featured && styles.serviceCardFeatured]}
                    >
                      <View style={[styles.serviceIconBox, { backgroundColor: srv.iconBg }]}>
                        <Ionicons name={srv.icon} size={20} color={srv.iconColor} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.rowCenter}>
                          <Text style={styles.serviceTitle}>{srv.title}</Text>
                          {srv.tag ? (
                            <View
                              style={[
                                styles.serviceTag,
                                srv.featured && { backgroundColor: '#6D28D9' },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.serviceTagText,
                                  srv.featured && { color: '#FFFFFF' },
                                ]}
                              >
                                {srv.tag}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.serviceSub}>{srv.subtitle}</Text>
                      </View>
                      <View style={styles.servicePriceCol}>
                        <Text style={styles.serviceFrom}>From</Text>
                        <Text
                          style={[
                            styles.servicePrice,
                            srv.featured && { color: ACCENT },
                          ]}
                        >
                          {formatTzs(srv.price)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Portfolio (Recent Work) */}
                {activeCreator.portfolio.length > 0 ? (
                  <>
                    <Text style={styles.profileSectionTitle}>
                      Portfolio ({activeCreator.portfolio.length})
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {activeCreator.portfolio.map((item) => (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.workCard}
                          onPress={() => openExternal(item.mediaUrl ?? item.thumbnailUrl)}
                        >
                          <Image source={{ uri: item.thumbnailUrl }} style={styles.workImg} />
                          {item.kind === 'video' ? (
                            <View style={styles.workViewsPill}>
                              <Ionicons name="play" size={11} color="#FFFFFF" />
                            </View>
                          ) : null}
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                ) : null}

                {/* Audience Insights */}
                <Text style={styles.profileSectionTitle}>Audience Insights</Text>
                <View style={styles.insightsGrid}>
                  <View style={styles.insightTile}>
                    <Ionicons name="location-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>{activeCreator.location}</Text>
                    <Text style={styles.insightLbl}>Top Region</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="bar-chart-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal} numberOfLines={1}>
                      {activeCreator.categories[0]?.toUpperCase() ?? 'LIFESTYLE'}
                    </Text>
                    <Text style={styles.insightLbl}>Top Niche</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="shield-checkmark-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>
                      {activeCreator.statsSource === 'verified_api' ? 'Verified' : 'Self-Reported'}
                    </Text>
                    <Text style={styles.insightLbl}>Stats Source</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="checkmark-done-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>
                      {activeCreator.availability === 'available' ? 'Available' : 'Busy'}
                    </Text>
                    <Text style={styles.insightLbl}>Booking Status</Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SURFACE,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 38,
  },
  searchInput: { flex: 1, fontSize: 14, color: INK, paddingVertical: 0 },
  chipsWrap: { paddingBottom: 8, backgroundColor: '#FFFFFF' },
  chipsRow: { paddingHorizontal: 12, gap: 7 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: SURFACE,
  },
  chipActive: { backgroundColor: INK },
  chipText: { fontSize: 12, fontWeight: '600', color: INK },
  chipTextActive: { color: '#FFFFFF' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 32 },

  // Instagram 3-Column Mosaic Grid
  mosaicRow: { flexDirection: 'row', gap: GAP },
  quadWrap: { gap: GAP },
  pairRow: { flexDirection: 'row', gap: GAP },
  flatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { backgroundColor: '#E2E8F0', position: 'relative', overflow: 'hidden' },
  tileImg: { width: '100%', height: '100%' },
  topRightIcon: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomLabelWrap: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(15,23,42,0.58)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  bottomLabelText: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },

  emptyBox: {
    margin: 20,
    padding: 28,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: INK },
  emptySub: { fontSize: 12, color: MUTED, textAlign: 'center', lineHeight: 18 },

  // Full-Screen Reel Modal
  reelModalRoot: { flex: 1, backgroundColor: '#000000', justifyContent: 'space-between' },
  reelBgImg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.78 },
  reelTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 52,
    paddingHorizontal: 16,
  },
  reelCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelTopShop: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  reelCenterPlay: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelBottomSheet: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 38,
    backgroundColor: 'rgba(15,23,42,0.72)',
  },
  reelAuthor: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  reelCaption: { fontSize: 13, color: '#E2E8F0', marginTop: 4, lineHeight: 18 },
  reelProductPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    maxWidth: 240,
  },
  reelProductTitle: { fontSize: 12, fontWeight: '700', color: INK, flexShrink: 1 },
  reelProductPrice: { fontSize: 12, fontWeight: '800', color: BLUE },

  // Full-Screen Creator Profile Page
  fullProfileRoot: { flex: 1, backgroundColor: '#FFFFFF', paddingTop: 44 },
  profileTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 10 },
  profileIconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: SURFACE, alignItems: 'center', justifyContent: 'center' },
  profileTopTitle: { fontSize: 16, fontWeight: '800', color: INK },
  coverBanner: { width: '100%', height: 150, backgroundColor: '#E2E8F0' },
  profileBody: { paddingHorizontal: 16, gap: 12 },
  profileHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: -28 },
  profileAvatarRing: { width: 78, height: 78, borderRadius: 39, borderWidth: 3, borderColor: '#FFFFFF', position: 'relative', backgroundColor: '#E2E8F0' },
  profileAvatarImg: { width: '100%', height: '100%', borderRadius: 36 },
  avatarFallback: { backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  avatarFallbackText: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  profileVerifyBadge: { position: 'absolute', right: 0, bottom: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: ACCENT, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  profileName: { fontSize: 18, fontWeight: '800', color: INK },
  statsBarCard: { flexDirection: 'row', backgroundColor: '#F8FAFC', borderRadius: 14, paddingVertical: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  statsBarCol: { flex: 1, alignItems: 'center' },
  statsBarVal: { fontSize: 14, fontWeight: '800', color: INK },
  statsBarLbl: { fontSize: 10, color: MUTED, marginTop: 2 },
  profileSectionTitle: { fontSize: 16, fontWeight: '800', color: INK, marginTop: 4 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  protectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  protectedPillText: { fontSize: 10, fontWeight: '700', color: '#15803D' },
  servicesList: { gap: 10 },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  serviceCardFeatured: {
    backgroundColor: '#FAF5FF',
    borderColor: '#C4B5FD',
    borderWidth: 1.5,
  },
  serviceIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceTitle: { fontSize: 14, fontWeight: '700', color: INK },
  serviceSub: { fontSize: 11, color: MUTED, lineHeight: 15 },
  serviceTag: {
    backgroundColor: '#F3EEFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  serviceTagText: { fontSize: 9, fontWeight: '800', color: ACCENT },
  servicePriceCol: { alignItems: 'flex-end', gap: 1 },
  serviceFrom: { fontSize: 10, color: MUTED, fontWeight: '500' },
  servicePrice: { fontSize: 13, fontWeight: '800', color: INK },
  workCard: { width: 106, height: 132, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  workImg: { width: '100%', height: '100%', backgroundColor: '#E2E8F0' },
  workViewsPill: { position: 'absolute', left: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(15,23,42,0.72)', alignItems: 'center', justifyContent: 'center' },
  insightsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  insightTile: { width: '48%', backgroundColor: '#F3EEFF', borderRadius: 14, padding: 12, alignItems: 'center', gap: 3 },
  insightVal: { fontSize: 14, fontWeight: '800', color: INK },
  insightLbl: { fontSize: 11, color: MUTED },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  creatorSub: { fontSize: 12, color: MUTED, marginTop: 1 },
  creatorBio: { fontSize: 13, color: INK, lineHeight: 19 },
  watchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: ACCENT,
    paddingVertical: 12,
    borderRadius: 12,
  },
  watchBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  socialRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: SURFACE,
  },
  socialBtnText: { fontSize: 12, fontWeight: '600', color: INK },
});
