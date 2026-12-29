import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LanguageCode, ServiceMainCategory, ServiceProfession } from '@itafute/shared';
import { sellerApi } from '../api/sellerClient';

interface ServiceProfessionSelectorProps {
  lang: LanguageCode;
  selectedProfessionIds: string[];
  onChangeProfessionIds: (nextIds: string[]) => void;
  onHealthcareRequirementChange?: (requiresLicense: boolean) => void;
  sellerId?: string;
  requesterName?: string;
  requesterPhone?: string;
}

const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#E5E7EB';
const SURFACE = '#F9FAFB';
const ACCENT = '#6D28D9';

export function ServiceProfessionSelector({
  lang,
  selectedProfessionIds,
  onChangeProfessionIds,
  onHealthcareRequirementChange,
  sellerId,
  requesterName,
  requesterPhone,
}: ServiceProfessionSelectorProps) {
  const sw = lang === 'sw';
  const [mainCategories, setMainCategories] = useState<ServiceMainCategory[]>([]);
  const [professions, setProfessions] = useState<ServiceProfession[]>([]);
  const [activeMainCatId, setActiveMainCatId] = useState<string>('');
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);

  // "My profession isn't listed" modal state
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqProfName, setReqProfName] = useState('');
  const [reqDescription, setReqDescription] = useState('');
  const [reqSuggestedCatId, setReqSuggestedCatId] = useState('cat-other');
  const [submittingReq, setSubmittingReq] = useState(false);

  useEffect(() => {
    let mounted = true;
    sellerApi
      .getServiceDirectory()
      .then((res) => {
        if (!mounted) return;
        setMainCategories(res.mainCategories);
        setProfessions(res.professions);
        if (res.mainCategories.length > 0) {
          setActiveMainCatId((prev) => prev || res.mainCategories[0].id);
          setReqSuggestedCatId(res.mainCategories[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const selectedProfessions = useMemo(
    () =>
      selectedProfessionIds
        .map((id) => professions.find((p) => p.id === id))
        .filter((p): p is ServiceProfession => Boolean(p)),
    [selectedProfessionIds, professions],
  );

  useEffect(() => {
    if (!onHealthcareRequirementChange) return;
    const needed = selectedProfessions.some((p) => {
      if (p.requiresCredentialVerification) return true;
      const cat = mainCategories.find((c) => c.id === p.mainCategoryId);
      return Boolean(cat?.requiresCredentialVerification);
    });
    onHealthcareRequirementChange(needed);
  }, [selectedProfessions, mainCategories, onHealthcareRequirementChange]);

  const visibleProfessions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (q) {
      return professions.filter((p) => {
        const hay = `${p.nameEn} ${p.nameSw} ${p.aliases.join(' ')} ${p.keywords.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return professions.filter((p) => p.mainCategoryId === activeMainCatId);
  }, [professions, activeMainCatId, filterText]);

  function toggleProfession(profId: string) {
    if (selectedProfessionIds.includes(profId)) {
      onChangeProfessionIds(selectedProfessionIds.filter((id) => id !== profId));
    } else {
      onChangeProfessionIds([...selectedProfessionIds, profId]);
    }
  }

  async function handleSubmitNewProfessionRequest() {
    if (!reqProfName.trim() || !reqDescription.trim()) {
      Alert.alert(
        sw ? 'Jaza taarifa' : 'Required fields',
        sw
          ? 'Andika jina la taaluma/huduma na maelezo mafupi.'
          : 'Please enter the profession name and a short description of your service.',
      );
      return;
    }
    setSubmittingReq(true);
    try {
      await sellerApi.requestNewProfession({
        sellerId,
        requesterName,
        requesterPhone,
        professionName: reqProfName.trim(),
        description: reqDescription.trim(),
        suggestedMainCategoryId: reqSuggestedCatId || activeMainCatId || 'cat-other',
      });
      setReqProfName('');
      setReqDescription('');
      setRequestOpen(false);
      Alert.alert(
        sw ? 'Ombi Limetumwa!' : 'Request Submitted',
        sw
          ? 'Timu ya ITAFUTE Admin itakagua taaluma hii na kuiidhinisha kwenye orodha rasmi.'
          : 'ITAFUTE Admin will review and approve your profession in the official directory.',
      );
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setSubmittingReq(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerBlock}>
        <Text style={styles.heading}>
          {sw ? 'Unatoa huduma gani? *' : 'What services do you provide? *'}
        </Text>
        <Text style={styles.subheading}>
          {sw
            ? 'Chagua kategoria kuu kisha chagua kazi/taaluma moja au zaidi chini ya akaunti moja.'
            : 'Select a main category, then pick one or multiple professions under your single account.'}
        </Text>
      </View>

      {/* Selected Multi-Profession Summary Chips */}
      {selectedProfessions.length > 0 ? (
        <View style={styles.selectedWrap}>
          {selectedProfessions.map((prof) => (
            <TouchableOpacity
              key={prof.id}
              style={styles.selectedChip}
              onPress={() => toggleProfession(prof.id)}
              activeOpacity={0.8}
            >
              <Text style={styles.selectedChipText}>
                {sw ? prof.nameSw : prof.nameEn}
              </Text>
              <Ionicons name="close-circle" size={15} color="#FFFFFF" />
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* Instant Bilingual Filter (English / Swahili / Fundi names) */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={MUTED} />
        <TextInput
          style={styles.searchInput}
          value={filterText}
          onChangeText={setFilterText}
          placeholder={
            sw
              ? 'Tafuta kazi (mf. fundi rangi, bomba, kinyozi, iPhone...)'
              : 'Filter professions (e.g. painter, fundi bomba, iPhone, barber...)'
          }
          placeholderTextColor="#9CA3AF"
        />
        {filterText.length > 0 ? (
          <TouchableOpacity onPress={() => setFilterText('')}>
            <Ionicons name="close-circle" size={16} color="#9CA3AF" />
          </TouchableOpacity>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={ACCENT} style={{ marginVertical: 12 }} />
      ) : (
        <>
          {/* Dynamic Main Categories Strip (A - M + Admin-created categories) */}
          {!filterText.trim() ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.mainCatRow}
            >
              {mainCategories.map((cat) => {
                const active = activeMainCatId === cat.id;
                const selectedInCat = professions.filter(
                  (p) => p.mainCategoryId === cat.id && selectedProfessionIds.includes(p.id),
                ).length;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[styles.mainCatPill, active && styles.mainCatPillActive]}
                    onPress={() => setActiveMainCatId(cat.id)}
                    activeOpacity={0.78}
                  >
                    <Text style={[styles.mainCatText, active && styles.mainCatTextActive]}>
                      {sw ? cat.nameSw : cat.nameEn}
                      {selectedInCat > 0 ? ` (${selectedInCat})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Subcategory / Profession Multi-Select Chips */}
          <View style={styles.professionsGrid}>
            {visibleProfessions.map((prof) => {
              const active = selectedProfessionIds.includes(prof.id);
              return (
                <TouchableOpacity
                  key={prof.id}
                  style={[styles.profChip, active && styles.profChipActive]}
                  onPress={() => toggleProfession(prof.id)}
                  activeOpacity={0.78}
                >
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'add-circle-outline'}
                    size={15}
                    color={active ? ACCENT : MUTED}
                  />
                  <Text style={[styles.profChipText, active && styles.profChipTextActive]}>
                    {sw ? `${prof.nameSw} (${prof.nameEn})` : prof.nameEn}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      {/* "My profession isn't listed" Request Trigger */}
      <TouchableOpacity
        style={styles.notListedBtn}
        onPress={() => {
          setReqSuggestedCatId(activeMainCatId || mainCategories[0]?.id || 'cat-other');
          setRequestOpen(true);
        }}
        activeOpacity={0.78}
      >
        <Ionicons name="help-circle-outline" size={16} color={INK} />
        <Text style={styles.notListedText}>
          {sw ? 'Kazi yangu haipo kwenye orodha' : 'My profession isn’t listed'}
        </Text>
      </TouchableOpacity>

      {/* New Profession Request Sheet (Sent to ITAFUTE Admin — prevents public duplicates) */}
      <Modal
        visible={requestOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setRequestOpen(false)}
      >
        <SafeAreaView style={styles.modalRoot}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {sw ? 'Pendekeza Taaluma / Huduma Mpya' : 'Request a New Profession'}
              </Text>
              <TouchableOpacity onPress={() => setRequestOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={INK} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.subheading}>
                {sw
                  ? 'Ombi lako litakaguliwa na ITAFUTE Admin ili kuepuka majina yanayojirudia na kuongezwa kwenye orodha rasmi.'
                  : 'Your request goes to ITAFUTE Admin for approval so the directory stays clean and free of duplicate category names.'}
              </Text>

              <Text style={styles.fieldLabel}>
                {sw ? 'Jina la Taaluma / Kazi *' : 'Profession name *'}
              </Text>
              <TextInput
                style={styles.modalInput}
                value={reqProfName}
                onChangeText={setReqProfName}
                placeholder={sw ? 'mf. Fundi Lifti / Borehole Driller' : 'e.g. Borehole Drilling Specialist'}
                placeholderTextColor="#9CA3AF"
              />

              <Text style={styles.fieldLabel}>
                {sw ? 'Maelezo ya Huduma Unayotoa *' : 'Description of the service *'}
              </Text>
              <TextInput
                style={[styles.modalInput, { height: 88, textAlignVertical: 'top', paddingTop: 12 }]}
                multiline
                value={reqDescription}
                onChangeText={setReqDescription}
                placeholder={
                  sw
                    ? 'Eleza kwa ufupi kazi unayofanya na wateja unaowahudumia...'
                    : 'Briefly describe what this service covers and what problems you solve...'
                }
                placeholderTextColor="#9CA3AF"
              />

              <Text style={styles.fieldLabel}>
                {sw ? 'Kategoria Kuu Inayopendekezwa' : 'Suggested main category'}
              </Text>
              <View style={styles.professionsGrid}>
                {mainCategories.map((cat) => {
                  const active = reqSuggestedCatId === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={[styles.profChip, active && styles.profChipActive]}
                      onPress={() => setReqSuggestedCatId(cat.id)}
                    >
                      <Text style={[styles.profChipText, active && styles.profChipTextActive]}>
                        {sw ? cat.nameSw : cat.nameEn}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={[styles.submitReqBtn, submittingReq && { opacity: 0.5 }]}
                onPress={() => void handleSubmitNewProfessionRequest()}
                disabled={submittingReq}
              >
                <Text style={styles.submitReqText}>
                  {submittingReq
                    ? sw ? 'Inatuma...' : 'Submitting...'
                    : sw ? 'Tuma Ombi kwa Admin' : 'Submit Request to Admin'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 12,
  },
  headerBlock: { gap: 3 },
  heading: { fontSize: 15, fontWeight: '700', color: INK },
  subheading: { fontSize: 12.5, lineHeight: 18, color: MUTED },
  selectedWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ACCENT,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  selectedChipText: { fontSize: 12, fontWeight: '600', color: '#FFFFFF' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  searchInput: { flex: 1, fontSize: 13.5, color: INK, paddingVertical: 0 },
  mainCatRow: { gap: 7, paddingVertical: 2 },
  mainCatPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  mainCatPillActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  mainCatText: { fontSize: 12.5, fontWeight: '600', color: '#374151' },
  mainCatTextActive: { color: '#FFFFFF' },
  professionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  profChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7.5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  profChipActive: {
    backgroundColor: '#F5F3FF',
    borderColor: ACCENT,
  },
  profChipText: { fontSize: 12.5, color: '#374151', fontWeight: '500' },
  profChipTextActive: { color: ACCENT, fontWeight: '700' },
  notListedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 4,
  },
  notListedText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: INK,
    textDecorationLine: 'underline',
  },
  modalRoot: { flex: 1, backgroundColor: '#FFFFFF' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: INK },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 20, gap: 12, paddingBottom: 40 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: INK, marginTop: 4 },
  modalInput: {
    height: 46,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    fontSize: 14,
    color: INK,
  },
  submitReqBtn: {
    marginTop: 8,
    height: 48,
    borderRadius: 11,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitReqText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
});
