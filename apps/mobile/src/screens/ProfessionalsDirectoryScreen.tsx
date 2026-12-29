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
  TANZANIA_REGIONS,
  type CustomerProfile,
  type DirectoryProfessionalResult,
  type LanguageCode,
  type ProblemToProfessionRule,
  type ServiceMainCategory,
  type ServiceProfession,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { ServiceProviderProfileModal } from '../components/ServiceProviderProfileModal';
import { formatTzs } from '../utils/format';

type ScopeKey = 'near_me' | 'ward' | 'district' | 'region' | 'nationwide';

interface ProfessionalsDirectoryScreenProps {
  lang: LanguageCode;
  customer?: CustomerProfile | null;
  onClose: () => void;
  onBookService: (offer: ListingWithSeller) => void;
}

const SCOPE_OPTIONS: { key: ScopeKey; labelEn: string; labelSw: string }[] = [
  { key: 'near_me', labelEn: 'Near me', labelSw: 'Karibu nami' },
  { key: 'ward', labelEn: 'Ward', labelSw: 'Kata' },
  { key: 'district', labelEn: 'District', labelSw: 'Wilaya' },
  { key: 'region', labelEn: 'Region', labelSw: 'Mkoa' },
  { key: 'nationwide', labelEn: 'All TZ', labelSw: 'Tanzania Yote' },
];

