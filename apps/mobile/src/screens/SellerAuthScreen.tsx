import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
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
  type LanguageCode,
  type SellerBusinessType,
  type SellerProfile,
  type SellerWorkLocationType,
} from '@itafute/shared';
import { sellerApi } from '../api/sellerClient';
import { ServiceProfessionSelector } from '../components/ServiceProfessionSelector';
import { TOKENS } from '../theme/tokens';
import { formatAmountInput, parseAmountInput } from '../utils/format';

interface SellerAuthScreenProps {
  lang: LanguageCode;
  onAuthenticated: (seller: SellerProfile, token: string) => void;
}

export function SellerAuthScreen({ lang, onAuthenticated }: SellerAuthScreenProps) {
  const sw = lang === 'sw';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [shopName, setShopName] = useState('');
  const [businessType, setBusinessType] = useState<SellerBusinessType>('product');
  const [district, setDistrict] = useState<string>('Dar es Salaam');
  const [districtName, setDistrictName] = useState('');
  const [ward, setWard] = useState('');
  const [areasCoveredInput, setAreasCoveredInput] = useState('');
  const [workLocationType, setWorkLocationType] = useState<SellerWorkLocationType>('both');
  const [professionIds, setProfessionIds] = useState<string[]>([]);
  const [requiresHealthcareLicense, setRequiresHealthcareLicense] = useState(false);
  const [credentialLicense, setCredentialLicense] = useState('');
  const [bio, setBio] = useState('');
  const [startingPriceInput, setStartingPriceInput] = useState('');
  const [avatarUri, setAvatarUri] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function pickLogoOrPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(sw ? 'Ruhusa inahitajika' : 'Permission required');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.45,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      const a = res.assets[0];
      const mime = a.mimeType ?? 'image/jpeg';
      setAvatarUri(a.base64!.startsWith('data:') ? a.base64! : `data:${mime};base64,${a.base64}`);
    }
  }

  async function handleSubmit() {
    setErrorMsg('');
    if (mode === 'login') {
      if (!phone.trim() || pin.trim().length < 4) {
        setErrorMsg(sw ? 'Weka namba ya simu na PIN (tarakimu 4+).' : 'Enter your phone number and 4+ digit PIN.');
        return;
      }
      setBusy(true);
      try {
        const res = await sellerApi.loginSellerAccount({ phone: phone.trim(), pin: pin.trim() });
        onAuthenticated(res.seller, res.token);
      } catch (err) {
        let msg = err instanceof Error ? err.message : 'Sign in failed.';
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // keep plain text
        }
        setErrorMsg(msg);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!shopName.trim() || !phone.trim() || pin.trim().length < 4) {
      setErrorMsg(
        sw
          ? 'Jaza jina, namba ya WhatsApp, na PIN ya tarakimu 4+.'
          : 'Enter your business/professional name, WhatsApp number, and a 4+ digit PIN.',
      );
      return;
    }

    if (businessType === 'service' && professionIds.length === 0) {
      setErrorMsg(
        sw
          ? 'Tafadhali chagua huduma au taaluma angalau moja unayotoa.'
          : 'Please select at least one service/profession you provide (or request a new one).',
      );
      return;
    }

    if (businessType === 'service' && requiresHealthcareLicense && !credentialLicense.trim()) {
      setErrorMsg(
        sw
          ? 'Huduma za afya zinahitaji namba ya usajili/leseni kwa ajili ya uthibitisho.'
          : 'Regulated healthcare professions require a registration/license number for credential verification.',
      );
      return;
    }

    const parsedAreas = areasCoveredInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedStartingPrice = parseAmountInput(startingPriceInput) || undefined;

    setBusy(true);
    try {
      const res = await sellerApi.registerSellerAccount({
        shopName: shopName.trim(),
        businessType,
        region: district,
        district,
        districtName: districtName.trim() || undefined,
        ward: ward.trim() || undefined,
        whatsappNumber: phone.trim(),
        phone: phone.trim(),
        instagramHandle: instagramHandle.trim() || undefined,
        pin: pin.trim(),
        ...(businessType === 'service'
          ? {
              professionIds,
              areasCovered: parsedAreas.length > 0 ? parsedAreas : ward.trim() ? [ward.trim()] : undefined,
              workLocationType,
              coverageScope: parsedAreas.length > 1 ? 'district' : 'region',
              avatarUrl: avatarUri || undefined,
              bio: bio.trim() || undefined,
              startingPriceTzs: parsedStartingPrice,
              credentialLicenseNumber: credentialLicense.trim() || undefined,
              availabilityStatus: 'available',
            }
          : {}),
      });
      onAuthenticated(res.seller, res.token);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Registration failed.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // keep plain text
      }
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View style={styles.iconBox}>
            <Ionicons name="storefront-outline" size={24} color="#1D4ED8" />
          </View>
          <Text style={styles.title}>
            {mode === 'login'
              ? sw
                ? 'Ingia Kwenye Akaunti ya Muuzaji'
                : 'Seller Sign In'
              : sw
                ? 'Sajili Muuzaji'
                : 'Register Seller'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'login'
              ? sw
                ? 'Tumia namba yako ya WhatsApp na PIN kufikia bidhaa, Instagram sync na maagizo.'
                : 'Use your WhatsApp number and PIN to manage your catalog, Instagram sync, and orders.'
              : sw
                ? 'Fungua akaunti ya muuzaji kwa sekunde chache ili uanze kuuza kwenye ITAFUTE.'
                : 'Set up your seller account in seconds to publish products or services and receive orders.'}
          </Text>
        </View>

        {/* Segmented Mode Switcher */}
        <View style={styles.modeTrack}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'login' && styles.modeBtnActive]}
            onPress={() => {
              setMode('login');
              setErrorMsg('');
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>
              {sw ? 'Ingia' : 'Sign In'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'register' && styles.modeBtnActive]}
            onPress={() => {
              setMode('register');
              setErrorMsg('');
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>
              {sw ? 'Sajili Muuzaji' : 'Register Seller'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Form Card */}
        <View style={styles.form}>
          {mode === 'register' ? (
            <>
              <View style={styles.field}>
                <Text style={styles.label}>{sw ? 'Unauza Nini? *' : 'What do you offer? *'}</Text>
                <View style={styles.typeRow}>
                  <TouchableOpacity
                    style={[styles.typeCard, businessType === 'product' && styles.typeCardActive]}
                    onPress={() => setBusinessType('product')}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.typeIconBox, businessType === 'product' && styles.typeIconBoxActive]}>
                      <Ionicons
                        name="bag-handle-outline"
                        size={20}
                        color={businessType === 'product' ? '#FFFFFF' : '#1D4ED8'}
                      />
                    </View>
                    <Text style={[styles.typeTitle, businessType === 'product' && styles.typeTitleActive]}>
                      {sw ? 'Duka la Bidhaa' : 'Product Shop'}
                    </Text>
                    <Text style={styles.typeSub}>
                      {sw ? 'Bidhaa halisi, stoo na usafirishaji' : 'Physical products, stock and delivery'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.typeCard, businessType === 'service' && styles.typeCardServiceActive]}
                    onPress={() => setBusinessType('service')}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.typeIconBox, { backgroundColor: '#F3E8FF' }, businessType === 'service' && styles.typeIconBoxServiceActive]}>
                      <Ionicons
                        name="briefcase-outline"
                        size={20}
                        color={businessType === 'service' ? '#FFFFFF' : '#6D28D9'}
                      />
                    </View>
                    <Text style={[styles.typeTitle, businessType === 'service' && styles.typeTitleServiceActive]}>
                      {sw ? 'Mtoa Huduma' : 'Service Provider'}
                    </Text>
                    <Text style={styles.typeSub}>
                      {sw ? 'Huduma, mafundi, wataalamu na miadi' : 'Services, professionals, repairs and bookings'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Dynamic Multi-Profession Selector when Service Provider is selected */}
              {businessType === 'service' ? (
                <>
                  <ServiceProfessionSelector
                    lang={lang}
                    selectedProfessionIds={professionIds}
                    onChangeProfessionIds={setProfessionIds}
                    onHealthcareRequirementChange={setRequiresHealthcareLicense}
                    requesterName={shopName.trim() || undefined}
                    requesterPhone={phone.trim() || undefined}
                  />

                  {requiresHealthcareLicense ? (
                    <View style={styles.field}>
                      <Text style={styles.label}>
                        {sw
                          ? 'Namba ya Leseni / Usajili wa Kitaalamu (Afya) *'
                          : 'Healthcare / Professional License Number *'}
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={credentialLicense}
                        onChangeText={setCredentialLicense}
                        placeholder={sw ? 'mf. MCT / Pharmacy Council / TMDA #' : 'e.g. MCT / Pharmacy Council Reg #'}
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  ) : null}
                </>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>
                  {businessType === 'service'
                    ? sw
                      ? 'Jina la Mtaalamu / Biashara *'
                      : 'Professional / Business Name *'
                    : sw
                      ? 'Jina la Duka *'
                      : 'Shop Name *'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={shopName}
                  onChangeText={setShopName}
                  placeholder={
                    businessType === 'service'
                      ? sw
                        ? 'mf. Juma Fundi Rangi & Gypsum'
                        : 'e.g. Juma Painting & Interiors'
                      : sw
                        ? 'mf. Kariakoo Kicks TZ'
                        : 'e.g. Kariakoo Kicks TZ'
                  }
                  placeholderTextColor="#94A3B8"
                />
              </View>

              {businessType === 'service' ? (
                <View style={styles.field}>
                  <Text style={styles.label}>
                    {sw ? 'Picha ya Wasifu au Logo (hiari)' : 'Profile Photo or Business Logo (optional)'}
                  </Text>
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: 10,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                      backgroundColor: '#F8FAFC',
                    }}
                    onPress={() => void pickLogoOrPhoto()}
                    activeOpacity={0.8}
                  >
                    {avatarUri ? (
                      <Image source={{ uri: avatarUri }} style={{ width: 44, height: 44, borderRadius: 22 }} />
                    ) : (
                      <View
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          backgroundColor: '#E2E8F0',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="camera-outline" size={18} color="#475569" />
                      </View>
                    )}
                    <Text style={{ fontSize: 13.5, fontWeight: '600', color: '#0F172A' }}>
                      {avatarUri
                        ? sw ? 'Badili picha / logo' : 'Change photo / logo'
                        : sw ? 'Chagua picha au logo' : 'Upload photo or logo'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>{sw ? 'Mkoa *' : 'Region (Mkoa) *'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.districtRow}>
                  {TANZANIA_REGIONS.map((d) => {
                    const active = district === d;
                    return (
                      <TouchableOpacity
                        key={d}
                        style={[styles.districtPill, active && styles.districtPillActive]}
                        onPress={() => setDistrict(d)}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.districtText, active && styles.districtTextActive]}>{d}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {businessType === 'service' ? (
                <View style={styles.field}>
                  <Text style={styles.label}>{sw ? 'Wilaya (District)' : 'District'}</Text>
                  <TextInput
                    style={styles.input}
                    value={districtName}
                    onChangeText={setDistrictName}
                    placeholder={sw ? 'mf. Kinondoni, Ilala, Temeke, Arusha CC' : 'e.g. Kinondoni, Ilala, Temeke, Ubungo'}
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>
                  {businessType === 'service'
                    ? sw ? 'Kata au Mtaa Unapopatikana' : 'Ward or Neighbourhood'
                    : sw ? 'Kata / Mtaa (hiari)' : 'Ward / Street (optional)'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={ward}
                  onChangeText={setWard}
                  placeholder={sw ? 'mf. Kawe, Mikocheni, Sinza, Kariakoo' : 'e.g. Kawe, Mikocheni, Sinza, Kariakoo'}
                  placeholderTextColor="#94A3B8"
                />
              </View>

              {businessType === 'service' ? (
                <>
                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {sw ? 'Maeneo Unayofanyia Kazi (Areas Covered)' : 'Areas Covered (separated by commas)'}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={areasCoveredInput}
                      onChangeText={setAreasCoveredInput}
                      placeholder={sw ? 'mf. Kawe, Mikocheni, Mbezi Beach, Masaki' : 'e.g. Kawe, Mikocheni, Mbezi Beach, Sinza'}
                      placeholderTextColor="#94A3B8"
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {sw ? 'Namna Unavyotoa Huduma' : 'Where do you deliver your service?'}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.districtRow}>
                      {(
                        [
                          { id: 'both', en: 'In-Shop & On-Site Delivery', sw: 'Ofisini & Huduma Nyumbani' },
                          { id: 'travels_to_customer', en: 'On-Site / Home Delivery', sw: 'Huduma Mahali Alipo Mteja' },
                          { id: 'fixed_location', en: 'In-Shop / Studio Only', sw: 'Ofisini / Studio Pekee' },
                          { id: 'by_appointment', en: 'By Appointment', sw: 'Kwa Miadi (Appointment)' },
                          { id: 'project_based', en: 'Project-Based / Contract', sw: 'Kwa Mradi / Mkataba' },
                          { id: 'online_remote', en: 'Online / Remote', sw: 'Mtandaoni / Kwa Simu' },
                        ] as const
                      ).map((wl) => {
                        const active = workLocationType === wl.id;
                        return (
                          <TouchableOpacity
                            key={wl.id}
                            style={[styles.districtPill, active && styles.districtPillActive]}
                            onPress={() => setWorkLocationType(wl.id)}
                          >
                            <Text style={[styles.districtText, active && styles.districtTextActive]}>
                              {sw ? wl.sw : wl.en}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {sw ? 'Bei ya Kuanzia (TZS — hiari)' : 'Starting Price (TZS — optional)'}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={startingPriceInput}
                      onChangeText={(v) => setStartingPriceInput(formatAmountInput(v))}
                      keyboardType="numeric"
                      placeholder={sw ? 'mf. 30,000 (acha wazi kama ni maelewano)' : 'e.g. 30,000 (leave blank for quote)'}
                      placeholderTextColor="#94A3B8"
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {sw ? 'Maelezo ya Huduma Zako' : 'Description of Your Services'}
                    </Text>
                    <TextInput
                      style={[styles.input, { height: 84, textAlignVertical: 'top', paddingTop: 12 }]}
                      multiline
                      value={bio}
                      onChangeText={setBio}
                      placeholder={
                        sw
                          ? 'Eleza uzoefu wako, huduma unazotoa na saa za kazi...'
                          : 'Describe your experience, specialties, and availability...'
                      }
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>{sw ? 'Instagram Handle (hiari)' : 'Instagram Handle (optional)'}</Text>
                <TextInput
                  style={styles.input}
                  value={instagramHandle}
                  onChangeText={setInstagramHandle}
                  placeholder="@yourshop_tz"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                />
              </View>
            </>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>{sw ? 'Namba ya Simu / WhatsApp *' : 'Phone / WhatsApp Number *'}</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="+255 7XX XXX XXX"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>
              {mode === 'register'
                ? sw
                  ? 'Tengeneza PIN (tarakimu 4+) *'
                  : 'Create Shop PIN (4+ digits) *'
                : sw
                  ? 'PIN ya Duka *'
                  : 'Shop PIN *'}
            </Text>
            <TextInput
              style={styles.input}
              value={pin}
              onChangeText={setPin}
              placeholder="••••"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={8}
            />
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <TouchableOpacity
            style={[styles.submitBtn, busy && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={busy}
            activeOpacity={0.85}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.submitBtnText}>
                {mode === 'login'
                  ? sw
                    ? 'Ingia'
                    : 'Sign In'
                  : sw
                    ? 'Sajili Muuzaji'
                    : 'Register Seller'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    padding: 20,
    paddingTop: 28,
    paddingBottom: 56,
    gap: 20,
  },
  header: {
    alignItems: 'center',
    gap: 8,
  },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 320,
  },
  modeTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    gap: 3,
  },
  modeBtn: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: {
    backgroundColor: '#FFFFFF',
    ...TOKENS.shadow.subtle,
  },
  modeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  modeTextActive: {
    color: '#0F172A',
  },
  form: {
    gap: 14,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  input: {
    height: 48,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  districtRow: {
    gap: 8,
  },
  districtPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  districtPillActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  districtText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#0F172A',
  },
  districtTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  typeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  typeCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  typeCardActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  typeCardServiceActive: {
    backgroundColor: '#F5F3FF',
    borderColor: '#6D28D9',
  },
  typeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeIconBoxActive: {
    backgroundColor: '#1D4ED8',
  },
  typeIconBoxServiceActive: {
    backgroundColor: '#6D28D9',
  },
  typeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  typeTitleActive: {
    color: '#1D4ED8',
  },
  typeTitleServiceActive: {
    color: '#6D28D9',
  },
  typeSub: {
    fontSize: 11,
    lineHeight: 15,
    color: '#64748B',
  },
  errorText: {
    fontSize: 13,
    color: '#E11D48',
    lineHeight: 18,
  },
  submitBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
