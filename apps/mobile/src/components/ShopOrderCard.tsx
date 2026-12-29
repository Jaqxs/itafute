import React, { useState } from 'react';
import {
  Alert,
  Image,
  Linking,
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
  LanguageCode,
  Order,
  OrderDispute,
  OrderFulfillmentStatus,
  ShopWorker,
} from '@itafute/shared';
import { sellerApi } from '../api/sellerClient';
import { formatTzs } from '../utils/format';

interface ShopOrderCardProps {
  order: Order;
  dispute?: OrderDispute;
  workers: ShopWorker[];
  shopName: string;
  lang: LanguageCode;
  onUpdated: () => Promise<void>;
}

const POPULAR_BUS_COMPANIES = [
  'Tahmeed Coach',
  'Shabiby Line',
  'ABC Upper Class',
  'Kilimanjaro Express',
  'Abood Bus',
  'EMS / Posta',
] as const;

const INK = '#111827';
const BODY = '#374151';
const MUTED = '#6B7280';
const LINE = '#E5E7EB';
const SURFACE = '#F9FAFB';

export function resolveOrderStage(order: Order): OrderFulfillmentStatus {
  if (order.fulfillmentStatus) return order.fulfillmentStatus;
  switch (order.status) {
    case 'completed':
      return 'completed';
    case 'disputed':
      return 'disputed';
    case 'cancelled':
      return 'cancelled';
    case 'delivered':
      return 'delivered';
    case 'picked_up':
    case 'dispatched':
      return 'dispatched';
    case 'ready_for_pickup':
      return 'ready_for_pickup';
    case 'preparing':
      return 'preparing';
    case 'accepted':
      return 'accepted';
    default:
      return 'new_order';
  }
}

function getStageMeta(stage: OrderFulfillmentStatus, sw: boolean): { stepNum: number; label: string; color: string } {
  switch (stage) {
    case 'new_order':
      return { stepNum: 1, label: sw ? '1. Oda Mpya' : '1. New Order', color: '#1D4ED8' };
    case 'accepted':
      return { stepNum: 2, label: sw ? '2. Imekubaliwa' : '2. Accepted', color: '#1D4ED8' };
    case 'preparing':
      return { stepNum: 3, label: sw ? '3. Inaandaliwa' : '3. Preparing', color: '#B45309' };
    case 'ready_for_pickup':
      return { stepNum: 4, label: sw ? '4. Tayari Kuchukuliwa' : '4. Ready for Pickup', color: '#7C3AED' };
    case 'dispatched':
      return { stepNum: 5, label: sw ? '5. Imetumwa' : '5. Dispatched', color: '#0284C7' };
    case 'delivered':
      return { stepNum: 6, label: sw ? '6. Imefika' : '6. Delivered', color: '#059669' };
    case 'completed':
      return { stepNum: 7, label: sw ? '7. Imekamilika ✓' : '7. Completed ✓', color: '#059669' };
    case 'disputed':
      return { stepNum: 0, label: sw ? 'Dispute Wazi' : 'Disputed', color: '#DC2626' };
    default:
      return { stepNum: 0, label: sw ? 'Imeghairiwa' : 'Cancelled', color: MUTED };
  }
}

