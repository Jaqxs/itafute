import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import type { LanguageCode, Order, OrderDispute, OrderDisputeReason } from '@itafute/shared';
import { itafuteApi } from '../api/client';
import { formatTzs } from '../utils/format';

interface OrderDisputeModalProps {
  visible: boolean;
  order: Order | null;
  lang: LanguageCode;
  onClose: () => void;
  onSubmitted: (dispute: OrderDispute) => void;
}

const DISPUTE_REASONS: {
  id: OrderDisputeReason;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'wrong_product',
    labelEn: 'Wrong product received',
    labelSw: 'Nimeletewa bidhaa isiyo sahihi',
    icon: 'swap-horizontal-outline',
  },
  {
    id: 'damaged_product',
    labelEn: 'Damaged product',
    labelSw: 'Bidhaa imeharibika',
    icon: 'warning-outline',
  },
  {
    id: 'missing_items',
    labelEn: 'Missing items',
    labelSw: 'Baadhi ya vitu vimekosekana',
    icon: 'remove-circle-outline',
  },
  {
    id: 'not_as_described',
    labelEn: 'Significantly different from description',
    labelSw: 'Tofauti kabisa na maelezo ya duka',
    icon: 'document-text-outline',
  },
  {
    id: 'not_received',
    labelEn: 'Order not received',
    labelSw: 'Sijapokea mzigo wangu',
    icon: 'cube-outline',
  },
];

const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#E5E7EB';
const SURFACE = '#F9FAFB';

