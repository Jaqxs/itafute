import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  Platform,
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
  getCategoryLabel,
  type CustomerProfile,
  type InstagramMediaItem,
  type LanguageCode,
  type ProductListing,
  type ProviderReview,
  type SellerProfile,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { formatTzs, getColorHex, getTotalPriceTzs } from '../utils/format';
import {
  getFollowedShopIds,
  getStableFollowerKey,
  setShopFollowedLocal,
} from '../utils/localPersistence';

type StorefrontTab = 'all' | 'products' | 'services' | 'reviews' | 'about';
type ProductSort = 'featured' | 'price_asc' | 'price_desc';

interface ShopProfileModalProps {
  visible: boolean;
  sellerId: string | null;
  customer?: CustomerProfile | null;
  lang: LanguageCode;
  cartCount?: number;
  onClose: () => void;
  onCheckoutOffer: (offer: ListingWithSeller) => void;
  onAddToCart?: (offer: ListingWithSeller) => void;
  onOpenCart?: () => void;
  onBookService: (offer: ListingWithSeller) => void;
  onFollowChanged?: () => void;
}

const INK = '#0B1F45';
const ORANGE = '#D24400';
const ORANGE_SOFT = '#FFF4EE';
const PEACH = '#FAF0E8';
const BODY = '#374151';
const MUTED = '#64748B';
const LINE = '#E5E7EB';
const SOFT = '#FAF0E8';
const CARD_WIDTH = (Dimensions.get('window').width - 40 - 12) / 2;