export function ShopOrderCard({
  order,
  dispute,
  workers,
  shopName,
  lang,
  onUpdated,
}: ShopOrderCardProps) {
  const sw = lang === 'sw';
  const [busy, setBusy] = useState(false);

  // Optional pre-dispatch photo (never mandatory)
  const [preDispatchPhotos, setPreDispatchPhotos] = useState<string[]>(order.preDispatchPhotoUrls ?? []);

  // Bus & upcountry form state
  const [busFormOpen, setBusFormOpen] = useState(false);
  const [busCompany, setBusCompany] = useState(order.busParcel?.transportCompany ?? '');
  const [busTracking, setBusTracking] = useState(order.busParcel?.trackingNumber ?? '');
  const [busArrivalDate, setBusArrivalDate] = useState(
    order.busParcel?.expectedArrivalDate ??
      new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [busCollectionInfo, setBusCollectionInfo] = useState(order.busParcel?.collectionPointInfo ?? '');
  const [busReceiptUri, setBusReceiptUri] = useState(order.busParcel?.receiptImageUrl ?? '');

  // Dispute response state
  const [disputeReply, setDisputeReply] = useState(dispute?.sellerResponse ?? '');
  const [disputeProofUris, setDisputeProofUris] = useState<string[]>(dispute?.sellerEvidenceUrls ?? []);

  const stage = resolveOrderStage(order);
  const stageMeta = getStageMeta(stage, sw);
  const isUpcountry = order.deliveryMethod === 'bus_upcountry';
  const isPickup = order.deliveryMethod === 'shop_pickup';

  const todayIso = new Date().toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const isDueSoon =
    !['dispatched', 'delivered', 'completed', 'cancelled'].includes(stage) &&
    Boolean(order.requestedDeliveryDate) &&
    (order.requestedDeliveryDate === tomorrowIso || order.requestedDeliveryDate! <= todayIso);

  async function pickSinglePhoto(onPicked: (dataUri: string) => void) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        sw ? 'Ruhusa inahitajika' : 'Permission required',
        sw ? 'Ruhusu picha kupakia picha.' : 'Allow photo library access.',
      );
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.48,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      const asset = res.assets[0];
      const mime = asset.mimeType ?? 'image/jpeg';
      const uri = asset.base64!.startsWith('data:')
        ? asset.base64!
        : `data:${mime};base64,${asset.base64}`;
      onPicked(uri);
    }
  }

  async function handleConfirmPaid() {
    setBusy(true);
    try {
      await sellerApi.confirmOrderPayment(order.id);
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Failed to confirm payment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetStatus(next: OrderFulfillmentStatus) {
    setBusy(true);
    try {
      await sellerApi.updateOrderFulfillmentStatus(order.id, {
        fulfillmentStatus: next,
        actorName: order.assignedWorker?.name ?? shopName,
        preDispatchPhotoUrls: preDispatchPhotos.length > 0 ? preDispatchPhotos : undefined,
      });
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Could not update order status.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRiderCollect() {
    setBusy(true);
    try {
      await sellerApi.riderConfirmCollection(order.id);
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Collection confirmation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRiderDeliver() {
    setBusy(true);
    try {
      await sellerApi.riderConfirmDelivery(order.id);
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Delivery confirmation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDispatchBus() {
    if (!busCompany.trim()) {
      Alert.alert(
        sw ? 'Weka jina la basi' : 'Bus company required',
        sw ? 'Andika au chagua kampuni ya basi/usafirishaji.' : 'Select or enter the bus / transport company.',
      );
      return;
    }
    setBusy(true);
    try {
      await sellerApi.dispatchBusParcel(order.id, {
        transportCompany: busCompany.trim(),
        receiptImageUrl: busReceiptUri || undefined,
        trackingNumber: busTracking.trim() || undefined,
        expectedArrivalDate: busArrivalDate.trim() || undefined,
        collectionPointInfo: busCollectionInfo.trim() || undefined,
        preDispatchPhotoUrls: preDispatchPhotos.length > 0 ? preDispatchPhotos : undefined,
      });
      setBusFormOpen(false);
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Bus dispatch failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBusArrived() {
    setBusy(true);
    try {
      await sellerApi.confirmBusParcelArrival(order.id);
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Could not mark arrival.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignWorker(worker: ShopWorker | null) {
    setBusy(true);
    try {
      await sellerApi.assignOrderWorker(order.id, {
        workerId: worker?.id ?? null,
        workerName: worker?.name,
        workerPhone: worker?.phone,
      });
      await onUpdated();
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Worker assignment failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendDisputeResponse() {
    if (!dispute || !disputeReply.trim()) {
      Alert.alert('ITAFUTE', sw ? 'Andika maelezo ya jibu lako.' : 'Enter your response first.');
      return;
    }
    setBusy(true);
    try {
      await sellerApi.respondToDispute(dispute.id, {
        sellerResponse: disputeReply.trim(),
        sellerEvidenceUrls: disputeProofUris,
      });
      await onUpdated();
      Alert.alert(sw ? 'Jibu Limetumwa' : 'Response Submitted');
    } catch (err) {
      Alert.alert('ITAFUTE', err instanceof Error ? err.message : 'Failed to submit response.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      {/* Top Row: Order # + Due-Soon Alert + 7-Stage Status */}
      <View style={styles.topRow}>
        <View style={styles.rowCenter}>
          <Text style={styles.orderIdText}>{order.id.toUpperCase()}</Text>
          {isDueSoon ? (
            <View style={styles.duePill}>
              <Ionicons name="alarm-outline" size={11} color="#B45309" />
              <Text style={styles.duePillText}>
                {order.requestedDeliveryDate === tomorrowIso
                  ? sw ? 'Inatakiwa Kesho' : 'Due Tomorrow'
                  : sw ? 'Inatakiwa Leo' : 'Due Today'}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.stageText, { color: stageMeta.color }]}>{stageMeta.label}</Text>
      </View>

      {/* Product, Quantity, Total & Payment/Escrow Status */}
      <View style={styles.mainSummaryRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.productTitle}>
            {order.listingTitle} × {order.quantity}
          </Text>
          {order.items && order.items.length > 1 ? (
            <View style={{ gap: 2, marginTop: 3 }}>
              {order.items.map((li) => (
                <Text key={li.listingId} style={styles.metaText}>
                  • {li.title} × {li.quantity} ({formatTzs(li.lineTotalTzs)})
                </Text>
              ))}
            </View>
          ) : null}
          <Text style={styles.metaText}>
            {order.customerName ? `${order.customerName} · ` : ''}
            {order.customerPhone}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={styles.totalAmount}>{formatTzs(order.totalTzs)}</Text>
          <Text
            style={[
              styles.paymentPillText,
              {
                color:
                  order.payoutStatus === 'released'
                    ? '#059669'
                    : order.payoutStatus === 'paused_dispute'
                      ? '#DC2626'
                      : order.paymentStatus === 'paid'
                        ? '#111827'
                        : MUTED,
              },
            ]}
          >
            {order.payoutStatus === 'released'
              ? sw ? 'MALIPO YAMETOLEWA' : 'PAYOUT RELEASED'
              : order.payoutStatus === 'paused_dispute'
                ? sw ? 'MALIPO YAMESITISHWA' : 'PAYOUT PAUSED'
                : order.paymentStatus === 'paid'
                  ? sw ? 'IMELIPWA (ESCROW)' : 'PAID · PROTECTED'
                  : sw ? 'INASUBIRI MALIPO' : 'AWAITING PAYMENT'}
          </Text>
        </View>
      </View>

      {/* Delivery Location, Method & Promised Delivery Date */}
      <View style={styles.deliveryInfoBox}>
        <View style={styles.infoLine}>
          <Ionicons
            name={isUpcountry ? 'bus-outline' : isPickup ? 'storefront-outline' : 'bicycle-outline'}
            size={15}
            color={INK}
          />
          <Text style={styles.infoStrong}>
            {isUpcountry
              ? sw ? 'Basi / Usafirishaji Mikoani' : 'Upcountry Bus Parcel'
              : isPickup
                ? sw ? 'Kuchukua Dukani' : 'Shop Pickup'
                : 'Boda Boda'}
          </Text>
          <Text style={styles.metaText}>
            · {sw ? 'Tarehe' : 'Requested'}:{' '}
            <Text style={{ fontWeight: '600', color: INK }}>
              {order.requestedDeliveryLabel || order.requestedDeliveryDate || 'ASAP'}
            </Text>
          </Text>
        </View>
        <Text style={styles.metaText}>
          {sw ? 'Anwani' : 'Location'}: {order.deliveryAddress} ({order.deliveryDistrict})
        </Text>
        {order.rider && !isUpcountry ? (
          <Text style={styles.metaText}>
            Boda: {order.rider.fullName} ({order.rider.plateNumber})
            {order.riderCollectedAt ? ' · ✓ Collected' : ''}
            {order.riderDeliveredAt ? ' · ✓ Delivered' : ''}
          </Text>
        ) : null}
        {order.busParcel ? (
          <Text style={styles.metaText}>
            {order.busParcel.transportCompany}
            {order.busParcel.trackingNumber ? ` · #${order.busParcel.trackingNumber}` : ''}
            {order.busParcel.expectedArrivalDate ? ` · ETA ${order.busParcel.expectedArrivalDate}` : ''}
          </Text>
        ) : null}
      </View>

      {/* Optional Worker Assignment Strip (Only when shop has staff) */}
      {workers.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.workerRow}>
          <Text style={styles.workerCaption}>{sw ? 'Mhusika:' : 'Staff:'}</Text>
          {workers.map((w) => {
            const active = order.assignedWorker?.id === w.id;
            return (
              <TouchableOpacity
                key={w.id}
                style={[styles.workerChip, active && styles.workerChipActive]}
                onPress={() => void handleAssignWorker(active ? null : w)}
                disabled={busy}
              >
                <Text style={[styles.workerChipText, active && styles.workerChipTextActive]}>
                  {w.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Optional Pre-Dispatch Photo Strip (Never mandatory!) */}
      {(stage === 'preparing' || stage === 'ready_for_pickup' || preDispatchPhotos.length > 0) && (
        <View style={styles.optionalPhotoRow}>
          {preDispatchPhotos.map((uri, i) => (
            <Image key={`pre-${i}`} source={{ uri }} style={styles.miniPhoto} />
          ))}
          {!['completed', 'cancelled'].includes(stage) ? (
            <TouchableOpacity
              style={styles.optionalPhotoBtn}
              onPress={() =>
                void pickSinglePhoto((uri) => setPreDispatchPhotos((prev) => [...prev, uri].slice(0, 3)))
              }
            >
              <Ionicons name="camera-outline" size={14} color={MUTED} />
              <Text style={styles.optionalPhotoText}>
                {sw ? 'Picha kabla ya kutuma (Hiari)' : 'Pre-dispatch photo (Optional)'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Bus & Upcountry Parcel Recording Form */}
      {busFormOpen ? (
        <View style={styles.subPanel}>
          <Text style={styles.subPanelTitle}>
            {sw ? 'Taarifa za Basi / Kifurushi cha Mikoani' : 'Bus & Upcountry Parcel Details'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {POPULAR_BUS_COMPANIES.map((co) => (
              <TouchableOpacity
                key={co}
                style={[styles.workerChip, busCompany === co && styles.workerChipActive]}
                onPress={() => setBusCompany(co)}
              >
                <Text style={[styles.workerChipText, busCompany === co && styles.workerChipTextActive]}>
                  {co}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TextInput
            style={styles.input}
            value={busCompany}
            onChangeText={setBusCompany}
            placeholder={sw ? 'Kampuni ya Basi / Usafirishaji *' : 'Bus / Transport company *'}
            placeholderTextColor="#9CA3AF"
          />
          <View style={styles.twoCol}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={busTracking}
              onChangeText={setBusTracking}
              placeholder={sw ? 'Namba ya Risiti / Kifurushi' : 'Receipt / Tracking #'}
              placeholderTextColor="#9CA3AF"
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={busArrivalDate}
              onChangeText={setBusArrivalDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#9CA3AF"
            />
          </View>
          <TextInput
            style={styles.input}
            value={busCollectionInfo}
            onChangeText={setBusCollectionInfo}
            placeholder={sw ? 'Kituo cha kuchukulia na namba ya ofisi' : 'Customer collection terminal / office info'}
            placeholderTextColor="#9CA3AF"
          />

          <View style={styles.rowCenter}>
            <TouchableOpacity
              style={styles.outlineSmBtn}
              onPress={() => void pickSinglePhoto((uri) => setBusReceiptUri(uri))}
            >
              <Ionicons name="receipt-outline" size={14} color={INK} />
              <Text style={styles.outlineSmText}>
                {busReceiptUri
                  ? sw ? 'Badili Picha ya Risiti' : 'Change Ticket Photo'
                  : sw ? 'Pakia Risiti ya Basi' : 'Upload Parcel Ticket'}
              </Text>
            </TouchableOpacity>
            {busReceiptUri ? <Image source={{ uri: busReceiptUri }} style={styles.miniPhoto} /> : null}
          </View>

          <View style={styles.twoCol}>
            <TouchableOpacity
              style={[styles.primaryActionBtn, { flex: 1 }]}
              disabled={busy}
              onPress={() => void handleDispatchBus()}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Hifadhi & Tuma kwa Mteja' : 'Send Parcel Receipt to Buyer'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.outlineSmBtn} onPress={() => setBusFormOpen(false)}>
              <Text style={styles.outlineSmText}>{sw ? 'Funga' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* Seller Dispute Response Panel */}
      {dispute && !dispute.resolvedAt ? (
        <View style={styles.disputePanel}>
          <Text style={styles.disputeTitle}>
            {sw ? 'Ripoti ya Tatizo kutoka kwa Mnunuzi' : 'Buyer Dispute Opened'} ({dispute.reason.replace(/_/g, ' ')})
          </Text>
          <Text style={styles.metaText}>"{dispute.buyerExplanation}"</Text>
          {dispute.adminEvidenceRequestNote ? (
            <Text style={[styles.metaText, { color: '#B45309', fontWeight: '600' }]}>
              ITAFUTE: {dispute.adminEvidenceRequestNote}
            </Text>
          ) : null}

          <TextInput
            style={[styles.input, { minHeight: 62, textAlignVertical: 'top' }]}
            multiline
            value={disputeReply}
            onChangeText={setDisputeReply}
            placeholder={sw ? 'Andika ufafanuzi wako na ushahidi kwa ITAFUTE...' : 'Write your response to ITAFUTE review team...'}
            placeholderTextColor="#9CA3AF"
          />
          <View style={styles.rowCenter}>
            <TouchableOpacity
              style={styles.outlineSmBtn}
              onPress={() =>
                void pickSinglePhoto((uri) => setDisputeProofUris((prev) => [...prev, uri].slice(0, 3)))
              }
            >
              <Ionicons name="camera-outline" size={14} color={INK} />
              <Text style={styles.outlineSmText}>
                {sw ? `Ambatanisha Ushahidi (${disputeProofUris.length})` : `Attach Evidence (${disputeProofUris.length})`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryActionBtn, { flex: 1 }]}
              disabled={busy}
              onPress={() => void handleSendDisputeResponse()}
            >
              <Text style={styles.primaryActionText}>
                {dispute.sellerRespondedAt ? (sw ? 'Sasisha Jibu' : 'Update Reply') : sw ? 'Tuma Jibu' : 'Submit Reply'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* Simple 1-Tap Action Row for Small Shops */}
      <View style={styles.actionsWrap}>
        {order.paymentStatus === 'pending' ? (
          <TouchableOpacity
            style={styles.primaryActionBtn}
            disabled={busy}
            onPress={() => void handleConfirmPaid()}
          >
            <Text style={styles.primaryActionText}>
              {sw ? 'Thibitisha Malipo' : 'Confirm Payment'}
            </Text>
          </TouchableOpacity>
        ) : stage === 'new_order' ? (
          <TouchableOpacity
            style={styles.primaryActionBtn}
            disabled={busy}
            onPress={() => void handleSetStatus('accepted')}
          >
            <Text style={styles.primaryActionText}>
              {sw ? 'Kubali Oda' : 'Accept Order'}
            </Text>
          </TouchableOpacity>
        ) : stage === 'accepted' ? (
          <TouchableOpacity
            style={styles.primaryActionBtn}
            disabled={busy}
            onPress={() => void handleSetStatus('preparing')}
          >
            <Text style={styles.primaryActionText}>
              {sw ? 'Anza Kuandaa' : 'Start Preparing'}
            </Text>
          </TouchableOpacity>
        ) : stage === 'preparing' ? (
          isUpcountry ? (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => setBusFormOpen(true)}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Pakia Risiti ya Basi' : 'Record Bus Parcel & Ticket'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => void handleSetStatus('ready_for_pickup')}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Tayari Kuchukuliwa' : 'Mark Ready for Pickup'}
              </Text>
            </TouchableOpacity>
          )
        ) : stage === 'ready_for_pickup' ? (
          isUpcountry ? (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => setBusFormOpen(true)}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Weka Risiti ya Basi' : 'Send via Bus'}
              </Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={styles.primaryActionBtn}
                disabled={busy}
                onPress={() => void handleRiderCollect()}
              >
                <Text style={styles.primaryActionText}>
                  {sw ? 'Boda Amechukua Mzigo' : 'Rider: Confirm Collection'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineSmBtn}
                disabled={busy}
                onPress={() => void handleSetStatus('dispatched')}
              >
                <Text style={styles.outlineSmText}>
                  {sw ? 'Imetumwa Moja kwa Moja' : 'Seller: Mark Dispatched'}
                </Text>
              </TouchableOpacity>
            </>
          )
        ) : stage === 'dispatched' ? (
          isUpcountry ? (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => void handleBusArrived()}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Kifurushi Kimefika Kituoni' : 'Mark Arrived at Destination'}
              </Text>
            </TouchableOpacity>
          ) : order.riderCollectedAt ? (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => void handleRiderDeliver()}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Boda Amefikisha kwa Mteja' : 'Rider: Confirm Delivered'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              disabled={busy}
              onPress={() => void handleSetStatus('delivered')}
            >
              <Text style={styles.primaryActionText}>
                {sw ? 'Thibitisha Imefika' : 'Mark Delivered'}
              </Text>
            </TouchableOpacity>
          )
        ) : null}

        {!isUpcountry && ['accepted', 'preparing', 'ready_for_pickup'].includes(stage) && !busFormOpen ? (
          <TouchableOpacity style={styles.outlineSmBtn} onPress={() => setBusFormOpen(true)}>
            <Ionicons name="bus-outline" size={14} color={INK} />
            <Text style={styles.outlineSmText}>{sw ? 'Tuma kwa Basi' : 'Bus Parcel'}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.outlineSmBtn}
          onPress={() => Linking.openURL(`tel:${order.customerPhone}`).catch(() => {})}
        >
          <Ionicons name="call-outline" size={14} color={INK} />
          <Text style={styles.outlineSmText}>{order.customerPhone}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 11,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderIdText: {
    fontSize: 12,
    fontWeight: '700',
    color: MUTED,
    letterSpacing: 0.4,
  },
  duePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
  },
  duePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  stageText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  mainSummaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  totalAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  paymentPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  metaText: {
    fontSize: 12.5,
    color: MUTED,
    lineHeight: 17,
  },
  deliveryInfoBox: {
    backgroundColor: SURFACE,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    padding: 10,
    gap: 3,
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  infoStrong: {
    fontSize: 12.5,
    fontWeight: '700',
    color: INK,
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  workerCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
  },
  workerChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  workerChipActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  workerChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: BODY,
  },
  workerChipTextActive: {
    color: '#FFFFFF',
  },
  optionalPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  miniPhoto: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  optionalPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#D1D5DB',
  },
  optionalPhotoText: {
    fontSize: 11.5,
    color: MUTED,
    fontWeight: '500',
  },
  subPanel: {
    backgroundColor: SURFACE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 12,
    gap: 8,
  },
  subPanelTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: INK,
  },
  disputePanel: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
    gap: 8,
  },
  disputeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: INK,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  actionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  primaryActionBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  outlineSmBtn: {
    height: 38,
    paddingHorizontal: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  outlineSmText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: INK,
  },
});