export function OrderDisputeModal({
  visible,
  order,
  lang,
  onClose,
  onSubmitted,
}: OrderDisputeModalProps) {
  const sw = lang === 'sw';
  const [reason, setReason] = useState<OrderDisputeReason>('wrong_product');
  const [explanation, setExplanation] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!order) return null;

  async function handlePickEvidence(fromCamera: boolean) {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        sw ? 'Ruhusa inahitajika' : 'Permission required',
        sw ? 'Ruhusu kamera au picha kupakia ushahidi.' : 'Allow camera or gallery access to attach photo/video evidence.',
      );
      return;
    }

    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images', 'videos'],
          quality: 0.5,
          base64: true,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images', 'videos'],
          allowsMultipleSelection: true,
          selectionLimit: 4,
          quality: 0.5,
          base64: true,
        });

    if (res.canceled || !res.assets?.length) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const asset of res.assets) {
        const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
        if (isVideo) {
          let b64 = asset.base64 ?? '';
          if (!b64 && asset.uri) {
            const resp = await fetch(asset.uri);
            const blob = await resp.blob();
            b64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result ?? ''));
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          }
          if (b64) {
            const uploaded = await itafuteApi.uploadEvidenceMedia({
              base64Data: b64,
              mimeType: asset.mimeType ?? 'video/mp4',
            });
            added.push(uploaded.url);
          }
        } else if (asset.base64) {
          const mime = asset.mimeType ?? 'image/jpeg';
          const uri = asset.base64.startsWith('data:')
            ? asset.base64
            : `data:${mime};base64,${asset.base64}`;
          added.push(uri);
        }
      }
      if (added.length > 0) {
        setEvidenceUrls((prev) => [...prev, ...added].slice(0, 4));
      }
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Could not attach media.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit() {
    if (!order) return;
    if (!explanation.trim()) {
      Alert.alert(
        sw ? 'Maelezo yanahitajika' : 'Explanation required',
        sw ? 'Andika maelezo mafupi ya tatizo lililotokea.' : 'Please write a short explanation of the issue.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const { dispute } = await itafuteApi.openOrderDispute(order.id, {
        reason,
        buyerExplanation: explanation.trim(),
        buyerEvidenceUrls: evidenceUrls,
      });
      setExplanation('');
      setEvidenceUrls([]);
      onSubmitted(dispute);
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Could not submit dispute.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <View>
              <Text style={styles.headerTitle}>
                {sw ? 'Ulinzi wa Mnunuzi · Ripoti Tatizo' : 'Buyer Protection · Report a Problem'}
              </Text>
              <Text style={styles.headerSub}>
                {order.id.toUpperCase()} · {order.listingTitle} ({formatTzs(order.totalTzs)})
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={INK} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.infoBanner}>
              <Ionicons name="shield-checkmark-outline" size={18} color={INK} />
              <Text style={styles.infoBannerText}>
                {sw
                  ? 'Malipo ya muuzaji yatasitishwa kwa muda huku muuzaji na ITAFUTE wakipitia ushahidi wa pande zote mbili.'
                  : 'Seller payout is paused immediately while the shop responds and ITAFUTE reviews both sides.'}
              </Text>
            </View>

            <Text style={styles.sectionLabel}>
              {sw ? '1. Chagua tatizo lililotokea' : '1. Select the problem'}
            </Text>
            <View style={styles.reasonsGroup}>
              {DISPUTE_REASONS.map((item, idx) => {
                const active = reason === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.reasonRow,
                      idx > 0 && styles.reasonDivider,
                      active && styles.reasonRowActive,
                    ]}
                    onPress={() => setReason(item.id)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name={item.icon} size={18} color={INK} />
                    <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                      {sw ? item.labelSw : item.labelEn}
                    </Text>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={active ? INK : '#9CA3AF'}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>
              {sw ? '2. Pakia picha au video ya tatizo' : '2. Upload photos or video showing the issue'}
            </Text>
            <View style={styles.mediaActionsRow}>
              <TouchableOpacity
                style={styles.mediaBtn}
                onPress={() => void handlePickEvidence(true)}
                disabled={uploading}
              >
                <Ionicons name="camera-outline" size={16} color={INK} />
                <Text style={styles.mediaBtnText}>{sw ? 'Piga Picha' : 'Take Photo'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.mediaBtn}
                onPress={() => void handlePickEvidence(false)}
                disabled={uploading}
              >
                <Ionicons name="images-outline" size={16} color={INK} />
                <Text style={styles.mediaBtnText}>
                  {uploading
                    ? sw ? 'Inapakia...' : 'Uploading...'
                    : sw ? `Chagua Picha/Video (${evidenceUrls.length}/4)` : `Gallery (${evidenceUrls.length}/4)`}
                </Text>
              </TouchableOpacity>
            </View>

            {evidenceUrls.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {evidenceUrls.map((url, idx) => (
                  <View key={`ev-${idx}`} style={styles.thumbBox}>
                    {url.endsWith('.mp4') || url.endsWith('.mov') ? (
                      <View style={[styles.thumbImg, { alignItems: 'center', justifyContent: 'center', backgroundColor: INK }]}>
                        <Ionicons name="videocam" size={20} color="#FFFFFF" />
                      </View>
                    ) : (
                      <Image source={{ uri: url }} style={styles.thumbImg} />
                    )}
                    <TouchableOpacity
                      style={styles.thumbRemove}
                      onPress={() => setEvidenceUrls((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Ionicons name="close" size={12} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            <Text style={styles.sectionLabel}>
              {sw ? '3. Maelezo mafupi *' : '3. Short explanation *'}
            </Text>
            <TextInput
              style={styles.textArea}
              multiline
              value={explanation}
              onChangeText={setExplanation}
              placeholder={
                sw
                  ? 'Eleza kwa ufupi kilichotokea ili duka na timu ya ITAFUTE wakusaidie haraka...'
                  : 'Briefly explain what happened so the seller and ITAFUTE Protection team can resolve it...'
              }
              placeholderTextColor="#9CA3AF"
            />

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.5 }]}
              onPress={() => void handleSubmit()}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {sw ? 'Tuma Ripoti ya Ulinzi' : 'Submit Protection Claim'}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: INK },
  headerSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 12,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: LINE,
  },
  infoBannerText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: '#374151' },
  sectionLabel: { fontSize: 13.5, fontWeight: '700', color: INK, marginTop: 4 },
  reasonsGroup: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    overflow: 'hidden',
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 13,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
  },
  reasonDivider: { borderTopWidth: 1, borderTopColor: LINE },
  reasonRowActive: { backgroundColor: SURFACE },
  reasonText: { flex: 1, fontSize: 13.5, color: '#374151' },
  reasonTextActive: { fontWeight: '600', color: INK },
  mediaActionsRow: { flexDirection: 'row', gap: 10 },
  mediaBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  mediaBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  thumbBox: {
    width: 74,
    height: 74,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: SURFACE,
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textArea: {
    minHeight: 92,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 12,
    fontSize: 14,
    color: INK,
    textAlignVertical: 'top',
  },
  submitBtn: {
    marginTop: 6,
    height: 48,
    borderRadius: 11,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
});
