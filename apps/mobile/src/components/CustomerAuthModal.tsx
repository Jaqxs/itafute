import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import {
  TANZANIA_REGIONS,
  type CustomerProfile,
  type LanguageCode,
} from '@itafute/shared';
import { itafuteApi } from '../api/client';

interface CustomerAuthModalProps {
  visible: boolean;
  customer: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onAuthenticated: (customer: CustomerProfile) => void;
  onSignOut: () => void;
}

export function CustomerAuthModal({
  visible,
  customer,
  lang,
  onClose,
  onAuthenticated,
  onSignOut,
}: CustomerAuthModalProps) {
  const sw = lang === 'sw';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [district, setDistrict] = useState('Dar es Salaam');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (visible) {
      setErrorMsg('');
      setSavedMsg('');
      if (customer) {
        setFullName(customer.fullName);
        setDistrict(customer.district || 'Dar es Salaam');
        setDefaultAddress(customer.defaultAddress ?? '');
      }
    }
  }, [visible, customer]);

  async function handleAuthSubmit() {
    setErrorMsg('');
    if (mode === 'login') {
      if (!phone.trim() || pin.trim().length < 4) {
        setErrorMsg(sw ? 'Weka namba ya simu na PIN ya tarakimu 4+.' : 'Enter your phone number and 4+ digit PIN.');
        return;
      }
      setBusy(true);
      try {
        const res = await itafuteApi.loginCustomerAccount({ phone: phone.trim(), pin: pin.trim() });
        onAuthenticated(res.customer);
        onClose();
      } catch (err) {
        let msg = err instanceof Error ? err.message : 'Sign in failed.';
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // plain
        }
        setErrorMsg(msg);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!fullName.trim() || !phone.trim() || pin.trim().length < 4) {
      setErrorMsg(
        sw
          ? 'Jaza jina kamili, namba ya simu, na PIN ya tarakimu 4+.'
          : 'Enter your full name, phone number, and a 4+ digit PIN.',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await itafuteApi.registerCustomerAccount({
        fullName: fullName.trim(),
        phone: phone.trim(),
        district,
        defaultAddress: defaultAddress.trim() || undefined,
        pin: pin.trim(),
      });
      onAuthenticated(res.customer);
      onClose();
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Registration failed.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // plain
      }
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProfile() {
    if (!customer || !fullName.trim()) return;
    setBusy(true);
    setErrorMsg('');
    setSavedMsg('');
    try {
      const res = await itafuteApi.updateCustomerProfile(customer.id, {
        fullName: fullName.trim(),
        district,
        defaultAddress: defaultAddress.trim(),
      });
      onAuthenticated(res.customer);
      setSavedMsg(sw ? 'Wasifu wako umesasishwa.' : 'Your profile has been updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {customer
                ? sw ? 'Wasifu wa Mteja' : 'My Customer Account'
                : sw ? 'Akaunti ya Mteja' : 'Customer Sign In'}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#0F172A" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {customer ? (
              <>
                <View style={styles.profileBanner}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarText}>
                      {customer.fullName.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.profileName}>{customer.fullName}</Text>
                    <Text style={styles.profilePhone}>{customer.phone} · {customer.district}</Text>
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>{sw ? 'Jina Kamili' : 'Full Name'}</Text>
                  <TextInput style={styles.input} value={fullName} onChangeText={setFullName} />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>{sw ? 'Mkoa' : 'Region (Mkoa)'}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {TANZANIA_REGIONS.map((reg) => {
                      const active = district === reg;
                      return (
                        <TouchableOpacity
                          key={reg}
                          style={[styles.pill, active && styles.pillActive]}
                          onPress={() => setDistrict(reg)}
                        >
                          <Text style={[styles.pillText, active && styles.pillTextActive]}>{reg}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>{sw ? 'Anwani ya Uwasilishaji / Nyumbani' : 'Default Delivery / Home Address'}</Text>
                  <TextInput
                    style={styles.input}
                    value={defaultAddress}
                    onChangeText={setDefaultAddress}
                    placeholder={sw ? 'Mf. Sinza Mori, Dar es Salaam' : 'e.g. Sinza Mori, Dar es Salaam'}
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                {savedMsg ? <Text style={styles.savedText}>{savedMsg}</Text> : null}
                {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                <TouchableOpacity style={styles.primaryBtn} onPress={handleUpdateProfile} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>{sw ? 'Hifadhi Mabadiliko' : 'Save Profile'}</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.signOutBtn}
                  onPress={() => {
                    onSignOut();
                    onClose();
                  }}
                >
                  <Ionicons name="log-out-outline" size={17} color="#DC2626" />
                  <Text style={styles.signOutText}>{sw ? 'Ondoka Kwenye Akaunti' : 'Sign Out'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.subtitle}>
                  {sw
                    ? 'Ingia au fungua akaunti ili kuhifadhi oda zako, miadi ya huduma, na kupokea arifa za papo hapo.'
                    : 'Sign in or create an account to sync your orders, service bookings, and receive real-time alerts.'}
                </Text>

                <View style={styles.modeTrack}>
                  <TouchableOpacity
                    style={[styles.modeBtn, mode === 'login' && styles.modeBtnActive]}
                    onPress={() => {
                      setMode('login');
                      setErrorMsg('');
                    }}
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
                  >
                    <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>
                      {sw ? 'Fungua Akaunti' : 'Create Account'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {mode === 'register' ? (
                  <>
                    <View style={styles.field}>
                      <Text style={styles.label}>{sw ? 'Jina Kamili *' : 'Full Name *'}</Text>
                      <TextInput
                        style={styles.input}
                        value={fullName}
                        onChangeText={setFullName}
                        placeholder={sw ? 'Mf. Amina Juma' : 'e.g. Amina Juma'}
                        placeholderTextColor="#94A3B8"
                      />
                    </View>

                    <View style={styles.field}>
                      <Text style={styles.label}>{sw ? 'Mkoa *' : 'Region (Mkoa) *'}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                        {TANZANIA_REGIONS.map((reg) => {
                          const active = district === reg;
                          return (
                            <TouchableOpacity
                              key={reg}
                              style={[styles.pill, active && styles.pillActive]}
                              onPress={() => setDistrict(reg)}
                            >
                              <Text style={[styles.pillText, active && styles.pillTextActive]}>{reg}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>

                    <View style={styles.field}>
                      <Text style={styles.label}>{sw ? 'Mtaa / Anwani (Hiari)' : 'Default Address (Optional)'}</Text>
                      <TextInput
                        style={styles.input}
                        value={defaultAddress}
                        onChangeText={setDefaultAddress}
                        placeholder={sw ? 'Mf. Mikocheni B, Dar es Salaam' : 'e.g. Mikocheni B, Dar es Salaam'}
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  </>
                ) : null}

                <View style={styles.field}>
                  <Text style={styles.label}>{sw ? 'Namba ya Simu *' : 'Phone Number *'}</Text>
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
                  <Text style={styles.label}>{sw ? 'PIN (tarakimu 4+) *' : 'PIN (4+ digits) *'}</Text>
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

                <TouchableOpacity style={styles.primaryBtn} onPress={handleAuthSubmit} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {mode === 'login'
                        ? sw ? 'Ingia Sasa' : 'Sign In'
                        : sw ? 'Fungua Akaunti' : 'Create My Account'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    height: 56,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  subtitle: { fontSize: 14, lineHeight: 20, color: '#64748B' },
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
  modeBtnActive: { backgroundColor: '#FFFFFF' },
  modeText: { fontSize: 13.5, fontWeight: '600', color: '#64748B' },
  modeTextActive: { color: '#0F172A', fontWeight: '700' },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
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
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  pillText: { fontSize: 12.5, fontWeight: '600', color: '#334155' },
  pillTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  errorText: { fontSize: 13, color: '#DC2626' },
  savedText: { fontSize: 13, color: '#059669', fontWeight: '600' },
  profileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  profileName: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  profilePhone: { fontSize: 12.5, color: '#64748B', marginTop: 2 },
  signOutBtn: {
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  signOutText: { fontSize: 14, fontWeight: '700', color: '#DC2626' },
});
