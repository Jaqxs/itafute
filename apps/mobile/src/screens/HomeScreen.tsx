import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  I18N_STRINGS,
  POPULAR_EXPLORE_CATEGORIES,
  TANZANIA_REGIONS,
  type CreatorProfile,
  type CustomerProfile,
  type DirectoryProfessionalResult,
  type DiscoveryFeedResponse,
  type LanguageCode,
} from '@itafute/shared';
import {
  getApiBaseUrl,
  itafuteApi,
  setCustomApiBaseUrl,
  type ListingWithSeller,
} from '../api/client';
import { creatorApi } from '../api/creatorClient';
import { CreatorProfileModal } from '../components/CreatorProfileModal';
import { DiscoveryFeedSection } from '../components/DiscoveryFeedSection';
import { ListingCard } from '../components/ListingCard';
import { ServiceProviderProfileModal } from '../components/ServiceProviderProfileModal';
import { TOKENS } from '../theme/tokens';

interface HomeScreenProps {
  lang: LanguageCode;
  customer?: CustomerProfile | null;
  onSelectListing: (item: ListingWithSeller) => void;
  onOpenHii: () => void;
  onOpenVisual: () => void;
  onOpenCreators?: () => void;
  onOpenDirectory?: () => void;
  onOpenShop?: (sellerId: string) => void;
  onBookService?: (offer: ListingWithSeller) => void;
  onStartRequest: (prefill: { descriptionText: string; district?: string }) => void;
}

