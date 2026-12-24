import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { I18N_STRINGS, type HiiParsedQuery, type LanguageCode } from '@itafute/shared';
import {
  getApiBaseUrl,
  itafuteApi,
  type HiiStructuredBrief,
  type ListingWithSeller,
  type PriceSummary,
} from '../api/client';
import { ListingCard } from '../components/ListingCard';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

interface ItafuteHiiScreenProps {
  lang: LanguageCode;
  onSelectListing: (item: ListingWithSeller) => void;
  onStartRequest: (prefill: { descriptionText: string; budgetMaxTzs?: number; district?: string }) => void;
}

function getVerdictMeta(
  verdict: HiiStructuredBrief['budgetVerdict'],
  lang: LanguageCode,
): { label: string; color: string } {
  switch (verdict) {
    case 'within_market':
      return {
        label: lang === 'sw' ? 'Bajeti inaendana na soko' : 'Within Dar es Salaam market',
        color: TOKENS.color.positive,
      };
    case 'below_market':
      return {
        label: lang === 'sw' ? 'Chini ya bei ya kawaida' : 'Below typical market range',
        color: TOKENS.color.negative,
      };
    case 'above_market':
      return {
        label: lang === 'sw' ? 'Bajeti nzuri kwa daraja la juu' : 'Above standard market range',
        color: TOKENS.color.accent,
      };
    default:
      return {
        label: lang === 'sw' ? 'Kadirio la soko' : 'Market reference',
        color: TOKENS.color.textMuted,
      };
  }
}

