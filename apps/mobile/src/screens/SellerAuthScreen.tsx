import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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
  type LanguageCode,
  type SellerBusinessType,
  type SellerProfile,
} from '@itafute/shared';
import { sellerApi } from '../api/sellerClient';
import { TOKENS } from '../theme/tokens';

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
  const [ward, setWard] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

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
          ? 'Jaza jina la duka, namba ya WhatsApp, na PIN ya tarakimu 4+.'
          : 'Enter your shop name, WhatsApp number, and a 4+ digit PIN.',
      );
      return;
    }

    setBusy(true);
    try {
      const res = await sellerApi.registerSellerAccount({
        shopName: shopName.trim(),
        businessType,
        district,
        ward: ward.trim() || undefined,
        whatsappNumber: phone.trim(),
        instagramHandle: instagramHandle.trim() || undefined,
        pin: pin.trim(),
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
                ? 'Ingia Kwenye Duka Lako'
                : 'Sign In to Your Shop'
              : sw
                ? 'Sajili Duka Lako'
                : 'Register Your Shop'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'login'
              ? sw
                ? 'Tumia namba yako ya WhatsApp na PIN kufikia bidhaa, Instagram sync na maagizo.'
                : 'Use your WhatsApp number and PIN to manage your catalog, Instagram sync, and orders.'
              : sw
                ? 'Fungua akaunti ya muuzaji kwa sekunde chache ili uanze kuuza kwenye ITAFUTE.'
                : 'Set up your shop in seconds to publish products, sync Instagram, and receive buyer requests.'}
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
              {sw ? 'Sajili Duka' : 'Register Shop'}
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
                      {sw ? 'Nguo, simu, viatu, vifaa' : 'Physical goods, stock & delivery'}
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
                      {sw ? 'Saluni, ufundi, picha, usafi' : 'Salons, repairs, photo & bookings'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {businessType === 'service'
                    ? sw
                      ? 'Jina la Biashara / Studio *'
                      : 'Business / Studio Name *'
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
                        ? 'mf. Glamour Studio DSM'
                        : 'e.g. Glamour Studio DSM'
                      : sw
                        ? 'mf. Kariakoo Kicks TZ'
                        : 'e.g. Kariakoo Kicks TZ'
                  }
                  placeholderTextColor="#94A3B8"
                />
              </View>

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

              <View style={styles.field}>
                <Text style={styles.label}>{sw ? 'Kata / Mtaa (hiari)' : 'Ward / Street (optional)'}</Text>
                <TextInput
                  style={styles.input}
                  value={ward}
                  onChangeText={setWard}
                  placeholder={sw ? 'mf. Sinza, Kariakoo, Posta' : 'e.g. Sinza, Kariakoo, Posta'}
                  placeholderTextColor="#94A3B8"
                />
              </View>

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
                    ? 'Fungua Duka Langu'
                    : 'Access My Shop'
                  : sw
                    ? 'Sajili na Fungua Duka'
                    : 'Register & Open My Shop'}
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
