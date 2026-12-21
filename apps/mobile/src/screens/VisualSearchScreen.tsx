import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { I18N_STRINGS, type LanguageCode, type VisualMatchResult } from '@itafute/shared';
import {
  getApiBaseUrl,
  itafuteApi,
  type ListingWithSeller,
  type SocialSearchLink,
  type VisionStructuredBrief,
} from '../api/client';
import { ListingCard } from '../components/ListingCard';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

interface VisualSearchScreenProps {
  lang: LanguageCode;
  onSelectListing: (item: ListingWithSeller) => void;
  onStartRequest: (prefill: { descriptionText: string; budgetMaxTzs?: number; district?: string }) => void;
}

const HINTS = [
  { id: '', labelKey: 'allCategories' },
  { id: 'bags', labelKey: 'catBags' },
  { id: 'shoes', labelKey: 'catShoes' },
  { id: 'fashion', labelKey: 'catFashion' },
  { id: 'electronics', labelKey: 'catElectronics' },
] as const;

export function VisualSearchScreen({ lang, onSelectListing, onStartRequest }: VisualSearchScreenProps) {
  const t = I18N_STRINGS[lang];
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [categoryHint, setCategoryHint] = useState<string>('');
  const [brief, setBrief] = useState<VisionStructuredBrief | null>(null);
  const [socialLinks, setSocialLinks] = useState<SocialSearchLink[]>([]);
  const [results, setResults] = useState<VisualMatchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function runVisualSearch(uri?: string, base64?: string | null) {
    setLoading(true);
    setErrorMsg('');
    setBrief(null);
    setSocialLinks([]);
    try {
      const data = await itafuteApi.searchByImage({
        categoryHint: categoryHint || undefined,
        imageUri: uri,
        imageBase64: base64 ?? undefined,
      });
      setResults(data.results);
      setBrief(data.brief ?? null);
      setSocialLinks(data.socialLinks ?? []);
    } catch {
      setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
    } finally {
      setLoading(false);
    }
  }

  async function openSocial(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('ITAFUTE', url);
    }
  }

  async function pickImage(fromCamera: boolean) {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('ITAFUTE', 'Camera permission is required to scan products.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('ITAFUTE', 'Photo library permission is required to choose a product photo.');
          return;
        }
      }

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.4, base64: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.4, base64: true });

      if (!result.canceled && result.assets[0]?.uri) {
        setImageUri(result.assets[0].uri);
        await runVisualSearch(result.assets[0].uri, result.assets[0].base64);
      }
    } catch {
      Alert.alert('ITAFUTE', 'Unable to open image picker on this device.');
    }
  }

  const identicalMatches = results.filter((r) => r.matchType === 'verified_identical');
  const similarMatches = results.filter((r) => r.matchType === 'visually_similar');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Page Title */}
      <View style={styles.titleBlock}>
        <Text style={styles.pageTitle}>{t.imageSearch}</Text>
        <Text style={styles.pageSub}>{t.visualSubtitle}</Text>
      </View>

      {/* Real-Time Camera / Gallery Scanner Panel */}
      <View style={styles.panel}>
        <View style={styles.frame}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
          ) : (
            <View style={styles.emptyFrame}>
              <Ionicons name="camera-outline" size={24} color={TOKENS.color.textMuted} />
              <Text style={styles.emptyFrameText}>
                {lang === 'sw' ? 'Chagua au piga picha ya bidhaa halisi' : 'Capture or choose a real product photo'}
              </Text>
            </View>
          )}
        </View>

        {/* Optional Category Filter */}
        <View style={styles.hintGroup}>
          <Text style={styles.metaLabel}>{t.categoryHintLabel}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hintRow}>
            {HINTS.map((h) => {
              const active = categoryHint === h.id;
              return (
                <TouchableOpacity
                  key={h.id || 'all'}
                  style={[styles.hintTab, active && styles.hintTabActive]}
                  onPress={() => setCategoryHint(h.id)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.hintText, active && styles.hintTextActive]}>
                    {t[h.labelKey]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Primary + Secondary Controls */}
        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => pickImage(false)} activeOpacity={0.8}>
            <Ionicons name="images-outline" size={16} color={TOKENS.color.white} />
            <Text style={styles.primaryBtnText}>{t.pickFromGallery}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={() => pickImage(true)} activeOpacity={0.8}>
            <Ionicons name="camera-outline" size={16} color={TOKENS.color.textPrimary} />
            <Text style={styles.secondaryBtnText}>{t.takePhoto}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={TOKENS.color.accent} />
          <Text style={styles.loadingText}>{t.scanningPhoto}</Text>
        </View>
      ) : null}

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {/* Structured Gemini Vision Brief */}
      {brief ? (
        <View style={styles.briefCard}>
          <View style={styles.aiHeader}>
            <View style={[styles.statusDot, { backgroundColor: TOKENS.color.positive }]} />
            <Text style={styles.metaLabel}>
              {lang === 'sw' ? 'Bidhaa iliyotambuliwa' : 'Identified product'}
            </Text>
          </View>

          <Text style={styles.itemHeading}>{brief.itemName}</Text>
          <Text style={styles.visualDetails}>{brief.visualDetails}</Text>

          {brief.priceMinTzs > 0 && brief.priceMaxTzs > 0 ? (
            <View style={styles.priceLedger}>
              <View style={styles.priceCol}>
                <Text style={styles.metaLabel}>
                  {lang === 'sw' ? 'Bei ya chini' : 'Market low'}
                </Text>
                <Text style={styles.priceFigure}>{formatTzs(brief.priceMinTzs)}</Text>
              </View>
              <View style={[styles.priceCol, { alignItems: 'flex-end' }]}>
                <Text style={styles.metaLabel}>
                  {lang === 'sw' ? 'Bei ya juu' : 'Market high'}
                </Text>
                <Text style={styles.priceAccent}>{formatTzs(brief.priceMaxTzs)}</Text>
              </View>
            </View>
          ) : null}

          {brief.marketHubs.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.metaLabel}>
                {lang === 'sw' ? 'Maeneo sahihi Dar es Salaam' : 'Dar es Salaam market hubs'}
              </Text>
              <View style={styles.hubList}>
                {brief.marketHubs.map((hub, idx) => (
                  <View key={`${hub.area}-${idx}`} style={[styles.hubRow, idx > 0 && styles.hubBorder]}>
                    <View style={styles.hubHeader}>
                      <Text style={styles.hubArea}>{hub.area}</Text>
                      <Text style={styles.hubDistrict}>{hub.district}</Text>
                    </View>
                    <Text style={styles.hubWhy}>{hub.why}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {brief.qualityChecks.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.metaLabel}>
                {lang === 'sw' ? 'Kagua kabla ya kulipa' : 'Inspect before paying'}
              </Text>
              {brief.qualityChecks.map((check) => (
                <Text key={check} style={styles.checkText}>
                  · {check}
                </Text>
              ))}
            </View>
          ) : null}

          {socialLinks.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.metaLabel}>
                {lang === 'sw' ? 'Tafuta wauzaji mitandaoni' : 'Search across social media'}
              </Text>
              <View style={styles.socialRow}>
                {socialLinks.map((link) => (
                  <TouchableOpacity
                    key={link.platform}
                    style={styles.socialBtn}
                    onPress={() => openSocial(link.url)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name={
                        link.platform === 'instagram'
                          ? 'logo-instagram'
                          : link.platform === 'facebook'
                            ? 'logo-facebook'
                            : 'logo-tiktok'
                      }
                      size={16}
                      color={TOKENS.color.textPrimary}
                    />
                    <Text style={styles.socialBtnText}>{link.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          {results.length === 0 ? (
            <TouchableOpacity
              style={styles.requestBtn}
              onPress={() =>
                onStartRequest({
                  descriptionText: brief.requestDraft.descriptionText || brief.itemName,
                  budgetMaxTzs: brief.requestDraft.suggestedBudgetTzs || brief.priceMaxTzs || undefined,
                  district: brief.requestDraft.suggestedDistrict,
                })
              }
              activeOpacity={0.8}
            >
              <Text style={styles.requestBtnText}>{t.hiiSendRequest}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {identicalMatches.length > 0 ? (
        <View style={styles.groupSection}>
          <View style={styles.groupHeader}>
            <View style={[styles.statusDot, { backgroundColor: TOKENS.color.positive }]} />
            <Text style={styles.groupTitle}>{t.verifiedIdentical}</Text>
            <Text style={styles.groupCount}>{identicalMatches.length}</Text>
          </View>
          {identicalMatches.map((m) => (
            <ListingCard
              key={m.listing.id}
              listing={m.listing}
              seller={m.seller}
              lang={lang}
              matchBadge={{ type: m.matchType, score: m.similarityScore }}
              onPress={() => onSelectListing({ listing: m.listing, seller: m.seller })}
            />
          ))}
        </View>
      ) : null}

      {similarMatches.length > 0 ? (
        <View style={styles.groupSection}>
          <View style={styles.groupHeader}>
            <View style={[styles.statusDot, { backgroundColor: TOKENS.color.accent }]} />
            <Text style={styles.groupTitle}>{t.visuallySimilar}</Text>
            <Text style={styles.groupCount}>{similarMatches.length}</Text>
          </View>
          {similarMatches.map((m) => (
            <ListingCard
              key={m.listing.id}
              listing={m.listing}
              seller={m.seller}
              lang={lang}
              matchBadge={{ type: m.matchType, score: m.similarityScore }}
              onPress={() => onSelectListing({ listing: m.listing, seller: m.seller })}
            />
          ))}
        </View>
      ) : null}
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
    gap: TOKENS.space[5],
    paddingBottom: TOKENS.space[10],
  },
  titleBlock: {
    gap: TOKENS.space[1],
  },
  pageTitle: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  pageSub: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  panel: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[4],
  },
  frame: {
    height: 200,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.raised,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  emptyFrame: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: TOKENS.space[2],
    paddingHorizontal: TOKENS.space[5],
  },
  emptyFrameText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
    textAlign: 'center',
  },
  hintGroup: {
    gap: TOKENS.space[2],
  },
  metaLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  hintRow: {
    gap: TOKENS.space[2],
  },
  hintTab: {
    height: 32,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.tag,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintTabActive: {
    backgroundColor: TOKENS.color.textPrimary,
  },
  hintText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  hintTextActive: {
    color: TOKENS.color.white,
  },
  btnRow: {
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
    backgroundColor: TOKENS.color.accent,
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
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  loadingText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.negative,
  },
  briefCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: TOKENS.space[4],
    gap: TOKENS.space[3],
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  itemHeading: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  visualDetails: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  priceLedger: {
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
  priceFigure: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  priceAccent: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.accent,
  },
  sectionBlock: {
    gap: TOKENS.space[2],
  },
  hubList: {
    backgroundColor: TOKENS.color.bg,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    overflow: 'hidden',
  },
  hubRow: {
    padding: TOKENS.space[3],
    gap: 2,
  },
  hubBorder: {
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  hubHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hubArea: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  hubDistrict: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  hubWhy: {
    fontSize: 13,
    lineHeight: 18,
    color: TOKENS.color.textSecondary,
  },
  checkText: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  socialRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.space[2],
  },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
    height: 36,
    paddingHorizontal: TOKENS.space[3],
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  socialBtnText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  requestBtn: {
    height: 44,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: TOKENS.space[1],
  },
  requestBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  groupSection: {
    gap: TOKENS.space[3],
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  groupTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  groupCount: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
});
