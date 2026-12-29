import React, { useCallback, useEffect, useState } from 'react';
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
import type {
  CampaignCreatorInvite,
  CreatorCampaign,
  CreatorDirectBooking,
  CreatorPlatformConfig,
  CreatorProfile,
  LanguageCode,
  PaymentMethod,
} from '@itafute/shared';
import { creatorApi } from '../api/creatorClient';
import { formatAmountInput } from '../utils/format';
import { CreatorProfileModal } from '../components/CreatorProfileModal';
import { formatTzs } from '../utils/format';

export type CreatorTabKey = 'studio' | 'jobs' | 'portfolio' | 'wallet' | 'insights';

interface CreatorWorkspaceScreenProps {
  lang: LanguageCode;
  activeTab: CreatorTabKey;
  authenticatedCreator: CreatorProfile;
  onProfileUpdated: (creator: CreatorProfile) => void;
  onSignOut: () => void;
}

const ACCENT = '#6D28D9';
const ACCENT_SOFT = '#F3EEFF';
const ACCENT_BORDER = '#DDD6FE';
const INK = '#0F172A';
const MUTED = '#64748B';
const BORDER = '#E2E8F0';
const SURFACE = '#F8FAFC';

export function CreatorWorkspaceScreen({
  lang,
  activeTab,
  authenticatedCreator,
  onProfileUpdated,
  onSignOut,
}: CreatorWorkspaceScreenProps) {
  const sw = lang === 'sw';
  const [creator, setCreator] = useState<CreatorProfile>(authenticatedCreator);
  const [config, setConfig] = useState<CreatorPlatformConfig | null>(null);
  const [assignments, setAssignments] = useState<
    Array<{ invite: CampaignCreatorInvite; campaign: CreatorCampaign }>
  >([]);
  const [openOpportunities, setOpenOpportunities] = useState<CreatorCampaign[]>([]);
  const [wallet, setWallet] = useState({
    pendingAllocationTzs: 0,
    readyForPayoutTzs: 0,
    totalPaidTzs: 0,
  });
  const [insights, setInsights] = useState({
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
    completedCampaigns: 0,
    engagementRate: authenticatedCreator.engagementRate,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Portfolio editor state
  const [editBio, setEditBio] = useState(authenticatedCreator.bio);
  const [editRate, setEditRate] = useState(formatAmountInput(authenticatedCreator.startingPriceTzs));
  const [editStoryRate, setEditStoryRate] = useState(
    formatAmountInput(
      authenticatedCreator.serviceRates?.story ??
        Math.round(authenticatedCreator.startingPriceTzs * 0.45),
    ),
  );
  const [editPhotoRate, setEditPhotoRate] = useState(
    formatAmountInput(
      authenticatedCreator.serviceRates?.photoshoot ??
        Math.round(authenticatedCreator.startingPriceTzs * 0.65),
    ),
  );
  const [editPackageRate, setEditPackageRate] = useState(
    formatAmountInput(
      authenticatedCreator.serviceRates?.package ??
        Math.round(authenticatedCreator.startingPriceTzs * 2.2),
    ),
  );
  const [previewProfileOpen, setPreviewProfileOpen] = useState(false);
  const [editInstagram, setEditInstagram] = useState(authenticatedCreator.instagramUrl ?? '');
  const [editTiktok, setEditTiktok] = useState(authenticatedCreator.tiktokUrl ?? '');
  const [editYoutube, setEditYoutube] = useState(authenticatedCreator.youtubeUrl ?? '');
  const [editTwitter, setEditTwitter] = useState(authenticatedCreator.twitterUrl ?? '');
  const [editFacebook, setEditFacebook] = useState(authenticatedCreator.facebookUrl ?? '');
  const [editSampleVideo, setEditSampleVideo] = useState(authenticatedCreator.sampleVideoUrl ?? '');
  const [editPayoutMethod, setEditPayoutMethod] = useState<PaymentMethod | 'bank'>(
    authenticatedCreator.payoutMethod ?? 'mpesa',
  );
  const [editPayoutAccount, setEditPayoutAccount] = useState(
    authenticatedCreator.payoutAccount ?? '',
  );
  const [editPayoutAccountName, setEditPayoutAccountName] = useState(
    authenticatedCreator.payoutAccountName ?? authenticatedCreator.displayName,
  );
  const [editPayoutBankName, setEditPayoutBankName] = useState(
    authenticatedCreator.payoutBankName ?? '',
  );

  // Full Campaign Brief Preview modal (BEFORE accepting!)
  const [briefPreview, setBriefPreview] = useState<{
    campaign: CreatorCampaign;
    invite?: CampaignCreatorInvite;
  } | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingPortfolio, setUploadingPortfolio] = useState(false);

  // Submit video modal
  const [submitTarget, setSubmitTarget] = useState<{
    campaign: CreatorCampaign;
    invite: CampaignCreatorInvite;
  } | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [pubUrl, setPubUrl] = useState('');
  const [notes, setNotes] = useState('');

  // Negotiate modal
  const [negotiateTarget, setNegotiateTarget] = useState<{
    campaign: CreatorCampaign;
    invite: CampaignCreatorInvite;
  } | null>(null);
  const [negotiateFee, setNegotiateFee] = useState('');
  const [directBookings, setDirectBookings] = useState<CreatorDirectBooking[]>([]);

  const loadDashboard = useCallback(async () => {
    try {
      const [res, bkgRes] = await Promise.all([
        creatorApi.getCreatorDashboard(authenticatedCreator.id),
        creatorApi.listCreatorBookings({ creatorId: authenticatedCreator.id }).catch(() => ({ bookings: [] })),
      ]);
      setDirectBookings(bkgRes.bookings);
      setCreator(res.creator);
      setConfig(res.config);
      setAssignments(res.assignments);
      setOpenOpportunities(res.openOpportunities);
      setWallet(res.wallet);
      setInsights(res.insights);
      setEditBio(res.creator.bio);
      setEditRate(formatAmountInput(res.creator.startingPriceTzs));
      setEditStoryRate(
        formatAmountInput(
          res.creator.serviceRates?.story ??
            Math.round(res.creator.startingPriceTzs * 0.45),
        ),
      );
      setEditPhotoRate(
        formatAmountInput(
          res.creator.serviceRates?.photoshoot ??
            Math.round(res.creator.startingPriceTzs * 0.65),
        ),
      );
      setEditPackageRate(
        formatAmountInput(
          res.creator.serviceRates?.package ??
            Math.round(res.creator.startingPriceTzs * 2.2),
        ),
      );
      setEditInstagram(res.creator.instagramUrl ?? '');
      setEditTiktok(res.creator.tiktokUrl ?? '');
      setEditYoutube(res.creator.youtubeUrl ?? '');
      setEditTwitter(res.creator.twitterUrl ?? '');
      setEditFacebook(res.creator.facebookUrl ?? '');
      setEditSampleVideo(res.creator.sampleVideoUrl ?? '');
      setEditPayoutMethod(res.creator.payoutMethod ?? 'mpesa');
      setEditPayoutAccount(res.creator.payoutAccount ?? '');
      setEditPayoutAccountName(res.creator.payoutAccountName ?? res.creator.displayName);
      setEditPayoutBankName(res.creator.payoutBankName ?? '');
    } catch {
      // keep existing state on error
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authenticatedCreator.id]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleRespond(
    campaignId: string,
    inviteId: string,
    action: 'accept' | 'decline',
  ) {
    setBusy(true);
    try {
      await creatorApi.respondToInvite(campaignId, inviteId, { action });
      await loadDashboard();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendNegotiation() {
    if (!negotiateTarget) return;
    const fee = Number(negotiateFee.replace(/[^0-9]/g, ''));
    if (fee < 10000) {
      Alert.alert('Invalid fee', 'Enter a valid proposed fee in TZS.');
      return;
    }
    setBusy(true);
    try {
      await creatorApi.respondToInvite(negotiateTarget.campaign.id, negotiateTarget.invite.id, {
        action: 'negotiate',
        negotiatedFeeTzs: fee,
      });
      setNegotiateTarget(null);
      setNegotiateFee('');
      await loadDashboard();
      Alert.alert('Counter-offer sent', 'The business will review your proposed fee.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not send counter-offer');
    } finally {
      setBusy(false);
    }
  }

  async function handleApply(campaign: CreatorCampaign) {
    setBusy(true);
    try {
      await creatorApi.applyToCampaign(campaign.id, creator.id, creator.startingPriceTzs);
      await loadDashboard();
      Alert.alert(
        sw ? 'Maombi Yametumwa!' : 'Applied to Campaign!',
        sw
          ? `Umeomba kujiunga na "${campaign.title}".`
          : `You applied to "${campaign.title}". It now appears in your Studio tab.`,
      );
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Application failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickProfilePhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to upload your profile picture.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.45,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingAvatar(true);
    try {
      let dataUri = '';
      if (asset.base64) {
        const mime = asset.mimeType ?? 'image/jpeg';
        dataUri = asset.base64.startsWith('data:')
          ? asset.base64
          : `data:${mime};base64,${asset.base64}`;
      } else if (asset.uri) {
        const resp = await fetch(asset.uri);
        const blob = await resp.blob();
        dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result ?? ''));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
      if (!dataUri) {
        Alert.alert('Upload failed', 'Could not read image file.');
        return;
      }
      const res = await creatorApi.updateCreatorProfile(creator.id, {
        avatarUrl: dataUri,
      });
      const updatedCreator: CreatorProfile = {
        ...res.creator,
        avatarUrl: dataUri,
      };
      setCreator(updatedCreator);
      onProfileUpdated(updatedCreator);
      if (res.creator.avatarUrl !== dataUri) {
        Alert.alert(
          'Restart API Server',
          'Photo updated on screen, but your running backend server is on an older version and did not save avatarUrl. Restart `npm run dev:api` (or redeploy backend) so it persists.',
        );
      } else {
        Alert.alert(sw ? 'Picha Imehifadhiwa!' : 'Profile Picture Updated!');
      }
    } catch (err) {
      Alert.alert('Upload error', err instanceof Error ? err.message : 'Profile photo upload failed');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handlePickCoverPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to upload your cover photo.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.55,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingCover(true);
    try {
      let dataUri = '';
      if (asset.base64) {
        const mime = asset.mimeType ?? 'image/jpeg';
        dataUri = asset.base64.startsWith('data:')
          ? asset.base64
          : `data:${mime};base64,${asset.base64}`;
      } else if (asset.uri) {
        const resp = await fetch(asset.uri);
        const blob = await resp.blob();
        dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result ?? ''));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
      if (!dataUri) {
        Alert.alert('Upload failed', 'Could not read cover photo.');
        return;
      }
      const res = await creatorApi.updateCreatorProfile(creator.id, {
        coverImageUrl: dataUri,
      });
      const updatedCreator: CreatorProfile = {
        ...res.creator,
        coverImageUrl: dataUri,
      };
      setCreator(updatedCreator);
      onProfileUpdated(updatedCreator);
      Alert.alert(sw ? 'Cover Photo Imehifadhiwa!' : 'Cover Photo Updated!');
    } catch (err) {
      Alert.alert('Upload error', err instanceof Error ? err.message : 'Cover photo upload failed');
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleAddPortfolioMedia() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo & video access to add items to your portfolio.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.8,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingPortfolio(true);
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
        Alert.alert('Upload failed', 'Could not read selected file.');
        return;
      }
      const isVid = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
      const uploaded = await creatorApi.uploadMedia({
        base64Data,
        mimeType: asset.mimeType ?? (isVid ? 'video/mp4' : 'image/jpeg'),
      });
      const nextPortfolio = [
        {
          id: `pf-${Date.now()}`,
          kind: (isVid ? 'video' : 'image') as 'video' | 'image',
          thumbnailUrl: uploaded.url,
          mediaUrl: uploaded.url,
        },
        ...(creator.portfolio ?? []),
      ];
      const res = await creatorApi.updateCreatorProfile(creator.id, {
        portfolio: nextPortfolio,
      });
      setCreator(res.creator);
      onProfileUpdated(res.creator);
      Alert.alert(sw ? 'Imeongezwa!' : 'Added to Portfolio!');
    } catch (err) {
      Alert.alert('Upload error', err instanceof Error ? err.message : 'Portfolio upload failed');
    } finally {
      setUploadingPortfolio(false);
    }
  }

  async function handleRemovePortfolioItem(itemId: string) {
    setBusy(true);
    try {
      const nextPortfolio = (creator.portfolio ?? []).filter((p) => p.id !== itemId);
      const res = await creatorApi.updateCreatorProfile(creator.id, {
        portfolio: nextPortfolio,
      });
      setCreator(res.creator);
      onProfileUpdated(res.creator);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not remove item');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickVideoForSubmission() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo & video library access to upload your campaign video.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 0.8,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingVideo(true);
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
        Alert.alert('Upload failed', 'Could not read video file. You can paste your Reel/TikTok link instead.');
        return;
      }
      const uploaded = await creatorApi.uploadMedia({
        base64Data,
        mimeType: asset.mimeType ?? 'video/mp4',
      });
      setVideoUrl(uploaded.url);
      Alert.alert('Video Uploaded!', 'Your video is attached and ready to submit.');
    } catch (err) {
      Alert.alert('Upload error', err instanceof Error ? err.message : 'Video upload failed');
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSubmitVideo() {
    if (!submitTarget) return;
    if (!videoUrl.trim() && !pubUrl.trim()) {
      Alert.alert(
        sw ? 'Weka Link au Video' : 'Link or Video Required',
        sw
          ? 'Tafadhali pakia video au bandika link ya kampeni (Instagram/TikTok) kabla ya kutuma.'
          : 'Please upload a video or paste your campaign link (Instagram/TikTok) before submitting.',
      );
      return;
    }
    setBusy(true);
    try {
      await creatorApi.submitDeliverable(submitTarget.campaign.id, submitTarget.invite.id, {
        submittedVideoUrl: videoUrl.trim() || pubUrl.trim(),
        publicationUrl: pubUrl.trim() || undefined,
        submissionNotes: notes.trim() || undefined,
      });
      setSubmitTarget(null);
      setVideoUrl('');
      setPubUrl('');
      setNotes('');
      await loadDashboard();
      Alert.alert('Submitted!', 'Your campaign video & link are now visible to the campaign owner for review.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProfile(overrides?: Partial<CreatorProfile>) {
    setBusy(true);
    try {
      const reelRate = Number(editRate.replace(/[^0-9]/g, '')) || creator.startingPriceTzs;
      const storyRate = Number(editStoryRate.replace(/[^0-9]/g, '')) || Math.round(reelRate * 0.45);
      const photoRate = Number(editPhotoRate.replace(/[^0-9]/g, '')) || Math.round(reelRate * 0.65);
      const pkgRate = Number(editPackageRate.replace(/[^0-9]/g, '')) || Math.round(reelRate * 2.2);
      const res = await creatorApi.updateCreatorProfile(creator.id, {
        bio: editBio.trim(),
        startingPriceTzs: reelRate,
        serviceRates: {
          reel: reelRate,
          story: storyRate,
          photoshoot: photoRate,
          package: pkgRate,
        },
        instagramUrl: editInstagram.trim(),
        tiktokUrl: editTiktok.trim(),
        youtubeUrl: editYoutube.trim(),
        twitterUrl: editTwitter.trim(),
        facebookUrl: editFacebook.trim(),
        sampleVideoUrl: editSampleVideo.trim(),
        payoutMethod: editPayoutMethod,
        payoutAccount: editPayoutAccount.trim(),
        payoutAccountName: editPayoutAccountName.trim() || creator.displayName,
        payoutBankName: editPayoutMethod === 'bank' ? editPayoutBankName.trim() : undefined,
        ...overrides,
      });
      setCreator(res.creator);
      onProfileUpdated(res.creator);
      Alert.alert(sw ? 'Imehifadhiwa' : 'Profile Saved', sw ? 'Mabadiliko yamehifadhiwa.' : 'Your Creator profile has been updated.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  }

  const pendingInvites = assignments.filter((a) => a.invite.status === 'invitation_pending');
  const activeJobs = assignments.filter((a) =>
    ['accepted', 'in_production', 'submitted_for_review', 'revision_requested', 'approved', 'published', 'completed'].includes(
      a.invite.status,
    ),
  );

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={ACCENT} />
        <Text style={styles.mutedText}>Loading Creator Studio...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Creator Identity Strip */}
      <View style={styles.topStrip}>
        {creator.avatarUrl ? (
          <Image source={{ uri: creator.avatarUrl }} style={styles.stripAvatar} />
        ) : (
          <View style={[styles.stripAvatar, styles.avatarFallback]}>
            <Text style={styles.avatarFallbackText}>
              {creator.displayName.slice(0, 2).toUpperCase()}
            </Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.rowCenter}>
            <Text style={styles.stripHandle}>{creator.handle}</Text>
            {creator.verificationStatus === 'verified' ? (
              <Ionicons name="checkmark-circle" size={15} color={ACCENT} />
            ) : (
              <View style={styles.pendingPill}>
                <Text style={styles.pendingPillText}>Pending Verify</Text>
              </View>
            )}
          </View>
          <Text style={styles.stripSub}>
            {creator.displayName} · {creator.location} · From {formatTzs(creator.startingPriceTzs)}
          </Text>
        </View>
        <TouchableOpacity
          style={[
            styles.availPill,
            creator.availability === 'busy' && { backgroundColor: '#FEF3C7' },
          ]}
          onPress={() =>
            void handleSaveProfile({
              availability: creator.availability === 'available' ? 'busy' : 'available',
            })
          }
        >
          <View
            style={[
              styles.availDot,
              { backgroundColor: creator.availability === 'available' ? '#16A34A' : '#D97706' },
            ]}
          />
          <Text style={styles.availText}>
            {creator.availability === 'available' ? 'Available' : 'Busy'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadDashboard();
            }}
            tintColor={ACCENT}
          />
        }
      >
        {/* ============================================================= */}
        {/* TAB 1: STUDIO (Invitations & Open Brand Opportunities)        */}
        {/* ============================================================= */}
        {activeTab === 'studio' ? (
          <View style={styles.gap}>
            <Text style={styles.sectionTitle}>
              {sw ? `Mialiko ya Kampeni (${pendingInvites.length})` : `Campaign Invitations (${pendingInvites.length})`}
            </Text>

            {pendingInvites.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="mail-open-outline" size={26} color={MUTED} />
                <Text style={styles.emptyTitle}>No pending invitations right now</Text>
                <Text style={styles.mutedText}>
                  Keep your portfolio updated and apply to open funded campaigns below.
                </Text>
              </View>
            ) : (
              pendingInvites.map(({ campaign, invite }) => (
                <View key={invite.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{campaign.title}</Text>
                    <View style={styles.feeBadge}>
                      <Text style={styles.feeBadgeText}>
                        {formatTzs(invite.negotiatedFeeTzs ?? invite.proposedFeeTzs)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.mutedText}>
                    {campaign.sellerName} · {campaign.targetLocation} · {campaign.campaignDurationDays ?? 7} days · Deadline: {campaign.submissionDeadline}
                  </Text>
                  <Text style={styles.bodyText} numberOfLines={3}>{campaign.briefText}</Text>

                  {/* Full Campaign Brief Preview BEFORE Accepting (#10) */}
                  <TouchableOpacity
                    style={styles.applyBtn}
                    onPress={() => setBriefPreview({ campaign, invite })}
                  >
                    <Ionicons name="eye-outline" size={15} color={ACCENT} />
                    <Text style={styles.applyBtnText}>
                      {sw ? 'Tazama Maelezo & Sampuli Kabla ya Kukubali' : 'View Full Brief, Product & Sample Video'}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.primaryBtnSm}
                      onPress={() => void handleRespond(campaign.id, invite.id, 'accept')}
                      disabled={busy}
                    >
                      <Text style={styles.primaryBtnSmText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.outlineBtnSm}
                      onPress={() => {
                        setNegotiateTarget({ campaign, invite });
                        setNegotiateFee(formatAmountInput(invite.proposedFeeTzs));
                      }}
                    >
                      <Text style={styles.outlineBtnSmText}>Negotiate</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dangerBtnSm}
                      onPress={() => void handleRespond(campaign.id, invite.id, 'decline')}
                      disabled={busy}
                    >
                      <Text style={styles.dangerBtnSmText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}

            <Text style={[styles.sectionTitle, { marginTop: 6 }]}>
              {sw ? `Fursa za Kampeni Zinazolipa (${openOpportunities.length})` : `Open Paid Campaigns (${openOpportunities.length})`}
            </Text>
            {openOpportunities.map((camp) => (
              <View key={camp.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{camp.title}</Text>
                  <View style={styles.fundedPill}>
                    <Text style={styles.fundedPillText}>Funded ✓</Text>
                  </View>
                </View>
                <Text style={styles.mutedText}>
                  {camp.sellerName} · Pool: {formatTzs(camp.creatorsPoolTzs)} ({camp.creatorsRequired} creators)
                </Text>
                <Text style={styles.bodyText} numberOfLines={2}>
                  {camp.briefText}
                </Text>
                <TouchableOpacity
                  style={styles.applyBtn}
                  onPress={() => void handleApply(camp)}
                  disabled={busy}
                >
                  <Ionicons name="paper-plane-outline" size={14} color={ACCENT} />
                  <Text style={styles.applyBtnText}>
                    Apply with My Rate ({formatTzs(creator.startingPriceTzs)})
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}

        {/* ============================================================= */}
        {/* TAB 2: JOBS (Active Campaigns, Video Briefs & Submissions)    */}
        {/* ============================================================= */}
        {activeTab === 'jobs' ? (
          <View style={styles.gap}>
            {directBookings.length > 0 ? (
              <View style={styles.gap}>
                <Text style={styles.sectionTitle}>
                  {sw ? `Miadi ya Moja kwa Moja (${directBookings.length})` : `Direct Bookings (${directBookings.length})`}
                </Text>
                {directBookings.map((bkg) => (
                  <View key={bkg.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{bkg.serviceTitle}</Text>
                      <View style={styles.feeBadge}>
                        <Text style={styles.feeBadgeText}>{bkg.status}</Text>
                      </View>
                    </View>
                    <Text style={styles.mutedText}>
                      {bkg.customerName} · {bkg.customerPhone} · {bkg.preferredDate}
                    </Text>
                    <Text style={styles.mutedText}>
                      {sw ? 'Gharama' : 'Rate'}: {formatTzs(bkg.agreedPriceTzs)}
                    </Text>
                    {bkg.briefNotes ? <Text style={styles.mutedText}>{bkg.briefNotes}</Text> : null}
                    {bkg.status === 'pending' ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                        <TouchableOpacity
                          style={[styles.primaryBtn, { flex: 1 }]}
                          onPress={() => {
                            void creatorApi
                              .updateCreatorBooking(bkg.id, { status: 'confirmed' })
                              .then(() => loadDashboard())
                              .catch((err) => Alert.alert('Error', err instanceof Error ? err.message : 'Failed'));
                          }}
                        >
                          <Text style={styles.primaryBtnText}>{sw ? 'Thibitisha' : 'Confirm'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.outlineBtnSm, { flex: 1 }]}
                          onPress={() => {
                            void creatorApi
                              .updateCreatorBooking(bkg.id, { status: 'declined' })
                              .then(() => loadDashboard())
                              .catch((err) => Alert.alert('Error', err instanceof Error ? err.message : 'Failed'));
                          }}
                        >
                          <Text style={styles.outlineBtnSmText}>{sw ? 'Kataa' : 'Decline'}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : bkg.status === 'confirmed' ? (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { marginTop: 6 }]}
                        onPress={() => {
                          void creatorApi
                            .updateCreatorBooking(bkg.id, { status: 'completed' })
                            .then(() => loadDashboard())
                            .catch((err) => Alert.alert('Error', err instanceof Error ? err.message : 'Failed'));
                        }}
                      >
                        <Text style={styles.primaryBtnText}>{sw ? 'Kamilisha' : 'Mark Completed'}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.sectionTitle}>
              {sw ? `Kazi Zangu (${activeJobs.length})` : `My Active Jobs (${activeJobs.length})`}
            </Text>

            {activeJobs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="videocam-outline" size={26} color={MUTED} />
                <Text style={styles.emptyTitle}>No active jobs yet</Text>
                <Text style={styles.mutedText}>Accept a brand invitation in Studio to start filming.</Text>
              </View>
            ) : (
              activeJobs.map(({ campaign, invite }) => (
                <View key={invite.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{campaign.title}</Text>
                    <View style={styles.feeBadge}>
                      <Text style={styles.feeBadgeText}>{invite.status.replace(/_/g, ' ')}</Text>
                    </View>
                  </View>
                  <Text style={styles.mutedText}>
                    {campaign.sellerName} · Payout: {formatTzs(invite.negotiatedFeeTzs ?? invite.proposedFeeTzs)}
                  </Text>

                  {invite.revisionFeedback ? (
                    <View style={styles.revisionBox}>
                      <Text style={styles.revisionTitle}>Revision Requested by Brand:</Text>
                      <Text style={styles.revisionText}>{invite.revisionFeedback}</Text>
                    </View>
                  ) : null}

                  <View style={styles.briefBox}>
                    <Text style={styles.briefLabel}>Creator Studio Video Brief</Text>
                    <Text style={styles.bodyText}>{campaign.briefText}</Text>
                    {campaign.referenceVideoUrl ? (
                      <Text style={styles.refLink}>🎬 Reference: {campaign.referenceVideoUrl}</Text>
                    ) : null}
                    {campaign.keyInstructions.map((inst, idx) => (
                      <Text key={idx} style={styles.instLine}>
                        ✓ {inst}
                      </Text>
                    ))}
                  </View>

                  {['accepted', 'in_production', 'revision_requested'].includes(invite.status) ? (
                    <TouchableOpacity
                      style={styles.primaryBtn}
                      onPress={() => {
                        setVideoUrl(invite.submittedVideoUrl ?? '');
                        setPubUrl(invite.publicationUrl ?? '');
                        setNotes(invite.submissionNotes ?? '');
                        setSubmitTarget({ campaign, invite });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Upload Video / Submit Campaign Link</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.submittedNote}>
                      {invite.payoutStatus === 'paid'
                        ? `✓ Completed & Paid (${invite.payoutRef ?? 'ITAFUTE Auto-Payout'})`
                        : invite.payoutStatus === 'scheduled' && invite.eligibleForPayoutAt
                          ? `✓ Approved · Keep link live until ${invite.eligibleForPayoutAt.slice(0, 10)} for automatic payout`
                          : invite.payoutStatus === 'held'
                            ? `⚠ Payout paused: ${invite.disputeReason ?? 'Under admin review'}`
                            : '✓ Deliverable submitted — awaiting brand review'}
                    </Text>
                  )}
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* ============================================================= */}
        {/* TAB 3: PORTFOLIO (Cover Photo, Avatar, Rates & Portfolio)     */}
        {/* ============================================================= */}
        {activeTab === 'portfolio' ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  {sw ? 'Wasifu wako wa Creator' : 'Public Creator Profile'}
                </Text>
                <Text style={styles.mutedText}>
                  {sw
                    ? 'Weka picha ya cover (16:9), picha ya wasifu, huduma na kazi zako.'
                    : 'Customize your 16:9 cover banner, profile photo, service rates, and portfolio.'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.previewPillBtn}
                onPress={() => setPreviewProfileOpen(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="eye-outline" size={14} color={ACCENT} />
                <Text style={styles.previewPillText}>{sw ? 'Hakiki' : 'Preview'}</Text>
              </TouchableOpacity>
            </View>

            {/* Live Cover Photo (16:9) + Overlapping Avatar Visual Editor */}
            <View style={styles.coverEditorCard}>
              <TouchableOpacity
                style={styles.coverPreviewBox}
                onPress={() => void handlePickCoverPhoto()}
                disabled={uploadingCover}
                activeOpacity={0.88}
              >
                {creator.coverImageUrl ? (
                  <Image
                    source={{ uri: creator.coverImageUrl }}
                    style={styles.coverPreviewImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.coverEmptyBanner}>
                    <Ionicons name="image-outline" size={24} color="rgba(255,255,255,0.85)" />
                    <Text style={styles.coverEmptyTitle}>
                      {sw ? 'Ongeza Picha ya Cover (16:9)' : 'Add Wide Cover Photo (16:9)'}
                    </Text>
                  </View>
                )}
                <View style={styles.coverEditFloatingBtn}>
                  <Ionicons name="camera-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.coverEditFloatingText}>
                    {uploadingCover
                      ? sw ? 'Inapakia...' : 'Uploading...'
                      : creator.coverImageUrl
                        ? sw ? 'Badili Cover' : 'Change Cover'
                        : sw ? 'Pakia Cover' : 'Upload Cover'}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.coverEditorBottomRow}>
                <TouchableOpacity
                  style={styles.editorAvatarWrap}
                  onPress={() => void handlePickProfilePhoto()}
                  disabled={uploadingAvatar}
                  activeOpacity={0.85}
                >
                  {creator.avatarUrl ? (
                    <Image source={{ uri: creator.avatarUrl }} style={styles.profilePicLarge} />
                  ) : (
                    <View style={[styles.profilePicLarge, styles.avatarFallback]}>
                      <Text style={[styles.avatarFallbackText, { fontSize: 22 }]}>
                        {creator.displayName.slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={styles.avatarCameraDot}>
                    <Ionicons name="camera" size={12} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>

                <View style={{ flex: 1, paddingTop: 6 }}>
                  <Text style={styles.cardTitle}>{creator.displayName}</Text>
                  <Text style={styles.mutedText}>{creator.handle} · {creator.location}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                    <TouchableOpacity
                      style={styles.miniPhotoBtn}
                      onPress={() => void handlePickProfilePhoto()}
                      disabled={uploadingAvatar}
                    >
                      <Ionicons name="person-circle-outline" size={14} color={ACCENT} />
                      <Text style={styles.miniPhotoBtnText}>
                        {uploadingAvatar
                          ? 'Uploading...'
                          : creator.avatarUrl
                            ? sw ? 'Badili Picha' : 'Profile Photo'
                            : sw ? 'Weka Picha' : 'Add Avatar'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.miniPhotoBtn}
                      onPress={() => void handlePickCoverPhoto()}
                      disabled={uploadingCover}
                    >
                      <Ionicons name="image-outline" size={14} color={ACCENT} />
                      <Text style={styles.miniPhotoBtnText}>
                        {uploadingCover
                          ? 'Uploading...'
                          : creator.coverImageUrl
                            ? sw ? 'Badili Cover' : 'Cover Photo'
                            : sw ? 'Ongeza Cover' : 'Add Cover'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>

            {/* Portfolio Photos & Videos Uploader */}
            <Text style={styles.label}>My Portfolio Photos & Videos ({creator.portfolio.length})</Text>
            <TouchableOpacity
              style={styles.applyBtn}
              onPress={() => void handleAddPortfolioMedia()}
              disabled={uploadingPortfolio}
            >
              <Ionicons name="add-circle-outline" size={16} color={ACCENT} />
              <Text style={styles.applyBtnText}>
                {uploadingPortfolio ? 'Uploading...' : '+ Add Photo or Video to Portfolio'}
              </Text>
            </TouchableOpacity>
            {creator.portfolio.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                {creator.portfolio.map((item) => (
                  <View key={item.id} style={styles.pfThumbWrap}>
                    <Image source={{ uri: item.thumbnailUrl }} style={styles.pfThumbImg} />
                    <TouchableOpacity
                      style={styles.pfRemoveBtn}
                      onPress={() => void handleRemovePortfolioItem(item.id)}
                    >
                      <Ionicons name="close" size={12} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>Bio & Content Style</Text>
            <TextInput
              style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
              value={editBio}
              onChangeText={setEditBio}
              multiline
            />

            {/* Structured Services & Rates Editor */}
            <View style={styles.ratesEditorBox}>
              <View style={styles.rowCenter}>
                <Ionicons name="pricetag-outline" size={15} color={ACCENT} />
                <Text style={styles.cardTitle}>
                  {sw ? 'Huduma na Viwango vya Bei (TZS)' : 'Services & Rates (TZS)'}
                </Text>
              </View>
              <Text style={styles.mutedText}>
                {sw
                  ? 'Weka bei zako kwa kila aina ya maudhui unayotoa.'
                  : 'Set your transparent starting rates for each deliverable shown on your profile.'}
              </Text>

              <View style={styles.rateGridRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rateFieldLabel}>Reel / TikTok Video</Text>
                  <TextInput
                    style={styles.input}
                    value={editRate}
                    onChangeText={(v) => setEditRate(formatAmountInput(v))}
                    keyboardType="numeric"
                    placeholder="150,000"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rateFieldLabel}>Story Set (3 Frames)</Text>
                  <TextInput
                    style={styles.input}
                    value={editStoryRate}
                    onChangeText={(v) => setEditStoryRate(formatAmountInput(v))}
                    keyboardType="numeric"
                    placeholder="70,000"
                  />
                </View>
              </View>

              <View style={styles.rateGridRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rateFieldLabel}>Feed Photo Post</Text>
                  <TextInput
                    style={styles.input}
                    value={editPhotoRate}
                    onChangeText={(v) => setEditPhotoRate(formatAmountInput(v))}
                    keyboardType="numeric"
                    placeholder="100,000"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rateFieldLabel}>Full Campaign Bundle</Text>
                  <TextInput
                    style={styles.input}
                    value={editPackageRate}
                    onChangeText={(v) => setEditPackageRate(formatAmountInput(v))}
                    keyboardType="numeric"
                    placeholder="330,000"
                  />
                </View>
              </View>
            </View>

            <Text style={styles.label}>Sample Video URL (Reel / TikTok)</Text>
            <TextInput
              style={styles.input}
              value={editSampleVideo}
              onChangeText={setEditSampleVideo}
              placeholder="https://instagram.com/reel/..."
              autoCapitalize="none"
            />

            <Text style={styles.label}>Instagram URL</Text>
            <TextInput
              style={styles.input}
              value={editInstagram}
              onChangeText={setEditInstagram}
              placeholder="https://instagram.com/yourhandle"
              autoCapitalize="none"
            />

            <Text style={styles.label}>TikTok URL</Text>
            <TextInput
              style={styles.input}
              value={editTiktok}
              onChangeText={setEditTiktok}
              placeholder="https://tiktok.com/@yourhandle"
              autoCapitalize="none"
            />

            <Text style={styles.label}>YouTube URL</Text>
            <TextInput
              style={styles.input}
              value={editYoutube}
              onChangeText={setEditYoutube}
              placeholder="https://youtube.com/@yourchannel"
              autoCapitalize="none"
            />

            <Text style={styles.label}>X / Twitter URL</Text>
            <TextInput
              style={styles.input}
              value={editTwitter}
              onChangeText={setEditTwitter}
              placeholder="https://x.com/yourhandle"
              autoCapitalize="none"
            />

            <Text style={styles.label}>Facebook Page URL</Text>
            <TextInput
              style={styles.input}
              value={editFacebook}
              onChangeText={setEditFacebook}
              placeholder="https://facebook.com/yourpage"
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => void handleSaveProfile()}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>{busy ? 'Saving...' : 'Save Public Portfolio'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* ============================================================= */}
        {/* TAB 4: WALLET (Earnings & Mobile Money Payouts)               */}
        {/* ============================================================= */}
        {activeTab === 'wallet' ? (
          <View style={styles.gap}>
            <View style={styles.kpiRow}>
              <View style={[styles.kpiCard, { backgroundColor: '#DCFCE7' }]}>
                <Text style={[styles.kpiVal, { color: '#15803D' }]}>{formatTzs(wallet.totalPaidTzs)}</Text>
                <Text style={styles.kpiLbl}>Paid Out</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: ACCENT_SOFT }]}>
                <Text style={[styles.kpiVal, { color: ACCENT }]}>{formatTzs(wallet.readyForPayoutTzs)}</Text>
                <Text style={styles.kpiLbl}>Ready to Pay</Text>
              </View>
            </View>
            <View style={styles.kpiCardFull}>
              <Text style={styles.mutedText}>Allocated in Active Campaigns (Escrow)</Text>
              <Text style={styles.cardTitle}>{formatTzs(wallet.pendingAllocationTzs)}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Payout Account (ITAFUTE Automatic Payouts)</Text>
              <Text style={styles.mutedText}>
                Payouts are sent automatically to this account once your approved campaign post stays live for the agreed duration.
              </Text>
              <View style={styles.payRow}>
                {(['mpesa', 'tigopesa', 'airtel_money', 'bank'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.payPill, editPayoutMethod === m && styles.payPillActive]}
                    onPress={() => setEditPayoutMethod(m)}
                  >
                    <Text style={[styles.payPillText, editPayoutMethod === m && styles.payPillTextActive]}>
                      {m === 'mpesa' ? 'M-Pesa' : m === 'tigopesa' ? 'Tigo Pesa' : m === 'airtel_money' ? 'Airtel' : 'Bank'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Account Holder Name (Mobile / Bank) *</Text>
              <TextInput
                style={styles.input}
                value={editPayoutAccountName}
                onChangeText={setEditPayoutAccountName}
                placeholder="Full registered name (e.g. Neema Juma)"
              />
              {editPayoutMethod === 'bank' ? (
                <>
                  <Text style={styles.label}>Bank Name *</Text>
                  <TextInput
                    style={styles.input}
                    value={editPayoutBankName}
                    onChangeText={setEditPayoutBankName}
                    placeholder="e.g. CRDB Bank, NMB, NBC, Stanbic"
                  />
                </>
              ) : null}
              <Text style={styles.label}>
                {editPayoutMethod === 'bank' ? 'Bank Account Number *' : 'Mobile Money Number *'}
              </Text>
              <TextInput
                style={styles.input}
                value={editPayoutAccount}
                onChangeText={setEditPayoutAccount}
                placeholder={editPayoutMethod === 'bank' ? '0152XXXXXXXXX' : '+255754...'}
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => void handleSaveProfile()}
                disabled={busy}
              >
                <Text style={styles.primaryBtnText}>Save Payout Account</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Payout Ledger</Text>
              {assignments.length === 0 ? (
                <Text style={styles.mutedText}>No campaign payouts recorded yet.</Text>
              ) : (
                assignments.map(({ campaign, invite }) => (
                  <View key={invite.id} style={styles.ledgerRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{campaign.title}</Text>
                      <Text style={styles.mutedText}>
                        {invite.payoutRef ?? 'Pending deliverable approval'}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.cardTitle}>
                        {formatTzs(invite.negotiatedFeeTzs ?? invite.proposedFeeTzs)}
                      </Text>
                      <Text style={styles.mutedText}>{invite.payoutStatus.toUpperCase()}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* ============================================================= */}
        {/* TAB 5: INSIGHTS (Performance, Boosts & Sign Out)              */}
        {/* ============================================================= */}
        {activeTab === 'insights' ? (
          <View style={styles.gap}>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiVal}>{insights.totalViews.toLocaleString()}</Text>
                <Text style={styles.kpiLbl}>Campaign Views</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiVal}>{insights.engagementRate}%</Text>
                <Text style={styles.kpiLbl}>Engagement Rate</Text>
              </View>
            </View>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiVal}>{insights.completedCampaigns}</Text>
                <Text style={styles.kpiLbl}>Completed Jobs</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiVal}>{insights.totalLikes.toLocaleString()}</Text>
                <Text style={styles.kpiLbl}>Total Likes</Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Grow Your Creator Visibility</Text>
              <Text style={styles.mutedText}>
                Featured Creators appear at the top of Explore and Discover Creators for brands across Tanzania.
              </Text>
              <View style={styles.rowBetween}>
                <Text style={styles.bodyText}>Featured Placement (7 days)</Text>
                <Text style={styles.feeBadgeText}>
                  {formatTzs(config?.featuredCreatorWeeklyTzs ?? 75000)}
                </Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.bodyText}>Creator Pro Subscription (Monthly)</Text>
                <Text style={styles.feeBadgeText}>
                  {formatTzs(config?.creatorProMonthlyTzs ?? 45000)}
                </Text>
              </View>
            </View>

            <TouchableOpacity style={styles.signOutBtn} onPress={onSignOut}>
              <Ionicons name="log-out-outline" size={18} color="#B91C1C" />
              <Text style={styles.signOutText}>Sign Out of Creator Studio</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      {/* FULL CAMPAIGN BRIEF PREVIEW MODAL (BEFORE ACCEPTING - #10) */}
      <Modal
        visible={briefPreview !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setBriefPreview(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
            {briefPreview ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>{briefPreview.campaign.title}</Text>
                  <TouchableOpacity onPress={() => setBriefPreview(null)}>
                    <Ionicons name="close" size={22} color={INK} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.mutedText}>
                  {briefPreview.campaign.sellerName} · {briefPreview.campaign.targetLocation} · Duration:{' '}
                  {briefPreview.campaign.campaignDurationDays ?? 7} days · Deadline: {briefPreview.campaign.submissionDeadline}
                </Text>

                {briefPreview.campaign.referenceThumbUrl ? (
                  <Image
                    source={{ uri: briefPreview.campaign.referenceThumbUrl }}
                    style={{ width: '100%', height: 150, borderRadius: 12, backgroundColor: '#E2E8F0' }}
                  />
                ) : null}

                {briefPreview.campaign.referenceVideoUrl ? (
                  <TouchableOpacity
                    style={styles.applyBtn}
                    onPress={() =>
                      Linking.openURL(briefPreview.campaign.referenceVideoUrl!).catch(() =>
                        Alert.alert('Reference Video', briefPreview.campaign.referenceVideoUrl!),
                      )
                    }
                  >
                    <Ionicons name="play-circle-outline" size={16} color={ACCENT} />
                    <Text style={styles.applyBtnText}>Watch Brand Reference Video</Text>
                  </TouchableOpacity>
                ) : null}

                <View style={styles.briefBox}>
                  <Text style={styles.briefLabel}>Product / Service</Text>
                  <Text style={styles.bodyText}>{briefPreview.campaign.productOrService}</Text>
                  <Text style={[styles.briefLabel, { marginTop: 6 }]}>Campaign Brief</Text>
                  <Text style={styles.bodyText}>{briefPreview.campaign.briefText}</Text>
                  <Text style={[styles.briefLabel, { marginTop: 6 }]}>Key Instructions & Talking Points</Text>
                  {briefPreview.campaign.keyInstructions.map((pt, idx) => (
                    <Text key={idx} style={styles.instLine}>✓ {pt}</Text>
                  ))}
                  {briefPreview.campaign.requiredHashtags.length > 0 ? (
                    <Text style={[styles.refLink, { marginTop: 6 }]}>
                      Hashtags: {briefPreview.campaign.requiredHashtags.join(' ')}
                    </Text>
                  ) : null}
                </View>

                {briefPreview.invite && briefPreview.invite.status === 'invitation_pending' ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.primaryBtnSm}
                      onPress={() => {
                        const target = briefPreview;
                        setBriefPreview(null);
                        void handleRespond(target.campaign.id, target.invite!.id, 'accept');
                      }}
                    >
                      <Text style={styles.primaryBtnSmText}>
                        Accept ({formatTzs(briefPreview.invite.proposedFeeTzs)})
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dangerBtnSm}
                      onPress={() => {
                        const target = briefPreview;
                        setBriefPreview(null);
                        void handleRespond(target.campaign.id, target.invite!.id, 'decline');
                      }}
                    >
                      <Text style={styles.dangerBtnSmText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* SUBMIT VIDEO MODAL (KeyboardAvoidingView + ScrollView Fix #2 & Video Upload #11) */}
      <Modal
        visible={submitTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSubmitTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.modalSheet, { maxHeight: '85%' }]}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 10, paddingBottom: 20 }}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>Submit Campaign Video & Link</Text>
                <TouchableOpacity onPress={() => setSubmitTarget(null)}>
                  <Ionicons name="close" size={22} color={INK} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => void handlePickVideoForSubmission()}
                disabled={uploadingVideo}
              >
                <Ionicons name="cloud-upload-outline" size={16} color={ACCENT} />
                <Text style={styles.applyBtnText}>
                  {uploadingVideo ? 'Uploading Video...' : 'Upload Video from Phone Gallery'}
                </Text>
              </TouchableOpacity>

              <Text style={styles.label}>Published Campaign Link (Instagram Reel / TikTok) *</Text>
              <TextInput
                style={styles.input}
                value={pubUrl}
                onChangeText={setPubUrl}
                placeholder="https://instagram.com/reel/... or https://tiktok.com/..."
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="next"
              />

              <Text style={styles.label}>Direct Video File / Preview Link (Optional if uploaded)</Text>
              <TextInput
                style={styles.input}
                value={videoUrl}
                onChangeText={setVideoUrl}
                placeholder="https://..."
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="next"
              />

              <Text style={styles.label}>Notes for Business</Text>
              <TextInput
                style={styles.input}
                value={notes}
                onChangeText={setNotes}
                placeholder="Followed all talking points and hashtags..."
                returnKeyType="done"
              />

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => void handleSubmitVideo()}
                disabled={busy || uploadingVideo}
              >
                <Text style={styles.primaryBtnText}>
                  {busy ? 'Submitting...' : 'Submit for Brand Review'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* NEGOTIATE FEE MODAL (Keyboard-safe) */}
      <Modal
        visible={negotiateTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setNegotiateTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Propose Your Fee (TZS)</Text>
              <TouchableOpacity onPress={() => setNegotiateTarget(null)}>
                <Ionicons name="close" size={22} color={INK} />
              </TouchableOpacity>
            </View>
            <Text style={styles.mutedText}>
              Current offer: {formatTzs(negotiateTarget?.invite.proposedFeeTzs ?? 0)}
            </Text>
            <TextInput
              style={styles.input}
              value={negotiateFee}
              onChangeText={(v) => setNegotiateFee(formatAmountInput(v))}
              keyboardType="numeric"
              placeholder="e.g. 220,000"
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => void handleSendNegotiation()}
              disabled={busy}
            >
              <Text style={styles.primaryBtnText}>Send Counter-Offer</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* LIVE PUBLIC CREATOR PROFILE PREVIEW MODAL */}
      <CreatorProfileModal
        visible={previewProfileOpen}
        creator={creator}
        lang={lang}
        onEditCover={() => {
          setPreviewProfileOpen(false);
          setTimeout(() => {
            void handlePickCoverPhoto();
          }, 250);
        }}
        onClose={() => setPreviewProfileOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  topStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  stripAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E2E8F0' },
  avatarFallback: {
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  avatarUploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
  },
  profilePicLarge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#E2E8F0',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  previewPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
  },
  previewPillText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  coverEditorCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    overflow: 'hidden',
    paddingBottom: 12,
  },
  coverPreviewBox: {
    width: '100%',
    height: 220,
    backgroundColor: '#1E1B4B',
    position: 'relative',
  },
  coverPreviewImg: {
    width: '100%',
    height: '100%',
  },
  coverEmptyBanner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  coverEmptyTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.9)',
  },
  coverEditFloatingBtn: {
    position: 'absolute',
    right: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15,23,42,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  coverEditFloatingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  coverEditorBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 12,
  },
  editorAvatarWrap: {
    marginTop: -30,
    position: 'relative',
  },
  avatarCameraDot: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: ACCENT,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
  },
  miniPhotoBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: ACCENT,
  },
  ratesEditorBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 14,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 8,
  },
  rateGridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  rateFieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: INK,
    marginBottom: 4,
  },
  pfThumbWrap: { width: 84, height: 84, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  pfThumbImg: { width: 84, height: 84, backgroundColor: '#E2E8F0' },
  pfRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15,23,42,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stripHandle: { fontSize: 15, fontWeight: '800', color: INK },
  stripSub: { fontSize: 11, color: MUTED, marginTop: 1 },
  pendingPill: { backgroundColor: '#FEF3C7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  pendingPillText: { fontSize: 9, fontWeight: '700', color: '#B45309' },
  availPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#DCFCE7',
  },
  availDot: { width: 7, height: 7, borderRadius: 4 },
  availText: { fontSize: 11, fontWeight: '700', color: INK },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  gap: { gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: INK },
  mutedText: { fontSize: 12, color: MUTED, lineHeight: 17 },
  bodyText: { fontSize: 13, color: INK, lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    gap: 8,
  },
  cardTitle: { fontSize: 14, fontWeight: '700', color: INK },
  emptyCard: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: INK },
  feeBadge: { backgroundColor: ACCENT_SOFT, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  feeBadgeText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  fundedPill: { backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  fundedPillText: { fontSize: 11, fontWeight: '700', color: '#15803D' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  primaryBtnSm: { flex: 1, backgroundColor: ACCENT, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  primaryBtnSmText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  outlineBtnSm: {
    flex: 1,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
    backgroundColor: ACCENT_SOFT,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  outlineBtnSmText: { color: ACCENT, fontSize: 12, fontWeight: '700' },
  dangerBtnSm: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
  },
  dangerBtnSmText: { color: '#B91C1C', fontSize: 12, fontWeight: '600' },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
    marginTop: 4,
  },
  applyBtnText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  briefBox: {
    backgroundColor: SURFACE,
    borderRadius: 12,
    padding: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: BORDER,
  },
  briefLabel: { fontSize: 11, fontWeight: '700', color: ACCENT },
  refLink: { fontSize: 11, color: ACCENT, fontWeight: '600', marginTop: 2 },
  instLine: { fontSize: 12, color: INK },
  revisionBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  revisionTitle: { fontSize: 11, fontWeight: '700', color: '#B91C1C' },
  revisionText: { fontSize: 12, color: '#991B1B', marginTop: 2 },
  submittedNote: { fontSize: 12, fontWeight: '600', color: '#15803D', marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: INK, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: INK,
  },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: ACCENT,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    backgroundColor: SURFACE,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
  },
  kpiCardFull: {
    backgroundColor: SURFACE,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiVal: { fontSize: 18, fontWeight: '800', color: INK },
  kpiLbl: { fontSize: 11, color: MUTED, marginTop: 2 },
  payRow: { flexDirection: 'row', gap: 6 },
  payPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
  },
  payPillActive: { backgroundColor: ACCENT_SOFT, borderColor: ACCENT },
  payPillText: { fontSize: 11, fontWeight: '600', color: MUTED },
  payPillTextActive: { color: ACCENT, fontWeight: '700' },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  signOutText: { fontSize: 13, fontWeight: '700', color: '#B91C1C' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    gap: 10,
  },
});
