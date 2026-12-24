import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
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
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  TANZANIA_REGIONS,
  type CampaignCreatorInvite,
  type CreatorCategory,
  type CreatorProfile,
  type LanguageCode,
  type PaymentMethod,
  type SellerProfile,
} from '@itafute/shared';
import { creatorApi, type EnrichedCampaign } from '../api/creatorClient';
import { formatTzs } from '../utils/format';

export type CreatorsMode = 'business' | 'creator' | 'customer';
export type CreatorsSubView = 'discover' | 'create' | 'tracking' | 'payments';

interface CreatorsStudioScreenProps {
  lang: LanguageCode;
  mode: CreatorsMode;
  initialView?: CreatorsSubView;
  seller?: SellerProfile | null;
  onClose?: () => void;
}

const ACCENT = '#6D28D9';
const ACCENT_DARK = '#5B21B6';
const ACCENT_SOFT = '#F3EEFF';
const ACCENT_BORDER = '#DDD6FE';
const INK = '#0F172A';
const MUTED = '#64748B';
const BORDER = '#E2E8F0';
const SURFACE = '#F8FAFC';

const CATEGORIES: { id: 'all' | CreatorCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'all', label: 'All', icon: 'apps-outline' },
  { id: 'fashion', label: 'Fashion', icon: 'shirt-outline' },
  { id: 'beauty', label: 'Beauty', icon: 'sparkles-outline' },
  { id: 'lifestyle', label: 'Lifestyle', icon: 'cafe-outline' },
  { id: 'technology', label: 'Tech', icon: 'laptop-outline' },
  { id: 'food', label: 'Food', icon: 'restaurant-outline' },
  { id: 'travel', label: 'Travel', icon: 'airplane-outline' },
];

const LOCATIONS = ['All Regions', ...TANZANIA_REGIONS] as const;
const DURATION_OPTIONS = [
  { label: '7 Days', days: 7 },
  { label: '14 Days', days: 14 },
  { label: '30 Days', days: 30 },
] as const;
const FOLLOWER_FILTERS = [
  { label: 'Followers', min: 0 },
  { label: '50K+', min: 50000 },
  { label: '100K+', min: 100000 },
] as const;

const DEFAULT_INSTRUCTIONS = [
  'Start with a natural hook (e.g. "I\'ve been using this for 2 weeks...")',
  'Introduce the product clearly in your own voice',
  'Show texture / fit and how to use it naturally',
  'Duration: 15–60 seconds (Reel / TikTok)',
  'End with CTA & hashtag: #ITAFUTE',
];

