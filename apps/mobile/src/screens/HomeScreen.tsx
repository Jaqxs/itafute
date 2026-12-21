import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
  DAR_ES_SALAAM_DISTRICTS,
  I18N_STRINGS,
  type DiscoveryFeedResponse,
  type LanguageCode,
} from '@itafute/shared';
import {
  getApiBaseUrl,
  itafuteApi,
  setCustomApiBaseUrl,
  type ListingWithSeller,
} from '../api/client';
import { DiscoveryFeedSection } from '../components/DiscoveryFeedSection';
import { ListingCard } from '../components/ListingCard';
import { TOKENS } from '../theme/tokens';

interface HomeScreenProps {
  lang: LanguageCode;
  onSelectListing: (item: ListingWithSeller) => void;
  onOpenHii: () => void;
  onOpenVisual: () => void;
  onStartRequest: (prefill: { descriptionText: string; district?: string }) => void;
}

const CATEGORIES: {
  id: string;
  labelKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: '', labelKey: 'allCategories', icon: 'sparkles-outline' },
  { id: 'fashion', labelKey: 'catFashion', icon: 'shirt-outline' },
  { id: 'shoes', labelKey: 'catShoes', icon: 'footsteps-outline' },
  { id: 'bags', labelKey: 'catBags', icon: 'bag-handle-outline' },
  { id: 'beauty', labelKey: 'catBeauty', icon: 'color-wand-outline' },
  { id: 'electronics', labelKey: 'catElectronics', icon: 'laptop-outline' },
  { id: 'home', labelKey: 'catHome', icon: 'home-outline' },
];

export function HomeScreen({
  lang,
  onSelectListing,
  onOpenHii,
  onOpenVisual,
  onStartRequest,
}: HomeScreenProps) {
  const t = I18N_STRINGS[lang];
  const [searchText, setSearchText] = useState('');
  const [district, setDistrict] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [sort, setSort] = useState<'price_asc' | 'price_desc'>('price_asc');
  const [results, setResults] = useState<ListingWithSeller[]>([]);
  const [discoveryFeed, setDiscoveryFeed] = useState<DiscoveryFeedResponse | null>(null);
  const [recentCategories, setRecentCategories] = useState<string[]>([]);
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
        const [data, feed] = await Promise.all([
          itafuteApi.searchListings({
            q: searchText,
            district: district || undefined,
            category: category || undefined,
            sort,
          }),
          searchText.trim().length === 0 && !category
            ? itafuteApi
                .getDiscoveryFeed({
                  district: district || undefined,
                  recentCategories,
                })
                .catch(() => null)
            : Promise.resolve(null),
        ]);
        setResults(data.results);
        if (feed) setDiscoveryFeed(feed);
        setSourcesSearched(data.sourcesSearched ?? []);
      } catch {
        setOffline(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [searchText, district, category, sort, recentCategories],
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
      {/* Search Bar with inline Scan trigger */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={18} color={TOKENS.color.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
          placeholder={t.searchPlaceholder}
          placeholderTextColor={TOKENS.color.textMuted}
          returnKeyType="search"
          onSubmitEditing={() => loadListings()}
        />
        {searchText.length > 0 ? (
          <TouchableOpacity onPress={() => setSearchText('')} style={styles.iconBtn}>
            <Ionicons name="close-outline" size={18} color={TOKENS.color.textMuted} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.searchDivider} />
        <TouchableOpacity style={styles.iconBtn} onPress={onOpenVisual} activeOpacity={0.75}>
          <Ionicons name="scan-outline" size={18} color={TOKENS.color.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Quiet ITAFUTE HII Assistant Row */}
      <TouchableOpacity style={styles.hiiStrip} onPress={onOpenHii} activeOpacity={0.8}>
        <View style={styles.hiiCopy}>
          <Text style={styles.hiiTitle}>{t.hiiTitle}</Text>
          <Text style={styles.hiiSub} numberOfLines={1}>
            {t.hiiSubtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={TOKENS.color.accent} />
      </TouchableOpacity>

      {/* Airbnb-style Icon Category Strip + District Pills */}
      <View style={styles.filtersGroup}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.airbnbCatRow}>
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <TouchableOpacity
                key={c.id || 'all'}
                style={styles.airbnbCatItem}
                onPress={() => {
                  setCategory(c.id);
                  if (c.id) {
                    setRecentCategories((prev) =>
                      prev.includes(c.id) ? prev : [c.id, ...prev].slice(0, 4),
                    );
                  }
                }}
                activeOpacity={0.75}
              >
                <Ionicons
                  name={c.icon}
                  size={22}
                  color={active ? TOKENS.color.textPrimary : TOKENS.color.textMuted}
                />
                <Text style={[styles.airbnbCatLabel, active && styles.airbnbCatLabelActive]}>
                  {t[c.labelKey]}
                </Text>
                <View style={[styles.airbnbCatBar, active && styles.airbnbCatBarActive]} />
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
              {t.allDistricts}
            </Text>
          </TouchableOpacity>
          {DAR_ES_SALAAM_DISTRICTS.map((d) => {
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
          onSelectListing={onSelectListing}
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
            onPress={() => setSort(sort === 'price_asc' ? 'price_desc' : 'price_asc')}
            activeOpacity={0.75}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={TOKENS.color.textSecondary} />
            <Text style={styles.sortText}>{sort === 'price_asc' ? t.sortLowest : t.sortHighest}</Text>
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
      ) : (
        <View style={styles.list}>
          {(searchText.trim().length > 0
            ? exactOnly
              ? results.filter((r) => r.listing.matchTier === 'exact')
              : results.filter((r) => r.listing.matchTier !== 'exact')
            : results
          ).map((item) => (
            <ListingCard
              key={item.listing.id}
              listing={item.listing}
              seller={item.seller}
              lang={lang}
              onPress={() => onSelectListing(item)}
            />
          ))}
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
    gap: TOKENS.space[4],
    paddingBottom: TOKENS.space[10],
  },
  searchBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.input,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    paddingLeft: TOKENS.space[3],
    paddingRight: TOKENS.space[1],
    gap: TOKENS.space[2],
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
  },
  searchDivider: {
    width: 1,
    height: 20,
    backgroundColor: TOKENS.color.hairline,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: TOKENS.radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[3],
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: TOKENS.space[4],
  },
  hiiCopy: {
    flex: 1,
    gap: 2,
  },
  hiiTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: TOKENS.color.accent,
  },
  hiiSub: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: TOKENS.color.textSecondary,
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
    backgroundColor: TOKENS.color.textPrimary,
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
    height: 32,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.tag,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtTabActive: {
    backgroundColor: TOKENS.color.accentSoft,
    borderWidth: 1,
    borderColor: TOKENS.color.accent,
  },
  districtText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.textSecondary,
  },
  districtTextActive: {
    color: TOKENS.color.accent,
    fontWeight: '500',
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
});
