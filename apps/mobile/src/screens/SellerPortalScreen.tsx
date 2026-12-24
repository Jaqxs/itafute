import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  InstagramConnection,
  LanguageCode,
  Order,
  ProductListing,
  ProductRequest,
  SellerOffer,
  SellerProfile,
} from '@itafute/shared';
import { getApiBaseUrl, sellerApi, type SellerAnalyticsResponse } from '../api/sellerClient';
import { TOKENS } from '../theme/tokens';
import { formatTzs } from '../utils/format';

export type SellerTabKey = 'inventory' | 'requests' | 'sync' | 'orders' | 'profile';
type InventoryFilter = 'all' | 'active' | 'out_of_stock' | 'draft';

interface SellerPortalScreenProps {
  lang: LanguageCode;
  activeTab: SellerTabKey;
  authenticatedSeller?: SellerProfile;
  onSignOut?: () => void;
}

const DISTRICTS = ['Ilala', 'Kinondoni', 'Ubungo', 'Temeke', 'Kigamboni'] as const;
const CATEGORIES = [
  { id: 'electronics', label: 'Electronics' },
  { id: 'bags', label: 'Bags' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'fashion', label: 'Fashion' },
  { id: 'general', label: 'General' },
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function SellerPortalScreen({
  lang,
  activeTab,
  authenticatedSeller,
  onSignOut,
}: SellerPortalScreenProps) {
  const sw = lang === 'sw';
  const [sellers, setSellers] = useState<SellerProfile[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const [loggedOut, setLoggedOut] = useState(false);
  const [shopModalMode, setShopModalMode] = useState<'register' | 'edit' | null>(null);

  const [listings, setListings] = useState<ProductListing[]>([]);
  const [drafts, setDrafts] = useState<ProductListing[]>([]);
  const [igConnection, setIgConnection] = useState<InstagramConnection | null>(null);
  const [igHandleInput, setIgHandleInput] = useState('');
  const [requests, setRequests] = useState<Omit<ProductRequest, 'customerId'>[]>([]);
  const [sentOffers, setSentOffers] = useState<SellerOffer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [analytics, setAnalytics] = useState<SellerAnalyticsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiScanning, setAiScanning] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  // Register / Edit shop fields
  const [shopName, setShopName] = useState('');
  const [shopDistrict, setShopDistrict] = useState<string>('Ilala');
  const [shopWard, setShopWard] = useState('');
  const [shopWhatsapp, setShopWhatsapp] = useState('');
  const [shopInstagram, setShopInstagram] = useState('');
  const [shopReturnPolicy, setShopReturnPolicy] = useState('7-day exchange for unused items with receipt');

  // Inventory search, filter & inline edit
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<InventoryFilter>('all');
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');

  // Add product modal + Camera/Gallery photo
  const [showAddModal, setShowAddModal] = useState(false);
  const [prodTitle, setProdTitle] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodCategory, setProdCategory] = useState('electronics');
  const [prodPrice, setProdPrice] = useState('');
  const [prodStock, setProdStock] = useState('3');
  const [prodDeliveryFee, setProdDeliveryFee] = useState('5000');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPhotos, setProdPhotos] = useState<Array<{ uri: string; dataUri: string; base64?: string }>>([]);

  // Send offer fields
  const [offerReqId, setOfferReqId] = useState<string | null>(null);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerDelivery, setOfferDelivery] = useState('5000');
  const [offerEta, setOfferEta] = useState('60');

  // Instagram & Website sync fields
  const [igCaption, setIgCaption] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [draftStocks, setDraftStocks] = useState<Record<string, string>>({});
  const [storeUrl, setStoreUrl] = useState('');

  const selectedSeller = loggedOut ? null : (sellers.find((s) => s.id === selectedSellerId) ?? null);

  function handleSignInShop(sellerId: string) {
    setSelectedSellerId(sellerId);
    setLoggedOut(false);
    setNotice(null);
  }

  function confirmLogout() {
    Alert.alert(
      sw ? 'Ondoka Kwenye Akaunti?' : 'Log Out of Shop?',
      sw
        ? `Utaondoka kwenye "${selectedSeller?.shopName ?? 'duka lako'}". Unaweza kuingia tena wakati wowote.`
        : `You will sign out of "${selectedSeller?.shopName ?? 'your shop'}". You can sign back in anytime.`,
      [
        { text: sw ? 'Ghairi' : 'Cancel', style: 'cancel' },
        {
          text: sw ? 'Ondoka' : 'Log Out',
          style: 'destructive',
          onPress: () => {
            if (onSignOut) {
              onSignOut();
              return;
            }
            setLoggedOut(true);
            setNotice({ kind: 'info', text: sw ? 'Umeondoka kwenye duka.' : 'Signed out of your shop.' });
          },
        },
      ],
    );
  }

  const loadSellers = useCallback(async () => {
    if (authenticatedSeller) {
      setSellers([authenticatedSeller]);
      setSelectedSellerId(authenticatedSeller.id);
      setLoading(false);
      return;
    }
    try {
      const res = await sellerApi.listSellers();
      setSellers(res.sellers);
      if (res.sellers.length > 0) {
        setSelectedSellerId((prev) =>
          prev && res.sellers.some((s) => s.id === prev) ? prev : res.sellers[0].id,
        );
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : sw ? 'Imeshindwa kuunganisha na seva.' : 'Unable to reach ITAFUTE API.',
      });
    } finally {
      setLoading(false);
    }
  }, [sw, authenticatedSeller]);

  const loadWorkspace = useCallback(async (sellerId: string) => {
    if (!sellerId) return;
    try {
      const [listRes, draftRes, reqRes, offerRes, ordRes, statRes, igRes] = await Promise.all([
        sellerApi.listSellerListings(sellerId),
        sellerApi.listInstagramDrafts(sellerId),
        sellerApi.listRequests(),
        sellerApi.listSellerOffers(sellerId),
        sellerApi.listOrders(),
        sellerApi.getSellerAnalytics(sellerId),
        sellerApi.getInstagramStatus(sellerId).catch(() => ({ connection: null, mediaItems: [] })),
      ]);
      setListings(listRes.listings);
      setDrafts(draftRes.drafts);
      setIgConnection(igRes.connection);
      setRequests(reqRes.requests);
      setSentOffers(offerRes.offers);
      setOrders(ordRes.orders.filter((o) => o.sellerId === sellerId));
      setAnalytics(statRes);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load shop data.',
      });
    }
  }, []);

  useEffect(() => {
    loadSellers();
  }, [loadSellers]);

  useEffect(() => {
    if (selectedSellerId) {
      loadWorkspace(selectedSellerId);
    }
  }, [selectedSellerId, loadWorkspace]);

  const filteredListings = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return listings.filter((item) => {
      if (invFilter !== 'all' && item.status !== invFilter) return false;
      if (q && !item.title.toLowerCase().includes(q) && !(item.brand ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [listings, invFilter, invSearch]);

  const offerByRequestId = useMemo(() => {
    const map = new Map<string, SellerOffer>();
    for (const off of sentOffers) {
      map.set(off.requestId, off);
    }
    return map;
  }, [sentOffers]);

  async function onRefresh() {
    setRefreshing(true);
    await loadSellers();
    if (selectedSellerId) await loadWorkspace(selectedSellerId);
    setRefreshing(false);
  }

  function openRegisterModal() {
    setShopName('');
    setShopDistrict('Ilala');
    setShopWard('');
    setShopWhatsapp('');
    setShopInstagram('');
    setShopReturnPolicy('7-day exchange for unused items with receipt');
    setShopModalMode('register');
  }

  function openEditModal() {
    if (!selectedSeller) return;
    setShopName(selectedSeller.shopName);
    setShopDistrict(selectedSeller.district);
    setShopWard(selectedSeller.ward ?? '');
    setShopWhatsapp(selectedSeller.whatsappNumber);
    setShopInstagram(selectedSeller.instagramHandle ?? '');
    setShopReturnPolicy(selectedSeller.returnPolicy ?? '7-day exchange for unused items with receipt');
    setShopModalMode('edit');
  }

  async function handleSaveShopProfile() {
    if (!shopName.trim() || !shopWhatsapp.trim()) {
      setNotice({ kind: 'error', text: sw ? 'Weka jina la duka na namba ya WhatsApp.' : 'Enter shop name and WhatsApp number.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (shopModalMode === 'edit' && selectedSeller) {
        await sellerApi.updateSeller(selectedSeller.id, {
          shopName: shopName.trim(),
          district: shopDistrict,
          ward: shopWard.trim() || undefined,
          whatsappNumber: shopWhatsapp.trim(),
          instagramHandle: shopInstagram.trim() || undefined,
          returnPolicy: shopReturnPolicy.trim() || undefined,
        });
        setShopModalMode(null);
        await loadSellers();
        setNotice({ kind: 'info', text: sw ? 'Taarifa za duka zimesasishwa.' : 'Shop profile updated.' });
      } else {
        const res = await sellerApi.registerSeller({
          shopName: shopName.trim(),
          district: shopDistrict,
          ward: shopWard.trim() || undefined,
          whatsappNumber: shopWhatsapp.trim(),
          instagramHandle: shopInstagram.trim() || undefined,
          returnPolicy: shopReturnPolicy.trim() || undefined,
        });
        setShopModalMode(null);
        await loadSellers();
        setSelectedSellerId(res.seller.id);
        setLoggedOut(false);
        setNotice({
          kind: 'info',
          text: sw ? `Duka "${res.seller.shopName}" limesajiliwa.` : `Shop "${res.seller.shopName}" is ready.`,
        });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Shop save failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function pickProductPhoto(fromCamera: boolean) {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setNotice({ kind: 'error', text: sw ? 'Ruhusu kamera/picha kwenye simu yako.' : 'Camera or photo library permission is required.' });
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.45, base64: true })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 6,
          quality: 0.45,
          base64: true,
        });

    if (!result.canceled && result.assets?.length) {
      const added: Array<{ uri: string; dataUri: string; base64?: string }> = [];
      for (const asset of result.assets) {
        let dataUri = '';
        if (asset.base64) {
          const mime = asset.mimeType ?? 'image/jpeg';
          dataUri = asset.base64.startsWith('data:')
            ? asset.base64
            : `data:${mime};base64,${asset.base64}`;
        } else if (asset.uri) {
          try {
            const resp = await fetch(asset.uri);
            const blob = await resp.blob();
            dataUri = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result ?? ''));
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          } catch {
            dataUri = asset.uri;
          }
        }
        if (dataUri) {
          added.push({ uri: asset.uri, dataUri, base64: asset.base64 ?? undefined });
        }
      }
      if (added.length > 0) {
        setProdPhotos((prev) => [...prev, ...added].slice(0, 6));
      }
    }
  }

  async function handleAiFillFromPhoto() {
    const firstBase64 = prodPhotos[0]?.base64;
    if (!firstBase64) return;
    setAiScanning(true);
    setNotice(null);
    try {
      const res = await sellerApi.analyzeProductPhoto(firstBase64);
      if (res.brief) {
        setProdTitle(res.brief.itemName || prodTitle);
        if (res.brief.brand) setProdBrand(res.brief.brand);
        if (CATEGORIES.some((c) => c.id === res.brief?.category)) {
          setProdCategory(res.brief.category);
        }
        if (res.brief.priceMinTzs > 0) setProdPrice(String(res.brief.priceMinTzs));
        if (res.brief.visualDetails) setProdDesc(res.brief.visualDetails);
        setNotice({
          kind: 'info',
          text: sw ? 'AI imejaza taarifa za bidhaa.' : 'AI filled product details from your photo.',
        });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'AI photo scan failed.' });
    } finally {
      setAiScanning(false);
    }
  }

  async function handleAddProduct() {
    if (!selectedSellerId || !prodTitle.trim() || !Number(prodPrice)) {
      setNotice({ kind: 'error', text: sw ? 'Weka jina la bidhaa na bei (TZS).' : 'Enter product title and TZS price.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await sellerApi.createListing({
        sellerId: selectedSellerId,
        title: prodTitle.trim(),
        brand: prodBrand.trim() || undefined,
        categoryId: prodCategory,
        basePriceTzs: Number(prodPrice),
        stockQty: Math.max(1, Number(prodStock) || 1),
        deliveryFeeTzs: Math.max(0, Number(prodDeliveryFee) || 0),
        description: prodDesc.trim(),
        imageUrls: prodPhotos.map((p) => p.dataUri),
      });
      setProdTitle('');
      setProdBrand('');
      setProdPrice('');
      setProdDesc('');
      setProdPhotos([]);
      setShowAddModal(false);
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: sw ? 'Bidhaa imepakiwa hewani.' : 'Product published live to ITAFUTE.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to publish product.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickStockStep(item: ProductListing, delta: number) {
    const nextStock = Math.max(0, item.stockQty + delta);
    await sellerApi.updateListing(item.id, {
      stockQty: nextStock,
      status: nextStock === 0 ? 'out_of_stock' : 'active',
    });
    await loadWorkspace(selectedSellerId);
  }

  async function handleSaveInlineEdit(listingId: string) {
    const p = Number(editPrice);
    const s = Math.max(0, Number(editStock));
    if (!p || p <= 0) return;
    setBusy(true);
    try {
      await sellerApi.updateListing(listingId, {
        basePriceTzs: p,
        stockQty: s,
        status: s === 0 ? 'out_of_stock' : 'active',
      });
      setEditingListingId(null);
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: sw ? 'Bei na stoo zimesasishwa.' : 'Price and stock updated.' });
    } finally {
      setBusy(false);
    }
  }

  function confirmDeleteListing(item: ProductListing) {
    Alert.alert(
      sw ? 'Futa Bidhaa?' : 'Remove Product?',
      item.title,
      [
        { text: sw ? 'Ghairi' : 'Cancel', style: 'cancel' },
        {
          text: sw ? 'Futa' : 'Remove',
          style: 'destructive',
          onPress: async () => {
            await sellerApi.deleteListing(item.id);
            await loadWorkspace(selectedSellerId);
          },
        },
      ],
    );
  }

  async function handleSendOffer(requestId: string) {
    if (!selectedSellerId || !Number(offerPrice)) return;
    setBusy(true);
    setNotice(null);
    try {
      await sellerApi.submitRequestOffer(requestId, {
        sellerId: selectedSellerId,
        offeredPriceTzs: Number(offerPrice),
        deliveryFeeTzs: Math.max(0, Number(offerDelivery) || 0),
        etaMinutes: Math.max(15, Number(offerEta) || 60),
      });
      setOfferReqId(null);
      setOfferPrice('');
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: sw ? 'Ofa yako imetumwa kwa mteja.' : 'Offer sent directly to the buyer.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to send offer.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectInstagram() {
    if (!selectedSellerId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await sellerApi.connectInstagram({
        sellerId: selectedSellerId,
        igUsername: igHandleInput.trim() || selectedSeller?.instagramHandle || undefined,
        accountType: 'BUSINESS',
      });
      setIgConnection(res.connection);
      await loadWorkspace(selectedSellerId);
      const count = res.syncResult?.createdDrafts.length ?? 0;
      setNotice({
        kind: 'info',
        text: sw
          ? `Instagram @${res.connection.igUsername} imeunganishwa! Rasimu ${count} zimeandaliwa na AI.`
          : `Connected @${res.connection.igUsername} via Meta API. ${count} AI product drafts ready for review.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram connection failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncInstagramNow() {
    if (!selectedSellerId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await sellerApi.syncInstagram(selectedSellerId);
      setIgConnection(res.connection);
      await loadWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text:
          res.connection.lastSyncSummary ||
          (sw ? 'Usawazishaji wa Instagram umekamilika.' : 'Instagram sync completed.'),
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram sync failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectInstagram() {
    if (!selectedSellerId) return;
    setBusy(true);
    try {
      const res = await sellerApi.disconnectInstagram(selectedSellerId);
      setIgConnection(res.connection);
      setNotice({
        kind: 'info',
        text: sw ? 'Instagram imetenganishwa.' : 'Instagram account disconnected.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Disconnect failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportInstagram() {
    if (!selectedSellerId || !igCaption.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await sellerApi.importInstagramCaption({
        sellerId: selectedSellerId,
        caption: igCaption.trim(),
      });
      setIgCaption('');
      setDraftPrices((p) => ({ ...p, [res.draft.id]: String(res.draft.basePriceTzs || '') }));
      setDraftStocks((p) => ({ ...p, [res.draft.id]: String(res.draft.stockQty || 3) }));
      await loadWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text: sw ? `Rasimu "${res.draft.title}" imeandaliwa.` : `Draft "${res.draft.title}" extracted.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram import failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveDraft(draft: ProductListing) {
    const priceTzs = Number(draftPrices[draft.id] ?? draft.basePriceTzs);
    const stockQty = Math.max(1, Number(draftStocks[draft.id] ?? draft.stockQty) || 1);
    if (!priceTzs || priceTzs <= 0) {
      setNotice({ kind: 'error', text: sw ? 'Weka bei sahihi ya TZS.' : 'Enter a valid TZS price.' });
      return;
    }
    setBusy(true);
    try {
      await sellerApi.approveInstagramDraft({ listingId: draft.id, priceTzs, stockQty });
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: sw ? 'Bidhaa ya Instagram iko hewani.' : 'Instagram product is now live.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleWebsiteSync() {
    if (!selectedSellerId || !storeUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await sellerApi.syncWebsiteCatalog({
        sellerId: selectedSellerId,
        storeUrl: storeUrl.trim(),
        limit: 15,
      });
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: res.importedCount > 0 ? 'info' : 'error', text: res.message });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Website sync failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrderPayment(orderId: string) {
    setBusy(true);
    try {
      await sellerApi.confirmOrderPayment(orderId);
      await loadWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: sw ? 'Malipo yamethibitishwa na Boda ametumwa.' : 'Payment confirmed & Boda dispatched.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvanceOrder(orderId: string) {
    await sellerApi.advanceOrderDelivery(orderId);
    await loadWorkspace(selectedSellerId);
    setNotice({ kind: 'info', text: sw ? 'Hali ya uwasilishaji imesasishwa.' : 'Delivery milestone updated.' });
  }

  function contactBuyerWhatsApp(phone: string, orderId: string) {
    const clean = phone.replace(/[^\d]/g, '');
    const msg = encodeURIComponent(`Habari! Regarding your ITAFUTE order ${orderId} from ${selectedSeller?.shopName ?? 'our shop'}.`);
    Linking.openURL(`https://wa.me/${clean}?text=${msg}`).catch(() => {});
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={TOKENS.color.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={TOKENS.color.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        {notice && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setNotice(null)}
            style={[styles.notice, notice.kind === 'error' && styles.noticeError]}
          >
            <Ionicons
              name={notice.kind === 'error' ? 'alert-circle-outline' : 'checkmark-circle-outline'}
              size={16}
              color={notice.kind === 'error' ? TOKENS.color.negative : TOKENS.color.accent}
            />
            <Text style={[styles.noticeText, notice.kind === 'error' && styles.noticeTextError]}>{notice.text}</Text>
          </TouchableOpacity>
        )}

        {/* Sign-In / Shop Switcher or First-Time Onboarding when logged out or no shop exists */}
        {!selectedSeller && (
          <View style={styles.onboardingCard}>
            <View style={styles.onboardingIcon}>
              <Ionicons name="storefront-outline" size={28} color={TOKENS.color.accent} />
            </View>
            <Text style={styles.onboardingTitle}>
              {sellers.length > 0
                ? sw ? 'Ingia Kwenye Duka Lako' : 'Sign In to Your Shop'
                : sw ? 'Karibu ITAFUTE Seller' : 'Welcome to ITAFUTE Seller'}
            </Text>
            <Text style={styles.onboardingSub}>
              {sellers.length > 0
                ? sw
                  ? 'Chagua duka unalotaka kusimamia au sajili duka jipya.'
                  : 'Select a registered shop below to continue, or add a new shop.'
                : sw
                  ? 'Sajili duka lako la Dar es Salaam ili kuanza kupakia bidhaa, kujibu maombi ya wateja, na kusawazisha Instagram au tovuti.'
                  : 'Register your Dar es Salaam shop to publish live inventory, answer buyer requests, and sync your Instagram or website.'}
            </Text>

            {sellers.length > 0 && (
              <View style={{ width: '100%', marginBottom: 14 }}>
                {sellers.map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={styles.shopSwitchRow}
                    onPress={() => handleSignInShop(s.id)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.avatarSm}>
                      <Text style={styles.avatarSmText}>{getInitials(s.shopName)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{s.shopName}</Text>
                      <Text style={styles.itemMeta}>{s.district} · {s.verificationStatus}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={TOKENS.color.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <TouchableOpacity style={[styles.primaryBtn, { width: '100%', flexDirection: 'row', gap: 6 }]} onPress={openRegisterModal}>
              <Ionicons name="add" size={18} color={TOKENS.color.white} />
              <Text style={styles.primaryBtnText}>{sw ? 'Ongeza Duka Jipya' : 'Add Shop'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* TAB 1: SHOP & INVENTORY */}
        {selectedSeller && activeTab === 'inventory' && (
          <View style={styles.stack}>
            {/* Editorial Business Ledger Card */}
            <View style={styles.ledgerCard}>
              <View style={styles.ledgerTop}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{getInitials(selectedSeller.shopName)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowGap}>
                    <Text style={styles.ledgerShop} numberOfLines={1}>{selectedSeller.shopName}</Text>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: selectedSeller.verificationStatus === 'verified' ? TOKENS.color.positive : TOKENS.color.textMuted },
                      ]}
                    />
                  </View>
                  <Text style={styles.ledgerLocation}>
                    {selectedSeller.ward ? `${selectedSeller.ward}, ` : ''}
                    {selectedSeller.district}
                  </Text>
                </View>
                <TouchableOpacity style={styles.addHeaderBtn} onPress={() => setShowAddModal(true)} activeOpacity={0.8}>
                  <Ionicons name="add" size={16} color={TOKENS.color.white} />
                  <Text style={styles.addHeaderBtnText}>{sw ? 'Bidhaa' : 'Add'}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.ledgerMetrics}>
                <View style={styles.ledgerCell}>
                  <Text style={styles.ledgerLabel}>{sw ? 'Mapato' : 'Revenue'}</Text>
                  <Text style={styles.ledgerValue} numberOfLines={1}>
                    {formatTzs(analytics?.grossRevenueTzs ?? 0)}
                  </Text>
                </View>
                <View style={styles.ledgerDivider} />
                <View style={styles.ledgerCell}>
                  <Text style={styles.ledgerLabel}>{sw ? 'Hewani' : 'Active'}</Text>
                  <Text style={styles.ledgerValue}>{analytics?.activeListings ?? 0}</Text>
                </View>
                <View style={styles.ledgerDivider} />
                <View style={styles.ledgerCell}>
                  <Text style={styles.ledgerLabel}>{sw ? 'Maombi' : 'Requests'}</Text>
                  <Text style={styles.ledgerValue}>{analytics?.openBuyerRequests ?? 0}</Text>
                </View>
              </View>
            </View>

            {/* Search & Filter Bar */}
            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={16} color={TOKENS.color.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={sw ? 'Tafuta kwenye stoo yako...' : 'Search your inventory...'}
                placeholderTextColor={TOKENS.color.textMuted}
                value={invSearch}
                onChangeText={setInvSearch}
              />
              {invSearch.length > 0 && (
                <TouchableOpacity onPress={() => setInvSearch('')}>
                  <Ionicons name="close-circle" size={16} color={TOKENS.color.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rowGap}>
                {(
                  [
                    ['all', `${sw ? 'Zote' : 'All'} (${listings.length})`],
                    ['active', sw ? 'Hewani' : 'Active'],
                    ['out_of_stock', sw ? 'Zimeisha' : 'Out of Stock'],
                    ['draft', sw ? 'Rasimu' : 'Draft'],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[styles.chip, invFilter === key && styles.chipActive]}
                    onPress={() => setInvFilter(key)}
                  >
                    <Text style={[styles.chipText, invFilter === key && styles.chipTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* Catalog List */}
            {filteredListings.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="cube-outline" size={26} color={TOKENS.color.textMuted} />
                <Text style={styles.emptyTitle}>
                  {listings.length === 0
                    ? sw ? 'Stoo yako iko tupu' : 'Your catalog is empty'
                    : sw ? 'Hakuna bidhaa zinazolingana' : 'No matching products'}
                </Text>
                <Text style={styles.emptySub}>
                  {sw
                    ? 'Piga picha ya bidhaa au tumia Sync ya Instagram/Tovuti kuipakia haraka.'
                    : 'Snap a product photo with AI Fill or import from Instagram & your website.'}
                </Text>
                {listings.length === 0 && (
                  <TouchableOpacity style={[styles.primaryBtn, { marginTop: 8 }]} onPress={() => setShowAddModal(true)}>
                    <Text style={styles.primaryBtnText}>{sw ? '+ Pakia Bidhaa ya Kwanza' : '+ Publish First Product'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <View style={styles.groupCard}>
                {filteredListings.map((item, idx) => {
                  const isEditing = editingListingId === item.id;
                  const isActive = item.status === 'active';
                  return (
                    <View key={item.id} style={[styles.catalogRow, idx === 0 && { borderTopWidth: 0 }]}>
                      <View style={styles.catalogTop}>
                        {item.imageUrls[0] ? (
                          <Image source={{ uri: item.imageUrls[0] }} style={styles.listThumb} />
                        ) : (
                          <View style={styles.listThumbPlaceholder}>
                            <Ionicons name="cube-outline" size={20} color={TOKENS.color.textMuted} />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                          <View style={[styles.rowGap, { marginTop: 4 }]}>
                            <View style={[styles.dot, { backgroundColor: isActive ? TOKENS.color.positive : TOKENS.color.textMuted }]} />
                            <Text style={styles.itemMeta}>
                              {isActive ? (sw ? 'Hewani' : 'Live') : item.status.replace('_', ' ')} · {item.categoryId}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.priceText}>{formatTzs(item.basePriceTzs)}</Text>
                      </View>

                      <View style={styles.catalogActions}>
                        <View style={styles.stepper}>
                          <TouchableOpacity style={styles.stepBtn} onPress={() => handleQuickStockStep(item, -1)}>
                            <Ionicons name="remove" size={14} color={TOKENS.color.textPrimary} />
                          </TouchableOpacity>
                          <Text style={styles.stepVal}>{item.stockQty}</Text>
                          <TouchableOpacity style={styles.stepBtn} onPress={() => handleQuickStockStep(item, 1)}>
                            <Ionicons name="add" size={14} color={TOKENS.color.textPrimary} />
                          </TouchableOpacity>
                        </View>

                        <View style={styles.rowGap}>
                          <TouchableOpacity
                            style={styles.ghostBtn}
                            onPress={() => {
                              if (isEditing) {
                                setEditingListingId(null);
                              } else {
                                setEditingListingId(item.id);
                                setEditPrice(String(item.basePriceTzs));
                                setEditStock(String(item.stockQty));
                              }
                            }}
                          >
                            <Ionicons name="create-outline" size={15} color={TOKENS.color.textSecondary} />
                            <Text style={styles.ghostBtnText}>{isEditing ? (sw ? 'Funga' : 'Close') : sw ? 'Hariri' : 'Edit'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.ghostBtn} onPress={() => confirmDeleteListing(item)}>
                            <Ionicons name="trash-outline" size={15} color={TOKENS.color.negative} />
                          </TouchableOpacity>
                        </View>
                      </View>

                      {isEditing && (
                        <View style={styles.inlinePanel}>
                          <View style={styles.twoCol}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.miniLabel}>Price (TZS)</Text>
                              <TextInput
                                style={[styles.input, { marginBottom: 0 }]}
                                keyboardType="numeric"
                                value={editPrice}
                                onChangeText={setEditPrice}
                              />
                            </View>
                            <View style={{ width: 76 }}>
                              <Text style={styles.miniLabel}>Stock</Text>
                              <TextInput
                                style={[styles.input, { marginBottom: 0 }]}
                                keyboardType="numeric"
                                value={editStock}
                                onChangeText={setEditStock}
                              />
                            </View>
                            <TouchableOpacity
                              style={[styles.primaryBtn, { alignSelf: 'flex-end', height: 42 }]}
                              disabled={busy}
                              onPress={() => handleSaveInlineEdit(item.id)}
                            >
                              <Text style={styles.primaryBtnText}>{sw ? 'Hifadhi' : 'Save'}</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* TAB 2: BUYER REQUESTS */}
        {selectedSeller && activeTab === 'requests' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>{sw ? 'Maombi ya Wateja' : 'Buyer Requests'}</Text>
              <Text style={styles.pageSub}>
                {sw
                  ? 'Wateja wanaotafuta bidhaa Dar es Salaam. Tuma bei yako moja kwa moja.'
                  : 'Live ITAFUTE HII requests from Dar es Salaam buyers. Send your quote directly.'}
              </Text>
            </View>

            {requests.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="document-text-outline" size={26} color={TOKENS.color.textMuted} />
                <Text style={styles.emptyTitle}>{sw ? 'Hakuna maombi bado' : 'No open requests yet'}</Text>
                <Text style={styles.emptySub}>
                  {sw
                    ? 'Wateja watakapotuma maombi ya bidhaa kwenye app, yataonekana hapa.'
                    : 'When buyers submit ITAFUTE HII requests, they appear here in real time.'}
                </Text>
              </View>
            ) : (
              requests.map((r) => {
                const myOffer = offerByRequestId.get(r.id);
                return (
                  <View key={r.id} style={styles.card}>
                    <View style={[styles.rowGap, { justifyContent: 'space-between', marginBottom: 6 }]}>
                      <Text style={styles.eyebrow}>{r.district.toUpperCase()}</Text>
                      <Text style={styles.budgetTag}>
                        {r.budgetMaxTzs ? formatTzs(r.budgetMaxTzs) : sw ? 'Bajeti wazi' : 'Open budget'}
                      </Text>
                    </View>
                    <Text style={styles.requestBody}>{r.descriptionText}</Text>

                    {myOffer ? (
                      <View style={styles.offerSentBadge}>
                        <Ionicons name="checkmark-circle" size={14} color={TOKENS.color.accent} />
                        <Text style={styles.offerSentText}>
                          {sw ? 'Ofa yako:' : 'Quoted'} {formatTzs(myOffer.offeredPriceTzs)} · {myOffer.status.toUpperCase()}
                        </Text>
                      </View>
                    ) : r.status !== 'accepted' ? (
                      <TouchableOpacity
                        style={[styles.outlineBtn, { alignSelf: 'flex-start', marginTop: 12 }]}
                        onPress={() => {
                          setOfferReqId(offerReqId === r.id ? null : r.id);
                          setOfferPrice(r.budgetMaxTzs ? String(r.budgetMaxTzs) : '');
                        }}
                      >
                        <Text style={styles.outlineBtnText}>
                          {offerReqId === r.id ? (sw ? 'Ghairi' : 'Cancel') : sw ? 'Tuma Ofa Yako' : 'Send Quote'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}

                    {offerReqId === r.id && (
                      <View style={styles.inlinePanel}>
                        <Text style={styles.miniLabel}>{sw ? 'Bei yako (TZS)' : 'Your Price (TZS)'}</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          placeholder="e.g. 85000"
                          placeholderTextColor={TOKENS.color.textMuted}
                          value={offerPrice}
                          onChangeText={setOfferPrice}
                        />
                        <View style={styles.twoCol}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.miniLabel}>Delivery (TZS)</Text>
                            <TextInput
                              style={styles.input}
                              keyboardType="numeric"
                              value={offerDelivery}
                              onChangeText={setOfferDelivery}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.miniLabel}>ETA (min)</Text>
                            <TextInput
                              style={styles.input}
                              keyboardType="numeric"
                              value={offerEta}
                              onChangeText={setOfferEta}
                            />
                          </View>
                        </View>
                        <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={() => handleSendOffer(r.id)}>
                          <Text style={styles.primaryBtnText}>{sw ? 'Tuma Ofa Kwa Mteja' : 'Send Offer to Buyer'}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* TAB 3: INSTAGRAM & WEBSITE SYNC */}
        {selectedSeller && activeTab === 'sync' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>{sw ? 'Unganisha Katalogi' : 'Catalog Sync'}</Text>
              <Text style={styles.pageSub}>
                {sw
                  ? 'Ingiza bidhaa zako kutoka Instagram au tovuti yako kwa sekunde chache.'
                  : 'Import products from Instagram captions or sync your online store automatically.'}
              </Text>
            </View>

            {/* Automatic One-Time Instagram Professional Account Connection */}
            <View style={styles.card}>
              <View style={[styles.rowGap, { marginBottom: 8 }]}>
                <Ionicons name="logo-instagram" size={18} color={TOKENS.color.accent} />
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                  {sw ? 'Unganisha Instagram Moja Kwa Moja' : 'Automatic Instagram Shop Connection'}
                </Text>
              </View>
              <Text style={styles.helperText}>
                {sw
                  ? 'Unganisha akaunti yako ya Instagram Business/Creator mara moja kupitia Meta API rasmi. ITAFUTE AI itasoma picha na Reels zako kiotomatiki.'
                  : 'Connect your Instagram Business/Creator account once via Meta’s official API. ITAFUTE AI automatically imports eligible photos & Reels into drafts—you only confirm price & stock.'}
              </Text>

              {igConnection && igConnection.syncStatus !== 'disconnected' ? (
                <View style={{ gap: 10 }}>
                  <Text style={styles.itemMeta}>
                    @{igConnection.igUsername} · {igConnection.accountType} ·{' '}
                    {sw ? 'Inasawazisha kiotomatiki' : 'Auto-Sync ON'}
                  </Text>
                  <Text style={styles.itemMeta}>
                    {sw ? 'Machapisho yaliyosomwa:' : 'Synced posts & Reels:'} {igConnection.syncedMediaCount} ·{' '}
                    {sw ? 'Rasimu:' : 'AI drafts:'} {igConnection.generatedDraftsCount}
                  </Text>
                  <View style={styles.twoCol}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1 }]}
                      disabled={busy}
                      onPress={handleSyncInstagramNow}
                    >
                      <Text style={styles.primaryBtnText}>
                        {busy ? (sw ? 'Inasawazisha...' : 'Syncing...') : sw ? 'Sawazisha Sasa' : 'Sync Now'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.outlineBtn}
                      disabled={busy}
                      onPress={handleDisconnectInstagram}
                    >
                      <Text style={styles.outlineBtnText}>{sw ? 'Tenganisha' : 'Disconnect'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <TextInput
                    style={styles.input}
                    placeholder={selectedSeller.instagramHandle || '@yourshop_tz'}
                    placeholderTextColor={TOKENS.color.textMuted}
                    value={igHandleInput}
                    onChangeText={setIgHandleInput}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={busy}
                    onPress={handleConnectInstagram}
                  >
                    <Text style={styles.primaryBtnText}>
                      {busy
                        ? sw
                          ? 'Inaunganisha...'
                          : 'Connecting & Analyzing...'
                        : sw
                          ? 'Unganisha Instagram & Soma Reels'
                          : 'Connect Instagram & Auto-Import'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <View style={styles.card}>
              <View style={[styles.rowGap, { marginBottom: 8 }]}>
                <Ionicons name="sparkles-outline" size={18} color={TOKENS.color.accent} />
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                  {sw ? 'Ingiza Chapisho Moja la Instagram' : 'Quick Caption Importer'}
                </Text>
              </View>
              <Text style={styles.helperText}>
                {sw
                  ? 'Bandika maelezo ya post yako. AI itatoa jina la bidhaa, kategoria, na bei ya TZS.'
                  : 'Paste any Instagram post caption. AI extracts the title, category, and TZS price into your draft queue.'}
              </Text>
              <TextInput
                style={[styles.input, { height: 88, textAlignVertical: 'top' }]}
                multiline
                placeholder={sw ? 'Mf. HP EliteBook 840 G11 Ultra 7 16GB 512GB bei TSh 2,350,000...' : 'e.g. HP EliteBook 840 G11 Ultra 7 16GB 512GB TSh 2,350,000...'}
                placeholderTextColor={TOKENS.color.textMuted}
                value={igCaption}
                onChangeText={setIgCaption}
              />
              <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={handleImportInstagram}>
                <Text style={styles.primaryBtnText}>
                  {busy ? (sw ? 'Inachambua...' : 'Extracting...') : sw ? 'Tengeneza Rasimu' : 'Import to Draft Queue'}
                </Text>
              </TouchableOpacity>
            </View>

            {drafts.length > 0 && (
              <View style={styles.groupCard}>
                <View style={styles.groupHeader}>
                  <Text style={styles.groupHeaderTitle}>
                    {sw ? `Rasimu za Instagram (${drafts.length})` : `Pending Drafts (${drafts.length})`}
                  </Text>
                </View>
                {drafts.map((d, idx) => (
                  <View key={d.id} style={[styles.catalogRow, idx === 0 && { borderTopWidth: 0 }]}>
                    <Text style={styles.itemTitle}>
                      {d.title}
                      {d.mediaType === 'reel' || d.mediaType === 'video'
                        ? ` · ${d.mediaType === 'reel' ? 'REEL' : 'VIDEO'}${typeof d.videoTimestampSec === 'number' ? ` 0:${String(d.videoTimestampSec).padStart(2, '0')}` : ''}`
                        : ''}
                    </Text>
                    <Text style={[styles.itemMeta, { marginTop: 3 }]} numberOfLines={2}>
                      {d.categoryId}
                      {d.colors.length > 0 ? ` · ${d.colors.join(', ')}` : ''}
                      {d.sizes.length > 0 ? ` · Sizes: ${d.sizes.join(', ')}` : ''}
                      {d.duplicateOfListingId ? ' · ⚠ Possible duplicate' : ''}
                      {d.mediaCopyrightRestricted ? ' · Audio copyright fallback' : ''}
                    </Text>
                    <Text style={[styles.itemMeta, { marginTop: 2 }]} numberOfLines={2}>{d.description}</Text>
                    <View style={[styles.twoCol, { marginTop: 10 }]}>
                      <TextInput
                        style={[styles.input, { flex: 1, marginBottom: 0 }]}
                        placeholder="Price TZS"
                        placeholderTextColor={TOKENS.color.textMuted}
                        keyboardType="numeric"
                        value={draftPrices[d.id] ?? (d.basePriceTzs ? String(d.basePriceTzs) : '')}
                        onChangeText={(val) => setDraftPrices((p) => ({ ...p, [d.id]: val }))}
                      />
                      <TextInput
                        style={[styles.input, { width: 64, marginBottom: 0 }]}
                        placeholder="Qty"
                        placeholderTextColor={TOKENS.color.textMuted}
                        keyboardType="numeric"
                        value={draftStocks[d.id] ?? String(d.stockQty || 3)}
                        onChangeText={(val) => setDraftStocks((p) => ({ ...p, [d.id]: val }))}
                      />
                      <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={() => handleApproveDraft(d)}>
                        <Text style={styles.primaryBtnText}>{sw ? 'Chapisha' : 'Publish'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.card}>
              <View style={[styles.rowGap, { marginBottom: 8 }]}>
                <Ionicons name="globe-outline" size={18} color={TOKENS.color.accent} />
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                  {sw ? 'Sawazisha Tovuti ya Duka' : 'Website Auto-Sync'}
                </Text>
              </View>
              <Text style={styles.helperText}>
                {sw
                  ? 'Unganisha duka lako la Shopify au WooCommerce (.co.tz / .com) kupakia bidhaa zote moja kwa moja.'
                  : 'Connect your Shopify or WooCommerce store (.co.tz or .com) to import live products automatically.'}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="https://yourstore.co.tz"
                placeholderTextColor={TOKENS.color.textMuted}
                autoCapitalize="none"
                keyboardType="url"
                value={storeUrl}
                onChangeText={setStoreUrl}
              />
              <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={handleWebsiteSync}>
                <Text style={styles.primaryBtnText}>
                  {busy ? (sw ? 'Inasawazisha...' : 'Syncing...') : sw ? 'Sawazisha Sasa' : 'Sync Store Catalog'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* TAB 4: ORDERS & BODA */}
        {selectedSeller && activeTab === 'orders' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>{sw ? 'Oda na Usafirishaji' : 'Orders & Boda'}</Text>
              <Text style={styles.pageSub}>
                {sw
                  ? 'Thibitisha malipo ya Mobile Money na fuatilia uwasilishaji wa ITAFUTE Boda.'
                  : 'Confirm Mobile Money payments and advance ITAFUTE Boda delivery milestones.'}
              </Text>
            </View>

            {orders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="bicycle-outline" size={26} color={TOKENS.color.textMuted} />
                <Text style={styles.emptyTitle}>{sw ? 'Hakuna oda bado' : 'No orders yet'}</Text>
                <Text style={styles.emptySub}>
                  {sw
                    ? 'Wateja watakaponunua bidhaa zako, oda na taarifa za Boda zitaonekana hapa.'
                    : 'Customer orders and live ITAFUTE Boda dispatch cards will appear here.'}
                </Text>
              </View>
            ) : (
              orders.map((ord) => (
                <View key={ord.id} style={styles.card}>
                  <View style={[styles.rowGap, { justifyContent: 'space-between', marginBottom: 4 }]}>
                    <Text style={styles.eyebrow}>{ord.id.toUpperCase()} · {ord.status.replace('_', ' ').toUpperCase()}</Text>
                    <Text style={styles.priceText}>{formatTzs(ord.totalTzs)}</Text>
                  </View>
                  <Text style={styles.itemTitle}>
                    {ord.listingTitle} × {ord.quantity}
                  </Text>
                  <Text style={styles.itemMeta}>
                    {ord.deliveryAddress} ({ord.deliveryDistrict})
                  </Text>
                  <Text style={styles.itemMeta}>
                    {ord.paymentMethod.toUpperCase()} ({ord.paymentStatus}) · {ord.customerPhone}
                  </Text>
                  {ord.rider && (
                    <View style={styles.riderStrip}>
                      <Ionicons name="bicycle-outline" size={14} color={TOKENS.color.accent} />
                      <Text style={styles.riderText}>
                        {ord.rider.fullName} · {ord.rider.plateNumber}
                      </Text>
                    </View>
                  )}

                  <View style={[styles.rowGap, { marginTop: 12, flexWrap: 'wrap' }]}>
                    <TouchableOpacity
                      style={styles.outlineBtn}
                      onPress={() => Linking.openURL(`tel:${ord.customerPhone}`).catch(() => {})}
                    >
                      <Text style={styles.outlineBtnText}>{sw ? 'Piga Simu' : 'Call'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.outlineBtn}
                      onPress={() => contactBuyerWhatsApp(ord.customerPhone, ord.id)}
                    >
                      <Text style={styles.outlineBtnText}>WhatsApp</Text>
                    </TouchableOpacity>
                    {ord.status === 'pending_payment' && (
                      <TouchableOpacity
                        style={styles.primaryBtn}
                        disabled={busy}
                        onPress={() => handleConfirmOrderPayment(ord.id)}
                      >
                        <Text style={styles.primaryBtnText}>{sw ? 'Thibitisha Malipo' : 'Confirm Paid'}</Text>
                      </TouchableOpacity>
                    )}
                    {(ord.status === 'rider_assigned' || ord.status === 'picked_up') && (
                      <TouchableOpacity style={styles.primaryBtn} onPress={() => handleAdvanceOrder(ord.id)}>
                        <Text style={styles.primaryBtnText}>
                          {ord.status === 'rider_assigned'
                            ? sw ? 'Boda Amechukua' : 'Mark Picked Up'
                            : sw ? 'Imefika' : 'Mark Delivered'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* TAB 5: SHOP PROFILE & ACCOUNT */}
        {selectedSeller && activeTab === 'profile' && (
          <View style={styles.stack}>
            {selectedSeller && (
              <>
                <View style={styles.card}>
                  <View style={[styles.rowGap, { marginBottom: 14 }]}>
                    <View style={styles.avatarLg}>
                      <Text style={styles.avatarLgText}>{getInitials(selectedSeller.shopName)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.profileShopName}>{selectedSeller.shopName}</Text>
                      <View style={[styles.rowGap, { marginTop: 4 }]}>
                        <View
                          style={[
                            styles.dot,
                            { backgroundColor: selectedSeller.verificationStatus === 'verified' ? TOKENS.color.positive : TOKENS.color.textMuted },
                          ]}
                        />
                        <Text style={styles.itemMeta}>
                          {selectedSeller.verificationStatus === 'verified'
                            ? sw ? 'Duka Lililothibitishwa' : 'Verified Shop'
                            : sw ? 'Linasubiri Uthibitisho' : 'Pending Verification'}{' '}
                          · {selectedSeller.ratingAvg.toFixed(1)} ★
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Eneo' : 'Location'}</Text>
                    <Text style={styles.profileValue}>
                      {selectedSeller.ward ? `${selectedSeller.ward}, ` : ''}
                      {selectedSeller.district}
                    </Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>WhatsApp</Text>
                    <Text style={styles.profileValue}>{selectedSeller.whatsappNumber}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>Instagram</Text>
                    <Text style={styles.profileValue}>{selectedSeller.instagramHandle || '—'}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Sera' : 'Returns'}</Text>
                    <Text style={[styles.profileValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                      {selectedSeller.returnPolicy || '—'}
                    </Text>
                  </View>

                  <View style={[styles.rowGap, { marginTop: 14 }]}>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={openEditModal}>
                      <Text style={styles.primaryBtnText}>{sw ? 'Hariri Wasifu' : 'Edit Profile'}</Text>
                    </TouchableOpacity>
                    {selectedSeller.instagramHandle ? (
                      <TouchableOpacity
                        style={styles.outlineBtn}
                        onPress={() => {
                          const handle = selectedSeller.instagramHandle!.replace(/^@/, '');
                          Linking.openURL(`https://www.instagram.com/${encodeURIComponent(handle)}/`).catch(() => {});
                        }}
                      >
                        <Text style={styles.outlineBtnText}>Instagram</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>{sw ? 'Mapato na Malipo' : 'Business & Payouts'}</Text>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Mapato Yaliyolipwa' : 'Paid Revenue'}</Text>
                    <Text style={styles.profileValue}>{formatTzs(analytics?.grossRevenueTzs ?? 0)}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Oda Zote' : 'Total Orders'}</Text>
                    <Text style={styles.profileValue}>{analytics?.totalOrders ?? 0}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Ofa Zilizoshinda' : 'Offers Won'}</Text>
                    <Text style={styles.profileValue}>
                      {analytics?.offersAccepted ?? 0} / {analytics?.offersSubmitted ?? 0}
                    </Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>{sw ? 'Njia za Malipo' : 'Settlement'}</Text>
                    <Text style={styles.profileValue}>M-Pesa · Tigo Pesa · Airtel</Text>
                  </View>
                </View>
              </>
            )}

            <View style={styles.card}>
              <View style={[styles.rowGap, { justifyContent: 'space-between', marginBottom: 10 }]}>
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                  {sw ? `Maduka Yako (${sellers.length})` : `Your Shops (${sellers.length})`}
                </Text>
                <TouchableOpacity onPress={openRegisterModal}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: TOKENS.color.accent }}>
                    {sw ? '+ Ongeza' : '+ Add Shop'}
                  </Text>
                </TouchableOpacity>
              </View>

              {sellers.map((s) => {
                const active = s.id === selectedSellerId;
                return (
                  <TouchableOpacity
                    key={s.id}
                    style={styles.shopSwitchRow}
                    onPress={() => setSelectedSellerId(s.id)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.avatarSm}>
                      <Text style={styles.avatarSmText}>{getInitials(s.shopName)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{s.shopName}</Text>
                      <Text style={styles.itemMeta}>{s.district} · {s.verificationStatus}</Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={18} color={TOKENS.color.accent} />}
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 12, flexDirection: 'row', gap: 6 }]}
                onPress={openRegisterModal}
                activeOpacity={0.8}
              >
                <Ionicons name="add" size={16} color={TOKENS.color.white} />
                <Text style={styles.primaryBtnText}>{sw ? 'Ongeza Duka' : 'Add Shop'}</Text>
              </TouchableOpacity>

              <View style={[styles.profileRow, { marginTop: 14 }]}>
                <Text style={styles.profileLabel}>API Server</Text>
                <Text style={[styles.profileValue, { fontSize: 11, color: TOKENS.color.textMuted }]}>
                  {getApiBaseUrl()}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={confirmLogout}
              activeOpacity={0.8}
            >
              <Ionicons name="log-out-outline" size={17} color={TOKENS.color.negative} />
              <Text style={styles.logoutBtnText}>{sw ? 'Ondoka (Log Out)' : 'Log Out'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* MODAL 1: ADD NEW PRODUCT (Clean Sheet) */}
      <Modal
        visible={showAddModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowAddModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{sw ? 'Pakia Bidhaa Mpya' : 'Publish New Product'}</Text>
            <TouchableOpacity onPress={() => setShowAddModal(false)}>
              <Ionicons name="close" size={22} color={TOKENS.color.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <View style={[styles.rowGap, { marginBottom: 12 }]}>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                onPress={() => pickProductPhoto(true)}
              >
                <Ionicons name="camera-outline" size={16} color={TOKENS.color.textPrimary} />
                <Text style={styles.outlineBtnText}>{sw ? 'Piga Picha' : 'Camera'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                onPress={() => pickProductPhoto(false)}
              >
                <Ionicons name="images-outline" size={16} color={TOKENS.color.textPrimary} />
                <Text style={styles.outlineBtnText}>
                  {sw ? `Chagua Picha (${prodPhotos.length}/6)` : `Add Photos (${prodPhotos.length}/6)`}
                </Text>
              </TouchableOpacity>
            </View>

            {prodPhotos.length > 0 && (
              <View style={{ marginBottom: 14, gap: 10 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {prodPhotos.map((photo, idx) => (
                    <View key={`${photo.uri}-${idx}`} style={{ position: 'relative' }}>
                      <Image source={{ uri: photo.dataUri }} style={styles.photoThumb} />
                      <TouchableOpacity
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: 'rgba(15,23,42,0.78)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onPress={() => setProdPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Ionicons name="close" size={13} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
                {prodPhotos[0]?.base64 ? (
                  <TouchableOpacity
                    style={styles.outlineBtn}
                    disabled={aiScanning}
                    onPress={handleAiFillFromPhoto}
                  >
                    <Text style={[styles.outlineBtnText, { color: TOKENS.color.accent, textAlign: 'center' }]}>
                      {aiScanning
                        ? sw ? 'AI inachambua...' : 'Scanning with AI...'
                        : sw ? 'Jaza Taarifa kwa AI' : 'AI Fill from First Photo'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            <Text style={styles.miniLabel}>{sw ? 'Jina la Bidhaa *' : 'Product Title *'}</Text>
            <TextInput
              style={styles.input}
              placeholder={sw ? 'Mf. HP EliteBook 840 G11 Ultra 7 16GB 512GB' : 'e.g. HP EliteBook 840 G11 Ultra 7 16GB 512GB'}
              placeholderTextColor={TOKENS.color.textMuted}
              value={prodTitle}
              onChangeText={setProdTitle}
            />

            <Text style={styles.miniLabel}>{sw ? 'Chapa / Brand' : 'Brand'}</Text>
            <TextInput
              style={styles.input}
              placeholder="HP, Apple, Nike..."
              placeholderTextColor={TOKENS.color.textMuted}
              value={prodBrand}
              onChangeText={setProdBrand}
            />

            <Text style={styles.miniLabel}>{sw ? 'Kategoria' : 'Category'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={styles.rowGap}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, prodCategory === c.id && styles.chipActive]}
                    onPress={() => setProdCategory(c.id)}
                  >
                    <Text style={[styles.chipText, prodCategory === c.id && styles.chipTextActive]}>{c.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.miniLabel}>Price (TZS) *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="1950000"
                  placeholderTextColor={TOKENS.color.textMuted}
                  keyboardType="numeric"
                  value={prodPrice}
                  onChangeText={setProdPrice}
                />
              </View>
              <View style={{ width: 92 }}>
                <Text style={styles.miniLabel}>Stock</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={prodStock}
                  onChangeText={setProdStock}
                />
              </View>
            </View>

            <Text style={styles.miniLabel}>{sw ? 'Usafiri (TZS)' : 'Delivery Fee (TZS)'}</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={prodDeliveryFee}
              onChangeText={setProdDeliveryFee}
            />

            <Text style={styles.miniLabel}>{sw ? 'Maelezo & Sifa' : 'Specs & Condition'}</Text>
            <TextInput
              style={[styles.input, { height: 84, textAlignVertical: 'top' }]}
              multiline
              placeholder={sw ? 'Sifa, dhamana, na mahali pa kuchukulia...' : 'Specs, warranty, pickup details...'}
              placeholderTextColor={TOKENS.color.textMuted}
              value={prodDesc}
              onChangeText={setProdDesc}
            />

            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 8 }]} disabled={busy} onPress={handleAddProduct}>
              <Text style={styles.primaryBtnText}>
                {busy ? (sw ? 'Inapakia...' : 'Publishing...') : sw ? 'Chapisha Bidhaa Hewani' : 'Publish Live'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 2: REGISTER / EDIT SHOP (Clean Sheet) */}
      <Modal
        visible={shopModalMode !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShopModalMode(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {shopModalMode === 'edit'
                ? sw ? 'Hariri Wasifu wa Duka' : 'Edit Shop Profile'
                : sw ? 'Sajili Duka Dar es Salaam' : 'Register Dar es Salaam Shop'}
            </Text>
            <TouchableOpacity onPress={() => setShopModalMode(null)}>
              <Ionicons name="close" size={22} color={TOKENS.color.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.miniLabel}>{sw ? 'Jina la Duka *' : 'Shop Name *'}</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Kariakoo Tech Hub"
              placeholderTextColor={TOKENS.color.textMuted}
              value={shopName}
              onChangeText={setShopName}
            />

            <Text style={styles.miniLabel}>{sw ? 'Wilaya' : 'District'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={styles.rowGap}>
                {DISTRICTS.map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.chip, shopDistrict === d && styles.chipActive]}
                    onPress={() => setShopDistrict(d)}
                  >
                    <Text style={[styles.chipText, shopDistrict === d && styles.chipTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={styles.miniLabel}>{sw ? 'Kata / Mtaa' : 'Ward / Street'}</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Kariakoo, Uhuru St"
              placeholderTextColor={TOKENS.color.textMuted}
              value={shopWard}
              onChangeText={setShopWard}
            />

            <Text style={styles.miniLabel}>WhatsApp *</Text>
            <TextInput
              style={styles.input}
              placeholder="+255712345678"
              placeholderTextColor={TOKENS.color.textMuted}
              keyboardType="phone-pad"
              value={shopWhatsapp}
              onChangeText={setShopWhatsapp}
            />

            <Text style={styles.miniLabel}>Instagram</Text>
            <TextInput
              style={styles.input}
              placeholder="@yourshop_tz"
              placeholderTextColor={TOKENS.color.textMuted}
              autoCapitalize="none"
              value={shopInstagram}
              onChangeText={setShopInstagram}
            />

            <Text style={styles.miniLabel}>{sw ? 'Sera ya Kurudisha' : 'Return Policy'}</Text>
            <TextInput
              style={styles.input}
              value={shopReturnPolicy}
              onChangeText={setShopReturnPolicy}
            />

            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 8 }]} disabled={busy} onPress={handleSaveShopProfile}>
              <Text style={styles.primaryBtnText}>
                {busy
                  ? sw ? 'Inahifadhi...' : 'Saving...'
                  : shopModalMode === 'edit'
                    ? sw ? 'Hifadhi Mabadiliko' : 'Save Changes'
                    : sw ? 'Fungua Duka' : 'Create Shop'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: TOKENS.color.bg },
  scroll: { flex: 1 },
  content: { padding: TOKENS.space[4], paddingBottom: TOKENS.space[8] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: TOKENS.color.bg },
  stack: { gap: 14 },

  sectionHeader: { marginBottom: 2 },
  pageTitle: { fontSize: 22, fontWeight: '600', color: TOKENS.color.textPrimary, letterSpacing: -0.3 },
  pageSub: { fontSize: 13, color: TOKENS.color.textSecondary, marginTop: 4, lineHeight: 18 },
  eyebrow: { fontSize: 10, fontWeight: '600', letterSpacing: 1, color: TOKENS.color.accent },
  dot: { width: 7, height: 7, borderRadius: 4 },

  onboardingCard: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.card,
    padding: 24,
    alignItems: 'center',
    marginTop: 24,
  },
  onboardingIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: TOKENS.color.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  onboardingTitle: { fontSize: 20, fontWeight: '600', color: TOKENS.color.textPrimary, textAlign: 'center' },
  onboardingSub: {
    fontSize: 14,
    color: TOKENS.color.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    lineHeight: 20,
  },

  ledgerCard: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.card,
    overflow: 'hidden',
    ...TOKENS.shadow.subtle,
  },
  ledgerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  ledgerShop: { fontSize: 16, fontWeight: '600', color: TOKENS.color.textPrimary, flexShrink: 1 },
  ledgerLocation: { fontSize: 12, color: TOKENS.color.textSecondary, marginTop: 2 },
  ledgerMetrics: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
    backgroundColor: TOKENS.color.bg,
    paddingVertical: 12,
  },
  ledgerCell: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  ledgerDivider: { width: 1, backgroundColor: TOKENS.color.hairline },
  ledgerLabel: { fontSize: 11, color: TOKENS.color.textMuted, fontWeight: '500' },
  ledgerValue: {
    fontSize: 15,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    marginTop: 3,
    fontVariant: TOKENS.type.tabular,
  },

  avatar: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: TOKENS.color.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 14, fontWeight: '600', color: TOKENS.color.accent },
  avatarLg: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: TOKENS.color.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLgText: { fontSize: 18, fontWeight: '600', color: TOKENS.color.accent },
  avatarSm: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmText: { fontSize: 12, fontWeight: '600', color: TOKENS.color.textPrimary },

  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TOKENS.color.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: TOKENS.radius.control,
  },
  addHeaderBtnText: { color: TOKENS.color.white, fontSize: 13, fontWeight: '600' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.input,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 14, color: TOKENS.color.textPrimary },

  card: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.card,
    padding: 16,
  },
  groupCard: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.card,
    overflow: 'hidden',
  },
  groupHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
    backgroundColor: TOKENS.color.bg,
  },
  groupHeaderTitle: { fontSize: 13, fontWeight: '600', color: TOKENS.color.textPrimary },

  emptyCard: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.card,
    padding: 28,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: '600', color: TOKENS.color.textPrimary, marginTop: 4 },
  emptySub: { fontSize: 13, color: TOKENS.color.textSecondary, textAlign: 'center', lineHeight: 18 },

  catalogRow: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  catalogTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  catalogActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: 8,
  },
  stepBtn: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center' },
  stepVal: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    fontVariant: TOKENS.type.tabular,
  },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  ghostBtnText: { fontSize: 12, fontWeight: '500', color: TOKENS.color.textSecondary },

  listThumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: TOKENS.color.raised },
  listThumbPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: TOKENS.color.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
    padding: 10,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.raised,
  },
  photoThumb: { width: 68, height: 68, borderRadius: 10, backgroundColor: TOKENS.color.surface },

  sectionTitle: { fontSize: 15, fontWeight: '600', color: TOKENS.color.textPrimary, marginBottom: 10 },
  helperText: { fontSize: 13, color: TOKENS.color.textSecondary, marginBottom: 12, lineHeight: 18 },
  miniLabel: { fontSize: 12, fontWeight: '500', color: TOKENS.color.textSecondary, marginBottom: 4 },
  itemTitle: { fontSize: 14, fontWeight: '600', color: TOKENS.color.textPrimary, lineHeight: 19 },
  itemMeta: { fontSize: 12, color: TOKENS.color.textSecondary, fontVariant: TOKENS.type.tabular },
  priceText: { fontSize: 14, fontWeight: '600', color: TOKENS.color.textPrimary, fontVariant: TOKENS.type.tabular },
  budgetTag: { fontSize: 12, fontWeight: '600', color: TOKENS.color.textPrimary, fontVariant: TOKENS.type.tabular },
  requestBody: { fontSize: 15, fontWeight: '500', color: TOKENS.color.textPrimary, lineHeight: 21 },

  input: {
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    borderRadius: TOKENS.radius.input,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: TOKENS.color.textPrimary,
    marginBottom: 12,
  },
  twoCol: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },

  primaryBtn: {
    backgroundColor: TOKENS.color.accent,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: TOKENS.radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: TOKENS.color.white, fontSize: 13, fontWeight: '600' },
  outlineBtn: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: TOKENS.radius.control,
    alignItems: 'center',
  },
  outlineBtnText: { color: TOKENS.color.textPrimary, fontSize: 12, fontWeight: '600' },

  chip: {
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  chipActive: { backgroundColor: TOKENS.color.accentSoft, borderColor: TOKENS.color.accent },
  chipText: { fontSize: 12, fontWeight: '500', color: TOKENS.color.textSecondary },
  chipTextActive: { color: TOKENS.color.accent, fontWeight: '600' },

  offerSentBadge: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: TOKENS.color.accentSoft,
    alignSelf: 'flex-start',
  },
  offerSentText: { fontSize: 12, fontWeight: '600', color: TOKENS.color.accent, fontVariant: TOKENS.type.tabular },
  riderStrip: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: TOKENS.color.bg,
    alignSelf: 'flex-start',
  },
  riderText: { fontSize: 12, fontWeight: '500', color: TOKENS.color.textPrimary },

  inlinePanel: {
    marginTop: 12,
    padding: 12,
    backgroundColor: TOKENS.color.bg,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    borderRadius: TOKENS.radius.control,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: TOKENS.radius.control,
    backgroundColor: TOKENS.color.accentSoft,
    marginBottom: 14,
  },
  noticeError: { backgroundColor: 'rgba(220, 38, 38, 0.08)' },
  noticeText: { flex: 1, fontSize: 13, color: TOKENS.color.accent, fontWeight: '500' },
  noticeTextError: { color: TOKENS.color.negative },

  profileShopName: { fontSize: 18, fontWeight: '600', color: TOKENS.color.textPrimary },
  profileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  profileLabel: { fontSize: 13, color: TOKENS.color.textMuted, fontWeight: '500' },
  profileValue: { fontSize: 13, color: TOKENS.color.textPrimary, fontWeight: '600', fontVariant: TOKENS.type.tabular },
  shopSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },

  modalRoot: { flex: 1, backgroundColor: TOKENS.color.bg },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: TOKENS.color.surface,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
  },
  modalTitle: { fontSize: 17, fontWeight: '600', color: TOKENS.color.textPrimary },
  modalBody: { padding: 20, paddingBottom: 48 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: TOKENS.color.surface,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.35)',
    borderRadius: TOKENS.radius.control,
    paddingVertical: 12,
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: TOKENS.color.negative,
  },
});