export function HomeScreen({
  lang,
  customer,
  onSelectListing,
  onOpenHii,
  onOpenVisual,
  onOpenCreators,
  onOpenDirectory,
  onOpenShop,
  onBookService,
  onStartRequest,
}: HomeScreenProps) {
  const t = I18N_STRINGS[lang];
  const [searchText, setSearchText] = useState('');
  const [district, setDistrict] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [bannerIdx, setBannerIdx] = useState(0);
  const [sort, setSort] = useState<'recommended' | 'price_asc' | 'price_desc'>('recommended');
  const [results, setResults] = useState<ListingWithSeller[]>([]);
  const [discoveryFeed, setDiscoveryFeed] = useState<DiscoveryFeedResponse | null>(null);
  const [trendingCreators, setTrendingCreators] = useState<CreatorProfile[]>([]);
  const [selectedCreatorProfile, setSelectedCreatorProfile] = useState<CreatorProfile | null>(null);
  const [serviceProviders, setServiceProviders] = useState<DirectoryProfessionalResult[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [recentCategories, setRecentCategories] = useState<string[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [recentBrands, setRecentBrands] = useState<string[]>([]);

  useEffect(() => {
    creatorApi
      .listCreators({ sort: 'featured' })
      .then((res) => setTrendingCreators(res.creators.slice(0, 6)))
      .catch(() => {});
  }, []);

  function handleSelectListingWithTaste(item: ListingWithSeller) {
    const cat = item.listing.categoryId?.toLowerCase();
    if (cat && cat !== 'general') {
      setRecentCategories((prev) => [cat, ...prev.filter((c) => c !== cat)].slice(0, 5));
    }
    const brand = item.listing.brand?.trim().toLowerCase();
    if (brand) {
      setRecentBrands((prev) => [brand, ...prev.filter((b) => b !== brand)].slice(0, 5));
    }
    onSelectListing(item);
  }

  // Build dynamic spotlight slides from live trending/sponsored/search listings
  const dynamicSlides = React.useMemo(() => {
    const pool: ListingWithSeller[] = [
      ...(discoveryFeed?.sponsoredProducts ?? []),
      ...(discoveryFeed?.trendingProducts ?? []),
      ...(discoveryFeed?.newFromConnectedShops ?? []),
      ...results,
    ];
    const seen = new Set<string>();
    const unique: ListingWithSeller[] = [];
    for (const item of pool) {
      if (seen.has(item.listing.id)) continue;
      if (!item.listing.imageUrls[0]) continue;
      seen.add(item.listing.id);
      unique.push(item);
      if (unique.length >= 5) break;
    }
    return unique;
  }, [discoveryFeed, results]);

  // Auto-advance the dynamic hero spotlight every 4.5 seconds
  useEffect(() => {
    const total = dynamicSlides.length > 0 ? dynamicSlides.length : 3;
    if (total <= 1) return;
    const id = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % total);
    }, 4500);
    return () => clearInterval(id);
  }, [dynamicSlides.length]);
  const [sourcesSearched, setSourcesSearched] = useState<string[]>([]);
  const [exactOnly, setExactOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [editingApi, setEditingApi] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());

  const loadListings = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setOffline(false);

      try {
        const trimmedQ = searchText.trim();
        if (trimmedQ.length >= 3) {
          setRecentQueries((prev) => [trimmedQ, ...prev.filter((x) => x !== trimmedQ)].slice(0, 5));
        }
        const [data, feed, crtRes, proRes] = await Promise.all([
          itafuteApi.searchListings({
            q: searchText,
            district: district || undefined,
            category: category || undefined,
            sort,
            recentCategories,
            recentQueries,
            recentBrands,
            registeredOnly: searchText.trim().length === 0,
          }),
          searchText.trim().length === 0 && !category
            ? itafuteApi
                .getDiscoveryFeed({
                  district: district || undefined,
                  recentCategories,
                  recentQueries,
                  recentBrands,
                })
                .catch(() => null)
            : Promise.resolve(null),
          creatorApi.listCreators({ sort: 'featured' }).catch(() => null),
          itafuteApi
            .searchProfessionals({
              region: district || undefined,
              scope: district ? 'region' : 'nationwide',
            })
            .catch(() => null),
        ]);
        setResults(data.results);
        if (feed) setDiscoveryFeed(feed);
        if (crtRes) setTrendingCreators(crtRes.creators.slice(0, 6));
        if (proRes) setServiceProviders(proRes.professionals.slice(0, 10));
        setSourcesSearched(data.sourcesSearched ?? []);
      } catch {
        setOffline(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [searchText, district, category, sort, recentCategories, recentQueries, recentBrands],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadListings();
    }, 650);
    return () => clearTimeout(timer);
  }, [loadListings]);

  function handleSaveApiUrl() {
    setCustomApiBaseUrl(apiUrlInput);
    setEditingApi(false);
    loadListings();
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadListings(true)}
          tintColor={TOKENS.color.accent}
        />
      }
    >
      {/* Classic Centered Tagline */}
      <View style={styles.heroHeader}>
        <Text style={styles.heroHeadline}>
          {lang === 'sw' ? 'Nunua · Gundua · Ungana' : 'Shop · Discover · Connect'}
        </Text>
        <Text style={styles.heroSub}>
          {lang === 'sw'
            ? 'Bidhaa, maduka na biashara za Tanzania mahali pamoja.'
            : 'Products, shops and local businesses all in one place.'}
        </Text>
      </View>

      {/* Clean Floating Search Pill with Inline Visual Scan */}
      <View style={styles.searchRow}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={19} color="#0F172A" />
          <TextInput
            style={styles.searchInput}
            value={searchText}
            onChangeText={setSearchText}
            placeholder={lang === 'sw' ? 'Tafuta bidhaa, maduka...' : 'Search for products, shops...'}
            placeholderTextColor="#64748B"
            returnKeyType="search"
            onSubmitEditing={() => loadListings()}
          />
          {searchText.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchText('')} style={styles.iconBtn}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onOpenVisual} style={styles.iconBtn} activeOpacity={0.7}>
              <Ionicons name="scan-outline" size={20} color="#0F172A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Dynamic Auto-Sliding Spotlight Banner (Live Registered Shop Products + Dynamic Fallback Carousel) */}
      <View style={styles.bannerWrap}>
        {dynamicSlides.length > 0 ? (
          (() => {
            const activeIdx = bannerIdx % dynamicSlides.length;
            const item = dynamicSlides[activeIdx];
            const isSponsored = Boolean(item.listing.isSponsored);
            return (
              <>
                <TouchableOpacity
                  style={styles.promoBanner}
                  onPress={() => handleSelectListingWithTaste(item)}
                  activeOpacity={0.9}
                >
                  <View style={styles.promoLeft}>
                    <View style={{ gap: 6 }}>
                      <View style={styles.promoTag}>
                        <Text style={styles.promoTagText}>
                          {isSponsored
                            ? lang === 'sw'
                              ? 'Tangazo'
                              : 'Sponsored'
                            : lang === 'sw'
                              ? 'Inayovuma Sasa'
                              : 'Trending Live'}
                        </Text>
                      </View>
                      <Text style={styles.promoHeadline} numberOfLines={2}>
                        {item.listing.title}
                      </Text>
                      <Text style={styles.promoMeta} numberOfLines={1}>
                        {item.seller.shopName} · {item.seller.district}
                      </Text>
                    </View>
                    <View style={styles.promoCta}>
                      <Text style={styles.promoCtaText}>
                        {item.listing.basePriceTzs > 0
                          ? `TZS ${item.listing.basePriceTzs.toLocaleString('en-US')}`
                          : lang === 'sw'
                            ? 'Tazama Sasa'
                            : 'View Deal'}
                      </Text>
                      <Ionicons name="arrow-forward" size={14} color="#0F172A" />
                    </View>
                  </View>
                  <Image
                    source={{ uri: item.listing.imageUrls[0] }}
                    style={styles.promoImage}
                    resizeMode="cover"
                  />
                </TouchableOpacity>

                {dynamicSlides.length > 1 ? (
                  <View style={styles.dotsRow}>
                    {dynamicSlides.map((slideItem, idx) => (
                      <TouchableOpacity
                        key={slideItem.listing.id}
                        onPress={() => setBannerIdx(idx)}
                        style={[styles.dot, activeIdx === idx && styles.dotActive]}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      />
                    ))}
                  </View>
                ) : null}
              </>
            );
          })()
        ) : (
          (() => {
            const fallbackSlides = [
              {
                tag: lang === 'sw' ? 'ITAFUTE · TANZANIA' : 'ITAFUTE · TANZANIA',
                headline: lang === 'sw' ? 'Tafuta Bidhaa & Maduka Halisi' : 'Find Products from Verified Shops',
                meta: lang === 'sw' ? 'Linganisha bei na agiza na ITAFUTE Boda' : 'Compare real prices & order with ITAFUTE Boda',
                cta: lang === 'sw' ? 'Tafuta Sasa' : 'Search Now',
                image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400&q=80',
                onPress: onOpenHii,
              },
              {
                tag: lang === 'sw' ? 'CREATORS & REELS' : 'CREATORS & REELS',
                headline: lang === 'sw' ? 'Gundua Creators & Reels za Maduka' : 'Discover Creators & Shop Reels',
                meta: lang === 'sw' ? 'Tazama video za bidhaa kutoka mikoa yote' : 'Watch product videos across Tanzania',
                cta: lang === 'sw' ? 'Fungua Gundua' : 'Explore Reels',
                image: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=400&q=80',
                onPress: onOpenCreators ?? onOpenHii,
              },
              {
                tag: lang === 'sw' ? 'TAFUTA KWA PICHA' : 'VISUAL SEARCH',
                headline: lang === 'sw' ? 'Piga Picha Bidhaa Unayotaka' : 'Snap a Photo to Find Any Item',
                meta: lang === 'sw' ? 'AI inalinganisha na maduka ya Tanzania' : 'AI matches your photo across Tanzanian shops',
                cta: lang === 'sw' ? 'Scan Picha' : 'Scan Photo',
                image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=400&q=80',
                onPress: onOpenVisual,
              },
            ];
            const idx = bannerIdx % fallbackSlides.length;
            const slide = fallbackSlides[idx];
            return (
              <>
                <TouchableOpacity
                  style={styles.promoBanner}
                  onPress={slide.onPress}
                  activeOpacity={0.9}
                >
                  <View style={styles.promoLeft}>
                    <View style={{ gap: 6 }}>
                      <View style={styles.promoTag}>
                        <Text style={styles.promoTagText}>{slide.tag}</Text>
                      </View>
                      <Text style={styles.promoHeadline} numberOfLines={2}>
                        {slide.headline}
                      </Text>
                      <Text style={styles.promoMeta} numberOfLines={1}>
                        {slide.meta}
                      </Text>
                    </View>
                    <View style={styles.promoCta}>
                      <Text style={styles.promoCtaText}>{slide.cta}</Text>
                      <Ionicons name="arrow-forward" size={14} color="#0F172A" />
                    </View>
                  </View>
                  <Image source={{ uri: slide.image }} style={styles.promoImage} resizeMode="cover" />
                </TouchableOpacity>
                <View style={styles.dotsRow}>
                  {fallbackSlides.map((s, i) => (
                    <TouchableOpacity
                      key={s.tag}
                      onPress={() => setBannerIdx(i)}
                      style={[styles.dot, idx === i && styles.dotActive]}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    />
                  ))}
                </View>
              </>
            );
          })()
        )}
      </View>

      {/* Popular Categories Visual Strip (Products & Tanzania Services unified in one section) */}
      <View style={styles.filtersGroup}>
        <View style={styles.popCatHeader}>
          <Text style={styles.popCatTitle}>
            {lang === 'sw' ? 'Kategoria Maarufu' : 'Popular Categories'}
          </Text>
          {category ? (
            <TouchableOpacity onPress={() => setCategory('')} activeOpacity={0.75}>
              <Text style={styles.seeAllLink}>{lang === 'sw' ? 'Onyesha zote' : 'See All'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.popCatRow}>
          {POPULAR_EXPLORE_CATEGORIES.map((c) => {
            const active = category === c.id;
            const isSvc = c.vertical === 'service';
            return (
              <TouchableOpacity
                key={c.id}
                style={[
                  styles.popCatCard,
                  { backgroundColor: c.bg },
                  active && (isSvc ? styles.popCatCardServiceActive : styles.popCatCardActive),
                ]}
                onPress={() => {
                  const next = active ? '' : c.id;
                  setCategory(next);
                  if (next && !isSvc) {
                    setRecentCategories((prev) =>
                      prev.includes(next) ? prev : [next, ...prev].slice(0, 4),
                    );
                  }
                }}
                activeOpacity={0.82}
              >
                {isSvc ? (
                  <View style={styles.popCatSvcPill}>
                    <Text style={styles.popCatSvcPillText}>
                      {lang === 'sw' ? 'Huduma' : 'Service'}
                    </Text>
                  </View>
                ) : null}
                <Image source={{ uri: c.imageUrl }} style={styles.popCatImg} resizeMode="cover" />
                <Text
                  style={[
                    styles.popCatLabel,
                    active && (isSvc ? { color: '#6D28D9', fontWeight: '700' } : styles.popCatLabelActive),
                  ]}
                  numberOfLines={2}
                >
                  {lang === 'sw' ? c.labelSw : c.labelEn}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <TouchableOpacity
            style={[styles.districtTab, district === '' && styles.districtTabActive]}
            onPress={() => setDistrict('')}
            activeOpacity={0.75}
          >
            <Text style={[styles.districtText, district === '' && styles.districtTextActive]}>
              {lang === 'sw' ? 'Mikoa Yote' : 'All Regions'}
            </Text>
          </TouchableOpacity>
          {TANZANIA_REGIONS.map((d) => {
            const active = district === d;
            return (
              <TouchableOpacity
                key={d}
                style={[styles.districtTab, active && styles.districtTabActive]}
                onPress={() => setDistrict(active ? '' : d)}
                activeOpacity={0.75}
              >
                <Text style={[styles.districtText, active && styles.districtTextActive]}>{d}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Service Providers & Fundis Profile Section (Real Registered Providers Only, styled like Creators) */}
      {onOpenDirectory && !searchText.trim() ? (
        <View style={styles.creatorsHomeWrap}>
          <View style={styles.popCatHeader}>
            <Text style={styles.popCatTitle}>
              {lang === 'sw' ? 'Wataalamu & Mafundi' : 'Service Providers & Fundis'}
            </Text>
            <TouchableOpacity onPress={onOpenDirectory} activeOpacity={0.7}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: '#111827' }}>
                {lang === 'sw' ? 'Tazama Wote →' : 'See All →'}
              </Text>
            </TouchableOpacity>
          </View>

          {serviceProviders.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.creatorsAvatarRow}
            >
              {serviceProviders.map((pro) => {
                const { seller, professions, locationMatchLabel } = pro;
                const initials = seller.shopName.slice(0, 2).toUpperCase();
                const primaryProf = professions[0]
                  ? lang === 'sw'
                    ? professions[0].nameSw
                    : professions[0].nameEn
                  : lang === 'sw'
                    ? 'Mtoa Huduma'
                    : 'Provider';
                return (
                  <TouchableOpacity
                    key={seller.id}
                    style={styles.providerProfileTile}
                    onPress={() => setSelectedProviderId(seller.id)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.providerAvatarRing}>
                      {seller.avatarUrl ? (
                        <Image source={{ uri: seller.avatarUrl }} style={styles.creatorAvatarImg} />
                      ) : (
                        <View
                          style={[
                            styles.creatorAvatarImg,
                            { backgroundColor: '#111827', alignItems: 'center', justifyContent: 'center' },
                          ]}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>
                            {initials}
                          </Text>
                        </View>
                      )}
                      {seller.verificationStatus === 'verified' ? (
                        <View style={styles.providerVerifyDot}>
                          <Ionicons name="checkmark" size={9} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.creatorTileHandle} numberOfLines={1}>
                      {seller.shopName}
                    </Text>
                    <Text style={styles.creatorTileFollowers} numberOfLines={1}>
                      {primaryProf}
                    </Text>
                    <Text style={styles.providerLocMini} numberOfLines={1}>
                      {locationMatchLabel || seller.district}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <TouchableOpacity
              style={styles.directoryEntryCard}
              onPress={onOpenDirectory}
              activeOpacity={0.8}
            >
              <View style={styles.directoryEntryIcon}>
                <Ionicons name="construct-outline" size={20} color="#111827" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.directoryEntryTitle}>
                  {lang === 'sw' ? 'Tafuta kwa Tatizo au Huduma' : 'Browse by Problem or Category'}
                </Text>
                <Text style={styles.directoryEntrySub} numberOfLines={1}>
                  {lang === 'sw'
                    ? 'Wataalamu halisi waliosajiliwa wataonekana hapa'
                    : 'Registered pros & fundis appear here as they join'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#6B7280" />
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Instagram-Style Creator & Reels Discovery Section (Real Joined Creators & Shops Only) */}
      {onOpenCreators && !searchText.trim() ? (
        <View style={styles.creatorsHomeWrap}>
          <View style={styles.popCatHeader}>
            <Text style={styles.popCatTitle}>
              {lang === 'sw' ? 'Gundua Creators & Reels' : 'Discover Creators & Reels'}
            </Text>
            <TouchableOpacity onPress={onOpenCreators} activeOpacity={0.7}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: '#6D28D9' }}>
                {lang === 'sw' ? 'Tazama Wote →' : 'Explore All →'}
              </Text>
            </TouchableOpacity>
          </View>

          {trendingCreators.length > 0 ? (
            <>
              {/* Instagram-Style Story Rings */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.creatorsAvatarRow}
              >
                {trendingCreators.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={styles.creatorAvatarTile}
                    onPress={() => setSelectedCreatorProfile(c)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.creatorAvatarRing}>
                      {c.avatarUrl ? (
                        <Image source={{ uri: c.avatarUrl }} style={styles.creatorAvatarImg} />
                      ) : (
                        <View
                          style={[
                            styles.creatorAvatarImg,
                            { backgroundColor: '#6D28D9', alignItems: 'center', justifyContent: 'center' },
                          ]}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800' }}>
                            {c.displayName.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      {c.verificationStatus === 'verified' ? (
                        <View style={styles.creatorVerifyDot}>
                          <Ionicons name="checkmark" size={9} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.creatorTileHandle} numberOfLines={1}>
                      {c.handle}
                    </Text>
                    <Text style={styles.creatorTileFollowers}>{c.location}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Instagram-Style 3-Column Visual Discovery Grid */}
              <View style={styles.igDiscoverGrid}>
                {trendingCreators.slice(0, 6).map((c) => (
                  <TouchableOpacity
                    key={`grid-${c.id}`}
                    style={styles.igDiscoverTile}
                    onPress={() => setSelectedCreatorProfile(c)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{
                        uri: c.portfolio[0]?.thumbnailUrl || c.coverImageUrl || c.avatarUrl,
                      }}
                      style={styles.igDiscoverImg}
                    />
                    <View style={styles.igDiscoverOverlay}>
                      <Text style={styles.igDiscoverHandle} numberOfLines={1}>
                        {c.handle}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : (
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 13,
                borderRadius: 14,
                backgroundColor: '#F8FAFC',
                borderWidth: 1,
                borderColor: '#E2E8F0',
              }}
              onPress={onOpenCreators}
              activeOpacity={0.85}
            >
              <Ionicons name="play-circle-outline" size={22} color="#6D28D9" />
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: '#0F172A' }}>
                {lang === 'sw'
                  ? 'Tazama Reels za maduka, video za creators na bidhaa mpya'
                  : 'Watch seller Reels, creator videos & shoppable finds'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Connection Troubleshooter (only when unreachable) */}
      {offline ? (
        <View style={styles.offlineCard}>
          <View style={styles.offlineTop}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.offlineTitle}>{t.offlineBanner}</Text>
              <Text style={styles.offlineUrl}>{getApiBaseUrl()}</Text>
            </View>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadListings()} activeOpacity={0.8}>
              <Text style={styles.retryText}>{t.retry}</Text>
            </TouchableOpacity>
          </View>

          {editingApi ? (
            <View style={styles.apiEditRow}>
              <TextInput
                style={styles.apiInput}
                value={apiUrlInput}
                onChangeText={setApiUrlInput}
                placeholder="http://192.168.1.135:4000"
                placeholderTextColor={TOKENS.color.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.saveApiBtn} onPress={handleSaveApiUrl} activeOpacity={0.8}>
                <Text style={styles.saveApiText}>Save</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setEditingApi(true)} activeOpacity={0.75}>
              <Text style={styles.editLink}>Edit API address</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Automatic Shopping Discovery Feed (when browsing without an active text query) */}
      {!loading && searchText.trim().length === 0 && !category && discoveryFeed ? (
        <DiscoveryFeedSection
          feed={discoveryFeed}
          lang={lang}
          onSelectListing={handleSelectListingWithTaste}
          onSelectCategory={(cat) => {
            setCategory(cat);
            setRecentCategories((prev) => (prev.includes(cat) ? prev : [cat, ...prev].slice(0, 4)));
          }}
        />
      ) : null}

      {/* Section Header + Exact / Similar Toggle + Sort */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleGroup}>
          <Text style={styles.sectionTitle}>{t.featuredShops}</Text>
          <Text style={styles.sectionCount}>
            {searchText.trim().length > 0
              ? exactOnly
                ? results.filter((r) => r.listing.matchTier === 'exact').length
                : results.filter((r) => r.listing.matchTier !== 'exact').length
              : results.length}
          </Text>
        </View>

        <View style={styles.headerControls}>
          {searchText.trim().length > 0 && results.length > 0 ? (
            <TouchableOpacity
              style={[styles.exactBtn, exactOnly && styles.exactBtnActive]}
              onPress={() => setExactOnly((v) => !v)}
              activeOpacity={0.75}
            >
              <Text style={[styles.exactBtnText, exactOnly && styles.exactBtnTextActive]}>
                {exactOnly
                  ? lang === 'sw'
                    ? `Hasa (${results.filter((r) => r.listing.matchTier === 'exact').length})`
                    : `Exact (${results.filter((r) => r.listing.matchTier === 'exact').length})`
                  : lang === 'sw'
                    ? `Karibu (${results.filter((r) => r.listing.matchTier !== 'exact').length})`
                    : `Similar (${results.filter((r) => r.listing.matchTier !== 'exact').length})`}
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.sortBtn}
            onPress={() =>
              setSort((prev) =>
                prev === 'recommended' ? 'price_asc' : prev === 'price_asc' ? 'price_desc' : 'recommended',
              )
            }
            activeOpacity={0.75}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={TOKENS.color.textSecondary} />
            <Text style={styles.sortText}>
              {sort === 'recommended'
                ? lang === 'sw'
                  ? 'Kwa ladha yako'
                  : 'For you'
                : sort === 'price_asc'
                  ? t.sortLowest
                  : t.sortHighest}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {sourcesSearched.length > 0 ? (
        <Text style={styles.sourcesLine}>
          {lang === 'sw' ? 'Vyanzo: ' : 'Live sources: '}
          {sourcesSearched.join(' · ')}
        </Text>
      ) : null}

      {/* Listings Feed */}
      {loading ? (
        <ActivityIndicator size="small" color={TOKENS.color.accent} style={{ marginVertical: TOKENS.space[8] }} />
      ) : results.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>
            {lang === 'sw' ? 'Hakuna bidhaa zilizoorodheshwa bado' : 'No shop listings added yet'}
          </Text>
          <Text style={styles.emptyText}>
            {lang === 'sw'
              ? 'Tumia ITAFUTE HII au piga picha ya bidhaa kupata ushauri wa bei na maeneo ya Dar es Salaam papo hapo'
              : 'Use ITAFUTE HII or scan a photo for real-time Dar es Salaam pricing and market guidance'}
          </Text>
          <View style={styles.emptyActions}>
            <TouchableOpacity style={styles.emptyCta} onPress={onOpenHii} activeOpacity={0.8}>
              <Text style={styles.emptyCtaText}>{t.hiiTitle}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.emptySecondary} onPress={onOpenVisual} activeOpacity={0.8}>
              <Text style={styles.emptySecondaryText}>{t.imageSearch}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (() => {
        // Deduplicate: hide items already shown inside discoveryFeed shelves above when browsing
        const shownInFeedIds = new Set<string>();
        if (searchText.trim().length === 0 && !category && discoveryFeed) {
          for (const x of [
            ...discoveryFeed.sponsoredProducts,
            ...discoveryFeed.newFromConnectedShops,
            ...discoveryFeed.trendingProducts,
            ...discoveryFeed.categorySpotlights.fashion,
            ...discoveryFeed.categorySpotlights.beauty,
            ...discoveryFeed.categorySpotlights.electronics,
            ...discoveryFeed.categorySpotlights.home,
            ...discoveryFeed.personalizedForYou,
          ]) {
            shownInFeedIds.add(x.listing.id);
          }
        }
        const rawList =
          searchText.trim().length > 0
            ? exactOnly
              ? results.filter((r) => r.listing.matchTier === 'exact')
              : results.filter((r) => r.listing.matchTier !== 'exact')
            : results.filter((r) => !shownInFeedIds.has(r.listing.id));

        if (rawList.length === 0) return null;
        return (
          <View style={styles.list}>
            {rawList.map((item) => (
              <ListingCard
                key={item.listing.id}
                listing={item.listing}
                seller={item.seller}
                lang={lang}
                onPress={() => handleSelectListingWithTaste(item)}
                onOpenShop={onOpenShop}
              />
            ))}
          </View>
        );
      })()}
      <CreatorProfileModal
        visible={selectedCreatorProfile !== null}
        creator={selectedCreatorProfile}
        customer={customer}
        lang={lang}
        onClose={() => setSelectedCreatorProfile(null)}
      />
      <ServiceProviderProfileModal
        visible={selectedProviderId !== null}
        sellerId={selectedProviderId}
        customer={customer}
        lang={lang}
        onClose={() => setSelectedProviderId(null)}
        onBookService={(offer) => {
          if (onBookService) onBookService(offer);
          else onSelectListing(offer);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TOKENS.color.white,
  },
  content: {
    paddingHorizontal: TOKENS.space[5],
    paddingTop: TOKENS.space[3],
    gap: 18,
    paddingBottom: TOKENS.space[12],
  },
  heroHeader: {
    alignItems: 'center',
    gap: 4,
    paddingTop: 2,
  },
  heroHeadline: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#0F172A',
    textAlign: 'center',
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
    textAlign: 'center',
  },
  quickTileRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 16,
    gap: 5,
  },
  quickTileLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0F172A',
  },
  bannerWrap: {
    gap: 10,
  },
  promoBanner: {
    flexDirection: 'row',
    backgroundColor: '#1340A8',
    borderRadius: 20,
    overflow: 'hidden',
    minHeight: 148,
    shadowColor: '#1340A8',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  promoLeft: {
    flex: 1,
    padding: 18,
    justifyContent: 'space-between',
    gap: 12,
  },
  promoTag: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  promoTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  promoHeadline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  promoMeta: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  promoCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  promoCtaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  promoImage: {
    width: 132,
    height: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#1D4ED8',
  },
  popCatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  popCatTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: '#0F172A',
  },
  seeAllLink: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  popCatRow: {
    gap: 10,
    paddingVertical: 2,
  },
  popCatCard: {
    width: 96,
    borderRadius: 16,
    padding: 8,
    alignItems: 'center',
    gap: 7,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  popCatCardActive: {
    borderColor: '#1D4ED8',
  },
  popCatImg: {
    width: 76,
    height: 62,
    borderRadius: 11,
  },
  popCatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
  },
  popCatLabelActive: {
    color: '#1D4ED8',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchBar: {
    flex: 1,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingLeft: 16,
    paddingRight: 10,
    gap: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400',
    color: '#111111',
    paddingVertical: 0,
  },
  searchHintSub: {
    fontSize: 12,
    lineHeight: 15,
    color: TOKENS.color.textMuted,
    marginTop: 1,
  },
  scanCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: TOKENS.color.white,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  searchDivider: {
    width: 1,
    height: 20,
    backgroundColor: TOKENS.color.hairline,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#5B21B6',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#5B21B6',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  hiiIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiiCtaPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  hiiCtaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5B21B6',
  },
  hiiCopy: {
    flex: 1,
    gap: 2,
  },
  hiiTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  hiiSub: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  filtersGroup: {
    gap: TOKENS.space[2],
  },
  filterRow: {
    gap: TOKENS.space[2],
  },
  filterTab: {
    height: 36,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  airbnbCatRow: {
    gap: TOKENS.space[5],
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
  },
  airbnbCatItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingTop: 4,
    minWidth: 54,
  },
  airbnbCatLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  airbnbCatLabelActive: {
    color: TOKENS.color.textPrimary,
    fontWeight: '600',
  },
  airbnbCatBar: {
    height: 2.5,
    width: '100%',
    borderRadius: 2,
    backgroundColor: 'transparent',
    marginTop: 3,
  },
  airbnbCatBarActive: {
    backgroundColor: '#111111',
  },
  filterTabActive: {
    backgroundColor: TOKENS.color.textPrimary,
    borderColor: TOKENS.color.textPrimary,
  },
  filterText: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  filterTextActive: {
    color: TOKENS.color.white,
  },
  districtTab: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: TOKENS.color.white,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtTabActive: {
    backgroundColor: TOKENS.color.textPrimary,
    borderColor: TOKENS.color.textPrimary,
  },
  districtText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  districtTextActive: {
    color: TOKENS.color.white,
    fontWeight: '600',
  },
  offlineCard: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    gap: TOKENS.space[3],
  },
  offlineTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[3],
  },
  offlineTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.negative,
  },
  offlineUrl: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    color: TOKENS.color.textMuted,
  },
  retryBtn: {
    height: 36,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    color: TOKENS.color.white,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
  },
  editLink: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.accent,
  },
  apiEditRow: {
    flexDirection: 'row',
    gap: TOKENS.space[2],
  },
  apiInput: {
    flex: 1,
    height: 40,
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.control,
    paddingHorizontal: TOKENS.space[3],
    fontSize: 13,
    fontFamily: TOKENS.type.mono,
    color: TOKENS.color.textPrimary,
  },
  saveApiBtn: {
    height: 40,
    paddingHorizontal: TOKENS.space[4],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveApiText: {
    color: TOKENS.color.white,
    fontSize: 13,
    fontWeight: '500',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: TOKENS.space[2],
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: TOKENS.space[2],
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
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
    height: 32,
    paddingHorizontal: TOKENS.space[2],
    borderRadius: TOKENS.radius.tag,
  },
  sortText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  exactBtn: {
    height: 32,
    paddingHorizontal: TOKENS.space[2],
    borderRadius: TOKENS.radius.tag,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exactBtnActive: {
    backgroundColor: TOKENS.color.accentSoft,
    borderWidth: 1,
    borderColor: TOKENS.color.accent,
  },
  exactBtnText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  exactBtnTextActive: {
    color: TOKENS.color.accent,
  },
  socialBlock: {
    gap: TOKENS.space[2],
  },
  socialHeader: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  socialCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    overflow: 'hidden',
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[3],
    padding: TOKENS.space[3],
  },
  socialRowBorder: {
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  socialTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  socialSub: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  sourcesLine: {
    fontSize: 11,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
    marginTop: -TOKENS.space[2],
  },
  list: {
    gap: TOKENS.space[4],
  },
  emptyBox: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[5],
    gap: TOKENS.space[3],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: TOKENS.space[2],
    marginTop: TOKENS.space[1],
  },
  emptyCta: {
    flex: 1,
    height: 44,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  emptySecondary: {
    flex: 1,
    height: 44,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySecondaryText: {
    color: TOKENS.color.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  creatorsHomeWrap: {
    paddingHorizontal: TOKENS.space[4],
    marginBottom: TOKENS.space[4],
    gap: 14,
  },
  directoryEntryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  providerProfileTile: {
    width: 88,
    alignItems: 'center',
    gap: 3,
  },
  providerAvatarRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    padding: 2,
    borderWidth: 1.5,
    borderColor: '#111827',
    position: 'relative',
  },
  providerVerifyDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#111827',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerLocMini: {
    fontSize: 9.5,
    color: '#9CA3AF',
  },
  directoryEntryIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F7F7F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  directoryEntryTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#111827',
  },
  directoryEntrySub: {
    fontSize: 12.5,
    color: '#6B7280',
  },
  creatorsPromoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#5B21B6',
    borderRadius: 18,
    padding: 16,
  },
  creatorsPromoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  creatorsPromoSub: {
    fontSize: 12,
    lineHeight: 17,
    color: '#EDE9FE',
  },
  creatorsPromoPill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  creatorsPromoPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5B21B6',
  },
  creatorsPromoIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorsAvatarRow: {
    gap: 14,
    paddingRight: 16,
  },
  creatorAvatarTile: {
    width: 78,
    alignItems: 'center',
    gap: 4,
  },
  creatorAvatarRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    padding: 2,
    borderWidth: 2,
    borderColor: '#7C3AED',
    position: 'relative',
  },
  creatorAvatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
    backgroundColor: '#E2E8F0',
  },
  creatorVerifyDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#6D28D9',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorTileHandle: {
    fontSize: 11,
    fontWeight: '700',
    color: TOKENS.color.textPrimary,
  },
  creatorTileFollowers: {
    fontSize: 10,
    color: TOKENS.color.textSecondary,
  },
  igDiscoverGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  igDiscoverTile: {
    width: '31.8%',
    aspectRatio: 0.85,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  igDiscoverImg: {
    width: '100%',
    height: '100%',
  },
  igDiscoverOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 6,
    paddingVertical: 5,
    backgroundColor: 'rgba(15,23,42,0.58)',
  },
  igDiscoverHandle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  verticalSwitchTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    marginHorizontal: 20,
    marginTop: 12,
    gap: 4,
  },
  verticalSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 999,
  },
  verticalSwitchBtnProduct: {
    backgroundColor: '#1D4ED8',
  },
  verticalSwitchBtnService: {
    backgroundColor: '#6D28D9',
  },
  verticalSwitchText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  verticalSwitchTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  popCat3dIcon: {
    width: 54,
    height: 54,
    marginVertical: 2,
  },
  popCatCardServiceActive: {
    borderColor: '#6D28D9',
    borderWidth: 1.8,
  },
  popCatSvcPill: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(109, 40, 217, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    zIndex: 2,
  },
  popCatSvcPillText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
});