function formatFollowers(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

function inviteStatusStyle(status: CampaignCreatorInvite['status']): {
  label: string;
  bg: string;
  fg: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  switch (status) {
    case 'approved':
    case 'published':
    case 'completed':
      return { label: 'Approved', bg: '#DCFCE7', fg: '#15803D', icon: 'checkmark-circle' };
    case 'submitted_for_review':
      return { label: 'Pending review', bg: '#FEF3C7', fg: '#B45309', icon: 'time-outline' };
    case 'revision_requested':
      return { label: 'Revision requested', bg: '#FEE2E2', fg: '#B91C1C', icon: 'refresh' };
    case 'in_production':
    case 'accepted':
      return { label: 'In Production', bg: '#E0E7FF', fg: '#3730A3', icon: 'videocam-outline' };
    case 'declined':
      return { label: 'Declined', bg: '#F1F5F9', fg: '#64748B', icon: 'close' };
    default:
      return { label: 'Invited', bg: '#F1F5F9', fg: '#475569', icon: 'mail-outline' };
  }
}

export function CreatorsStudioScreen({
  lang,
  initialView,
  seller,
  onClose,
}: CreatorsStudioScreenProps) {
  const sw = lang === 'sw';
  const [subView, setSubView] = useState<CreatorsSubView>(initialView ?? 'discover');

  // Data state
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [campaigns, setCampaigns] = useState<EnrichedCampaign[]>([]);
  const [commissionPct, setCommissionPct] = useState(10);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Discover filters
  const [searchQ, setSearchQ] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | CreatorCategory>('all');
  const [locIdx, setLocIdx] = useState(0);
  const [followerIdx, setFollowerIdx] = useState(0);
  const [sortMode, setSortMode] = useState<'featured' | 'followers' | 'engagement' | 'price_asc'>('featured');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [selectedCreatorIds, setSelectedCreatorIds] = useState<string[]>([]);
  const [activeProfile, setActiveProfile] = useState<CreatorProfile | null>(null);

  // 4-Step Create Campaign Studio state
  const [createStep, setCreateStep] = useState<1 | 2 | 3 | 4>(1);
  const [campTitle, setCampTitle] = useState('');
  const [campCategory, setCampCategory] = useState<CreatorCategory>('beauty');
  const [campBrief, setCampBrief] = useState('');
  const [campRefVideoUrl, setCampRefVideoUrl] = useState('');
  const [campDurationDays, setCampDurationDays] = useState(7);
  const [uploadingRefVideo, setUploadingRefVideo] = useState(false);
  const [checkedInstructions, setCheckedInstructions] = useState<string[]>(DEFAULT_INSTRUCTIONS);
  const [campBudgetText, setCampBudgetText] = useState('500000');
  const [campCreatorsCount, setCampCreatorsCount] = useState(3);
  const [campPaymentMethod, setCampPaymentMethod] = useState<PaymentMethod>('mpesa');
  const [createdCampaignId, setCreatedCampaignId] = useState<string | null>(null);

  // Invite-to-specific-campaign picker modal (#7)
  const [inviteCreatorTarget, setInviteCreatorTarget] = useState<CreatorProfile | null>(null);
  const [inviteFeeText, setInviteFeeText] = useState('');

  // Tracking & Submissions state
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [trackingTab, setTrackingTab] = useState<'submissions' | 'creators' | 'payments'>('submissions');
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState(false);
  const [revisionModalTarget, setRevisionModalTarget] = useState<{
    campaignId: string;
    inviteId: string;
    handle: string;
  } | null>(null);
  const [revisionFeedbackText, setRevisionFeedbackText] = useState(
    'Please make the intro more natural and show the product texture clearly.',
  );

  const locFilter = LOCATIONS[locIdx];
  const minFollowers = FOLLOWER_FILTERS[followerIdx].min;

  const loadAll = useCallback(async () => {
    try {
      const [crtRes, cmpRes] = await Promise.all([
        creatorApi.listCreators({
          q: searchQ.trim() || undefined,
          category: catFilter !== 'all' ? catFilter : undefined,
          location: locFilter !== 'All Regions' ? locFilter : undefined,
          minFollowers: minFollowers || undefined,
          sort: sortMode,
        }),
        creatorApi.listCampaigns(),
      ]);
      setCreators(crtRes.creators);
      setCommissionPct(crtRes.config.defaultCommissionPct);
      setCampaigns(cmpRes.campaigns);
      if (!selectedCampaignId && cmpRes.campaigns.length > 0) {
        setSelectedCampaignId(cmpRes.campaigns[0].campaign.id);
      }
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQ, catFilter, locFilter, minFollowers, sortMode, selectedCampaignId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeCampaign = useMemo(() => {
    if (campaigns.length === 0) return null;
    return campaigns.find((c) => c.campaign.id === selectedCampaignId) ?? campaigns[0];
  }, [campaigns, selectedCampaignId]);

  const parsedBudget = Math.max(50000, Number(campBudgetText.replace(/[^0-9]/g, '')) || 1000000);
  const estCommission = Math.round((parsedBudget * commissionPct) / 100);
  const estPool = parsedBudget - estCommission;

  function toggleCreatorSelection(id: string) {
    setSelectedCreatorIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleFavorite(id: string) {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleInstruction(item: string) {
    setCheckedInstructions((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  async function handleAutoRecommend() {
    setBusy(true);
    try {
      const res = await creatorApi.recommendCreators({
        category: campCategory,
        location: 'Dar es Salaam',
        totalBudgetTzs: parsedBudget,
        creatorsRequired: campCreatorsCount,
      });
      setSelectedCreatorIds(res.recommended.map((r) => r.creator.id));
      Alert.alert(
        'ITAFUTE Recommended Creators',
        `Matched ${res.recommended.length} verified creators for your ${formatTzs(parsedBudget)} budget.`,
      );
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Recommendation failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadReferenceVideo() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo & video library access to upload a reference video.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 0.8,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingRefVideo(true);
    try {
      let base64Data = asset.base64 ?? '';
      if (!base64Data && asset.uri) {
        const resp = await fetch(asset.uri);
        const blob = await resp.blob();
        base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result ?? ''));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
      if (!base64Data) {
        Alert.alert('Upload failed', 'Could not read video file. You can paste a reference video URL instead.');
        return;
      }
      const uploaded = await creatorApi.uploadMedia({
        base64Data,
        mimeType: asset.mimeType ?? 'video/mp4',
      });
      setCampRefVideoUrl(uploaded.url);
      Alert.alert('Reference Video Uploaded!', 'Creators will be able to watch your video brief.');
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload video');
    } finally {
      setUploadingRefVideo(false);
    }
  }

  async function handleInviteToExistingCampaign(campaignId: string) {
    if (!inviteCreatorTarget) return;
    setBusy(true);
    try {
      const fee = Number(inviteFeeText.replace(/[^0-9]/g, '')) || inviteCreatorTarget.startingPriceTzs;
      await creatorApi.applyToCampaign(campaignId, inviteCreatorTarget.id, fee);
      const targetHandle = inviteCreatorTarget.handle;
      setInviteCreatorTarget(null);
      await loadAll();
      Alert.alert('Invitation Sent!', `${targetHandle} has been invited to your campaign.`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not invite creator');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisputeLink(campaignId: string, inviteId: string, handle: string) {
    Alert.alert(
      'Flag Deleted Link',
      `Report that ${handle} removed their campaign post early? This pauses automatic payout for Admin review.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Pause Payout & Flag',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await creatorApi.disputeInvite(
                  campaignId,
                  inviteId,
                  'Campaign link was removed before the agreed duration ended.',
                );
                await loadAll();
              } catch (err) {
                Alert.alert('Error', err instanceof Error ? err.message : 'Could not flag link');
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }

  async function handlePayAndLaunchCampaign() {
    setBusy(true);
    try {
      const created = await creatorApi.createCampaign({
        sellerId: seller?.id,
        sellerName: seller?.shopName ?? 'ITAFUTE Partner Shop',
        title: campTitle.trim() || 'New Brand Campaign',
        category: campCategory,
        briefText: campBrief.trim() || 'Create an authentic video showcasing our product.',
        referenceVideoUrl: campRefVideoUrl.trim() || undefined,
        keyInstructions: checkedInstructions,
        campaignDurationDays: campDurationDays,
        creatorsRequired: campCreatorsCount,
        totalBudgetTzs: parsedBudget,
        creatorIds:
          selectedCreatorIds.length > 0
            ? selectedCreatorIds
            : creators.slice(0, campCreatorsCount).map((c) => c.id),
      });
      await creatorApi.payCampaign(created.campaign.id, campPaymentMethod);
      setCreatedCampaignId(created.campaign.id);
      setSelectedCampaignId(created.campaign.id);
      setCreateStep(4);
      await loadAll();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Campaign launch failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveSubmission(campaignId: string, inviteId: string) {
    setBusy(true);
    try {
      await creatorApi.reviewSubmission(campaignId, inviteId, { decision: 'approve' });
      await loadAll();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Approve failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendRevision() {
    if (!revisionModalTarget) return;
    setBusy(true);
    try {
      await creatorApi.reviewSubmission(revisionModalTarget.campaignId, revisionModalTarget.inviteId, {
        decision: 'revision',
        feedback: revisionFeedbackText.trim() || 'Please refine the intro and include #ITAFUTE.',
      });
      setRevisionModalTarget(null);
      await loadAll();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Revision request failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleReleasePayout(campaignId: string, inviteId: string) {
    setBusy(true);
    try {
      await creatorApi.releasePayout(campaignId, inviteId);
      Alert.alert('Payout Released', 'ITAFUTE has recorded and dispatched the creator payout.');
      await loadAll();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Payout failed');
    } finally {
      setBusy(false);
    }
  }

  function openExternalVideo(url?: string) {
    if (!url) {
      Alert.alert('Video Preview', 'Creator video is ready for playback in ITAFUTE Studio.');
      return;
    }
    Linking.openURL(url).catch(() =>
      Alert.alert('Video Preview', `Video URL: ${url}`),
    );
  }

  // 4 Quick-Action Studio Tiles (Exact Image 1 Layout)
  const studioTiles: {
    key: CreatorsSubView;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [
    { key: 'create', label: 'Create\nCampaign', icon: 'add' },
    { key: 'discover', label: 'Discover\nCreators', icon: 'people' },
    { key: 'tracking', label: 'My\nCampaigns', icon: 'bar-chart' },
    { key: 'payments', label: 'Payments\n& Payouts', icon: 'wallet-outline' },
  ];

  return (
    <View style={styles.root}>
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={ACCENT} />
          <Text style={styles.mutedText}>Loading ITAFUTE Creator Studio...</Text>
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
                void loadAll();
              }}
              tintColor={ACCENT}
            />
          }
        >
          {/* Optional Back Row */}
          {onClose ? (
            <TouchableOpacity onPress={onClose} style={styles.inlineBackBtn}>
              <Ionicons name="chevron-back" size={18} color={INK} />
              <Text style={styles.inlineBackText}>Back</Text>
            </TouchableOpacity>
          ) : null}

          {/* =============================================================== */}
          {/* HERO BANNER (Image 1 Top Gradient Card)                         */}
          {/* =============================================================== */}
          <View style={styles.heroBanner}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.heroTitle}>Creator Marketplace</Text>
              <Text style={styles.heroSub}>
                {sw
                  ? 'Pata, ajiri na simamia influencers kwa ajili ya biashara yako'
                  : 'Find, hire and manage influencers for your brand'}
              </Text>
            </View>
            <View style={styles.heroAvatarWrap}>
              <Image
                source={{ uri: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=300' }}
                style={styles.heroAvatarImg}
              />
              <View style={styles.heroPlayCircle}>
                <Ionicons name="play" size={13} color="#FFFFFF" />
              </View>
            </View>
          </View>

          {/* =============================================================== */}
          {/* 4 QUICK-ACTION STUDIO TILES (Image 1 Exact Grid)                */}
          {/* =============================================================== */}
          <View style={styles.tilesRow}>
            {studioTiles.map((tile) => {
              const active = subView === tile.key;
              return (
                <TouchableOpacity
                  key={tile.key}
                  style={[styles.studioTile, active && styles.studioTileActive]}
                  onPress={() => {
                    if (tile.key === 'payments') {
                      setTrackingTab('payments');
                      setSubView('payments');
                    } else if (tile.key === 'tracking') {
                      setTrackingTab('submissions');
                      setSubView('tracking');
                    } else {
                      setSubView(tile.key);
                    }
                  }}
                  activeOpacity={0.85}
                >
                  <Ionicons name={tile.icon} size={22} color={active ? '#FFFFFF' : ACCENT} />
                  <Text style={[styles.studioTileText, active && styles.studioTileTextActive]}>
                    {tile.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* =============================================================== */}
          {/* VIEW 1: DISCOVER CREATORS (Image 1 Left)                        */}
          {/* =============================================================== */}
          {subView === 'discover' ? (
            <View style={styles.sectionGap}>
              <View>
                <Text style={styles.bigHeading}>Discover Creators</Text>
                <Text style={styles.bigSub}>Find the right creators to grow your business</Text>
              </View>

              {/* Search Bar + Filter Button */}
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Ionicons name="search" size={18} color={MUTED} />
                  <TextInput
                    style={styles.searchInput}
                    value={searchQ}
                    onChangeText={setSearchQ}
                    placeholder="Search creators, niches or keywords..."
                    placeholderTextColor="#94A3B8"
                  />
                  {searchQ ? (
                    <TouchableOpacity onPress={() => setSearchQ('')}>
                      <Ionicons name="close-circle" size={17} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.filterSquareBtn}
                  onPress={() =>
                    setSortMode((prev) =>
                      prev === 'featured'
                        ? 'followers'
                        : prev === 'followers'
                          ? 'engagement'
                          : prev === 'engagement'
                            ? 'price_asc'
                            : 'featured',
                    )
                  }
                >
                  <Ionicons name="options-outline" size={19} color={ACCENT} />
                </TouchableOpacity>
              </View>

              {/* Category Pills with Icons */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {CATEGORIES.map((c) => {
                  const active = catFilter === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.catPill, active && styles.catPillActive]}
                      onPress={() => setCatFilter(c.id)}
                    >
                      <Ionicons name={c.icon} size={14} color={active ? '#FFFFFF' : ACCENT} />
                      <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Compact Filter Dropdown Chips */}
              <View style={styles.compactFilterWrap}>
                <TouchableOpacity
                  style={styles.dropChip}
                  onPress={() => setLocIdx((i) => (i + 1) % LOCATIONS.length)}
                >
                  <Ionicons name="location-outline" size={13} color={INK} />
                  <Text style={styles.dropChipText}>{locFilter}</Text>
                  <Ionicons name="chevron-down" size={12} color={MUTED} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.dropChip}
                  onPress={() => setFollowerIdx((i) => (i + 1) % FOLLOWER_FILTERS.length)}
                >
                  <Ionicons name="people-outline" size={13} color={INK} />
                  <Text style={styles.dropChipText}>{FOLLOWER_FILTERS[followerIdx].label}</Text>
                  <Ionicons name="chevron-down" size={12} color={MUTED} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.dropChip}
                  onPress={() =>
                    setSortMode((prev) =>
                      prev === 'featured'
                        ? 'engagement'
                        : prev === 'engagement'
                          ? 'price_asc'
                          : 'featured',
                    )
                  }
                >
                  <Text style={styles.dropChipText}>
                    Sort:{' '}
                    {sortMode === 'featured'
                      ? 'Best Match'
                      : sortMode === 'engagement'
                        ? 'Engagement'
                        : sortMode === 'followers'
                          ? 'Followers'
                          : 'Lowest Rate'}
                  </Text>
                  <Ionicons name="chevron-down" size={12} color={MUTED} />
                </TouchableOpacity>

                {(catFilter !== 'all' || locIdx !== 0 || followerIdx !== 0 || searchQ) ? (
                  <TouchableOpacity
                    onPress={() => {
                      setCatFilter('all');
                      setLocIdx(0);
                      setFollowerIdx(0);
                      setSearchQ('');
                      setSortMode('featured');
                    }}
                  >
                    <Text style={styles.clearLink}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <Text style={styles.foundCount}>{creators.length} Creators Found</Text>

              {creators.length === 0 ? (
                <View style={styles.studioCard}>
                  <Text style={styles.subSectionTitle}>No creators in this filter yet</Text>
                  <Text style={styles.mutedText}>
                    Only real registered Tanzanian creators appear here. Switch to Creator Studio from the top-right Account menu to register as a creator!
                  </Text>
                </View>
              ) : null}

              {/* Rich Creator Cards (Exact Image 1 Left Layout) */}
              {creators.map((creator) => {
                const isSelected = selectedCreatorIds.includes(creator.id);
                const isFav = favorites.includes(creator.id);
                return (
                  <View key={creator.id} style={[styles.creatorCard, isSelected && styles.creatorCardSelected]}>
                    <View style={styles.creatorTopRow}>
                      <TouchableOpacity
                        style={styles.portraitWrap}
                        onPress={() => setActiveProfile(creator)}
                        activeOpacity={0.85}
                      >
                        <Image source={{ uri: creator.avatarUrl }} style={styles.portraitImg} />
                        <View style={styles.portraitPlay}>
                          <Ionicons name="play" size={13} color="#FFFFFF" />
                        </View>
                      </TouchableOpacity>

                      <View style={{ flex: 1 }}>
                        <View style={styles.rowCenter}>
                          <Text style={styles.creatorName} numberOfLines={1}>
                            {creator.displayName}
                          </Text>
                          {creator.verificationStatus === 'verified' ? (
                            <Ionicons name="checkmark-circle" size={16} color={ACCENT} />
                          ) : null}
                          <TouchableOpacity
                            style={{ marginLeft: 'auto' }}
                            onPress={() => toggleFavorite(creator.id)}
                          >
                            <Ionicons
                              name={isFav ? 'heart' : 'heart-outline'}
                              size={20}
                              color={isFav ? '#E11D48' : '#64748B'}
                            />
                          </TouchableOpacity>
                        </View>

                        <Text style={styles.creatorNiche} numberOfLines={1}>
                          {creator.categories.map((c) => c[0].toUpperCase() + c.slice(1)).join(' · ')}
                        </Text>
                        <View style={styles.locRow}>
                          <Ionicons name="location-outline" size={12} color={MUTED} />
                          <Text style={styles.locText}>{creator.location}</Text>
                        </View>

                        {/* 3-Column Metric Row */}
                        <View style={styles.cardMetricsRow}>
                          <View>
                            <Text style={styles.metricVal}>{formatFollowers(creator.followersCount)}</Text>
                            <Text style={styles.metricLbl}>Followers</Text>
                          </View>
                          <View>
                            <Text style={styles.metricVal}>{creator.engagementRate}%</Text>
                            <Text style={styles.metricLbl}>Engagement</Text>
                          </View>
                          <View style={styles.rateCol}>
                            <Text style={styles.metricLbl}>From</Text>
                            <Text style={styles.rateVal}>{formatTzs(creator.startingPriceTzs)}</Text>
                          </View>
                        </View>

                        {/* Clickable Social Links Row (#8) */}
                        <View style={styles.compactFilterWrap}>
                          {creator.instagramUrl ? (
                            <TouchableOpacity
                              style={styles.socialChip}
                              onPress={() => openExternalVideo(creator.instagramUrl)}
                            >
                              <Ionicons name="logo-instagram" size={12} color={ACCENT} />
                              <Text style={styles.socialChipText}>IG</Text>
                            </TouchableOpacity>
                          ) : null}
                          {creator.tiktokUrl ? (
                            <TouchableOpacity
                              style={styles.socialChip}
                              onPress={() => openExternalVideo(creator.tiktokUrl)}
                            >
                              <Ionicons name="musical-notes-outline" size={12} color={INK} />
                              <Text style={styles.socialChipText}>TikTok</Text>
                            </TouchableOpacity>
                          ) : null}
                          {creator.youtubeUrl ? (
                            <TouchableOpacity
                              style={styles.socialChip}
                              onPress={() => openExternalVideo(creator.youtubeUrl)}
                            >
                              <Ionicons name="logo-youtube" size={12} color="#DC2626" />
                              <Text style={styles.socialChipText}>YT</Text>
                            </TouchableOpacity>
                          ) : null}
                          {creator.twitterUrl ? (
                            <TouchableOpacity
                              style={styles.socialChip}
                              onPress={() => openExternalVideo(creator.twitterUrl)}
                            >
                              <Text style={styles.socialChipText}>X</Text>
                            </TouchableOpacity>
                          ) : null}
                          {creator.facebookUrl ? (
                            <TouchableOpacity
                              style={styles.socialChip}
                              onPress={() => openExternalVideo(creator.facebookUrl)}
                            >
                              <Ionicons name="logo-facebook" size={12} color="#1D4ED8" />
                              <Text style={styles.socialChipText}>FB</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>

                        {/* 3 Portfolio Thumbs + "+5" Overflow Tile */}
                        <View style={styles.miniPortfolioRow}>
                          {creator.portfolio.slice(0, 3).map((item) => (
                            <Image
                              key={item.id}
                              source={{ uri: item.thumbnailUrl }}
                              style={styles.miniPortfolioImg}
                            />
                          ))}
                          <TouchableOpacity
                            style={styles.morePortfolioTile}
                            onPress={() => setActiveProfile(creator)}
                          >
                            <Text style={styles.morePortfolioText}>+5</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>

                    {/* Dual CTA Row (View Profile + Invite to Specific Campaign #7) */}
                    <View style={styles.dualCtaRow}>
                      <TouchableOpacity
                        style={styles.viewProfileBtn}
                        onPress={() => setActiveProfile(creator)}
                      >
                        <Text style={styles.viewProfileText}>View Profile</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.inviteBtn, isSelected && styles.inviteBtnSelected]}
                        onPress={() => {
                          setInviteCreatorTarget(creator);
                          setInviteFeeText(String(creator.startingPriceTzs));
                        }}
                      >
                        <Ionicons name="paper-plane-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.inviteBtnText}>Invite to Campaign</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}

              {selectedCreatorIds.length > 0 ? (
                <TouchableOpacity
                  style={styles.primaryCta}
                  onPress={() => {
                    setCampCreatorsCount(selectedCreatorIds.length);
                    setCreateStep(1);
                    setSubView('create');
                  }}
                >
                  <Text style={styles.primaryCtaText}>
                    Launch Campaign with {selectedCreatorIds.length} Creator
                    {selectedCreatorIds.length > 1 ? 's' : ''} →
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* =============================================================== */}
          {/* VIEW 2: CREATE CAMPAIGN — 4-STEP CREATOR STUDIO                 */}
          {/* =============================================================== */}
          {subView === 'create' ? (
            <View style={styles.sectionGap}>
              <View style={styles.stepperRow}>
                {[
                  { num: 1 as const, label: 'Details' },
                  { num: 2 as const, label: 'Creators' },
                  { num: 3 as const, label: 'Payment' },
                  { num: 4 as const, label: 'Launch' },
                ].map((s, idx) => {
                  const done = createStep > s.num;
                  const active = createStep === s.num;
                  return (
                    <React.Fragment key={s.num}>
                      <TouchableOpacity
                        style={styles.stepItem}
                        onPress={() => s.num < 4 && setCreateStep(s.num)}
                      >
                        <View style={[styles.stepCircle, (active || done) && styles.stepCircleActive]}>
                          {done ? (
                            <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                          ) : (
                            <Text style={[styles.stepNum, active && styles.stepNumActive]}>{s.num}</Text>
                          )}
                        </View>
                        <Text style={[styles.stepLabel, active && styles.stepLabelActive]}>{s.label}</Text>
                      </TouchableOpacity>
                      {idx < 3 ? <View style={[styles.stepLine, done && styles.stepLineActive]} /> : null}
                    </React.Fragment>
                  );
                })}
              </View>

              {createStep === 1 ? (
                <View style={styles.studioCard}>
                  <Text style={styles.fieldLabel}>Campaign Title *</Text>
                  <TextInput style={styles.textInput} value={campTitle} onChangeText={setCampTitle} />

                  <Text style={styles.fieldLabel}>Industry / Category *</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {CATEGORIES.filter((c) => c.id !== 'all').map((c) => {
                      const active = campCategory === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          style={[styles.catPill, active && styles.catPillActive]}
                          onPress={() => setCampCategory(c.id as CreatorCategory)}
                        >
                          <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                            {c.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <Text style={styles.fieldLabel}>Campaign Brief *</Text>
                  <TextInput
                    style={[styles.textInput, styles.textArea]}
                    value={campBrief}
                    onChangeText={setCampBrief}
                    multiline
                    maxLength={500}
                  />

                  <Text style={styles.fieldLabel}>Reference Video (Upload from Phone or Paste Link) *</Text>
                  <TouchableOpacity
                    style={styles.recommendBtn}
                    onPress={() => void handleUploadReferenceVideo()}
                    disabled={uploadingRefVideo}
                  >
                    <Ionicons name="cloud-upload-outline" size={16} color={ACCENT} />
                    <Text style={styles.recommendBtnText}>
                      {uploadingRefVideo ? 'Uploading Reference Video...' : 'Upload Reference Video from Phone'}
                    </Text>
                  </TouchableOpacity>
                  <TextInput
                    style={styles.textInput}
                    value={campRefVideoUrl}
                    onChangeText={setCampRefVideoUrl}
                    placeholder="Or paste Reference TikTok / Reel URL"
                    autoCapitalize="none"
                  />

                  <Text style={styles.fieldLabel}>Campaign Duration (Days link must stay live for payout)</Text>
                  <View style={styles.chipRow}>
                    {DURATION_OPTIONS.map((opt) => {
                      const active = campDurationDays === opt.days;
                      return (
                        <TouchableOpacity
                          key={opt.days}
                          style={[styles.catPill, active && styles.catPillActive]}
                          onPress={() => setCampDurationDays(opt.days)}
                        >
                          <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Script & Talking Points</Text>
                  <View style={styles.checklistWrap}>
                    {DEFAULT_INSTRUCTIONS.map((item) => {
                      const checked = checkedInstructions.includes(item);
                      return (
                        <TouchableOpacity
                          key={item}
                          style={styles.checkRow}
                          onPress={() => toggleInstruction(item)}
                        >
                          <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                            {checked ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : null}
                          </View>
                          <Text style={styles.checkText}>{item}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.dualRow}>
                    <View style={{ flex: 1.4 }}>
                      <Text style={styles.fieldLabel}>Total Budget (TZS) *</Text>
                      <TextInput
                        style={styles.textInput}
                        value={campBudgetText}
                        onChangeText={setCampBudgetText}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Creators</Text>
                      <View style={styles.counterRow}>
                        <TouchableOpacity
                          style={styles.counterBtn}
                          onPress={() => setCampCreatorsCount((n) => Math.max(1, n - 1))}
                        >
                          <Text style={styles.counterBtnText}>−</Text>
                        </TouchableOpacity>
                        <Text style={styles.counterValue}>{campCreatorsCount}</Text>
                        <TouchableOpacity
                          style={styles.counterBtn}
                          onPress={() => setCampCreatorsCount((n) => Math.min(20, n + 1))}
                        >
                          <Text style={styles.counterBtnText}>+</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  <TouchableOpacity style={styles.primaryCta} onPress={() => setCreateStep(2)}>
                    <Text style={styles.primaryCtaText}>Next: Select Creators →</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {createStep === 2 ? (
                <View style={styles.studioCard}>
                  <View style={styles.financeBox}>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabel}>Total Budget</Text>
                      <Text style={styles.financeValue}>{formatTzs(parsedBudget)}</Text>
                    </View>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabel}>ITAFUTE Fee ({commissionPct}%)</Text>
                      <Text style={styles.financeValue}>{formatTzs(estCommission)}</Text>
                    </View>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabelStrong}>Creators Payout Pool</Text>
                      <Text style={styles.financeValueStrong}>{formatTzs(estPool)}</Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.recommendBtn}
                    onPress={() => void handleAutoRecommend()}
                    disabled={busy}
                  >
                    <Ionicons name="sparkles" size={16} color={ACCENT} />
                    <Text style={styles.recommendBtnText}>
                      Auto-Recommend {campCreatorsCount} Best Creators
                    </Text>
                  </TouchableOpacity>

                  {creators.map((c) => {
                    const picked = selectedCreatorIds.includes(c.id);
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[styles.miniCreatorRow, picked && styles.miniCreatorRowActive]}
                        onPress={() => toggleCreatorSelection(c.id)}
                      >
                        <Image source={{ uri: c.avatarUrl }} style={styles.miniAvatar} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.miniHandle}>{c.handle}</Text>
                          <Text style={styles.mutedText}>
                            {formatFollowers(c.followersCount)} · {c.engagementRate}% eng · {formatTzs(c.startingPriceTzs)}
                          </Text>
                        </View>
                        <View style={[styles.checkBox, picked && styles.checkBoxActive]}>
                          {picked ? <Ionicons name="checkmark" size={12} color="#FFFFFF" /> : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  <View style={styles.dualRow}>
                    <TouchableOpacity style={styles.secondaryBtn} onPress={() => setCreateStep(1)}>
                      <Text style={styles.secondaryBtnText}>← Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.primaryCta, { flex: 1 }]} onPress={() => setCreateStep(3)}>
                      <Text style={styles.primaryCtaText}>Next: Payment →</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {createStep === 3 ? (
                <View style={styles.studioCard}>
                  <Text style={styles.bigHeading}>ITAFUTE Protected Payment</Text>
                  <Text style={styles.mutedText}>
                    Funds are collected via licensed Tanzanian payment providers and released to creators only when you approve their videos.
                  </Text>
                  <View style={styles.financeBox}>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabel}>Total Budget</Text>
                      <Text style={styles.financeValueStrong}>{formatTzs(parsedBudget)}</Text>
                    </View>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabel}>ITAFUTE Commission ({commissionPct}%)</Text>
                      <Text style={styles.financeValue}>{formatTzs(estCommission)}</Text>
                    </View>
                    <View style={styles.financeRow}>
                      <Text style={styles.financeLabelStrong}>Creators Allocation</Text>
                      <Text style={styles.financeValueStrong}>{formatTzs(estPool)}</Text>
                    </View>
                  </View>
                  <View style={styles.payGrid}>
                    {(
                      [
                        { id: 'mpesa', label: 'M-Pesa' },
                        { id: 'tigopesa', label: 'Tigo Pesa' },
                        { id: 'airtel_money', label: 'Airtel Money' },
                        { id: 'card', label: 'Visa / Card' },
                      ] as const
                    ).map((m) => (
                      <TouchableOpacity
                        key={m.id}
                        style={[styles.payChip, campPaymentMethod === m.id && styles.payChipActive]}
                        onPress={() => setCampPaymentMethod(m.id)}
                      >
                        <Text style={[styles.payChipText, campPaymentMethod === m.id && styles.payChipTextActive]}>
                          {m.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.dualRow}>
                    <TouchableOpacity style={styles.secondaryBtn} onPress={() => setCreateStep(2)}>
                      <Text style={styles.secondaryBtnText}>← Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryCta, { flex: 1 }]}
                      onPress={() => void handlePayAndLaunchCampaign()}
                      disabled={busy}
                    >
                      <Text style={styles.primaryCtaText}>
                        {busy ? 'Processing...' : `Pay ${formatTzs(parsedBudget)} & Launch`}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {createStep === 4 ? (
                <View style={styles.launchCard}>
                  <View style={styles.launchCheckCircle}>
                    <Ionicons name="checkmark" size={32} color="#FFFFFF" />
                  </View>
                  <Text style={styles.bigHeading}>Campaign Funded & Live!</Text>
                  <Text style={[styles.mutedText, { textAlign: 'center' }]}>
                    Invitations and your Reference Video Brief have been sent to your creators.
                  </Text>
                  <TouchableOpacity
                    style={[styles.primaryCta, { width: '100%' }]}
                    onPress={() => {
                      if (createdCampaignId) setSelectedCampaignId(createdCampaignId);
                      setCreateStep(1);
                      setTrackingTab('submissions');
                      setSubView('tracking');
                    }}
                  >
                    <Text style={styles.primaryCtaText}>Open Campaign Management →</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* =============================================================== */}
          {/* VIEW 3 & 4: CAMPAIGN MANAGEMENT, SUBMISSIONS & PAYOUTS (Img 2)  */}
          {/* =============================================================== */}
          {(subView === 'tracking' || subView === 'payments') && activeCampaign ? (
            <View style={styles.sectionGap}>
              {campaigns.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {campaigns.map((c) => {
                    const active = c.campaign.id === activeCampaign.campaign.id;
                    return (
                      <TouchableOpacity
                        key={c.campaign.id}
                        style={[styles.catPill, active && styles.catPillActive]}
                        onPress={() => setSelectedCampaignId(c.campaign.id)}
                      >
                        <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                          {c.campaign.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}

              {/* Campaign Management Hero Card (Image 2 Top Section) */}
              <View style={styles.studioCard}>
                {/* Reference Video Preview */}
                <TouchableOpacity
                  style={styles.refHeroWrap}
                  onPress={() => openExternalVideo(activeCampaign.campaign.referenceVideoUrl)}
                  activeOpacity={0.9}
                >
                  <Image
                    source={{
                      uri:
                        activeCampaign.campaign.referenceThumbUrl ??
                        'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=600',
                    }}
                    style={styles.refHeroImg}
                  />
                  <View style={styles.refVideoPill}>
                    <Text style={styles.refVideoPillText}>Reference Video</Text>
                  </View>
                  <View style={styles.refHeroPlay}>
                    <Ionicons name="play" size={22} color="#FFFFFF" />
                  </View>
                  <View style={styles.refDurationBadge}>
                    <Text style={styles.refDurationText}>
                      0:{activeCampaign.campaign.referenceVideoDurationSec ?? 42}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.rowCenter}>
                  <Text style={[styles.bigHeading, { flex: 1 }]}>{activeCampaign.campaign.title}</Text>
                  <View style={styles.activePurplePill}>
                    <Text style={styles.activePurplePillText}>
                      {activeCampaign.campaign.status === 'completed' ? 'Completed' : 'Active'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.mutedText}>{activeCampaign.campaign.briefText}</Text>

                {/* 4-Metric Summary Grid (Budget, Creators, Deliverables, Period) */}
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryLbl}>Total Budget</Text>
                    <Text style={styles.summaryVal}>{formatTzs(activeCampaign.campaign.totalBudgetTzs)}</Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryLbl}>Creators</Text>
                    <Text style={styles.summaryVal}>{activeCampaign.invites.length} Creators</Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryLbl}>ITAFUTE Fee ({activeCampaign.campaign.commissionRatePct}%)</Text>
                    <Text style={styles.summaryVal}>{formatTzs(activeCampaign.campaign.platformCommissionTzs)}</Text>
                  </View>
                  <View style={styles.summaryCell}>
                    <Text style={styles.summaryLbl}>Campaign Period</Text>
                    <Text style={styles.summaryVal}>
                      {activeCampaign.campaign.startDate.slice(5)} – {activeCampaign.campaign.endDate.slice(5)}
                    </Text>
                  </View>
                </View>

                {/* Script & Talking Points Card (Image 2 Right Card) */}
                <View style={styles.scriptBox}>
                  <View style={styles.rowCenter}>
                    <Ionicons name="document-text-outline" size={16} color={ACCENT} />
                    <Text style={styles.scriptHeading}>Script & Talking Points</Text>
                  </View>
                  {activeCampaign.campaign.keyInstructions.map((pt, idx) => (
                    <Text key={idx} style={styles.scriptBullet}>
                      • {pt}
                    </Text>
                  ))}
                </View>

                {/* Segmented Tabs (Submissions | Creators | Payments) */}
                <View style={styles.trackTabs}>
                  {(
                    [
                      { id: 'submissions', label: `Submissions (${activeCampaign.invites.length})` },
                      { id: 'creators', label: 'Creators' },
                      { id: 'payments', label: 'Payments' },
                    ] as const
                  ).map((t) => {
                    const active = trackingTab === t.id;
                    return (
                      <TouchableOpacity
                        key={t.id}
                        style={[styles.trackTabBtn, active && styles.trackTabBtnActive]}
                        onPress={() => setTrackingTab(t.id)}
                      >
                        <Text style={[styles.trackTabText, active && styles.trackTabTextActive]}>
                          {t.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* VISUAL CREATOR SUBMISSION VIDEO CARDS (Exact Image 2 Bottom Grid) */}
                {trackingTab === 'submissions' ? (
                  <View style={{ gap: 12 }}>
                    <Text style={styles.subSectionTitle}>
                      Creator Submissions ({activeCampaign.invites.length})
                    </Text>
                    {activeCampaign.invites.map((inv) => {
                      const st = inviteStatusStyle(inv.status);
                      return (
                        <View key={inv.id} style={styles.submissionCard}>
                          <View style={styles.rowCenter}>
                            <Image source={{ uri: inv.creatorAvatarUrl }} style={styles.miniAvatar} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.miniHandle}>{inv.creatorHandle}</Text>
                              <Text style={styles.mutedText}>
                                Fee: {formatTzs(inv.negotiatedFeeTzs ?? inv.proposedFeeTzs)}
                              </Text>
                            </View>
                            <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                              <Ionicons name={st.icon} size={13} color={st.fg} />
                              <Text style={[styles.statusBadgeText, { color: st.fg }]}>{st.label}</Text>
                            </View>
                          </View>

                          {/* Video Submission Thumbnail */}
                          <TouchableOpacity
                            style={styles.subVideoWrap}
                            onPress={() => openExternalVideo(inv.publicationUrl ?? inv.submittedVideoUrl)}
                            activeOpacity={0.9}
                          >
                            <Image
                              source={{ uri: inv.submittedThumbUrl ?? inv.creatorAvatarUrl }}
                              style={styles.subVideoImg}
                            />
                            <View style={styles.subVideoPlay}>
                              <Ionicons name="play" size={16} color="#FFFFFF" />
                            </View>
                            <View style={styles.subVideoDur}>
                              <Text style={styles.refDurationText}>
                                {inv.publicationUrl || inv.submittedVideoUrl ? 'Link Ready' : 'Waiting'}
                              </Text>
                            </View>
                          </TouchableOpacity>

                          {/* CLEARLY VISIBLE SUBMITTED LINKS (BEFORE & AFTER APPROVAL - #13) */}
                          {(inv.publicationUrl || inv.submittedVideoUrl) ? (
                            <View style={styles.submittedLinksBox}>
                              {inv.publicationUrl ? (
                                <TouchableOpacity
                                  style={styles.submittedLinkRow}
                                  onPress={() => openExternalVideo(inv.publicationUrl)}
                                >
                                  <Ionicons name="link-outline" size={14} color={ACCENT} />
                                  <Text style={styles.submittedLinkText} numberOfLines={2}>
                                    Published Post: {inv.publicationUrl}
                                  </Text>
                                </TouchableOpacity>
                              ) : null}
                              {inv.submittedVideoUrl && inv.submittedVideoUrl !== inv.publicationUrl ? (
                                <TouchableOpacity
                                  style={styles.submittedLinkRow}
                                  onPress={() => openExternalVideo(inv.submittedVideoUrl)}
                                >
                                  <Ionicons name="videocam-outline" size={14} color={ACCENT} />
                                  <Text style={styles.submittedLinkText} numberOfLines={2}>
                                    Uploaded Video: {inv.submittedVideoUrl}
                                  </Text>
                                </TouchableOpacity>
                              ) : null}
                              {inv.submissionNotes ? (
                                <Text style={styles.mutedText}>Notes: {inv.submissionNotes}</Text>
                              ) : null}
                            </View>
                          ) : (
                            <Text style={styles.mutedText}>
                              Waiting for creator to submit their campaign video / link.
                            </Text>
                          )}

                          {/* Duration-Locked Auto-Payout Banner + Dispute Link (#9 & #12) */}
                          {inv.payoutStatus === 'scheduled' && inv.eligibleForPayoutAt ? (
                            <View style={styles.scheduleBanner}>
                              <Text style={styles.scheduleBannerText}>
                                Auto-payout scheduled for {inv.eligibleForPayoutAt.slice(0, 10)} (if link stays live).
                              </Text>
                              <TouchableOpacity
                                onPress={() =>
                                  void handleDisputeLink(activeCampaign.campaign.id, inv.id, inv.creatorHandle)
                                }
                              >
                                <Text style={styles.flagLinkText}>Flag Deleted Link</Text>
                              </TouchableOpacity>
                            </View>
                          ) : null}

                          {inv.revisionFeedback ? (
                            <View style={styles.feedbackBox}>
                              <Text style={styles.feedbackText}>
                                <Text style={{ fontWeight: '700' }}>Feedback: </Text>
                                {inv.revisionFeedback}
                              </Text>
                            </View>
                          ) : null}

                          <TouchableOpacity
                            style={styles.viewVideoBtn}
                            onPress={() => openExternalVideo(inv.publicationUrl ?? inv.submittedVideoUrl)}
                          >
                            <Ionicons name="play-circle-outline" size={16} color="#FFFFFF" />
                            <Text style={styles.viewVideoBtnText}>Open Submitted Video / Link</Text>
                          </TouchableOpacity>

                          {inv.status !== 'approved' && inv.status !== 'completed' ? (
                            <View style={styles.dualCtaRow}>
                              <TouchableOpacity
                                style={styles.approveOutlineBtn}
                                onPress={() => void handleApproveSubmission(activeCampaign.campaign.id, inv.id)}
                                disabled={busy}
                              >
                                <Ionicons name="checkmark" size={15} color="#15803D" />
                                <Text style={styles.approveOutlineText}>Approve</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.reviseOutlineBtn}
                                onPress={() =>
                                  setRevisionModalTarget({
                                    campaignId: activeCampaign.campaign.id,
                                    inviteId: inv.id,
                                    handle: inv.creatorHandle,
                                  })
                                }
                              >
                                <Text style={styles.reviseOutlineText}>Request Revision</Text>
                              </TouchableOpacity>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* CREATORS TAB (Shows submitted link cleanly before & after approval #13) */}
                {trackingTab === 'creators'
                  ? activeCampaign.invites.map((inv) => {
                      const st = inviteStatusStyle(inv.status);
                      const link = inv.publicationUrl ?? inv.submittedVideoUrl;
                      return (
                        <View key={inv.id} style={styles.inviteRow}>
                          <Image source={{ uri: inv.creatorAvatarUrl }} style={styles.miniAvatar} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.miniHandle}>{inv.creatorHandle}</Text>
                            <Text style={styles.mutedText}>
                              {formatTzs(inv.negotiatedFeeTzs ?? inv.proposedFeeTzs)}
                            </Text>
                            {link ? (
                              <TouchableOpacity onPress={() => openExternalVideo(link)}>
                                <Text style={styles.submittedLinkText} numberOfLines={1}>
                                  🔗 {link}
                                </Text>
                              </TouchableOpacity>
                            ) : null}
                          </View>
                          <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                            <Ionicons name={st.icon} size={12} color={st.fg} />
                            <Text style={[styles.statusBadgeText, { color: st.fg }]}>{st.label}</Text>
                          </View>
                        </View>
                      );
                    })
                  : null}

                {/* PAYMENTS & PAYOUTS TAB */}
                {trackingTab === 'payments'
                  ? activeCampaign.invites.map((inv) => (
                      <View key={inv.id} style={styles.inviteRow}>
                        <Image source={{ uri: inv.creatorAvatarUrl }} style={styles.miniAvatar} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.miniHandle}>{inv.creatorHandle}</Text>
                          <Text style={styles.mutedText}>
                            {formatTzs(inv.negotiatedFeeTzs ?? inv.proposedFeeTzs)} ·{' '}
                            {inv.payoutStatus.toUpperCase()}
                          </Text>
                        </View>
                        {inv.payoutStatus === 'ready' ? (
                          <TouchableOpacity
                            style={styles.payoutBtn}
                            onPress={() => void handleReleasePayout(activeCampaign.campaign.id, inv.id)}
                          >
                            <Text style={styles.payoutBtnText}>Pay Out</Text>
                          </TouchableOpacity>
                        ) : (
                          <View
                            style={[
                              styles.statusBadge,
                              { backgroundColor: inv.payoutStatus === 'paid' ? '#DCFCE7' : '#F1F5F9' },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                { color: inv.payoutStatus === 'paid' ? '#15803D' : '#475569' },
                              ]}
                            >
                              {inv.payoutStatus === 'paid' ? 'Paid ✓' : 'Pending'}
                            </Text>
                          </View>
                        )}
                      </View>
                    ))
                  : null}

                <TouchableOpacity
                  style={styles.analyticsBtn}
                  onPress={() => setAnalyticsModalOpen(true)}
                >
                  <Ionicons name="bar-chart-outline" size={16} color={ACCENT} />
                  <Text style={styles.analyticsBtnText}>View Campaign Analytics</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* ================================================================= */}
      {/* FULL CREATOR PROFILE MODAL (Exact Image 1 Right Screen)           */}
      {/* ================================================================= */}
      <Modal
        visible={activeProfile !== null}
        animationType="slide"
        onRequestClose={() => setActiveProfile(null)}
      >
        {activeProfile ? (
          <View style={styles.fullProfileRoot}>
            {/* Top Bar */}
            <View style={styles.profileTopBar}>
              <TouchableOpacity onPress={() => setActiveProfile(null)} style={styles.profileIconBtn}>
                <Ionicons name="chevron-back" size={22} color={INK} />
              </TouchableOpacity>
              <Text style={styles.profileTopTitle}>Creator Profile</Text>
              <TouchableOpacity
                onPress={() => toggleFavorite(activeProfile.id)}
                style={styles.profileIconBtn}
              >
                <Ionicons
                  name={favorites.includes(activeProfile.id) ? 'heart' : 'heart-outline'}
                  size={21}
                  color={favorites.includes(activeProfile.id) ? '#E11D48' : INK}
                />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 36 }}>
              {/* Cover Image */}
              <Image
                source={{
                  uri: activeProfile.portfolio[0]?.thumbnailUrl ?? activeProfile.avatarUrl,
                }}
                style={styles.coverBanner}
              />

              <View style={styles.profileBody}>
                {/* Overlapping Avatar + Name + Invite CTA */}
                <View style={styles.profileHeaderRow}>
                  <View style={styles.profileAvatarRing}>
                    <Image source={{ uri: activeProfile.avatarUrl }} style={styles.profileAvatarImg} />
                    {activeProfile.verificationStatus === 'verified' ? (
                      <View style={styles.profileVerifyBadge}>
                        <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </View>

                  <View style={{ flex: 1, marginTop: 10 }}>
                    <View style={styles.rowCenter}>
                      <Text style={styles.profileName}>{activeProfile.displayName}</Text>
                      {activeProfile.verificationStatus === 'verified' ? (
                        <Ionicons name="checkmark-circle" size={16} color={ACCENT} />
                      ) : null}
                    </View>
                    <Text style={styles.mutedText} numberOfLines={1}>
                      {activeProfile.categories.map((c) => c[0].toUpperCase() + c.slice(1)).join(' · ')}
                    </Text>
                    <Text style={styles.mutedText}>{activeProfile.location}, Tanzania</Text>
                  </View>

                  <TouchableOpacity
                    style={styles.profileInviteCta}
                    onPress={() => {
                      if (!selectedCreatorIds.includes(activeProfile.id)) {
                        setSelectedCreatorIds((prev) => [...prev, activeProfile.id]);
                      }
                      setActiveProfile(null);
                      setSubView('create');
                    }}
                  >
                    <Ionicons name="paper-plane" size={13} color="#FFFFFF" />
                    <Text style={styles.profileInviteCtaText}>Invite</Text>
                  </TouchableOpacity>
                </View>

                {/* 4-Column Stats Bar (IG, TikTok, Engagement, Rating) */}
                <View style={styles.statsBarCard}>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{formatFollowers(activeProfile.followersCount)}</Text>
                    <Text style={styles.statsBarLbl}>IG Followers</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>
                      {formatFollowers(Math.round(activeProfile.followersCount * 0.42))}
                    </Text>
                    <Text style={styles.statsBarLbl}>TikTok</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{activeProfile.engagementRate}%</Text>
                    <Text style={styles.statsBarLbl}>Engagement</Text>
                  </View>
                  <View style={styles.statsBarCol}>
                    <Text style={styles.statsBarVal}>{activeProfile.ratingAvg} ★</Text>
                    <Text style={styles.statsBarLbl}>Rating</Text>
                  </View>
                </View>

                {/* About */}
                <Text style={styles.profileSectionTitle}>About</Text>
                <Text style={styles.profileBio}>{activeProfile.bio}</Text>

                {/* Services & Rates — Interactive Editorial Service Cards */}
                <View style={styles.rowBetween}>
                  <Text style={styles.profileSectionTitle}>Services & Rates</Text>
                  <View style={styles.protectedPill}>
                    <Ionicons name="shield-checkmark" size={12} color="#15803D" />
                    <Text style={styles.protectedPillText}>ITAFUTE Protected</Text>
                  </View>
                </View>
                <View style={{ gap: 10 }}>
                  {[
                    {
                      icon: 'videocam' as const,
                      iconBg: '#EDE9FE',
                      iconColor: '#6D28D9',
                      title: 'Reel / TikTok Video',
                      subtitle: '15–60s vertical video · Original hook & edit',
                      tag: 'Most Popular',
                      price: activeProfile.startingPriceTzs,
                      featured: false,
                    },
                    {
                      icon: 'play-circle' as const,
                      iconBg: '#EFF6FF',
                      iconColor: '#1D4ED8',
                      title: 'Instagram Story Set',
                      subtitle: '1–3 frames · Product demo + clickable link',
                      tag: null,
                      price: Math.round(activeProfile.startingPriceTzs * 0.45),
                      featured: false,
                    },
                    {
                      icon: 'images' as const,
                      iconBg: '#FEF3C7',
                      iconColor: '#B45309',
                      title: 'Feed Photo Post',
                      subtitle: 'High-res lifestyle shots · Brand tag & caption',
                      tag: null,
                      price: Math.round(activeProfile.startingPriceTzs * 0.65),
                      featured: false,
                    },
                    {
                      icon: 'sparkles' as const,
                      iconBg: '#6D28D9',
                      iconColor: '#FFFFFF',
                      title: 'Full Campaign Package',
                      subtitle: '1 Reel + 2 Stories + Photo post · Best ROI',
                      tag: 'Best Value',
                      price: Math.round(activeProfile.startingPriceTzs * 2.2),
                      featured: true,
                    },
                  ].map((srv) => (
                    <TouchableOpacity
                      key={srv.title}
                      style={[styles.serviceCard, srv.featured && styles.serviceCardFeatured]}
                      onPress={() => {
                        const target = activeProfile;
                        setActiveProfile(null);
                        setInviteCreatorTarget(target);
                        setInviteFeeText(String(srv.price));
                      }}
                      activeOpacity={0.85}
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
                        <Text style={[styles.servicePrice, srv.featured && { color: ACCENT }]}>
                          {formatTzs(srv.price)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Portfolio (Recent Work) with View Counts */}
                <View style={styles.rowBetween}>
                  <Text style={styles.profileSectionTitle}>Portfolio (Recent Work)</Text>
                  <Text style={styles.clearLink}>See All</Text>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {activeProfile.portfolio.map((item, idx) => (
                    <View key={item.id} style={styles.workCard}>
                      <Image source={{ uri: item.thumbnailUrl }} style={styles.workImg} />
                      <View style={styles.workViewsPill}>
                        <Ionicons name="play" size={10} color="#FFFFFF" />
                        <Text style={styles.workViewsText}>{[182, 96, 210, 128][idx % 4]}K</Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>

                {/* Audience Insights 4-Card Lavender Grid */}
                <Text style={styles.profileSectionTitle}>Audience Insights</Text>
                <View style={styles.insightsGrid}>
                  <View style={styles.insightTile}>
                    <Ionicons name="female-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>78%</Text>
                    <Text style={styles.insightLbl}>Women</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="people-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>18 – 35</Text>
                    <Text style={styles.insightLbl}>Age Range</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="location-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal}>Tanzania</Text>
                    <Text style={styles.insightLbl}>Top Location</Text>
                  </View>
                  <View style={styles.insightTile}>
                    <Ionicons name="bar-chart-outline" size={18} color={ACCENT} />
                    <Text style={styles.insightVal} numberOfLines={1}>
                      {activeProfile.categories[0]?.toUpperCase() ?? 'STYLE'}
                    </Text>
                    <Text style={styles.insightLbl}>Top Interest</Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </Modal>

      {/* SELECT CAMPAIGN TO INVITE CREATOR MODAL (#7) */}
      <Modal
        visible={inviteCreatorTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setInviteCreatorTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.bigHeading}>
                  Invite {inviteCreatorTarget?.handle}
                </Text>
                <TouchableOpacity onPress={() => setInviteCreatorTarget(null)}>
                  <Ionicons name="close" size={22} color={INK} />
                </TouchableOpacity>
              </View>
              <Text style={styles.mutedText}>
                Choose which campaign to invite this creator to, or start a new campaign:
              </Text>

              <Text style={styles.fieldLabel}>Proposed Fee (TZS)</Text>
              <TextInput
                style={styles.textInput}
                value={inviteFeeText}
                onChangeText={setInviteFeeText}
                keyboardType="numeric"
              />

              {campaigns.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>Your Existing Campaigns</Text>
                  {campaigns.map(({ campaign }) => (
                    <TouchableOpacity
                      key={campaign.id}
                      style={styles.miniCreatorRow}
                      onPress={() => void handleInviteToExistingCampaign(campaign.id)}
                      disabled={busy}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.miniHandle}>{campaign.title}</Text>
                        <Text style={styles.mutedText}>
                          Budget: {formatTzs(campaign.totalBudgetTzs)} · {campaign.campaignDurationDays ?? 7} days
                        </Text>
                      </View>
                      <View style={styles.payoutBtn}>
                        <Text style={styles.payoutBtnText}>Invite →</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.mutedText}>You haven&apos;t created a campaign yet.</Text>
              )}

              <TouchableOpacity
                style={styles.primaryCta}
                onPress={() => {
                  if (inviteCreatorTarget && !selectedCreatorIds.includes(inviteCreatorTarget.id)) {
                    setSelectedCreatorIds((prev) => [...prev, inviteCreatorTarget.id]);
                  }
                  setInviteCreatorTarget(null);
                  setCreateStep(1);
                  setSubView('create');
                }}
              >
                <Text style={styles.primaryCtaText}>+ Create New Campaign for This Creator</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* REVISION FEEDBACK MODAL */}
      <Modal
        visible={revisionModalTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setRevisionModalTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.bigHeading}>Request Revision</Text>
              <TouchableOpacity onPress={() => setRevisionModalTarget(null)}>
                <Ionicons name="close" size={22} color={INK} />
              </TouchableOpacity>
            </View>
            <Text style={styles.mutedText}>
              Send clear, helpful feedback to {revisionModalTarget?.handle}:
            </Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              value={revisionFeedbackText}
              onChangeText={setRevisionFeedbackText}
              multiline
            />
            <TouchableOpacity
              style={styles.primaryCta}
              onPress={() => void handleSendRevision()}
              disabled={busy}
            >
              <Text style={styles.primaryCtaText}>Send Revision Feedback</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* CAMPAIGN ANALYTICS MODAL */}
      <Modal
        visible={analyticsModalOpen && activeCampaign !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setAnalyticsModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {activeCampaign ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.rowBetween}>
                  <Text style={styles.bigHeading}>Campaign Analytics</Text>
                  <TouchableOpacity onPress={() => setAnalyticsModalOpen(false)}>
                    <Ionicons name="close" size={22} color={INK} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.mutedText}>
                  Verified API: {activeCampaign.analytics.verifiedMetricsCount} · Self-reported:{' '}
                  {activeCampaign.analytics.selfReportedMetricsCount}
                </Text>
                <View style={styles.kpiGrid}>
                  <View style={styles.kpiBox}>
                    <Text style={styles.kpiVal}>{activeCampaign.analytics.totalViews.toLocaleString()}</Text>
                    <Text style={styles.kpiLbl}>Total Views</Text>
                  </View>
                  <View style={styles.kpiBox}>
                    <Text style={styles.kpiVal}>{activeCampaign.analytics.avgEngagementRate}%</Text>
                    <Text style={styles.kpiLbl}>Engagement Rate</Text>
                  </View>
                  <View style={styles.kpiBox}>
                    <Text style={styles.kpiVal}>{activeCampaign.analytics.totalClicks.toLocaleString()}</Text>
                    <Text style={styles.kpiLbl}>Link Clicks</Text>
                  </View>
                  <View style={styles.kpiBox}>
                    <Text style={styles.kpiVal}>{activeCampaign.analytics.totalConversions}</Text>
                    <Text style={styles.kpiLbl}>Tracked Sales</Text>
                  </View>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 42, gap: 14 },
  sectionGap: { gap: 12 },
  mutedText: { fontSize: 12, color: MUTED, lineHeight: 17 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inlineBackBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  inlineBackText: { fontSize: 13, fontWeight: '600', color: INK },

  // Hero Banner (Image 1)
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ACCENT_DARK,
    borderRadius: 18,
    padding: 16,
  },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  heroSub: { fontSize: 12, color: '#EDE9FE', lineHeight: 17 },
  heroAvatarWrap: { width: 68, height: 68, borderRadius: 16, overflow: 'hidden', position: 'relative' },
  heroAvatarImg: { width: 68, height: 68 },
  heroPlayCircle: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 4 Quick-Action Studio Tiles
  tilesRow: { flexDirection: 'row', gap: 8 },
  studioTile: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  studioTileActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  studioTileText: { fontSize: 11, fontWeight: '700', color: INK, textAlign: 'center', lineHeight: 14 },
  studioTileTextActive: { color: '#FFFFFF' },

  bigHeading: { fontSize: 19, fontWeight: '800', color: INK },
  bigSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 13, color: INK },
  filterSquareBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  catPillActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  catPillText: { fontSize: 12, fontWeight: '600', color: INK },
  catPillTextActive: { color: '#FFFFFF' },
  compactFilterWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  dropChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
  },
  dropChipText: { fontSize: 11, fontWeight: '600', color: INK },
  clearLink: { fontSize: 12, fontWeight: '700', color: ACCENT },
  foundCount: { fontSize: 12, fontWeight: '600', color: MUTED },

  // Rich Creator Card (Image 1 Left)
  creatorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    gap: 12,
  },
  creatorCardSelected: { borderColor: ACCENT, borderWidth: 1.5, backgroundColor: '#FDFCFF' },
  creatorTopRow: { flexDirection: 'row', gap: 12 },
  portraitWrap: { width: 90, height: 112, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  portraitImg: { width: 90, height: 112, backgroundColor: '#E2E8F0' },
  portraitPlay: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorName: { fontSize: 15, fontWeight: '800', color: INK },
  creatorNiche: { fontSize: 12, color: MUTED, marginTop: 1 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  locText: { fontSize: 11, color: MUTED },
  cardMetricsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  metricVal: { fontSize: 13, fontWeight: '800', color: INK },
  metricLbl: { fontSize: 10, color: MUTED },
  rateCol: { alignItems: 'flex-end' },
  rateVal: { fontSize: 12, fontWeight: '800', color: ACCENT },
  miniPortfolioRow: { flexDirection: 'row', gap: 5, marginTop: 8 },
  miniPortfolioImg: { flex: 1, height: 42, borderRadius: 8, backgroundColor: '#E2E8F0' },
  morePortfolioTile: {
    width: 38,
    height: 42,
    borderRadius: 8,
    backgroundColor: ACCENT_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morePortfolioText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  dualCtaRow: { flexDirection: 'row', gap: 8 },
  viewProfileBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: ACCENT_BORDER,
    alignItems: 'center',
  },
  viewProfileText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  inviteBtn: {
    flex: 1.3,
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteBtnSelected: { backgroundColor: '#15803D' },
  inviteBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },

  // 4-Step Studio
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepItem: { alignItems: 'center', gap: 4 },
  stepCircle: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  stepCircleActive: { backgroundColor: ACCENT },
  stepNum: { fontSize: 12, fontWeight: '700', color: MUTED },
  stepNumActive: { color: '#FFFFFF' },
  stepLabel: { fontSize: 11, color: MUTED },
  stepLabelActive: { color: ACCENT, fontWeight: '700' },
  stepLine: { flex: 1, height: 2, backgroundColor: '#E2E8F0', marginBottom: 16, marginHorizontal: 4 },
  stepLineActive: { backgroundColor: ACCENT },
  studioCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 14, gap: 10 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: INK, marginTop: 4 },
  textInput: { borderWidth: 1, borderColor: BORDER, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: INK },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  refMediaRow: { flexDirection: 'row', gap: 10 },
  refMediaTile: { flex: 1, height: 92, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  refMediaImg: { width: '100%', height: '100%' },
  refVideoPill: { position: 'absolute', left: 8, top: 8, backgroundColor: ACCENT, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  refVideoPillText: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
  refDurationBadge: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(15,23,42,0.78)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  refDurationText: { fontSize: 10, color: '#FFFFFF', fontWeight: '700' },
  checklistWrap: { gap: 8 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkBox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  checkBoxActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  checkText: { flex: 1, fontSize: 13, color: INK },
  dualRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  counterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: BORDER, borderRadius: 12, paddingHorizontal: 10, height: 43 },
  counterBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: SURFACE, alignItems: 'center', justifyContent: 'center' },
  counterBtnText: { fontSize: 18, fontWeight: '700', color: INK },
  counterValue: { fontSize: 15, fontWeight: '700', color: INK },
  primaryCta: { backgroundColor: ACCENT, borderRadius: 13, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryCtaText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryBtn: { paddingHorizontal: 16, paddingVertical: 13, borderRadius: 13, borderWidth: 1, borderColor: BORDER, marginTop: 6 },
  secondaryBtnText: { color: INK, fontSize: 13, fontWeight: '600' },
  financeBox: { backgroundColor: SURFACE, borderRadius: 14, padding: 12, gap: 6, borderWidth: 1, borderColor: BORDER },
  financeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  financeLabel: { fontSize: 12, color: MUTED },
  financeLabelStrong: { fontSize: 13, fontWeight: '700', color: INK },
  financeValue: { fontSize: 13, fontWeight: '600', color: INK },
  financeValueStrong: { fontSize: 14, fontWeight: '800', color: INK },
  recommendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: ACCENT_SOFT, borderWidth: 1, borderColor: ACCENT_BORDER },
  recommendBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  miniCreatorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: BORDER },
  miniCreatorRowActive: { borderColor: ACCENT, backgroundColor: '#FDFCFF' },
  miniAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E2E8F0' },
  miniHandle: { fontSize: 13, fontWeight: '700', color: INK },
  payGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  payChip: { width: '48%', paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: BORDER, alignItems: 'center' },
  payChipActive: { borderColor: ACCENT, backgroundColor: ACCENT_SOFT },
  payChipText: { fontSize: 13, fontWeight: '600', color: INK },
  payChipTextActive: { color: ACCENT, fontWeight: '700' },
  launchCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: BORDER, padding: 24, alignItems: 'center', gap: 12 },
  launchCheckCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center' },

  // Campaign Management & Submissions (Image 2)
  refHeroWrap: { width: '100%', height: 156, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  refHeroImg: { width: '100%', height: '100%', backgroundColor: '#E2E8F0' },
  refHeroPlay: {
    position: 'absolute',
    top: '38%',
    left: '44%',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(15,23,42,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePurplePill: { backgroundColor: ACCENT, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  activePurplePillText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryCell: { width: '48%', backgroundColor: SURFACE, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: BORDER },
  summaryLbl: { fontSize: 11, color: MUTED },
  summaryVal: { fontSize: 13, fontWeight: '800', color: INK, marginTop: 2 },
  scriptBox: { backgroundColor: ACCENT_SOFT, borderRadius: 14, padding: 12, gap: 5, borderWidth: 1, borderColor: ACCENT_BORDER },
  scriptHeading: { fontSize: 13, fontWeight: '800', color: INK },
  scriptBullet: { fontSize: 12, color: INK, lineHeight: 18 },
  trackTabs: { flexDirection: 'row', backgroundColor: SURFACE, borderRadius: 12, padding: 3, gap: 4 },
  trackTabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  trackTabBtnActive: { backgroundColor: ACCENT },
  trackTabText: { fontSize: 12, fontWeight: '600', color: MUTED },
  trackTabTextActive: { color: '#FFFFFF' },
  subSectionTitle: { fontSize: 15, fontWeight: '800', color: INK },
  submissionCard: { backgroundColor: SURFACE, borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12, gap: 10 },
  subVideoWrap: { width: '100%', height: 150, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  subVideoImg: { width: '100%', height: '100%', backgroundColor: '#CBD5E1' },
  subVideoPlay: { position: 'absolute', left: 10, bottom: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(15,23,42,0.75)', alignItems: 'center', justifyContent: 'center' },
  subVideoDur: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(15,23,42,0.78)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  feedbackBox: { backgroundColor: '#FEF2F2', borderRadius: 10, padding: 9, borderWidth: 1, borderColor: '#FECACA' },
  feedbackText: { fontSize: 12, color: '#991B1B', lineHeight: 17 },
  viewVideoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: ACCENT, paddingVertical: 10, borderRadius: 11 },
  viewVideoBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  approveOutlineBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#DCFCE7', paddingVertical: 9, borderRadius: 10 },
  approveOutlineText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  reviseOutlineBtn: { flex: 1.2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: ACCENT_BORDER, backgroundColor: '#FFFFFF', paddingVertical: 9, borderRadius: 10 },
  reviseOutlineText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  payoutBtn: { backgroundColor: ACCENT, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
  payoutBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  analyticsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: ACCENT_BORDER, marginTop: 4 },
  analyticsBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },

  // Full Creator Profile Modal (Image 1 Right)
  fullProfileRoot: { flex: 1, backgroundColor: '#FFFFFF', paddingTop: 44 },
  profileTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 10 },
  profileIconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: SURFACE, alignItems: 'center', justifyContent: 'center' },
  profileTopTitle: { fontSize: 16, fontWeight: '800', color: INK },
  coverBanner: { width: '100%', height: 150, backgroundColor: '#E2E8F0' },
  profileBody: { paddingHorizontal: 16, gap: 12 },
  profileHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -28 },
  profileAvatarRing: { width: 78, height: 78, borderRadius: 39, borderWidth: 3, borderColor: '#FFFFFF', position: 'relative', backgroundColor: '#E2E8F0' },
  profileAvatarImg: { width: '100%', height: '100%', borderRadius: 36 },
  profileVerifyBadge: { position: 'absolute', right: 0, bottom: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: ACCENT, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  profileName: { fontSize: 18, fontWeight: '800', color: INK },
  profileInviteCta: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: ACCENT, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 12, marginTop: 14 },
  profileInviteCtaText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  statsBarCard: { flexDirection: 'row', backgroundColor: SURFACE, borderRadius: 14, paddingVertical: 12, borderWidth: 1, borderColor: BORDER },
  statsBarCol: { flex: 1, alignItems: 'center' },
  statsBarVal: { fontSize: 14, fontWeight: '800', color: INK },
  statsBarLbl: { fontSize: 10, color: MUTED, marginTop: 2 },
  profileSectionTitle: { fontSize: 16, fontWeight: '800', color: INK, marginTop: 6 },
  profileBio: { fontSize: 13, color: MUTED, lineHeight: 19 },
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
  workViewsPill: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(15,23,42,0.72)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 },
  workViewsText: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
  insightsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  insightTile: { width: '48%', backgroundColor: ACCENT_SOFT, borderRadius: 14, padding: 12, alignItems: 'center', gap: 3 },
  insightVal: { fontSize: 15, fontWeight: '800', color: INK },
  insightLbl: { fontSize: 11, color: MUTED },

  // Modals
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, maxHeight: '82%', gap: 10 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  kpiBox: { width: '47.5%', backgroundColor: ACCENT_SOFT, borderRadius: 14, padding: 12, alignItems: 'center' },
  kpiVal: { fontSize: 19, fontWeight: '800', color: ACCENT },
  kpiLbl: { fontSize: 11, color: MUTED, marginTop: 2 },
  socialChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
  },
  socialChipText: { fontSize: 10, fontWeight: '700', color: INK },
  submittedLinksBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
  },
  submittedLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  submittedLinkText: { flex: 1, fontSize: 12, fontWeight: '600', color: ACCENT, textDecorationLine: 'underline' },
  scheduleBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    gap: 4,
  },
  scheduleBannerText: { fontSize: 11, fontWeight: '600', color: '#065F46' },
  flagLinkText: { fontSize: 11, fontWeight: '700', color: '#B91C1C', textDecorationLine: 'underline' },
});
