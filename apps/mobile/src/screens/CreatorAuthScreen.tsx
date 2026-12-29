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
  type CreatorCategory,
  type CreatorProfile,
  type LanguageCode,
  type PaymentMethod,
} from '@itafute/shared';
import { creatorApi } from '../api/creatorClient';
import { formatAmountInput } from '../utils/format';

interface CreatorAuthScreenProps {
  lang: LanguageCode;
  onAuthenticated: (creator: CreatorProfile) => void;
}

const ACCENT = '#6D28D9';
const ACCENT_SOFT = '#F3EEFF';
const INK = '#0F172A';
const MUTED = '#64748B';
const BORDER = '#E2E8F0';
const SURFACE = '#F8FAFC';

const CATEGORIES: { id: CreatorCategory; label: string }[] = [
  { id: 'fashion', label: 'Fashion' },
  { id: 'beauty', label: 'Beauty' },
  { id: 'lifestyle', label: 'Lifestyle' },
  { id: 'technology', label: 'Tech' },
  { id: 'food', label: 'Food' },
  { id: 'travel', label: 'Travel' },
];

export function CreatorAuthScreen({ lang, onAuthenticated }: CreatorAuthScreenProps) {
  const sw = lang === 'sw';
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login fields
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // Register fields
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [avatarDataUri, setAvatarDataUri] = useState('');
  const [coverDataUri, setCoverDataUri] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [location, setLocation] = useState('Dar es Salaam');
  const [followers, setFollowers] = useState('25,000');
  const [startingPrice, setStartingPrice] = useState('150,000');
  const [selectedCats, setSelectedCats] = useState<CreatorCategory[]>(['fashion', 'lifestyle']);
  const [bio, setBio] = useState('');
  // All socials
  const [instagramUrl, setInstagramUrl] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [twitterUrl, setTwitterUrl] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  // Payout details
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethod | 'bank'>('mpesa');
  const [payoutAccountName, setPayoutAccountName] = useState('');
  const [payoutBankName, setPayoutBankName] = useState('');
  const [payoutAccount, setPayoutAccount] = useState('');

  function toggleCategory(cat: CreatorCategory) {
    setSelectedCats((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat],
    );
  }

  async function pickCreatorImage(kind: 'avatar' | 'cover') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        sw ? 'Ruhusa inahitajika' : 'Permission needed',
        sw ? 'Ruhusu picha ili kupakia picha yako.' : 'Allow photo library access to pick your image.',
      );
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: kind === 'cover' ? [16, 9] : [1, 1],
      quality: kind === 'cover' ? 0.55 : 0.45,
      base64: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    if (asset.base64) {
      const mime = asset.mimeType ?? 'image/jpeg';
      const uri = asset.base64.startsWith('data:')
        ? asset.base64
        : `data:${mime};base64,${asset.base64}`;
      if (kind === 'cover') setCoverDataUri(uri);
      else setAvatarDataUri(uri);
    }
  }

  async function handleLogin() {
    setError(null);
    if (!loginPhone.trim() || loginPin.trim().length < 4) {
      setError(sw ? 'Weka namba yako ya simu na PIN.' : 'Enter your phone number and 4+ digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const res = await creatorApi.loginCreatorAccount({
        phone: loginPhone.trim(),
        pin: loginPin.trim(),
      });
      onAuthenticated(res.creator);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister() {
    setError(null);
    if (!displayName.trim() || !handle.trim() || !phone.trim() || pin.trim().length < 4) {
      setError(
        sw
          ? 'Jaza jina, handle (mfano @jina), namba ya simu na PIN yenye tarakimu 4+.'
          : 'Enter your name, social handle, phone number, and a 4+ digit PIN.',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await creatorApi.registerCreatorAccount({
        displayName: displayName.trim(),
        handle: handle.trim(),
        phone: phone.trim(),
        pin: pin.trim(),
        avatarUrl: avatarDataUri || undefined,
        coverImageUrl: coverDataUri || undefined,
        location: location.trim() || 'Dar es Salaam',
        district: location.trim() || 'Dar es Salaam',
        followersCount: Number(followers.replace(/[^0-9]/g, '')) || 10000,
        startingPriceTzs: Number(startingPrice.replace(/[^0-9]/g, '')) || 150000,
        categories: selectedCats,
        bio: bio.trim(),
        instagramUrl: instagramUrl.trim() || undefined,
        tiktokUrl: tiktokUrl.trim() || undefined,
        youtubeUrl: youtubeUrl.trim() || undefined,
        twitterUrl: twitterUrl.trim() || undefined,
        facebookUrl: facebookUrl.trim() || undefined,
        whatsappNumber: phone.trim(),
        payoutMethod,
        payoutAccount: payoutAccount.trim() || phone.trim(),
        payoutAccountName: payoutAccountName.trim() || displayName.trim(),
        payoutBankName: payoutMethod === 'bank' ? payoutBankName.trim() || undefined : undefined,
      });
      onAuthenticated(res.creator);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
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
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={styles.heroBadge}>
            <Ionicons name="videocam" size={20} color="#FFFFFF" />
          </View>
          <Text style={styles.title}>
            {sw ? 'ITAFUTE Creator Studio' : 'ITAFUTE Creator Studio'}
          </Text>
          <Text style={styles.subtitle}>
            {sw
              ? 'Ingia kwenye akaunti yako ya Creator kupokea kampeni za kulipwa, kutuma video na kupokea malipo yako.'
              : 'Sign in to your Creator workspace to manage your portfolio, accept paid brand briefs, and track Mobile Money payouts.'}
          </Text>
        </View>

        <View style={styles.tabTrack}>
          <TouchableOpacity
            style={[styles.tabBtn, authTab === 'login' && styles.tabBtnActive]}
            onPress={() => {
              setAuthTab('login');
              setError(null);
            }}
          >
            <Text style={[styles.tabText, authTab === 'login' && styles.tabTextActive]}>
              {sw ? 'Ingia (Sign In)' : 'Sign In'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, authTab === 'register' && styles.tabBtnActive]}
            onPress={() => {
              setAuthTab('register');
              setError(null);
            }}
          >
            <Text style={[styles.tabText, authTab === 'register' && styles.tabTextActive]}>
              {sw ? 'Fungua Akaunti' : 'Create Creator Profile'}
            </Text>
          </TouchableOpacity>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color="#B91C1C" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {authTab === 'login' ? (
          <View style={styles.card}>
            <Text style={styles.label}>{sw ? 'Namba ya Simu' : 'Phone Number'}</Text>
            <TextInput
              style={styles.input}
              value={loginPhone}
              onChangeText={setLoginPhone}
              placeholder="0754 123 456"
              keyboardType="phone-pad"
            />
            <Text style={styles.label}>{sw ? 'PIN Yako (tarakimu 4–6)' : 'Your PIN (4–6 digits)'}</Text>
            <TextInput
              style={styles.input}
              value={loginPin}
              onChangeText={setLoginPin}
              placeholder="••••"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => void handleLogin()}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {sw ? 'Ingia Kwenye Studio Yangu' : 'Sign In to My Creator Studio'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            {/* Optional Cover Banner (16:9) + Profile Photo Picker */}
            <View style={styles.regCoverCard}>
              <TouchableOpacity
                style={styles.regCoverBanner}
                onPress={() => void pickCreatorImage('cover')}
                activeOpacity={0.85}
              >
                {coverDataUri ? (
                  <Image source={{ uri: coverDataUri }} style={styles.regCoverImg} resizeMode="cover" />
                ) : (
                  <View style={styles.regCoverPlaceholder}>
                    <Ionicons name="image-outline" size={20} color="rgba(255,255,255,0.88)" />
                    <Text style={styles.regCoverPlaceholderText}>
                      {sw ? 'Ongeza Picha ya Cover (16:9)' : 'Add Cover Photo (16:9)'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
              <View style={styles.regAvatarRow}>
                <TouchableOpacity
                  style={styles.regAvatarBtn}
                  onPress={() => void pickCreatorImage('avatar')}
                  activeOpacity={0.85}
                >
                  {avatarDataUri ? (
                    <Image source={{ uri: avatarDataUri }} style={styles.regAvatarImg} />
                  ) : (
                    <View style={styles.regAvatarEmpty}>
                      <Ionicons name="camera-outline" size={20} color={ACCENT} />
                    </View>
                  )}
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: INK }}>
                    {sw ? 'Picha ya Wasifu & Cover' : 'Profile & Cover Photos'}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: MUTED }}>
                    {sw
                      ? 'Gusa juu kuweka cover na duara kuweka picha ya wasifu'
                      : 'Tap banner for 16:9 cover · tap circle for profile photo'}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={styles.label}>{sw ? 'Jina Kamili *' : 'Full Name *'}</Text>
            <TextInput
              style={styles.input}
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="e.g. Neema Juma"
            />

            <Text style={styles.label}>{sw ? 'Jina la Mtandao (@handle) *' : 'Social Handle (@handle) *'}</Text>
            <TextInput
              style={styles.input}
              value={handle}
              onChangeText={setHandle}
              placeholder="@neemastyle_tz"
              autoCapitalize="none"
            />

            <View style={styles.row}>
              <View style={{ flex: 1.3 }}>
                <Text style={styles.label}>{sw ? 'Namba ya Simu *' : 'Phone (M-Pesa/Tigo) *'}</Text>
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="0754..."
                  keyboardType="phone-pad"
                />
              </View>
              <View style={{ flex: 0.9 }}>
                <Text style={styles.label}>{sw ? 'PIN (4–6) *' : 'Create PIN *'}</Text>
                <TextInput
                  style={styles.input}
                  value={pin}
                  onChangeText={setPin}
                  placeholder="2580"
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{sw ? 'Wafuasi (Followers)' : 'Followers'}</Text>
                <TextInput
                  style={styles.input}
                  value={followers}
                  onChangeText={(v) => setFollowers(formatAmountInput(v))}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{sw ? 'Bei Kuanzia (TZS)' : 'Starting Rate (TZS)'}</Text>
                <TextInput
                  style={styles.input}
                  value={startingPrice}
                  onChangeText={(v) => setStartingPrice(formatAmountInput(v))}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={styles.label}>{sw ? 'Mkoa (Region)' : 'Region (Mkoa)'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
              {TANZANIA_REGIONS.map((reg) => {
                const active = location === reg;
                return (
                  <TouchableOpacity
                    key={reg}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setLocation(reg)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{reg}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>{sw ? 'Mitandao Yako Yote (Social Links)' : 'All Your Social Accounts (So clients know who you are)'}</Text>
            <TextInput
              style={styles.input}
              value={instagramUrl}
              onChangeText={setInstagramUrl}
              placeholder="Instagram (e.g. https://instagram.com/yourhandle)"
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={tiktokUrl}
              onChangeText={setTiktokUrl}
              placeholder="TikTok (e.g. https://tiktok.com/@yourhandle)"
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={youtubeUrl}
              onChangeText={setYoutubeUrl}
              placeholder="YouTube (optional)"
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={twitterUrl}
              onChangeText={setTwitterUrl}
              placeholder="X / Twitter (optional)"
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={facebookUrl}
              onChangeText={setFacebookUrl}
              placeholder="Facebook Page (optional)"
              autoCapitalize="none"
            />

            <Text style={styles.label}>{sw ? 'Taarifa za Malipo (Payout)' : 'Payout Account Details'}</Text>
            <View style={styles.chipWrap}>
              {(['mpesa', 'tigopesa', 'airtel_money', 'bank'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, payoutMethod === m && styles.chipActive]}
                  onPress={() => setPayoutMethod(m)}
                >
                  <Text style={[styles.chipText, payoutMethod === m && styles.chipTextActive]}>
                    {m === 'mpesa' ? 'M-Pesa' : m === 'tigopesa' ? 'Tigo Pesa' : m === 'airtel_money' ? 'Airtel Money' : 'Bank'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              value={payoutAccountName}
              onChangeText={setPayoutAccountName}
              placeholder={sw ? 'Jina la Akaunti (Mobile / Benki) *' : 'Account Holder Name (Mobile / Bank) *'}
            />
            {payoutMethod === 'bank' ? (
              <TextInput
                style={styles.input}
                value={payoutBankName}
                onChangeText={setPayoutBankName}
                placeholder={sw ? 'Jina la Benki (mfano CRDB, NMB, NBC) *' : 'Bank Name (e.g. CRDB, NMB, NBC, Stanbic) *'}
              />
            ) : null}
            <TextInput
              style={styles.input}
              value={payoutAccount}
              onChangeText={setPayoutAccount}
              placeholder={payoutMethod === 'bank' ? 'Bank Account Number' : 'Mobile Money Number (+255...)'}
            />

            <Text style={styles.label}>{sw ? 'Aina ya Maudhui' : 'Content Categories'}</Text>
            <View style={styles.chipWrap}>
              {CATEGORIES.map((c) => {
                const active = selectedCats.includes(c.id);
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleCategory(c.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>{sw ? 'Maelezo Mafupi (Bio)' : 'Short Bio'}</Text>
            <TextInput
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              value={bio}
              onChangeText={setBio}
              multiline
              placeholder="Beauty & fashion Reels, honest product demos..."
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => void handleRegister()}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {sw ? 'Fungua Wasifu wa Creator' : 'Register & Open Creator Studio'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  hero: { alignItems: 'center', gap: 8, paddingTop: 8 },
  heroBadge: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 21, fontWeight: '800', color: INK },
  subtitle: { fontSize: 13, color: MUTED, textAlign: 'center', lineHeight: 19 },
  tabTrack: {
    flexDirection: 'row',
    backgroundColor: SURFACE,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: BORDER,
  },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabBtnActive: { backgroundColor: ACCENT },
  tabText: { fontSize: 13, fontWeight: '600', color: MUTED },
  tabTextActive: { color: '#FFFFFF', fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: { flex: 1, fontSize: 12, color: '#B91C1C', fontWeight: '500' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    gap: 10,
  },
  label: { fontSize: 12, fontWeight: '700', color: INK, marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: INK,
    backgroundColor: '#FFFFFF',
  },
  row: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
  },
  chipActive: { backgroundColor: ACCENT_SOFT, borderColor: ACCENT },
  chipText: { fontSize: 12, fontWeight: '600', color: MUTED },
  chipTextActive: { color: ACCENT, fontWeight: '700' },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: ACCENT,
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  regCoverCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    overflow: 'hidden',
    paddingBottom: 10,
  },
  regCoverBanner: {
    width: '100%',
    height: 116,
    backgroundColor: '#1E1B4B',
  },
  regCoverImg: {
    width: '100%',
    height: '100%',
  },
  regCoverPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  regCoverPlaceholderText: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.9)',
  },
  regAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  regAvatarBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginTop: -28,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: ACCENT_SOFT,
    overflow: 'hidden',
  },
  regAvatarImg: {
    width: '100%',
    height: '100%',
  },
  regAvatarEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