export function ShopProfileModal({
  visible,
  sellerId,
  customer,
  lang,
  cartCount = 0,
  onClose,
  onCheckoutOffer,
  onAddToCart,
  onOpenCart,
  onBookService,
  onFollowChanged,
}: ShopProfileModalProps) {
  const sw = lang === 'sw';
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [products, setProducts] = useState<ProductListing[]>([]);
  const [services, setServices] = useState<ProductListing[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<ProductListing[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; count: number }>>([]);
  const [reviews, setReviews] = useState<ProviderReview[]>([]);
  const [reels, setReels] = useState<InstagramMediaItem[]>([]);
  const [ordersCompleted, setOrdersCompleted] = useState(0);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<StorefrontTab>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [sortMode, setSortMode] = useState<ProductSort>('featured');

  // In-Store Product Quick-View Sheet
  const [previewProduct, setPreviewProduct] = useState<ProductListing | null>(null);
  const [previewImgIdx, setPreviewImgIdx] = useState(0);

  // Fullscreen portfolio / reel image lightbox
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  // Customer Review Form
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewName, setReviewName] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const followerKey = getStableFollowerKey(customer);

  const loadStorefront = useCallback(
    async (isRefresh = false) => {
      if (!sellerId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await itafuteApi.getSellerStorefront(sellerId, followerKey);
        setSeller(data.seller);
        setProducts(data.products);
        setServices(data.services);
        setFeaturedProducts(data.featuredProducts ?? data.products.slice(0, 6));
        setCategories(data.categories ?? []);
        setReviews(data.reviews ?? []);
        setReels(data.reels ?? []);
        const localFollowed = getFollowedShopIds().includes(sellerId);
        setIsFollowing(Boolean(data.isFollowing || localFollowed));
        setFollowersCount(
          data.stats?.followersCount ??
            data.seller.itafuteFollowersCount ??
            (localFollowed ? 1 : 0),
        );
        setOrdersCompleted(data.stats?.totalOrdersCompleted ?? 0);
      } catch {
        setSeller(null);
        setProducts([]);
        setServices([]);
        setFeaturedProducts([]);
        setCategories([]);
        setReviews([]);
        setReels([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sellerId, followerKey],
  );

  useEffect(() => {
    if (visible && sellerId) {
      setActiveTab('all');
      setSearchText('');
      setSelectedCategory('');
      setSortMode('featured');
      setPreviewProduct(null);
      setReviewFormOpen(false);
      setReviewName(customer?.fullName ?? '');
      setIsFollowing(getFollowedShopIds().includes(sellerId));
      void loadStorefront();
    }
  }, [visible, sellerId]);

  const filteredProducts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    let list = products.filter((p) => {
      if (selectedCategory && p.categoryId !== selectedCategory) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.brand ?? ''} ${p.categoryId} ${p.colors.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortMode === 'price_asc') {
      list = [...list].sort((a, b) => a.basePriceTzs - b.basePriceTzs);
    } else if (sortMode === 'price_desc') {
      list = [...list].sort((a, b) => b.basePriceTzs - a.basePriceTzs);
    }
    return list;
  }, [products, selectedCategory, searchText, sortMode]);

  const filteredServices = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return services.filter((s) => {
      if (selectedCategory && s.categoryId !== selectedCategory) return false;
      if (q) {
        const hay = `${s.title} ${s.description} ${s.categoryId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [services, selectedCategory, searchText]);

  async function handleToggleFollow() {
    if (!seller || followBusy) return;
    const prevFollowing = isFollowing;
    const prevCount = followersCount;
    const nextFollowing = !prevFollowing;
    const nextCount = Math.max(0, prevCount + (nextFollowing ? 1 : -1));

    setIsFollowing(nextFollowing);
    setFollowersCount(nextCount);
    setShopFollowedLocal(seller.id, nextFollowing);
    onFollowChanged?.();
    setFollowBusy(true);
    try {
      const res = await itafuteApi.toggleFollowShop(seller.id, {
        followerKey,
        followerName: customer?.fullName,
      });
      setIsFollowing(res.following);
      setFollowersCount(res.followersCount);
      setShopFollowedLocal(seller.id, res.following);
      onFollowChanged?.();
    } catch {
      // Keep local follow persistence when backend endpoint is temporarily unreachable
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleSubmitReview() {
    if (!seller || !reviewComment.trim()) return;
    setReviewBusy(true);
    try {
      const res = await itafuteApi.submitProviderReview(seller.id, {
        customerName: reviewName.trim() || customer?.fullName || 'ITAFUTE Shopper',
        customerPhone: customer?.phone,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [res.review, ...prev]);
      setSeller((prev) =>
        prev ? { ...prev, ratingAvg: res.ratingAvg, reviewsCount: res.reviewsCount } : prev,
      );
      setReviewComment('');
      setReviewFormOpen(false);
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not post review.');
    } finally {
      setReviewBusy(false);
    }
  }

  function handleBuyProduct(prod: ProductListing) {
    if (!seller) return;
    setPreviewProduct(null);
    onClose();
    onCheckoutOffer({ listing: prod, seller });
  }

  function handleAddProductToCart(prod: ProductListing) {
    if (!seller || !onAddToCart || prod.stockQty <= 0) return;
    onAddToCart({ listing: prod, seller });
    setAddedProductId(prod.id);
    setTimeout(() => {
      setAddedProductId((curr) => (curr === prod.id ? null : curr));
    }, 1400);
  }

  function handleBookSvc(svc: ProductListing) {
    if (!seller) return;
    onClose();
    onBookService({ listing: svc, seller });
  }

  const coverUri =
    seller?.coverImageUrl?.trim() ||
    featuredProducts.find((p) => p.imageUrls[0])?.imageUrls[0] ||
    seller?.portfolioImageUrls?.[0] ||
    '';

  const locationText = [seller?.ward, seller?.districtName, seller?.region || seller?.district]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(', ');

  const workModeLabel =
    seller?.workLocationType === 'fixed_location'
      ? sw ? 'Dukani / Ofisini' : 'Fixed shop location'
      : seller?.workLocationType === 'travels_to_customer'
        ? sw ? 'Huduma mahali alipo mteja' : 'On-site / Home delivery'
        : seller?.workLocationType === 'by_appointment'
          ? sw ? 'Kwa Miadi (Appointment)' : 'By Appointment'
          : seller?.workLocationType === 'project_based'
            ? sw ? 'Kwa Mradi / Mkataba' : 'Project-Based / Contract'
            : seller?.workLocationType === 'online_remote'
              ? sw ? 'Mtandaoni / Kwa Simu' : 'Online / Remote'
              : seller?.workLocationType === 'both'
                ? sw ? 'Dukani & huduma nyumbani' : 'Shop & on-site delivery'
                : null;

  const tabs: Array<{ key: StorefrontTab; label: string }> = [
    { key: 'all', label: sw ? 'Yote' : 'All' },
    { key: 'products', label: sw ? `Bidhaa (${products.length})` : `Products (${products.length})` },
    ...(services.length > 0 || seller?.businessType === 'service'
      ? [{ key: 'services' as StorefrontTab, label: sw ? `Huduma (${services.length})` : `Services (${services.length})` }]
      : []),
    { key: 'reviews', label: sw ? `Maoni (${reviews.length})` : `Reviews (${reviews.length})` },
    { key: 'about', label: sw ? 'Kuhusu' : 'About' },
  ];

  const renderProductGrid = (items: ProductListing[]) => {
    if (items.length === 0) {
      return (
        <View style={styles.emptyBox}>
          <Ionicons name="cube-outline" size={24} color="#9CA3AF" />
          <Text style={styles.emptyTitle}>
            {sw ? 'Hakuna bidhaa zinazolingana' : 'No matching products'}
          </Text>
          {(searchText || selectedCategory) ? (
            <TouchableOpacity
              style={styles.emptyBtn}
              onPress={() => {
                setSearchText('');
                setSelectedCategory('');
              }}
            >
              <Text style={styles.emptyBtnText}>{sw ? 'Ondoa vichujio' : 'Clear filters'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    }

    return (
      <View style={styles.grid}>
        {items.map((prod) => {
          const lowStock = prod.stockQty > 0 && prod.stockQty <= 3;
          return (
            <TouchableOpacity
              key={prod.id}
              style={styles.gridCard}
              activeOpacity={0.85}
              onPress={() => {
                setPreviewImgIdx(0);
                setPreviewProduct(prod);
              }}
            >
              <View style={styles.gridImgWrap}>
                {prod.imageUrls[0] ? (
                  <Image source={{ uri: prod.imageUrls[0] }} style={styles.gridImg} resizeMode="cover" />
                ) : (
                  <View style={styles.gridImgPlaceholder}>
                    <Ionicons name="cube-outline" size={24} color="#9CA3AF" />
                  </View>
                )}
                {prod.stockQty <= 0 ? (
                  <View style={styles.soldOutBadge}>
                    <Text style={styles.soldOutText}>{sw ? 'Imeisha' : 'Out'}</Text>
                  </View>
                ) : lowStock ? (
                  <View style={styles.lowStockBadge}>
                    <Text style={styles.lowStockText}>{prod.stockQty} left</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.gridBody}>
                {prod.brand ? (
                  <Text style={styles.gridBrand} numberOfLines={1}>
                    {prod.brand}
                  </Text>
                ) : null}
                <Text style={styles.gridTitle} numberOfLines={2}>
                  {prod.title}
                </Text>
                {prod.colors.length > 0 ? (
                  <View style={styles.swatchRow}>
                    {prod.colors.slice(0, 4).map((c) => (
                      <View
                        key={c}
                        style={[styles.swatchDot, { backgroundColor: getColorHex(c) }]}
                      />
                    ))}
                  </View>
                ) : null}
                <View style={styles.gridPriceRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.gridPrice}>{formatTzs(prod.basePriceTzs)}</Text>
                    <Text style={styles.gridSubPrice}>
                      {prod.deliveryFeeTzs
                        ? `+${formatTzs(prod.deliveryFeeTzs)} ${sw ? 'usafiri' : 'del.'}`
                        : sw ? 'Bure usafiri' : 'Free del.'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {onAddToCart && prod.stockQty > 0 ? (
                      <TouchableOpacity
                        style={[
                          styles.gridBuyBtn,
                          {
                            backgroundColor: addedProductId === prod.id ? '#059669' : SOFT,
                            borderWidth: 1,
                            borderColor: addedProductId === prod.id ? '#059669' : '#D1D5DB',
                            paddingHorizontal: 8,
                          },
                        ]}
                        onPress={() => handleAddProductToCart(prod)}
                        activeOpacity={0.82}
                      >
                        <Ionicons
                          name={addedProductId === prod.id ? 'checkmark' : 'bag-add-outline'}
                          size={14}
                          color={addedProductId === prod.id ? '#FFFFFF' : INK}
                        />
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={styles.gridBuyBtn}
                      onPress={() => handleBuyProduct(prod)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.gridBuyText}>
                        {sw ? 'Nunua' : 'Buy'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {loading ? (
          <View style={styles.centered}>
            <TouchableOpacity onPress={onClose} style={[styles.floatCircle, { position: 'absolute', top: Platform.OS === 'ios' ? 50 : 18, left: 16 }]}>
              <Ionicons name="chevron-back" size={20} color={INK} />
            </TouchableOpacity>
            <ActivityIndicator size="small" color={INK} />
          </View>
        ) : !seller ? (
          <View style={styles.centered}>
            <TouchableOpacity onPress={onClose} style={[styles.floatCircle, { position: 'absolute', top: Platform.OS === 'ios' ? 50 : 18, left: 16 }]}>
              <Ionicons name="chevron-back" size={20} color={INK} />
            </TouchableOpacity>
            <Text style={styles.mutedText}>{sw ? 'Duka halikupatikana.' : 'Shop not found.'}</Text>
          </View>
        ) : (
          <>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void loadStorefront(true)}
                  tintColor={INK}
                />
              }
            >
              {/* 1. Full-Bleed Storefront Cover Banner */}
              <View style={styles.coverWrap}>
                {coverUri ? (
                  <Image source={{ uri: coverUri }} style={styles.coverImg} resizeMode="cover" />
                ) : (
                  <View style={styles.coverPlaceholder}>
                    <Ionicons name="storefront-outline" size={32} color="#9CA3AF" />
                  </View>
                )}
                <View style={styles.coverOverlay} />
                <View style={styles.topControls}>
                  <TouchableOpacity style={styles.floatCircle} onPress={onClose} activeOpacity={0.85}>
                    <Ionicons name="chevron-back" size={20} color={INK} />
                  </TouchableOpacity>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity
                      style={styles.floatCircle}
                      onPress={() => setActiveTab('products')}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="search-outline" size={18} color={INK} />
                    </TouchableOpacity>
                    {onOpenCart ? (
                      <TouchableOpacity
                        style={styles.floatCircle}
                        onPress={() => {
                          onClose();
                          onOpenCart();
                        }}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="bag-handle-outline" size={18} color={INK} />
                        {cartCount > 0 ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: -3,
                              right: -3,
                              minWidth: 18,
                              height: 18,
                              borderRadius: 9,
                              backgroundColor: INK,
                              alignItems: 'center',
                              justifyContent: 'center',
                              paddingHorizontal: 4,
                            }}
                          >
                            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>
                              {cartCount > 9 ? '9+' : cartCount}
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* 2. Shop Identity + Overlapping Avatar + Working Follow Button */}
              <View style={styles.identityWrap}>
                <View style={styles.avatarRow}>
                  <View style={styles.avatarFrame}>
                    {seller.avatarUrl ? (
                      <Image source={{ uri: seller.avatarUrl }} style={styles.avatarImg} resizeMode="cover" />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarInitials}>
                          {seller.shopName.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    style={[styles.followBtn, isFollowing && styles.followBtnActive]}
                    onPress={handleToggleFollow}
                    disabled={followBusy}
                    activeOpacity={0.82}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    {followBusy ? (
                      <ActivityIndicator size="small" color={isFollowing ? INK : '#FFFFFF'} />
                    ) : (
                      <Ionicons
                        name={isFollowing ? 'checkmark-circle' : 'person-add-outline'}
                        size={15}
                        color={isFollowing ? '#065F46' : '#FFFFFF'}
                      />
                    )}
                    <Text style={[styles.followBtnText, isFollowing && styles.followBtnTextActive]}>
                      {isFollowing
                        ? sw ? 'Unamfuata' : 'Following'
                        : seller.businessType === 'service'
                          ? sw ? 'Fuata' : 'Follow'
                          : sw ? 'Fuata Duka' : 'Follow Shop'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.nameRow}>
                  <Text style={styles.shopName}>{seller.shopName}</Text>
                  {seller.verificationStatus === 'verified' ? (
                    <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />
                  ) : null}
                  {seller.credentialVerified ? (
                    <Ionicons name="shield-checkmark" size={17} color="#059669" />
                  ) : null}
                </View>

                <Text style={styles.subLine}>
                  {seller.businessType === 'service'
                    ? sw ? 'Mtoa Huduma' : 'Service Provider'
                    : sw ? 'Duka Lililosajiliwa' : 'Registered Shop'}
                  {locationText ? ` · ${locationText}` : ''}
                </Text>

                {seller.bio ? (
                  <Text style={styles.bioText} numberOfLines={3}>
                    {seller.bio}
                  </Text>
                ) : null}

                {/* 3. Real Storefront Stats Strip */}
                <View style={styles.statsRow}>
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{followersCount}</Text>
                    <Text style={styles.statLabel}>{sw ? 'Wafuasi' : 'Followers'}</Text>
                  </View>
                  <View style={styles.statSep} />
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{products.length + services.length}</Text>
                    <Text style={styles.statLabel}>{sw ? 'Bidhaa' : 'Listings'}</Text>
                  </View>
                  <View style={styles.statSep} />
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{seller.ratingAvg.toFixed(1)} ★</Text>
                    <Text style={styles.statLabel}>
                      {reviews.length > 0 ? `(${reviews.length})` : sw ? 'Alama' : 'Rating'}
                    </Text>
                  </View>
                  <View style={styles.statSep} />
                  <View style={styles.statItem}>
                    <Text style={styles.statValue}>{ordersCompleted}</Text>
                    <Text style={styles.statLabel}>{sw ? 'Oda' : 'Orders'}</Text>
                  </View>
                </View>
              </View>

              {/* 4. Segmented Storefront Navigation Tabs */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tabStrip}
              >
                {tabs.map((t) => {
                  const active = activeTab === t.key;
                  return (
                    <TouchableOpacity
                      key={t.key}
                      style={[styles.tabBtn, active && styles.tabBtnActive]}
                      onPress={() => setActiveTab(t.key)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.tabContent}>
                {/* In-Shop Search, Dynamic Categories & Sort */}
                {(activeTab === 'all' || activeTab === 'products' || activeTab === 'services') &&
                (products.length > 0 || services.length > 0) ? (
                  <View style={styles.filterBlock}>
                    <View style={styles.searchBar}>
                      <Ionicons name="search" size={16} color={MUTED} />
                      <TextInput
                        style={styles.searchInput}
                        value={searchText}
                        onChangeText={setSearchText}
                        placeholder={
                          sw
                            ? `Tafuta ndani ya ${seller.shopName}...`
                            : `Search inside ${seller.shopName}...`
                        }
                        placeholderTextColor="#9CA3AF"
                      />
                      {searchText ? (
                        <TouchableOpacity onPress={() => setSearchText('')}>
                          <Ionicons name="close-circle" size={16} color="#9CA3AF" />
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <View style={styles.filterControlsRow}>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 6, flexGrow: 1, paddingRight: 8 }}
                      >
                        {categories.length > 1 ? (
                          <>
                            <TouchableOpacity
                              style={[styles.catChip, !selectedCategory && styles.catChipActive]}
                              onPress={() => setSelectedCategory('')}
                            >
                              <Text style={[styles.catChipText, !selectedCategory && styles.catChipTextActive]}>
                                {sw ? 'Zote' : 'All'}
                              </Text>
                            </TouchableOpacity>
                            {categories.map((cat) => {
                              const active = selectedCategory === cat.id;
                              return (
                                <TouchableOpacity
                                  key={cat.id}
                                  style={[styles.catChip, active && styles.catChipActive]}
                                  onPress={() => setSelectedCategory(active ? '' : cat.id)}
                                >
                                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                                    {getCategoryLabel(cat.id, lang)} ({cat.count})
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </>
                        ) : null}
                      </ScrollView>

                      {products.length > 1 && activeTab !== 'services' ? (
                        <TouchableOpacity
                          style={styles.sortBtn}
                          onPress={() =>
                            setSortMode((prev) =>
                              prev === 'featured'
                                ? 'price_asc'
                                : prev === 'price_asc'
                                  ? 'price_desc'
                                  : 'featured',
                            )
                          }
                        >
                          <Ionicons name="swap-vertical" size={13} color={INK} />
                          <Text style={styles.sortBtnText}>
                            {sortMode === 'featured'
                              ? sw ? 'Bora' : 'Featured'
                              : sortMode === 'price_asc'
                                ? sw ? 'Bei chini' : 'Low'
                                : sw ? 'Bei juu' : 'High'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                {/* TAB: ALL */}
                {activeTab === 'all' ? (
                  <View style={styles.sectionGap}>
                    {featuredProducts.length > 0 && !searchText && !selectedCategory ? (
                      <View style={styles.blockGap}>
                        <Text style={styles.sectionTitle}>
                          {sw ? 'Bidhaa Zinazoongoza' : 'Featured in this shop'}
                        </Text>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 10 }}
                        >
                          {featuredProducts.map((prod) => (
                            <TouchableOpacity
                              key={`feat-${prod.id}`}
                              style={styles.featuredCard}
                              activeOpacity={0.85}
                              onPress={() => {
                                setPreviewImgIdx(0);
                                setPreviewProduct(prod);
                              }}
                            >
                              {prod.imageUrls[0] ? (
                                <Image source={{ uri: prod.imageUrls[0] }} style={styles.featuredImg} />
                              ) : (
                                <View style={[styles.featuredImg, styles.gridImgPlaceholder]}>
                                  <Ionicons name="cube-outline" size={20} color="#9CA3AF" />
                                </View>
                              )}
                              <Text style={styles.featuredTitle} numberOfLines={1}>
                                {prod.title}
                              </Text>
                              <Text style={styles.featuredPrice}>{formatTzs(prod.basePriceTzs)}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}

                    {reels.length > 0 && !searchText ? (
                      <View style={styles.blockGap}>
                        <Text style={styles.sectionTitle}>
                          {sw ? 'Video & Reels za Duka' : 'Shop Reels & Posts'}
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                          {reels.map((reel) => (
                            <TouchableOpacity
                              key={reel.id}
                              style={styles.reelThumbWrap}
                              activeOpacity={0.85}
                              onPress={() => setLightboxImg(reel.thumbnailUrl || reel.mediaUrl || null)}
                            >
                              <Image
                                source={{ uri: reel.thumbnailUrl || reel.mediaUrl }}
                                style={styles.reelThumb}
                              />
                              {reel.mediaType === 'VIDEO' ? (
                                <View style={styles.playDot}>
                                  <Ionicons name="play" size={11} color="#FFFFFF" />
                                </View>
                              ) : null}
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}

                    {filteredProducts.length > 0 ? (
                      <View style={styles.blockGap}>
                        <Text style={styles.sectionTitle}>
                          {sw ? `Bidhaa Zote (${filteredProducts.length})` : `All Products (${filteredProducts.length})`}
                        </Text>
                        {renderProductGrid(filteredProducts)}
                      </View>
                    ) : null}

                    {filteredServices.length > 0 ? (
                      <View style={styles.blockGap}>
                        <Text style={styles.sectionTitle}>
                          {sw ? `Huduma (${filteredServices.length})` : `Bookable Services (${filteredServices.length})`}
                        </Text>
                        {filteredServices.map((svc) => (
                          <View key={svc.id} style={styles.serviceCard}>
                            <View style={styles.serviceTopRow}>
                              {svc.imageUrls[0] ? (
                                <Image source={{ uri: svc.imageUrls[0] }} style={styles.serviceImg} />
                              ) : (
                                <View style={[styles.serviceImg, styles.gridImgPlaceholder]}>
                                  <Ionicons name="briefcase-outline" size={22} color="#6B7280" />
                                </View>
                              )}
                              <View style={styles.serviceInfo}>
                                <Text style={styles.serviceTitle} numberOfLines={2}>{svc.title}</Text>
                                {svc.description ? (
                                  <Text style={styles.serviceDesc} numberOfLines={2}>{svc.description}</Text>
                                ) : null}
                                {(svc.serviceDuration || svc.availabilityNote) ? (
                                  <View style={styles.servicePillRow}>
                                    {svc.serviceDuration ? (
                                      <View style={styles.servicePill}>
                                        <Ionicons name="time-outline" size={11} color="#4B5563" />
                                        <Text style={styles.servicePillText}>{svc.serviceDuration}</Text>
                                      </View>
                                    ) : null}
                                    {svc.availabilityNote ? (
                                      <View style={styles.servicePill}>
                                        <Ionicons name="calendar-clear-outline" size={11} color="#4B5563" />
                                        <Text style={styles.servicePillText}>{svc.availabilityNote}</Text>
                                      </View>
                                    ) : null}
                                  </View>
                                ) : null}
                              </View>
                            </View>

                            <View style={styles.serviceFooter}>
                              <View>
                                <Text style={styles.serviceRateLabel}>
                                  {sw ? 'Bei ya huduma' : 'Service rate'}
                                </Text>
                                <Text style={styles.servicePrice}>
                                  {svc.basePriceTzs > 0
                                    ? formatTzs(svc.basePriceTzs)
                                    : sw ? 'Makadirio maalum' : 'Custom quote'}
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={styles.serviceBookBtn}
                                onPress={() => handleBookSvc(svc)}
                                activeOpacity={0.85}
                              >
                                <Ionicons name="calendar-outline" size={15} color="#FFFFFF" />
                                <Text style={styles.serviceBookBtnText}>
                                  {sw ? 'Weka Miadi' : 'Book Now'}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    {filteredProducts.length === 0 && filteredServices.length === 0 ? (
                      <View style={styles.emptyBox}>
                        <Ionicons name="storefront-outline" size={28} color="#9CA3AF" />
                        <Text style={styles.emptyTitle}>
                          {sw
                            ? 'Duka hili halijaweka bidhaa au huduma bado'
                            : 'No active listings in this shop yet'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* TAB: PRODUCTS */}
                {activeTab === 'products' ? renderProductGrid(filteredProducts) : null}

                {/* TAB: SERVICES */}
                {activeTab === 'services' ? (
                  filteredServices.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <Ionicons name="briefcase-outline" size={26} color="#9CA3AF" />
                      <Text style={styles.emptyTitle}>
                        {sw ? 'Hakuna huduma zilizoorodheshwa bado' : 'No services listed yet'}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.blockGap}>
                      {filteredServices.map((svc) => (
                        <View key={svc.id} style={styles.serviceCard}>
                          <View style={styles.serviceTopRow}>
                            {svc.imageUrls[0] ? (
                              <Image source={{ uri: svc.imageUrls[0] }} style={styles.serviceImg} />
                            ) : (
                              <View style={[styles.serviceImg, styles.gridImgPlaceholder]}>
                                <Ionicons name="briefcase-outline" size={22} color="#6B7280" />
                              </View>
                            )}
                            <View style={styles.serviceInfo}>
                              <Text style={styles.serviceTitle} numberOfLines={2}>
                                {svc.title}
                              </Text>
                              {svc.description ? (
                                <Text style={styles.serviceDesc} numberOfLines={2}>
                                  {svc.description}
                                </Text>
                              ) : null}
                              {(svc.serviceDuration || svc.availabilityNote) ? (
                                <View style={styles.servicePillRow}>
                                  {svc.serviceDuration ? (
                                    <View style={styles.servicePill}>
                                      <Ionicons name="time-outline" size={11} color="#4B5563" />
                                      <Text style={styles.servicePillText}>{svc.serviceDuration}</Text>
                                    </View>
                                  ) : null}
                                  {svc.availabilityNote ? (
                                    <View style={styles.servicePill}>
                                      <Ionicons name="calendar-clear-outline" size={11} color="#4B5563" />
                                      <Text style={styles.servicePillText}>{svc.availabilityNote}</Text>
                                    </View>
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          </View>

                          <View style={styles.serviceFooter}>
                            <View>
                              <Text style={styles.serviceRateLabel}>
                                {sw ? 'Bei ya huduma' : 'Service rate'}
                              </Text>
                              <Text style={styles.servicePrice}>
                                {svc.basePriceTzs > 0
                                  ? formatTzs(svc.basePriceTzs)
                                  : sw ? 'Makadirio maalum' : 'Custom quote'}
                              </Text>
                            </View>
                            <TouchableOpacity
                              style={styles.serviceBookBtn}
                              onPress={() => handleBookSvc(svc)}
                              activeOpacity={0.85}
                            >
                              <Ionicons name="calendar-outline" size={15} color="#FFFFFF" />
                              <Text style={styles.serviceBookBtnText}>
                                {sw ? 'Weka Miadi' : 'Book Now'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  )
                ) : null}

                {/* TAB: REVIEWS */}
                {activeTab === 'reviews' ? (
                  <View style={styles.blockGap}>
                    <View style={styles.reviewHeaderRow}>
                      <View>
                        <Text style={styles.ratingBig}>{seller.ratingAvg.toFixed(1)} ★</Text>
                        <Text style={styles.mutedText}>
                          {reviews.length} {reviews.length === 1 ? (sw ? 'maoni' : 'review') : sw ? 'maoni' : 'reviews'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.writeReviewBtn, reviewFormOpen && styles.writeReviewBtnActive]}
                        onPress={() => setReviewFormOpen((v) => !v)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={reviewFormOpen ? 'close-outline' : 'create-outline'}
                          size={14}
                          color={reviewFormOpen ? '#FFFFFF' : INK}
                        />
                        <Text style={[styles.writeReviewBtnText, reviewFormOpen && styles.writeReviewBtnTextActive]}>
                          {reviewFormOpen ? (sw ? 'Funga' : 'Cancel') : sw ? 'Andika Maoni' : 'Write a Review'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {reviewFormOpen ? (
                      <View style={styles.formCard}>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <TouchableOpacity key={star} onPress={() => setReviewRating(star)}>
                              <Ionicons
                                name={star <= reviewRating ? 'star' : 'star-outline'}
                                size={24}
                                color={INK}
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
                          style={[styles.input, { minHeight: 74, textAlignVertical: 'top', paddingTop: 10 }]}
                          multiline
                          value={reviewComment}
                          onChangeText={setReviewComment}
                          placeholder={sw ? 'Andika uzoefu wako na duka hili...' : 'Share your experience with this shop...'}
                          placeholderTextColor="#9CA3AF"
                        />
                        <TouchableOpacity
                          style={[styles.darkBtn, { alignSelf: 'flex-end' }, !reviewComment.trim() && { opacity: 0.4 }]}
                          onPress={handleSubmitReview}
                          disabled={reviewBusy || !reviewComment.trim()}
                        >
                          <Text style={styles.darkBtnText}>
                            {reviewBusy ? '...' : sw ? 'Tuma Maoni' : 'Post Review'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {reviews.length === 0 ? (
                      <View style={styles.emptyBox}>
                        <Text style={styles.mutedText}>
                          {sw
                            ? 'Hakuna maoni bado. Kuwa wa kwanza kutoa maoni.'
                            : 'No customer reviews yet. Be the first to review.'}
                        </Text>
                      </View>
                    ) : (
                      reviews.map((rev) => (
                        <View key={rev.id} style={styles.reviewRow}>
                          <View style={styles.reviewTop}>
                            <Text style={styles.reviewAuthor}>{rev.customerName}</Text>
                            <Text style={styles.reviewMeta}>
                              {'★'.repeat(rev.rating)} · {rev.createdAt.slice(0, 10)}
                            </Text>
                          </View>
                          <Text style={styles.reviewBody}>{rev.comment}</Text>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}

                {/* TAB: ABOUT & DETAILS */}
                {activeTab === 'about' ? (
                  <View style={styles.sectionGap}>
                    <View style={styles.detailSection}>
                      <Text style={styles.sectionTitle}>{sw ? 'Kuhusu Duka' : 'About this shop'}</Text>
                      <Text style={styles.bodyText}>
                        {seller.bio?.trim() ||
                          (sw
                            ? 'Biashara iliyosajiliwa kwenye ITAFUTE. Nunua bidhaa au weka miadi ya huduma moja kwa moja ndani ya app.'
                            : 'Registered business on ITAFUTE. Shop products or book services directly inside the app.')}
                      </Text>
                    </View>

                    <View style={styles.factsCard}>
                      <View style={styles.factRow}>
                        <View style={styles.factIconBox}>
                          <Ionicons name="location-outline" size={15} color={INK} />
                        </View>
                        <Text style={styles.factLabel}>{sw ? 'Eneo' : 'Location'}</Text>
                        <Text style={styles.factValue} numberOfLines={1}>{locationText || 'Tanzania'}</Text>
                      </View>
                      {workModeLabel ? (
                        <>
                          <View style={styles.factRowDivider} />
                          <View style={styles.factRow}>
                            <View style={styles.factIconBox}>
                              <Ionicons name="navigate-outline" size={15} color={INK} />
                            </View>
                            <Text style={styles.factLabel}>{sw ? 'Utoaji' : 'Delivery'}</Text>
                            <Text style={styles.factValue} numberOfLines={1}>{workModeLabel}</Text>
                          </View>
                        </>
                      ) : null}
                      {seller.availabilityHours ? (
                        <>
                          <View style={styles.factRowDivider} />
                          <View style={styles.factRow}>
                            <View style={styles.factIconBox}>
                              <Ionicons name="time-outline" size={15} color={INK} />
                            </View>
                            <Text style={styles.factLabel}>{sw ? 'Saa' : 'Hours'}</Text>
                            <Text style={styles.factValue} numberOfLines={1}>{seller.availabilityHours}</Text>
                          </View>
                        </>
                      ) : null}
                      {seller.yearsExperience ? (
                        <>
                          <View style={styles.factRowDivider} />
                          <View style={styles.factRow}>
                            <View style={styles.factIconBox}>
                              <Ionicons name="ribbon-outline" size={15} color={INK} />
                            </View>
                            <Text style={styles.factLabel}>{sw ? 'Uzoefu' : 'Experience'}</Text>
                            <Text style={styles.factValue}>
                              {seller.yearsExperience}+ {sw ? 'miaka' : 'yrs'}
                            </Text>
                          </View>
                        </>
                      ) : null}
                      {seller.returnPolicy ? (
                        <>
                          <View style={styles.factRowDivider} />
                          <View style={styles.factRow}>
                            <View style={styles.factIconBox}>
                              <Ionicons name="shield-checkmark-outline" size={15} color={INK} />
                            </View>
                            <Text style={styles.factLabel}>{sw ? 'Sera' : 'Returns'}</Text>
                            <Text style={styles.factValue} numberOfLines={2}>{seller.returnPolicy}</Text>
                          </View>
                        </>
                      ) : null}
                      {(seller.phone || seller.whatsappNumber) ? (
                        <>
                          <View style={styles.factRowDivider} />
                          <View style={styles.factRow}>
                            <View style={styles.factIconBox}>
                              <Ionicons name="call-outline" size={15} color={INK} />
                            </View>
                            <Text style={styles.factLabel}>{sw ? 'Simu' : 'Phone'}</Text>
                            <Text style={styles.factValue}>{seller.whatsappNumber || seller.phone}</Text>
                          </View>
                        </>
                      ) : null}
                    </View>

                    {seller.areasCovered?.length ? (
                      <View style={styles.detailSection}>
                        <Text style={styles.sectionTitle}>
                          {sw ? 'Maeneo Tunayohudumia' : 'Areas covered'}
                        </Text>
                        <View style={styles.chipWrap}>
                          {seller.areasCovered.map((area) => (
                            <View key={area} style={styles.areaChip}>
                              <Text style={styles.areaChipText}>{area}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {seller.notableClients?.length ? (
                      <View style={styles.detailSection}>
                        <Text style={styles.sectionTitle}>
                          {sw ? 'Wateja & Miradi Maarufu' : 'Notable clients & projects'}
                        </Text>
                        <View style={styles.chipWrap}>
                          {seller.notableClients.map((client) => (
                            <View key={client} style={styles.areaChip}>
                              <Text style={styles.areaChipText}>{client}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {seller.portfolioImageUrls?.length ? (
                      <View style={styles.detailSection}>
                        <Text style={styles.sectionTitle}>
                          {sw ? 'Picha za Duka / Kazi' : 'Shop gallery'}
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                          {seller.portfolioImageUrls.map((uri, i) => (
                            <TouchableOpacity key={`${uri}-${i}`} onPress={() => setLightboxImg(uri)}>
                              <Image source={{ uri }} style={styles.galleryImg} />
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </ScrollView>

            {/* Clean Sticky Footer Bar */}
            <View style={styles.bottomBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.bottomTitle} numberOfLines={1}>{seller.shopName}</Text>
                <Text style={styles.bottomSub}>
                  {sw
                    ? 'Nunua moja kwa moja kwa usalama ndani ya ITAFUTE'
                    : 'Direct checkout & Buyer Protection on ITAFUTE'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.darkBtn}
                onPress={() => {
                  if (activeTab === 'products' || activeTab === 'services') onClose();
                  else setActiveTab(products.length > 0 ? 'products' : 'services');
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.darkBtnText}>
                  {activeTab === 'products' || activeTab === 'services'
                    ? sw ? 'Funga' : 'Done'
                    : products.length > 0
                      ? sw ? 'Tazama Bidhaa' : 'Shop all'
                      : sw ? 'Huduma' : 'Services'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* In-Store Product Quick-View Sheet */}
            <Modal
              visible={previewProduct !== null}
              transparent
              animationType="slide"
              onRequestClose={() => setPreviewProduct(null)}
            >
              <View style={styles.sheetBackdrop}>
                <View style={styles.sheetCard}>
                  {previewProduct ? (
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      <View style={styles.reviewHeaderRow}>
                        <Text style={styles.sheetShopLabel} numberOfLines={1}>
                          {seller.shopName}
                        </Text>
                        <TouchableOpacity onPress={() => setPreviewProduct(null)} style={styles.floatCircle}>
                          <Ionicons name="close" size={18} color={INK} />
                        </TouchableOpacity>
                      </View>

                      <View style={styles.previewImgBox}>
                        {previewProduct.imageUrls[previewImgIdx] || previewProduct.imageUrls[0] ? (
                          <Image
                            source={{ uri: previewProduct.imageUrls[previewImgIdx] || previewProduct.imageUrls[0] }}
                            style={styles.previewImg}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.gridImgPlaceholder}>
                            <Ionicons name="cube-outline" size={32} color="#9CA3AF" />
                          </View>
                        )}
                      </View>

                      {previewProduct.imageUrls.length > 1 ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                          {previewProduct.imageUrls.map((u, idx) => (
                            <TouchableOpacity
                              key={`${idx}-${u.slice(0, 16)}`}
                              onPress={() => setPreviewImgIdx(idx)}
                              style={[
                                styles.previewThumbWrap,
                                previewImgIdx === idx && { borderColor: INK, borderWidth: 2 },
                              ]}
                            >
                              <Image source={{ uri: u }} style={styles.previewThumb} />
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      ) : null}

                      <View style={{ gap: 4 }}>
                        {previewProduct.brand ? (
                          <Text style={styles.gridBrand}>{previewProduct.brand}</Text>
                        ) : null}
                        <Text style={styles.previewTitle}>{previewProduct.title}</Text>
                        <Text style={styles.bodyText}>{previewProduct.description}</Text>
                      </View>

                      {(previewProduct.colors.length > 0 || previewProduct.sizes.length > 0) ? (
                        <View style={styles.chipWrap}>
                          {previewProduct.colors.map((c) => (
                            <View key={c} style={styles.variantChip}>
                              <View style={[styles.swatchDot, { backgroundColor: getColorHex(c) }]} />
                              <Text style={styles.areaChipText}>{c}</Text>
                            </View>
                          ))}
                          {previewProduct.sizes.map((s) => (
                            <View key={s} style={styles.areaChip}>
                              <Text style={styles.areaChipText}>{s}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      <View style={styles.priceLedger}>
                        <View style={styles.ledgerRow}>
                          <Text style={styles.mutedText}>{sw ? 'Bei ya bidhaa' : 'Item price'}</Text>
                          <Text style={styles.ledgerVal}>{formatTzs(previewProduct.basePriceTzs)}</Text>
                        </View>
                        <View style={styles.ledgerRow}>
                          <Text style={styles.mutedText}>{sw ? 'Usafiri' : 'Delivery'}</Text>
                          <Text style={styles.ledgerVal}>{formatTzs(previewProduct.deliveryFeeTzs ?? 0)}</Text>
                        </View>
                        <View style={[styles.ledgerRow, { paddingTop: 6, borderTopWidth: 1, borderTopColor: LINE }]}>
                          <Text style={styles.ledgerTotalLabel}>{sw ? 'Jumla' : 'Total'}</Text>
                          <Text style={styles.ledgerTotalVal}>
                            {formatTzs(getTotalPriceTzs(previewProduct.basePriceTzs, previewProduct.deliveryFeeTzs))}
                          </Text>
                        </View>
                        <Text style={styles.bottomSub}>
                          {previewProduct.stockQty} {sw ? 'zipo dukani' : 'in stock'}
                        </Text>
                      </View>

                      {onAddToCart && previewProduct.stockQty > 0 ? (
                        <TouchableOpacity
                          style={{
                            height: 46,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: addedProductId === previewProduct.id ? '#059669' : '#D1D5DB',
                            backgroundColor: addedProductId === previewProduct.id ? '#ECFDF5' : '#FFFFFF',
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 7,
                          }}
                          onPress={() => handleAddProductToCart(previewProduct)}
                          activeOpacity={0.85}
                        >
                          <Ionicons
                            name={addedProductId === previewProduct.id ? 'checkmark-circle' : 'bag-add-outline'}
                            size={17}
                            color={addedProductId === previewProduct.id ? '#059669' : INK}
                          />
                          <Text
                            style={{
                              fontSize: 14.5,
                              fontWeight: '600',
                              color: addedProductId === previewProduct.id ? '#059669' : INK,
                            }}
                          >
                            {addedProductId === previewProduct.id
                              ? sw
                                ? 'Imeongezwa Kikapuni ✓'
                                : 'Added to Bag ✓'
                              : sw
                                ? 'Weka Kikapuni'
                                : 'Add to Shopping Bag'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        style={[styles.darkBtn, { height: 48, justifyContent: 'center', alignItems: 'center' }]}
                        onPress={() => handleBuyProduct(previewProduct)}
                        activeOpacity={0.85}
                      >
                        <Text style={[styles.darkBtnText, { fontSize: 15 }]}>
                          {sw ? 'Nunua Sasa kwenye ITAFUTE' : 'Buy Now on ITAFUTE'} ·{' '}
                          {formatTzs(getTotalPriceTzs(previewProduct.basePriceTzs, previewProduct.deliveryFeeTzs))}
                        </Text>
                      </TouchableOpacity>
                    </ScrollView>
                  ) : null}
                </View>
              </View>
            </Modal>

            {/* Fullscreen Lightbox */}
            <Modal visible={lightboxImg !== null} transparent animationType="fade" onRequestClose={() => setLightboxImg(null)}>
              <View style={styles.lightbox}>
                <TouchableOpacity style={styles.lightboxClose} onPress={() => setLightboxImg(null)}>
                  <Ionicons name="close" size={24} color="#FFFFFF" />
                </TouchableOpacity>
                {lightboxImg ? (
                  <Image source={{ uri: lightboxImg }} style={styles.lightboxImg} resizeMode="contain" />
                ) : null}
              </View>
            </Modal>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  coverWrap: {
    width: '100%',
    height: 210,
    backgroundColor: '#F3F4F6',
    position: 'relative',
  },
  coverImg: { width: '100%', height: '100%' },
  coverPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  coverOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(17, 24, 39, 0.14)',
  },
  topControls: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 48 : 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  floatCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  identityWrap: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    zIndex: 5,
    elevation: 5,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -38,
    marginBottom: 10,
    zIndex: 10,
    elevation: 10,
  },
  avatarFrame: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 24, fontWeight: '700', color: '#FFFFFF' },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: ORANGE,
    borderWidth: 1,
    borderColor: ORANGE,
  },
  followBtnActive: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  followBtnText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  followBtnTextActive: { color: '#065F46' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  shopName: { fontSize: 22, fontWeight: '700', color: INK, letterSpacing: -0.4 },
  subLine: { fontSize: 13, color: MUTED, marginTop: 2 },
  bioText: { fontSize: 13.5, color: BODY, lineHeight: 19, marginTop: 8 },
  socialInfoStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  socialInfoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: SOFT,
  },
  socialInfoText: { fontSize: 12, color: BODY, fontWeight: '500' },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: LINE,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 15, fontWeight: '700', color: INK },
  statLabel: { fontSize: 11.5, color: MUTED },
  statSep: { width: 1, height: 24, backgroundColor: LINE },
  tabStrip: {
    paddingHorizontal: 20,
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: SOFT,
  },
  tabBtnActive: { backgroundColor: INK },
  tabText: { fontSize: 13, fontWeight: '500', color: BODY },
  tabTextActive: { color: '#FFFFFF', fontWeight: '600' },
  tabContent: { padding: 20, gap: 16 },
  filterBlock: { gap: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 14,
    backgroundColor: SOFT,
    borderWidth: 1,
    borderColor: LINE,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: INK },
  filterControlsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  catChipActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  catChipText: { fontSize: 12, color: BODY, fontWeight: '500' },
  catChipTextActive: { color: '#FFFFFF' },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
  },
  sortBtnText: { fontSize: 12, fontWeight: '600', color: INK },
  sectionGap: { gap: 20 },
  blockGap: { gap: 10 },
  sectionTitle: { fontSize: 15.5, fontWeight: '600', color: INK },
  featuredCard: { width: 138, gap: 4 },
  featuredImg: { width: 138, height: 138, borderRadius: 12, backgroundColor: SOFT },
  featuredTitle: { fontSize: 13, fontWeight: '500', color: INK },
  featuredPrice: { fontSize: 13, fontWeight: '700', color: INK },
  reelThumbWrap: { width: 96, height: 138, borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: SOFT },
  reelThumb: { width: '100%', height: '100%' },
  playDot: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(17,24,39,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridCard: {
    width: CARD_WIDTH,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  gridImgWrap: { width: '100%', height: CARD_WIDTH, backgroundColor: SOFT, position: 'relative' },
  gridImg: { width: '100%', height: '100%' },
  gridImgPlaceholder: { flex: 1, width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: SOFT },
  soldOutBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(17,24,39,0.82)',
  },
  soldOutText: { fontSize: 10.5, fontWeight: '600', color: '#FFFFFF' },
  lowStockBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FEF3C7',
  },
  lowStockText: { fontSize: 10.5, fontWeight: '600', color: '#92400E' },
  gridBody: { padding: 10, gap: 4 },
  gridBrand: { fontSize: 10.5, fontWeight: '600', color: MUTED, textTransform: 'uppercase' },
  gridTitle: { fontSize: 13, fontWeight: '600', color: INK, lineHeight: 17, minHeight: 34 },
  swatchRow: { flexDirection: 'row', gap: 4, marginTop: 2 },
  swatchDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 0.5, borderColor: '#D1D5DB' },
  gridPriceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  gridPrice: { fontSize: 13, fontWeight: '700', color: INK },
  gridSubPrice: { fontSize: 10.5, color: MUTED },
  gridBuyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: ORANGE,
  },
  gridBuyText: { fontSize: 11.5, fontWeight: '600', color: '#FFFFFF' },
  serviceCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    padding: 14,
    gap: 12,
  },
  serviceTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  serviceImg: { width: 68, height: 68, borderRadius: 12, backgroundColor: SOFT },
  serviceInfo: { flex: 1, gap: 4 },
  serviceTitle: { fontSize: 15, fontWeight: '700', color: INK, lineHeight: 20 },
  serviceDesc: { fontSize: 13, color: MUTED, lineHeight: 18 },
  servicePillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  servicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: SOFT,
  },
  servicePillText: { fontSize: 11.5, fontWeight: '500', color: '#4B5563' },
  serviceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  serviceRateLabel: { fontSize: 11, fontWeight: '600', color: MUTED, textTransform: 'uppercase', letterSpacing: 0.4 },
  servicePrice: { fontSize: 16, fontWeight: '700', color: INK, marginTop: 1 },
  serviceBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ORANGE,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  serviceBookBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  reviewHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ratingBig: { fontSize: 22, fontWeight: '700', color: INK },
  writeReviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  writeReviewBtnActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  writeReviewBtnText: { fontSize: 12.5, fontWeight: '600', color: INK },
  writeReviewBtnTextActive: { color: '#FFFFFF' },
  formCard: { padding: 14, borderRadius: 12, backgroundColor: SOFT, gap: 10 },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    fontSize: 14,
    color: INK,
  },
  reviewRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F3F4F6', gap: 4 },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: 13.5, fontWeight: '600', color: INK },
  reviewMeta: { fontSize: 12, color: MUTED },
  reviewBody: { fontSize: 13.5, color: BODY, lineHeight: 19 },
  detailSection: { gap: 8 },
  bodyText: { fontSize: 13.5, color: BODY, lineHeight: 20 },
  mutedText: { fontSize: 13, color: MUTED },
  factsCard: {
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  factRowDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  factIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  factLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    color: MUTED,
    width: 72,
  },
  factValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: INK,
    textAlign: 'right',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  areaChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  variantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  areaChipText: { fontSize: 12.5, color: INK },
  galleryImg: { width: 150, height: 112, borderRadius: 12, backgroundColor: SOFT },
  emptyBox: {
    padding: 28,
    borderRadius: 12,
    backgroundColor: SOFT,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 14, fontWeight: '600', color: INK, textAlign: 'center' },
  emptyBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: INK },
  emptyBtnText: { fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 14,
    borderTopWidth: 1,
    borderTopColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  bottomTitle: { fontSize: 14, fontWeight: '700', color: INK },
  bottomSub: { fontSize: 11.5, color: MUTED },
  darkBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: ORANGE,
  },
  darkBtnText: { fontSize: 13.5, fontWeight: '600', color: '#FFFFFF' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.45)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  sheetShopLabel: { fontSize: 13, fontWeight: '600', color: MUTED, flex: 1 },
  previewImgBox: { width: '100%', height: 240, borderRadius: 14, overflow: 'hidden', backgroundColor: SOFT },
  previewImg: { width: '100%', height: '100%' },
  previewThumbWrap: { width: 58, height: 58, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: LINE },
  previewThumb: { width: '100%', height: '100%' },
  previewTitle: { fontSize: 19, fontWeight: '700', color: INK },
  priceLedger: { padding: 14, borderRadius: 12, backgroundColor: SOFT, gap: 6 },
  ledgerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ledgerVal: { fontSize: 13.5, fontWeight: '600', color: INK },
  ledgerTotalLabel: { fontSize: 14.5, fontWeight: '700', color: INK },
  ledgerTotalVal: { fontSize: 16, fontWeight: '700', color: INK },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 20,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lightboxImg: { width: '100%', height: '80%' },
});