export function ProfessionalsDirectoryScreen({
  lang,
  customer,
  onClose,
  onBookService,
}: ProfessionalsDirectoryScreenProps) {
  const sw = lang === 'sw';

  const [mainCategories, setMainCategories] = useState<ServiceMainCategory[]>([]);
  const [allProfessions, setAllProfessions] = useState<ServiceProfession[]>([]);
  const [problemRules, setProblemRules] = useState<ProblemToProfessionRule[]>([]);

  const [query, setQuery] = useState('');
  const [selectedMainCatId, setSelectedMainCatId] = useState<string>('');
  const [selectedProfessionId, setSelectedProfessionId] = useState<string>('');
  const [expandedCatId, setExpandedCatId] = useState<string>('');

  const [scope, setScope] = useState<ScopeKey>('near_me');
  const [regionFilter, setRegionFilter] = useState(customer?.district ?? '');
  const [districtFilter, setDistrictFilter] = useState('');
  const [wardFilter, setWardFilter] = useState(customer?.ward ?? '');
  const [locationDrawerOpen, setLocationDrawerOpen] = useState(false);

  const [matchedProfessions, setMatchedProfessions] = useState<
    Array<{ id: string; mainCategoryId: string; nameEn: string; nameSw: string }>
  >([]);
  const [matchedProblem, setMatchedProblem] = useState(false);
  const [results, setResults] = useState<DirectoryProfessionalResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);

  const loadDirectoryMeta = useCallback(async () => {
    try {
      const data = await itafuteApi.getServiceDirectory();
      setMainCategories(data.mainCategories);
      setAllProfessions(data.professions);
      setProblemRules(data.problemRules);
    } catch {
      // keep empty until retry
    }
  }, []);

  const searchPros = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await itafuteApi.searchProfessionals({
          q: query.trim() || undefined,
          mainCategoryId: selectedMainCatId || undefined,
          professionId: selectedProfessionId || undefined,
          region: scope === 'nationwide' ? undefined : regionFilter.trim() || undefined,
          district: scope === 'nationwide' ? undefined : districtFilter.trim() || undefined,
          ward: scope === 'nationwide' ? undefined : wardFilter.trim() || undefined,
          scope,
        });
        setResults(res.professionals);
        setMatchedProfessions(res.matchedProfessions);
        setMatchedProblem(res.matchedProblemOrProfession);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [query, selectedMainCatId, selectedProfessionId, scope, regionFilter, districtFilter, wardFilter],
  );

  useEffect(() => {
    void loadDirectoryMeta();
  }, [loadDirectoryMeta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void searchPros();
    }, 320);
    return () => clearTimeout(timer);
  }, [searchPros]);

  const activeLocationSummary =
    scope === 'nationwide'
      ? sw ? 'Tanzania Yote' : 'Across Tanzania'
      : [wardFilter.trim(), districtFilter.trim(), regionFilter.trim()].filter(Boolean).join(', ') ||
        (sw ? 'Weka eneo lako' : 'Set location');

  function clearFilters() {
    setQuery('');
    setSelectedMainCatId('');
    setSelectedProfessionId('');
    setExpandedCatId('');
  }

  return (
    <View style={styles.root}>
      {/* Clean Minimalist Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.75}>
          <Ionicons name="arrow-back" size={20} color="#111827" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>
            {sw ? 'Mafundi & Wataalamu' : 'Pros & Fundis'}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {sw
              ? 'Eleza tatizo lako au chagua huduma'
              : 'Describe your problem or browse services'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadDirectoryMeta();
              void searchPros(true);
            }}
            tintColor="#111827"
          />
        }
      >
        {/* Problem-Based Search Input */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#111827" />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={(txt) => {
              setQuery(txt);
              if (txt.trim()) setSelectedProfessionId('');
            }}
            placeholder={
              sw
                ? 'Mf. "Kioo cha iPhone kimepasuka" au "fundi bomba"'
                : 'e.g. "My iPhone screen is broken" or "plumber"'
            }
            placeholderTextColor="#9CA3AF"
            returnKeyType="search"
            onSubmitEditing={() => void searchPros()}
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color="#9CA3AF" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Clickable Example Problem Prompts */}
        {!query.trim() && problemRules.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.examplesRow}
          >
            {problemRules.slice(0, 8).map((rule) => {
              const label = sw ? rule.exampleSw : rule.exampleEn;
              return (
                <TouchableOpacity
                  key={rule.id}
                  style={styles.examplePill}
                  onPress={() => setQuery(label)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.exampleText}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Smart Problem Match Diagnosis */}
        {matchedProblem && matchedProfessions.length > 0 && query.trim().length > 0 ? (
          <View style={styles.matchBox}>
            <Text style={styles.matchLabel}>
              {sw ? 'Wataalamu wanaofaa kwa tatizo hili:' : 'Matched professions for this request:'}
            </Text>
            <View style={styles.chipWrap}>
              {matchedProfessions.map((p) => {
                const active = selectedProfessionId === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.matchChip, active && styles.matchChipActive]}
                    onPress={() => setSelectedProfessionId(active ? '' : p.id)}
                  >
                    <Text style={[styles.matchChipText, active && styles.matchChipTextActive]}>
                      {sw ? p.nameSw : p.nameEn}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Location Scope Pills + Optional Ward / District / Region Input */}
        <View style={styles.locationBlock}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.scopeRow}
          >
            {SCOPE_OPTIONS.map((opt) => {
              const active = scope === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.scopePill, active && styles.scopePillActive]}
                  onPress={() => setScope(opt.key)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.scopeText, active && styles.scopeTextActive]}>
                    {sw ? opt.labelSw : opt.labelEn}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={styles.locTriggerPill}
              onPress={() => setLocationDrawerOpen((v) => !v)}
              activeOpacity={0.75}
            >
              <Ionicons name="location-outline" size={14} color="#111827" />
              <Text style={styles.locTriggerText} numberOfLines={1}>
                {activeLocationSummary}
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {locationDrawerOpen ? (
            <View style={styles.locDrawer}>
              <TextInput
                style={styles.locInput}
                value={wardFilter}
                onChangeText={setWardFilter}
                placeholder={sw ? 'Kata / Mtaa (mf. Kawe, Sinza)' : 'Ward / area (e.g. Kawe, Mikocheni)'}
                placeholderTextColor="#9CA3AF"
              />
              <TextInput
                style={styles.locInput}
                value={districtFilter}
                onChangeText={setDistrictFilter}
                placeholder={sw ? 'Wilaya (mf. Kinondoni, Ilala)' : 'District (e.g. Kinondoni, Ilala)'}
                placeholderTextColor="#9CA3AF"
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                <TouchableOpacity
                  style={[styles.regChip, !regionFilter && styles.regChipActive]}
                  onPress={() => setRegionFilter('')}
                >
                  <Text style={[styles.regChipText, !regionFilter && styles.regChipTextActive]}>
                    {sw ? 'Mikoa Yote' : 'Any Region'}
                  </Text>
                </TouchableOpacity>
                {TANZANIA_REGIONS.slice(0, 12).map((reg) => {
                  const active = regionFilter === reg;
                  return (
                    <TouchableOpacity
                      key={reg}
                      style={[styles.regChip, active && styles.regChipActive]}
                      onPress={() => setRegionFilter(active ? '' : reg)}
                    >
                      <Text style={[styles.regChipText, active && styles.regChipTextActive]}>
                        {reg}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </View>

        {/* Expandable Dynamic Categories A-M (fetched from DB, never hardcoded) */}
        <View style={styles.catSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              {sw ? 'Kategoria za Huduma' : 'Service Categories'}
            </Text>
            {selectedMainCatId || selectedProfessionId || query ? (
              <TouchableOpacity onPress={clearFilters}>
                <Text style={styles.clearLink}>{sw ? 'Ondoa vichujio' : 'Clear filters'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catStrip}
          >
            <TouchableOpacity
              style={[styles.catPill, !selectedMainCatId && styles.catPillActive]}
              onPress={() => {
                setSelectedMainCatId('');
                setSelectedProfessionId('');
                setExpandedCatId('');
              }}
            >
              <Text style={[styles.catPillText, !selectedMainCatId && styles.catPillTextActive]}>
                {sw ? 'Zote' : 'All'}
              </Text>
            </TouchableOpacity>
            {mainCategories.map((cat) => {
              const active = selectedMainCatId === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.catPill, active && styles.catPillActive]}
                  onPress={() => {
                    const next = active ? '' : cat.id;
                    setSelectedMainCatId(next);
                    setExpandedCatId(next);
                    setSelectedProfessionId('');
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                    {sw ? cat.nameSw : cat.nameEn}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {expandedCatId ? (
            <View style={styles.subProfWrap}>
              {allProfessions
                .filter((p) => p.mainCategoryId === expandedCatId)
                .map((prof) => {
                  const active = selectedProfessionId === prof.id;
                  return (
                    <TouchableOpacity
                      key={prof.id}
                      style={[styles.subProfChip, active && styles.subProfChipActive]}
                      onPress={() => setSelectedProfessionId(active ? '' : prof.id)}
                    >
                      <Text style={[styles.subProfText, active && styles.subProfTextActive]}>
                        {sw ? prof.nameSw : prof.nameEn}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </View>
          ) : null}
        </View>

        {/* Results Count */}
        <View style={styles.divider} />
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            {sw ? 'Wataalamu Waliosajiliwa' : 'Registered Professionals'}
          </Text>
          <Text style={styles.countText}>{results.length}</Text>
        </View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="small" color="#111827" />
          </View>
        ) : results.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={28} color="#9CA3AF" />
            <Text style={styles.emptyTitle}>
              {sw
                ? 'Hakuna mtaalamu aliyesajiliwa anayelingana bado'
                : 'No registered professionals match yet'}
            </Text>
            <Text style={styles.emptySub}>
              {sw
                ? 'ITAFUTE huonyesha wataalamu halisi waliosajiliwa pekee. Jaribu kupanua eneo hadi "Tanzania Yote" au tafuta huduma nyingine.'
                : 'ITAFUTE only shows real registered professionals. Try widening the location to "All TZ" or clearing filters.'}
            </Text>
            {scope !== 'nationwide' ? (
              <TouchableOpacity
                style={styles.emptyBtn}
                onPress={() => setScope('nationwide')}
                activeOpacity={0.8}
              >
                <Text style={styles.emptyBtnText}>
                  {sw ? 'Tafuta Tanzania Yote' : 'Search across Tanzania'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.resultsList}>
            {results.map((item) => {
              const { seller, professions, locationMatchLabel, locationTier, reviewsCount } = item;
              const isNearBadge = locationTier === 'ward_or_covered_area';
              const initials = seller.shopName.slice(0, 2).toUpperCase();
              return (
                <TouchableOpacity
                  key={seller.id}
                  style={styles.providerCard}
                  onPress={() => setSelectedProviderId(seller.id)}
                  activeOpacity={0.78}
                >
                  <View style={styles.cardTop}>
                    {seller.avatarUrl ? (
                      <Image source={{ uri: seller.avatarUrl }} style={styles.cardAvatar} />
                    ) : (
                      <View style={styles.cardAvatarFallback}>
                        <Text style={styles.cardInitials}>{initials}</Text>
                      </View>
                    )}

                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.cardNameRow}>
                        <Text style={styles.cardName} numberOfLines={1}>
                          {seller.shopName}
                        </Text>
                        {seller.verificationStatus === 'verified' ? (
                          <Ionicons name="checkmark-circle" size={15} color="#111827" />
                        ) : null}
                        {seller.credentialVerified ? (
                          <Ionicons name="shield-checkmark" size={14} color="#059669" />
                        ) : null}
                      </View>
                      <Text style={styles.cardProfs} numberOfLines={1}>
                        {professions.map((p) => (sw ? p.nameSw : p.nameEn)).join(' · ')}
                      </Text>
                      <View style={styles.cardMetaRow}>
                        <Text
                          style={[
                            styles.locMatchText,
                            isNearBadge && styles.locMatchTextHighlight,
                          ]}
                        >
                          {locationMatchLabel}
                        </Text>
                        <Text style={styles.dotSep}>·</Text>
                        <Ionicons name="star" size={11} color="#111827" />
                        <Text style={styles.ratingText}>
                          {seller.ratingAvg > 0 ? seller.ratingAvg.toFixed(1) : sw ? 'Mpya' : 'New'}
                          {reviewsCount > 0 ? ` (${reviewsCount})` : ''}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {seller.bio ? (
                    <Text style={styles.cardBio} numberOfLines={2}>
                      {seller.bio}
                    </Text>
                  ) : null}

                  <View style={styles.cardFooter}>
                    <Text style={styles.priceText}>
                      {seller.startingPriceTzs && seller.startingPriceTzs > 0
                        ? `${sw ? 'Kuanzia' : 'From'} ${formatTzs(seller.startingPriceTzs)}`
                        : sw ? 'Wasiliana kwa makadirio' : 'Contact for quote'}
                    </Text>
                    <Text style={styles.viewProfileText}>
                      {sw ? 'Fungua Wasifu →' : 'View Profile →'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      <ServiceProviderProfileModal
        visible={selectedProviderId !== null}
        sellerId={selectedProviderId}
        customer={customer}
        lang={lang}
        onClose={() => setSelectedProviderId(null)}
        onBookService={onBookService}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F7F7F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#111827', letterSpacing: -0.3 },
  headerSub: { fontSize: 12.5, color: '#6B7280' },
  scroll: { flex: 1 },
  content: { padding: 18, paddingBottom: 40, gap: 14 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  searchInput: { flex: 1, fontSize: 14, color: '#111827' },
  examplesRow: { gap: 8, paddingRight: 8 },
  examplePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  exampleText: { fontSize: 12.5, color: '#374151' },
  matchBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F7F7F7',
    gap: 8,
  },
  matchLabel: { fontSize: 12, fontWeight: '600', color: '#6B7280' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  matchChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  matchChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  matchChipText: { fontSize: 12.5, fontWeight: '500', color: '#111827' },
  matchChipTextActive: { color: '#FFFFFF' },
  locationBlock: { gap: 10 },
  scopeRow: { gap: 7, alignItems: 'center', paddingRight: 10 },
  scopePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  scopePillActive: { backgroundColor: '#111827', borderColor: '#111827' },
  scopeText: { fontSize: 12.5, fontWeight: '500', color: '#374151' },
  scopeTextActive: { color: '#FFFFFF', fontWeight: '600' },
  locTriggerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F7F7F7',
    maxWidth: 190,
  },
  locTriggerText: { fontSize: 12.5, fontWeight: '500', color: '#111827' },
  locDrawer: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F7F7F7',
    gap: 8,
  },
  locInput: {
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: '#111827',
  },
  regChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBEBEB',
  },
  regChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  regChipText: { fontSize: 12, color: '#374151' },
  regChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  catSection: { gap: 9 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15.5, fontWeight: '600', color: '#111827' },
  clearLink: { fontSize: 12.5, fontWeight: '600', color: '#6B7280', textDecorationLine: 'underline' },
  catStrip: { gap: 7, paddingRight: 8 },
  catPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
  },
  catPillActive: { backgroundColor: '#111827', borderColor: '#111827' },
  catPillText: { fontSize: 12.5, fontWeight: '500', color: '#374151' },
  catPillTextActive: { color: '#FFFFFF', fontWeight: '600' },
  subProfWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  subProfChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F7F7F7',
  },
  subProfChipActive: { backgroundColor: '#111827' },
  subProfText: { fontSize: 12, color: '#374151' },
  subProfTextActive: { color: '#FFFFFF', fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#EBEBEB' },
  countText: { fontSize: 13, fontWeight: '600', color: '#6B7280' },
  stateBox: { paddingVertical: 32, alignItems: 'center' },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 20,
    gap: 8,
    borderRadius: 14,
    backgroundColor: '#F7F7F7',
  },
  emptyTitle: { fontSize: 14.5, fontWeight: '600', color: '#111827', textAlign: 'center' },
  emptySub: { fontSize: 13, color: '#6B7280', textAlign: 'center', lineHeight: 19 },
  emptyBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#111827',
  },
  emptyBtnText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  resultsList: { gap: 12 },
  providerCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EBEBEB',
    backgroundColor: '#FFFFFF',
    gap: 10,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#F7F7F7' },
  cardAvatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInitials: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  cardNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardName: { fontSize: 15.5, fontWeight: '700', color: '#111827', flexShrink: 1 },
  cardProfs: { fontSize: 13, color: '#6B7280' },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  locMatchText: { fontSize: 12, color: '#6B7280' },
  locMatchTextHighlight: { color: '#065F46', fontWeight: '600' },
  dotSep: { fontSize: 12, color: '#9CA3AF' },
  ratingText: { fontSize: 12, fontWeight: '500', color: '#111827' },
  cardBio: { fontSize: 13, color: '#374151', lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  priceText: { fontSize: 13, fontWeight: '600', color: '#111827' },
  viewProfileText: { fontSize: 12.5, fontWeight: '600', color: '#111827' },
});