export function ItafuteHiiScreen({ lang, onSelectListing, onStartRequest }: ItafuteHiiScreenProps) {
  const t = I18N_STRINGS[lang];
  const [query, setQuery] = useState('');
  const [parsed, setParsed] = useState<HiiParsedQuery | null>(null);
  const [brief, setBrief] = useState<HiiStructuredBrief | null>(null);
  const [matches, setMatches] = useState<ListingWithSeller[]>([]);
  const [matchFilter, setMatchFilter] = useState<'exact' | 'similar'>('exact');
  const [sortMode, setSortMode] = useState<'lowest' | 'trust' | 'value'>('value');
  const [priceSummary, setPriceSummary] = useState<PriceSummary | null>(null);
  const [sourcesSearched, setSourcesSearched] = useState<string[]>([]);
  const [suggestRequest, setSuggestRequest] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function runQuery() {
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setErrorMsg('');
    try {
      const data = await itafuteApi.queryHii(q);
      setParsed(data.parsed);
      setBrief(data.brief ?? null);
      setMatches(data.matches);
      const hasExact = data.matches.some((m) => m.listing.matchTier === 'exact');
      setMatchFilter(hasExact ? 'exact' : 'similar');
      setPriceSummary(data.priceSummary ?? null);
      setSourcesSearched(data.sourcesSearched ?? []);
      setSuggestRequest(data.suggestProductRequest);
    } catch {
      setErrorMsg(`${t.offlineBanner} (${getApiBaseUrl()})`);
    } finally {
      setLoading(false);
    }
  }

  const parsedChips: { label: string; value: string }[] = [];
  if (parsed?.category) parsedChips.push({ label: 'Category', value: parsed.category });
  if (parsed?.color) parsedChips.push({ label: 'Color', value: parsed.color });
  if (parsed?.material) parsedChips.push({ label: 'Material', value: parsed.material });
  if (parsed?.maxPriceTzs) parsedChips.push({ label: 'Budget', value: formatTzs(parsed.maxPriceTzs) });
  if (parsed?.district) parsedChips.push({ label: 'District', value: parsed.district });

  const verdict = brief ? getVerdictMeta(brief.budgetVerdict, lang) : null;

  const exactMatches = matches.filter((m) => m.listing.matchTier === 'exact');
  const similarMatches = matches.filter((m) => m.listing.matchTier !== 'exact');
  const visiblePool = matchFilter === 'exact' ? exactMatches : similarMatches;

  const sortedMatches = [...visiblePool].sort((a, b) => {
    if (sortMode === 'lowest') return a.listing.basePriceTzs - b.listing.basePriceTzs;
    if (sortMode === 'trust') {
      return (b.listing.authenticityScore ?? 0) - (a.listing.authenticityScore ?? 0);
    }
    // Best value: balances authenticity score and price competitiveness
    const scoreA = (a.listing.authenticityScore ?? 60) - (a.listing.priceDeltaPct ?? 0) * 0.5;
    const scoreB = (b.listing.authenticityScore ?? 60) - (b.listing.priceDeltaPct ?? 0) * 0.5;
    return scoreB - scoreA;
  });

  const isInitialEmpty = !brief && !loading && matches.length === 0 && !errorMsg;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, isInitialEmpty && styles.contentCentered]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Centered Modern AI Welcome & Prompt Composer (ChatGPT / Perplexity style) */}
      <View style={[styles.promptStage, isInitialEmpty && styles.promptStageCentered]}>
        <View style={[styles.headerBlock, isInitialEmpty && styles.headerBlockCentered]}>
          {isInitialEmpty ? (
            <View style={styles.aiEmblem}>
              <Ionicons name="sparkles" size={22} color="#1D4ED8" />
            </View>
          ) : null}
          <Text style={[styles.heroTitle, isInitialEmpty && styles.heroTitleCentered]}>
            {lang === 'sw' ? 'Unatafuta nini?' : 'What are you looking for?'}
          </Text>
          <Text style={[styles.heroSub, isInitialEmpty && styles.heroSubCentered]}>
            {t.hiiSubtitle}
          </Text>
        </View>

        {/* Elevated Modern Prompt Composer */}
        <View style={styles.composerBar}>
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder={t.hiiPlaceholder}
            placeholderTextColor="#94A3B8"
            multiline
            returnKeyType="search"
            onSubmitEditing={runQuery}
          />
          <TouchableOpacity
            style={[styles.sendCircle, (!query.trim() || loading) && styles.btnDisabled]}
            onPress={runQuery}
            disabled={!query.trim() || loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {/* Structured ITAFUTE AI Brief */}
      {brief && verdict ? (
        <View style={styles.briefCard}>
          {/* Item & Budget Verdict */}
          <View style={styles.verdictRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: brief.vertical === 'service' ? '#6D28D9' : verdict.color },
              ]}
            />
            <Text style={styles.verdictLabel}>
              {brief.vertical === 'service'
                ? lang === 'sw'
                  ? 'HUDUMA · '
                  : 'SERVICE · '
                : ''}
              {verdict.label}
            </Text>
          </View>

          <Text style={styles.itemHeading}>{brief.itemName}</Text>
          {brief.productSummary ? (
            <Text style={styles.productSummary}>{brief.productSummary}</Text>
          ) : null}
          <Text style={styles.budgetNote}>{brief.budgetNote}</Text>

          {/* How to Access This Service (Actionable Step-by-Step Guide) */}
          {brief.howToAccess && brief.howToAccess.length > 0 ? (
            <View style={styles.accessGuideBox}>
              <View style={styles.accessGuideHeader}>
                <Ionicons name="compass-outline" size={16} color="#6D28D9" />
                <Text style={styles.accessGuideTitle}>
                  {lang === 'sw' ? 'Jinsi ya Kupata Huduma Hii' : 'How to Access This Service'}
                </Text>
              </View>
              {brief.howToAccess.map((step, idx) => (
                <View key={`${idx}-${step.slice(0, 12)}`} style={styles.accessStepRow}>
                  <View style={styles.accessStepNum}>
                    <Text style={styles.accessStepNumText}>{idx + 1}</Text>
                  </View>
                  <Text style={styles.accessStepText}>{step}</Text>
                </View>
              ))}
              {brief.requestDraft ? (
                <TouchableOpacity
                  style={styles.accessRequestBtn}
                  onPress={() =>
                    onStartRequest({
                      descriptionText: brief.requestDraft.descriptionText,
                      budgetMaxTzs: brief.requestDraft.suggestedBudgetTzs || undefined,
                      district: brief.requestDraft.suggestedDistrict || undefined,
                    })
                  }
                  activeOpacity={0.85}
                >
                  <Ionicons name="paper-plane-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.accessRequestBtnText}>
                    {lang === 'sw' ? 'Tuma Ombi la Huduma (Pata Ofa)' : 'Post Service Request (Get Quotes)'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* Dar es Salaam Price Range Ledger */}
          {brief.priceMinTzs > 0 && brief.priceMaxTzs > 0 ? (
            <View style={styles.priceLedger}>
              <View style={styles.priceCol}>
                <Text style={styles.metaLabel}>
                  {brief.vertical === 'service'
                    ? lang === 'sw' ? 'Gharama ya chini' : 'Typical low rate'
                    : lang === 'sw' ? 'Bei ya chini' : 'Market low'}
                </Text>
                <Text style={styles.priceFigure}>{formatTzs(brief.priceMinTzs)}</Text>
              </View>
              <View style={styles.priceCol}>
                <Text style={styles.metaLabel}>
                  {brief.vertical === 'service'
                    ? lang === 'sw' ? 'Gharama ya juu' : 'Typical high rate'
                    : lang === 'sw' ? 'Bei ya juu' : 'Market high'}
                </Text>
                <Text style={styles.priceFigure}>{formatTzs(brief.priceMaxTzs)}</Text>
              </View>
              {brief.maxPriceTzs > 0 ? (
                <View style={[styles.priceCol, { alignItems: 'flex-end' }]}>
                  <Text style={styles.metaLabel}>
                    {lang === 'sw' ? 'Bajeti yako' : 'Your cap'}
                  </Text>
                  <Text style={styles.priceAccent}>{formatTzs(brief.maxPriceTzs)}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Extracted Filters (Products only — Service Guide already displays structured context) */}
      {parsed && parsedChips.length > 0 && brief?.vertical !== 'service' ? (
        <View style={styles.parsedGroup}>
          <Text style={styles.metaLabel}>{t.hiiParsedTitle}</Text>
          <View style={styles.parsedRow}>
            {parsedChips.map((chip) => (
              <View key={chip.label} style={styles.parsedTag}>
                <Text style={styles.parsedTagKey}>{chip.label}</Text>
                <Text style={styles.parsedTagVal}>{chip.value}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Live Service Providers Section (ITAFUTE Registered + Real-Time Google Maps / Instagram / TZ Web) */}
      {brief?.vertical === 'service' ? (
        <View style={styles.briefCard}>
          <View style={styles.compareHeader}>
            <Text style={[styles.metaLabel, { color: '#6D28D9' }]}>
              {lang === 'sw'
                ? `Watoa Huduma Wanaopatikana (${matches.length})`
                : `Available Service Providers (${matches.length} live)`}
            </Text>
          </View>
          {matches.length === 0 ? (
            <Text style={styles.hubWhy}>
              {lang === 'sw'
                ? 'Hakuna mtoa huduma aliyepatikana moja kwa moja. Tumia kitufe cha "Tuma Ombi la Huduma" hapo juu ili watoa huduma wakutumie ofa, au kagua maeneo sahihi hapa chini.'
                : 'No live provider matched right now. Tap "Post Service Request" above to receive provider quotes, or check the recommended local areas below.'}
            </Text>
          ) : (
            <View style={{ gap: 12 }}>
              {matches.map((item) => {
                const phone = item.seller.whatsappNumber?.trim();
                const sourceUrl = item.listing.sourceUrl;
                const sourceLabel = item.listing.sourceLabel || 'ITAFUTE Verified';
                return (
                  <View key={item.listing.id} style={styles.serviceProviderCard}>
                    <TouchableOpacity
                      onPress={() => onSelectListing(item)}
                      activeOpacity={0.8}
                      style={{ gap: 4 }}
                    >
                      <View style={styles.svcProviderTop}>
                        <Text style={styles.svcProviderName} numberOfLines={2}>
                          {item.seller.shopName}
                        </Text>
                        <View style={styles.svcSourcePill}>
                          <Text style={styles.svcSourcePillText}>{sourceLabel}</Text>
                        </View>
                      </View>
                      <Text style={styles.svcProviderTitle} numberOfLines={2}>
                        {item.listing.title}
                      </Text>
                      <Text style={styles.hubDistrict} numberOfLines={2}>
                        {item.seller.ward ? `${item.seller.ward}, ` : ''}
                        {item.seller.district}
                        {item.listing.basePriceTzs > 0
                          ? ` · ${formatTzs(item.listing.basePriceTzs)}`
                          : lang === 'sw'
                            ? ' · Wasiliana kwa bei'
                            : ' · Contact for rate'}
                      </Text>
                      {item.listing.description ? (
                        <Text style={styles.hubWhy} numberOfLines={2}>
                          {item.listing.description}
                        </Text>
                      ) : null}
                    </TouchableOpacity>

                    {/* Direct Access Buttons: Call, WhatsApp, or Open Website/Maps/Instagram */}
                    <View style={styles.svcActionRow}>
                      {phone ? (
                        <>
                          <TouchableOpacity
                            style={styles.svcActionBtnPrimary}
                            onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="call-outline" size={14} color="#FFFFFF" />
                            <Text style={styles.svcActionBtnPrimaryText}>
                              {lang === 'sw' ? 'Piga Simu' : 'Call'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.svcActionBtnOutline}
                            onPress={() => {
                              const digits = phone.replace(/[^\d]/g, '');
                              const msg = encodeURIComponent(`Habari! I found your service on ITAFUTE regarding: ${query.trim()}`);
                              Linking.openURL(`https://wa.me/${digits}?text=${msg}`).catch(() => {});
                            }}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="logo-whatsapp" size={14} color="#059669" />
                            <Text style={[styles.svcActionBtnOutlineText, { color: '#059669' }]}>WhatsApp</Text>
                          </TouchableOpacity>
                        </>
                      ) : null}
                      {sourceUrl ? (
                        <TouchableOpacity
                          style={styles.svcActionBtnOutline}
                          onPress={() => Linking.openURL(sourceUrl).catch(() => {})}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="open-outline" size={14} color="#6D28D9" />
                          <Text style={[styles.svcActionBtnOutlineText, { color: '#6D28D9' }]}>
                            {sourceLabel === 'Google Maps'
                              ? lang === 'sw' ? 'Ramani / Maelezo' : 'Maps / Directions'
                              : sourceLabel === 'Instagram TZ'
                                ? 'Instagram'
                                : lang === 'sw' ? 'Fungua Tovuti' : 'Visit Site'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {/* Interactive Live Vendor Price & Authenticity Comparison Matrix (Products only) */}
      {priceSummary && brief?.vertical !== 'service' ? (
        <View style={styles.briefCard}>
          <View style={styles.compareHeader}>
            <Text style={styles.metaLabel}>
              {lang === 'sw'
                ? `Linganisha wauzaji (${priceSummary.vendorCount})`
                : `Compare vendors (${priceSummary.vendorCount} live)`}
            </Text>
            {priceSummary.averageAuthenticity ? (
              <Text style={styles.metaMono}>
                {lang === 'sw' ? 'Uhakika wastani' : 'Avg trust'} {priceSummary.averageAuthenticity}/100
              </Text>
            ) : null}
          </View>

          {sourcesSearched.length > 0 ? (
            <Text style={styles.hubDistrict}>
              {lang === 'sw' ? 'Vyanzo: ' : 'Searched: '}
              {sourcesSearched.join(' · ')}
            </Text>
          ) : null}

          <View style={styles.priceLedger}>
            <View style={styles.priceCol}>
              <Text style={styles.metaLabel}>{lang === 'sw' ? 'Bei ya chini' : 'Lowest found'}</Text>
              <Text style={styles.priceAccent}>{formatTzs(priceSummary.lowestTzs)}</Text>
            </View>
            <View style={[styles.priceCol, { alignItems: 'flex-end' }]}>
              <Text style={styles.metaLabel}>{lang === 'sw' ? 'Bei ya juu' : 'Highest found'}</Text>
              <Text style={styles.priceFigure}>{formatTzs(priceSummary.highestTzs)}</Text>
            </View>
          </View>

          {/* Always-Visible Strict Split: Exact Matches vs Similar Alternatives */}
          <View style={styles.sortTrack}>
            <TouchableOpacity
              style={[styles.sortCell, matchFilter === 'exact' && styles.sortCellActive]}
              onPress={() => setMatchFilter('exact')}
              activeOpacity={0.75}
            >
              <Text style={[styles.sortCellText, matchFilter === 'exact' && styles.sortCellTextActive]}>
                {lang === 'sw'
                  ? `Hasa (${exactMatches.length})`
                  : `Exact matches (${exactMatches.length})`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.sortCell, matchFilter === 'similar' && styles.sortCellActive]}
              onPress={() => setMatchFilter('similar')}
              activeOpacity={0.75}
            >
              <Text style={[styles.sortCellText, matchFilter === 'similar' && styles.sortCellTextActive]}>
                {lang === 'sw'
                  ? `Zinazofanana (${similarMatches.length})`
                  : `Similar (${similarMatches.length})`}
              </Text>
            </TouchableOpacity>
          </View>

          {sortedMatches.length === 0 ? (
            <View style={styles.hubRow}>
              <Text style={styles.hubWhy}>
                {matchFilter === 'exact'
                  ? lang === 'sw'
                    ? `Hakuna bidhaa inayolingana 100% na maelezo yote. Gusa Zinazofanana (${similarMatches.length}) kuona chaguo za karibu.`
                    : `No 100% exact match for every detail in your description. Tap Similar (${similarMatches.length}) to view close alternatives.`
                  : lang === 'sw'
                    ? 'Hakuna bidhaa nyingine zinazokaribiana.'
                    : 'No additional similar items found.'}
              </Text>
            </View>
          ) : null}

          {/* 3-Way Interactive Sort: Best value | Lowest price | Highest trust */}
          <View style={styles.sortTrack}>
            {(
              [
                { id: 'value', en: 'Best value', sw: 'Thamani bora' },
                { id: 'lowest', en: 'Lowest price', sw: 'Bei ndogo' },
                { id: 'trust', en: 'Highest trust', sw: 'Uhakika juu' },
              ] as const
            ).map((opt) => {
              const active = sortMode === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.sortCell, active && styles.sortCellActive]}
                  onPress={() => setSortMode(opt.id)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.sortCellText, active && styles.sortCellTextActive]}>
                    {lang === 'sw' ? opt.sw : opt.en}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Compact Side-by-Side Comparison Ledger (Top 5) */}
          <View style={styles.hubList}>
            {sortedMatches.slice(0, 5).map((item, idx) => {
              const trust = item.listing.authenticityScore ?? 60;
              return (
                <TouchableOpacity
                  key={`cmp-${item.listing.id}`}
                  style={[styles.compareRow, idx > 0 && styles.hubBorder]}
                  onPress={() => onSelectListing(item)}
                  activeOpacity={0.75}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.hubArea} numberOfLines={1}>
                      {item.seller.shopName}
                    </Text>
                    <Text style={styles.hubDistrict} numberOfLines={1}>
                      {item.seller.ward ? `${item.seller.ward}, ` : ''}
                      {item.seller.district}
                      {item.listing.condition ? ` · ${item.listing.condition}` : ''}
                    </Text>
                  </View>

                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text style={styles.priceFigure}>{formatTzs(item.listing.basePriceTzs)}</Text>
                    <View style={styles.trustInline}>
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor:
                              trust >= 75
                                ? TOKENS.color.positive
                                : trust >= 60
                                  ? TOKENS.color.accent
                                  : TOKENS.color.negative,
                          },
                        ]}
                      />
                      <Text style={styles.metaMono}>{trust}/100</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Live Shop Matches (Products only — Service providers render in the dedicated Service section above) */}
      {sortedMatches.length > 0 && brief?.vertical !== 'service' ? (
        <View style={styles.resultsList}>
          {sortedMatches.map((item) => (
            <ListingCard
              key={item.listing.id}
              listing={item.listing}
              seller={item.seller}
              lang={lang}
              onPress={() => onSelectListing(item)}
            />
          ))}
        </View>
      ) : null}

      {/* Seller-Ready Request Broadcast CTA (Products only — Service guide has its own Post Service Request CTA) */}
      {parsed && brief?.vertical !== 'service' && (suggestRequest || matches.length === 0) ? (
        <View style={styles.requestCard}>
          <Text style={styles.requestCopy}>
            {brief?.requestDraft?.descriptionText ?? t.hiiNoMatchCta}
          </Text>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() =>
              onStartRequest({
                descriptionText: brief?.requestDraft?.descriptionText || query.trim(),
                budgetMaxTzs:
                  brief?.requestDraft?.suggestedBudgetTzs || parsed.maxPriceTzs || undefined,
                district:
                  brief?.requestDraft?.suggestedDistrict ||
                  (parsed.district
                    ? parsed.district.charAt(0).toUpperCase() + parsed.district.slice(1)
                    : undefined),
              })
            }
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryBtnText}>{t.hiiSendRequest}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Market Hubs / Service Areas & Checklist */}
      {brief && (brief.marketHubs.length > 0 || brief.qualityChecks.length > 0) ? (
        <View style={styles.briefCard}>
          {brief.marketHubs.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.metaLabel}>
                {brief.vertical === 'service'
                  ? lang === 'sw' ? 'Maeneo ya kupata watoa huduma' : 'Where to find providers in Tanzania'
                  : lang === 'sw' ? 'Maeneo sahihi Dar es Salaam' : 'Dar es Salaam market hubs'}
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
                {brief.vertical === 'service'
                  ? lang === 'sw' ? 'Hakikisha kabla ya kuweka miadi' : 'Before you book (checklist)'
                  : lang === 'sw' ? 'Kagua kabla ya kulipa' : 'Inspect before paying'}
              </Text>
              {brief.qualityChecks.map((check) => (
                <View key={check} style={styles.checkRow}>
                  <Ionicons name="checkmark" size={15} color="#111111" />
                  <Text style={styles.checkText}>{check}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 22,
    paddingBottom: 56,
  },
  contentCentered: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: 0,
    paddingBottom: 72,
  },
  promptStage: {
    gap: 16,
  },
  promptStageCentered: {
    gap: 22,
  },
  headerBlock: {
    gap: 6,
  },
  headerBlockCentered: {
    alignItems: 'center',
    gap: 10,
  },
  aiEmblem: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  heroTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#0F172A',
  },
  heroTitleCentered: {
    textAlign: 'center',
  },
  heroSub: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
  },
  heroSubCentered: {
    textAlign: 'center',
    maxWidth: 300,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 9,
    gap: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.07,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    color: '#0F172A',
    minHeight: 42,
    maxHeight: 120,
    paddingVertical: 7,
    textAlignVertical: 'top',
  },
  sendCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.28,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: '#DC2626',
  },
  briefCard: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
    paddingTop: 18,
    gap: 14,
  },
  verdictRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  verdictLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
  },
  itemHeading: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  productSummary: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textPrimary,
  },
  budgetNote: {
    fontSize: 13,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  compareHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaMono: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  sortTrack: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.raised,
    borderRadius: 999,
    padding: 3,
    gap: 3,
  },
  sortCell: {
    flex: 1,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortCellActive: {
    backgroundColor: TOKENS.color.white,
    ...TOKENS.shadow.subtle,
  },
  sortCellText: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  sortCellTextActive: {
    color: TOKENS.color.textPrimary,
    fontWeight: '500',
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: TOKENS.space[3],
    gap: TOKENS.space[3],
  },
  trustInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
  },
  socialRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[3],
    padding: TOKENS.space[3],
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
  metaLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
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
  parsedGroup: {
    gap: TOKENS.space[2],
  },
  parsedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.space[2],
  },
  parsedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
    backgroundColor: TOKENS.color.raised,
    borderRadius: TOKENS.radius.tag,
    paddingHorizontal: TOKENS.space[2],
    paddingVertical: TOKENS.space[1],
  },
  parsedTagKey: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  parsedTagVal: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
    textTransform: 'capitalize',
  },
  resultsList: {
    gap: TOKENS.space[4],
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
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  socialBtnText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  requestCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.card,
    padding: TOKENS.space[4],
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    gap: TOKENS.space[3],
  },
  requestCopy: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  secondaryBtn: {
    height: 44,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: TOKENS.color.white,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  accessGuideBox: {
    marginTop: 4,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 10,
  },
  accessGuideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accessGuideTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#5B21B6',
  },
  accessStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  accessStepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  accessStepNumText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  accessStepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: '#1E1B4B',
  },
  accessRequestBtn: {
    marginTop: 4,
    height: 42,
    borderRadius: 999,
    backgroundColor: '#6D28D9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  accessRequestBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  serviceProviderCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FAFAFF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    gap: 10,
  },
  svcProviderTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  svcProviderName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  svcProviderTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: '#334155',
  },
  svcSourcePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  svcSourcePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
  svcActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EDE9FE',
  },
  svcActionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#6D28D9',
  },
  svcActionBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  svcActionBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  svcActionBtnOutlineText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
