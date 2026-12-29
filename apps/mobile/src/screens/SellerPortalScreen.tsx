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
import {
  getCategoryById,
  getCategoryLabel,
  PRODUCT_CATEGORIES,
  SERVICE_CATEGORIES,
  TANZANIA_REGIONS,
  type InstagramConnection,
  type LanguageCode,
  type Order,
  type OrderDispute,
  type ProductListing,
  type ProductRequest,
  type SellerBusinessType,
  type SellerOffer,
  type SellerProfile,
  type SellerWorkLocationType,
  type ServiceBooking,
  type ServiceLocationMode,
  type ServiceMainCategory,
  type ServicePricingModel,
  type ServiceProfession,
  type ShopWorker,
} from '@itafute/shared';
import { getApiBaseUrl, sellerApi, type SellerAnalyticsResponse } from '../api/sellerClient';
import { ServiceProfessionSelector } from '../components/ServiceProfessionSelector';
import { resolveOrderStage, ShopOrderCard } from '../components/ShopOrderCard';
import { TOKENS } from '../theme/tokens';
import { formatAmountInput, formatTzs, parseAmountInput } from '../utils/format';

export type SellerTabKey = 'inventory' | 'requests' | 'sync' | 'orders' | 'profile';
type InventoryFilter = 'all' | 'active' | 'out_of_stock' | 'draft';

interface SellerPortalScreenProps {
  lang: LanguageCode;
  activeTab: SellerTabKey;
  authenticatedSeller?: SellerProfile;
  onSellerUpdated?: (seller: SellerProfile) => void;
  onSignOut?: () => void;
}

const PRICING_MODELS: { id: ServicePricingModel; labelEn: string; labelSw: string; shortEn: string }[] = [
  { id: 'fixed', labelEn: 'Fixed Price', labelSw: 'Bei Kamili', shortEn: 'Fixed' },
  { id: 'starting_from', labelEn: 'Starting From', labelSw: 'Kuanzia', shortEn: 'From' },
  { id: 'hourly', labelEn: 'Per Hour', labelSw: 'Kwa Saa', shortEn: '/hr' },
  { id: 'daily', labelEn: 'Per Day', labelSw: 'Kwa Siku', shortEn: '/day' },
];

const SERVICE_DURATIONS = ['30 min', '1 hr', '2 hrs', 'Half Day', 'Full Day'] as const;

const SERVICE_LOCATION_MODES: { id: ServiceLocationMode; labelEn: string; labelSw: string }[] = [
  { id: 'in_studio', labelEn: 'At Studio / Shop', labelSw: 'Ofisini / Studio' },
  { id: 'mobile_home', labelEn: 'Mobile / Home Visit', labelSw: 'Huduma Nyumbani' },
  { id: 'by_appointment', labelEn: 'By Appointment', labelSw: 'Kwa Miadi' },
  { id: 'project_based', labelEn: 'Project-Based', labelSw: 'Kwa Mradi' },
  { id: 'online', labelEn: 'Online / Remote', labelSw: 'Mtandaoni' },
];

function formatServiceLocationMode(mode?: ServiceLocationMode, sw = false): string {
  const found = SERVICE_LOCATION_MODES.find((m) => m.id === mode);
  if (!found) return sw ? 'Ofisini / Studio' : 'At Studio';
  return sw ? found.labelSw : found.labelEn;
}

function formatPricingSuffix(model?: ServicePricingModel): string {
  if (model === 'hourly') return ' /hr';
  if (model === 'daily') return ' /day';
  return '';
}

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
  onSellerUpdated,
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
  const [sellerDisputes, setSellerDisputes] = useState<OrderDispute[]>([]);
  const [orderTabFilter, setOrderTabFilter] = useState<'all' | 'pending' | 'due_soon' | 'dispatched' | 'disputes'>('all');
  const [workerPanelOpen, setWorkerPanelOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState('');
  const [newWorkerPhone, setNewWorkerPhone] = useState('');
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [bookingQuotes, setBookingQuotes] = useState<Record<string, string>>({});
  const [bookingNotes, setBookingNotes] = useState<Record<string, string>>({});
  const [analytics, setAnalytics] = useState<SellerAnalyticsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiScanning, setAiScanning] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  // Register / Edit shop fields
  const [shopName, setShopName] = useState('');
  const [shopBusinessType, setShopBusinessType] = useState<SellerBusinessType>('product');
  const [shopDistrict, setShopDistrict] = useState<string>('Dar es Salaam');
  const [shopDistrictName, setShopDistrictName] = useState('');
  const [shopWard, setShopWard] = useState('');
  const [shopAreasCovered, setShopAreasCovered] = useState('');
  const [shopProfessionIds, setShopProfessionIds] = useState<string[]>([]);
  const [shopBio, setShopBio] = useState('');
  const [shopStartingPrice, setShopStartingPrice] = useState('');
  const [shopWhatsapp, setShopWhatsapp] = useState('');
  const [shopInstagram, setShopInstagram] = useState('');
  const [shopReturnPolicy, setShopReturnPolicy] = useState('7-day exchange for unused items with receipt');

  // Inventory search, category section filter & inline edit
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<InventoryFilter>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editImages, setEditImages] = useState<string[]>([]);

  // Add product / service modal + Camera/Gallery photo
  const [showAddModal, setShowAddModal] = useState(false);
  const [serviceAddMode, setServiceAddMode] = useState<'package' | 'new_service'>('package');
  const [prodTitle, setProdTitle] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodCategory, setProdCategory] = useState('electronics');
  const [prodPrice, setProdPrice] = useState('');
  const [prodStock, setProdStock] = useState('3');
  const [prodDeliveryFee, setProdDeliveryFee] = useState('5,000');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPhotos, setProdPhotos] = useState<Array<{ uri: string; dataUri: string; base64?: string }>>([]);

  // Service-specific publish fields
  const [svcPricingModel, setSvcPricingModel] = useState<ServicePricingModel>('fixed');
  const [svcDuration, setSvcDuration] = useState<string>('1 hr');
  const [svcLocationMode, setSvcLocationMode] = useState<ServiceLocationMode>('in_studio');
  const [svcAvailability, setSvcAvailability] = useState('Mon–Sat, 9:00 AM – 6:00 PM');

  // Send offer fields
  const [offerReqId, setOfferReqId] = useState<string | null>(null);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerDelivery, setOfferDelivery] = useState('5,000');
  const [offerEta, setOfferEta] = useState('60');

  const [shopYearsExp, setShopYearsExp] = useState('');
  const [shopAvailabilityHours, setShopAvailabilityHours] = useState('');
  const [newClientInput, setNewClientInput] = useState('');
  const [serviceMainCats, setServiceMainCats] = useState<ServiceMainCategory[]>([]);
  const [serviceProfs, setServiceProfs] = useState<ServiceProfession[]>([]);

  // Instagram & Website sync fields
  const [igCaption, setIgCaption] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [draftStocks, setDraftStocks] = useState<Record<string, string>>({});
  const [storeUrl, setStoreUrl] = useState('');

  const selectedSeller = loggedOut ? null : (sellers.find((s) => s.id === selectedSellerId) ?? null);
  const isServiceProvider = selectedSeller?.businessType === 'service';
  const activeCategories = isServiceProvider ? SERVICE_CATEGORIES : PRODUCT_CATEGORIES;
  const registeredProfessions = useMemo(() => {
    if (!selectedSeller || !isServiceProvider) return [] as ServiceProfession[];
    const ids = new Set(selectedSeller.professionIds ?? []);
    return serviceProfs.filter((p) => ids.has(p.id));
  }, [selectedSeller, isServiceProvider, serviceProfs]);

  const registeredServiceCategoryIds = useMemo(() => {
    if (!selectedSeller) return [] as string[];
    const ids = new Set<string>(selectedSeller.mainCategoryIds ?? []);
    for (const p of registeredProfessions) {
      if (p.mainCategoryId) ids.add(p.mainCategoryId);
    }
    if (ids.size === 0) {
      for (const l of listings) {
        if (l.vertical === 'service' && l.categoryId) ids.add(l.categoryId);
      }
    }
    return Array.from(ids);
  }, [selectedSeller, registeredProfessions, listings]);

  const resolveServiceCatLabel = useCallback(
    (catId: string): string => {
      const dirCat = serviceMainCats.find((c) => c.id === catId);
      if (dirCat) return sw ? dirCat.nameSw : dirCat.nameEn;
      return getCategoryLabel(catId, lang);
    },
    [serviceMainCats, sw, lang],
  );

  const allDirectoryServiceOptions = useMemo(() => {
    if (serviceMainCats.length > 0) {
      return serviceMainCats.map((c) => ({
        id: c.id,
        labelEn: c.nameEn,
        labelSw: c.nameSw,
      }));
    }
    return SERVICE_CATEGORIES.map((c) => ({
      id: c.id,
      labelEn: c.labelEn,
      labelSw: c.labelSw,
    }));
  }, [serviceMainCats]);

  const industryMatchedCategories = useMemo(() => {
    if (!isServiceProvider) return activeCategories;
    if (registeredServiceCategoryIds.length === 0) return allDirectoryServiceOptions;
    const matched = registeredServiceCategoryIds.map((id) => {
      const dir = serviceMainCats.find((c) => c.id === id);
      if (dir) return { id: dir.id, labelEn: dir.nameEn, labelSw: dir.nameSw };
      const shared = SERVICE_CATEGORIES.find((c) => c.id === id);
      if (shared) return { id: shared.id, labelEn: shared.labelEn, labelSw: shared.labelSw };
      return { id, labelEn: resolveServiceCatLabel(id), labelSw: resolveServiceCatLabel(id) };
    });
    return matched;
  }, [isServiceProvider, activeCategories, registeredServiceCategoryIds, allDirectoryServiceOptions, serviceMainCats, resolveServiceCatLabel]);

  const themeAccent = isServiceProvider ? '#6D28D9' : TOKENS.color.accent;
  const themeAccentSoft = isServiceProvider ? '#F5F3FF' : TOKENS.color.accentSoft;

  function openAddModalForCategory(categoryId?: string, mode: 'package' | 'new_service' = 'package') {
    const pool =
      isServiceProvider && mode === 'package'
        ? industryMatchedCategories
        : isServiceProvider && mode === 'new_service'
          ? allDirectoryServiceOptions.filter((c) => !registeredServiceCategoryIds.includes(c.id))
          : activeCategories;
    const effectivePool = pool.length > 0 ? pool : allDirectoryServiceOptions;
    const defaultCat = categoryId && effectivePool.some((c) => c.id === categoryId)
      ? categoryId
      : effectivePool[0].id;
    setServiceAddMode(mode);
    setProdCategory(defaultCat);
    setShowAddModal(true);
  }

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
      const [listRes, draftRes, reqRes, offerRes, ordRes, bkgRes, statRes, igRes, dspRes] = await Promise.all([
        sellerApi.listSellerListings(sellerId),
        sellerApi.listInstagramDrafts(sellerId),
        sellerApi.listRequests(),
        sellerApi.listSellerOffers(sellerId),
        sellerApi.listOrders(sellerId),
        sellerApi.listSellerBookings(sellerId).catch(() => ({ bookings: [] as ServiceBooking[] })),
        sellerApi.getSellerAnalytics(sellerId),
        sellerApi.getInstagramStatus(sellerId).catch(() => ({ connection: null, mediaItems: [] })),
        sellerApi.listSellerDisputes(sellerId).catch(() => ({ disputes: [] as OrderDispute[] })),
      ]);
      setListings(listRes.listings);
      setDrafts(draftRes.drafts);
      setIgConnection(igRes.connection);
      setRequests(reqRes.requests);
      setSentOffers(offerRes.offers);
      setOrders(ordRes.orders.filter((o) => o.sellerId === sellerId));
      setSellerDisputes(dspRes.disputes);
      setBookings(bkgRes.bookings);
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
    sellerApi
      .getServiceDirectory()
      .then((res) => {
        setServiceMainCats(res.mainCategories);
        setServiceProfs(res.professions);
      })
      .catch(() => {});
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
      if (selectedCategoryFilter !== 'all' && item.categoryId !== selectedCategoryFilter) return false;
      if (q && !item.title.toLowerCase().includes(q) && !(item.brand ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [listings, invFilter, invSearch, selectedCategoryFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of listings) {
      const cid = item.categoryId || 'general';
      counts[cid] = (counts[cid] ?? 0) + 1;
    }
    return counts;
  }, [listings]);

  const groupedListings = useMemo(() => {
    const map = new Map<string, ProductListing[]>();
    for (const item of filteredListings) {
      const cid = item.categoryId || (isServiceProvider ? 'other_services' : 'general');
      const arr = map.get(cid) ?? [];
      arr.push(item);
      map.set(cid, arr);
    }
    // Order sections using activeCategories order first, then any custom/legacy categories
    const ordered: { categoryId: string; icon: string; items: ProductListing[] }[] = [];
    for (const cat of activeCategories) {
      const items = map.get(cat.id);
      if (items && items.length > 0) {
        ordered.push({ categoryId: cat.id, icon: cat.icon, items });
        map.delete(cat.id);
      }
    }
    for (const [categoryId, items] of map.entries()) {
      ordered.push({ categoryId, icon: isServiceProvider ? 'briefcase-outline' : 'cube-outline', items });
    }
    return ordered;
  }, [filteredListings, activeCategories, isServiceProvider]);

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
    setShopBusinessType(isServiceProvider ? 'service' : 'product');
    setShopDistrict('Dar es Salaam');
    setShopDistrictName('');
    setShopWard('');
    setShopAreasCovered('');
    setShopProfessionIds([]);
    setShopBio('');
    setShopStartingPrice('');
    setShopYearsExp('');
    setShopAvailabilityHours('');
    setShopWhatsapp('');
    setShopInstagram('');
    setShopReturnPolicy('7-day exchange for unused items with receipt');
    setShopModalMode('register');
  }

  function openEditModal() {
    if (!selectedSeller) return;
    setShopName(selectedSeller.shopName);
    setShopBusinessType(selectedSeller.businessType ?? 'product');
    setShopDistrict(selectedSeller.region || selectedSeller.district);
    setShopDistrictName(selectedSeller.districtName ?? '');
    setShopWard(selectedSeller.ward ?? '');
    setShopAreasCovered((selectedSeller.areasCovered ?? []).join(', '));
    setShopProfessionIds(selectedSeller.professionIds ?? []);
    setShopBio(selectedSeller.bio ?? '');
    setShopStartingPrice(selectedSeller.startingPriceTzs ? formatAmountInput(selectedSeller.startingPriceTzs) : '');
    setShopYearsExp(selectedSeller.yearsExperience ? String(selectedSeller.yearsExperience) : '');
    setShopAvailabilityHours(selectedSeller.availabilityHours ?? '');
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
    const areasArr = shopAreasCovered
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    const startingPriceNum = parseAmountInput(shopStartingPrice) || undefined;
    const yearsExpNum = Number(shopYearsExp.replace(/[^\d]/g, '')) || undefined;
    setBusy(true);
    setNotice(null);
    try {
      if (shopModalMode === 'edit' && selectedSeller) {
        const res = await sellerApi.updateSeller(selectedSeller.id, {
          shopName: shopName.trim(),
          businessType: shopBusinessType,
          region: shopDistrict,
          district: shopDistrict,
          districtName: shopDistrictName.trim() || undefined,
          ward: shopWard.trim() || undefined,
          whatsappNumber: shopWhatsapp.trim(),
          instagramHandle: shopInstagram.trim() || undefined,
          returnPolicy: shopReturnPolicy.trim() || undefined,
          bio: shopBio.trim() || undefined,
          yearsExperience: yearsExpNum,
          availabilityHours: shopAvailabilityHours.trim() || undefined,
          ...(shopBusinessType === 'service'
            ? {
                professionIds: shopProfessionIds,
                areasCovered: areasArr,
                startingPriceTzs: startingPriceNum,
              }
            : {}),
        });
        setShopModalMode(null);
        setSellers((prev) => prev.map((s) => (s.id === res.seller.id ? res.seller : s)));
        onSellerUpdated?.(res.seller);
        setSelectedCategoryFilter('all');
        setNotice({ kind: 'info', text: sw ? 'Taarifa za biashara zimesasishwa.' : 'Business profile updated.' });
      } else {
        const res = await sellerApi.registerSeller({
          shopName: shopName.trim(),
          businessType: shopBusinessType,
          region: shopDistrict,
          district: shopDistrict,
          districtName: shopDistrictName.trim() || undefined,
          ward: shopWard.trim() || undefined,
          whatsappNumber: shopWhatsapp.trim(),
          instagramHandle: shopInstagram.trim() || undefined,
          returnPolicy: shopReturnPolicy.trim() || undefined,
          ...(shopBusinessType === 'service'
            ? {
                professionIds: shopProfessionIds,
                areasCovered: areasArr,
                bio: shopBio.trim() || undefined,
                startingPriceTzs: startingPriceNum,
              }
            : {}),
        });
        setShopModalMode(null);
        await loadSellers();
        setSelectedSellerId(res.seller.id);
        setLoggedOut(false);
        setNotice({
          kind: 'info',
          text: sw ? `Biashara "${res.seller.shopName}" imesajiliwa.` : `"${res.seller.shopName}" is ready.`,
        });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Shop save failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handlePickStorefrontImage(field: 'coverImageUrl' | 'avatarUrl') {
    if (!selectedSeller) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.65,
        base64: true,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const dataUri = asset.base64
        ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`
        : asset.uri;
      setBusy(true);
      const updated = await sellerApi.updateSeller(selectedSeller.id, { [field]: dataUri });
      setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
      onSellerUpdated?.(updated.seller);
      setNotice({
        kind: 'info',
        text: field === 'coverImageUrl'
          ? sw ? 'Picha ya jalada imesasishwa.' : 'Storefront cover photo updated.'
          : sw ? 'Nembo ya biashara imesasishwa.' : 'Storefront logo updated.',
      });
    } catch {
      setNotice({ kind: 'error', text: sw ? 'Imeshindwa kupakia picha.' : 'Failed to upload image.' });
    } finally {
      setBusy(false);
    }
  }

  async function handlePickPortfolioPhoto() {
    if (!selectedSeller) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.65,
        base64: true,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const dataUri = asset.base64
        ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`
        : asset.uri;
      const next = [...(selectedSeller.portfolioImageUrls ?? []), dataUri];
      setBusy(true);
      const updated = await sellerApi.updateSeller(selectedSeller.id, { portfolioImageUrls: next });
      setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
      onSellerUpdated?.(updated.seller);
      setNotice({ kind: 'info', text: sw ? 'Picha ya kazi imeongezwa.' : 'Portfolio photo added.' });
    } catch {
      setNotice({ kind: 'error', text: sw ? 'Imeshindwa kuongeza picha.' : 'Could not add portfolio photo.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePortfolioPhoto(index: number) {
    if (!selectedSeller) return;
    const next = (selectedSeller.portfolioImageUrls ?? []).filter((_, i) => i !== index);
    setBusy(true);
    try {
      const updated = await sellerApi.updateSeller(selectedSeller.id, { portfolioImageUrls: next });
      setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
      onSellerUpdated?.(updated.seller);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddNotableClient() {
    if (!selectedSeller || !newClientInput.trim()) return;
    const clean = newClientInput.trim();
    const existing = selectedSeller.notableClients ?? [];
    if (existing.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setNewClientInput('');
      return;
    }
    const next = [...existing, clean];
    setBusy(true);
    try {
      const updated = await sellerApi.updateSeller(selectedSeller.id, { notableClients: next });
      setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
      onSellerUpdated?.(updated.seller);
      setNewClientInput('');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveNotableClient(client: string) {
    if (!selectedSeller) return;
    const next = (selectedSeller.notableClients ?? []).filter((c) => c !== client);
    setBusy(true);
    try {
      const updated = await sellerApi.updateSeller(selectedSeller.id, { notableClients: next });
      setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
      onSellerUpdated?.(updated.seller);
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
        if (activeCategories.some((c) => c.id === res.brief?.category)) {
          setProdCategory(res.brief.category);
        }
        if (res.brief.priceMinTzs > 0) setProdPrice(formatAmountInput(res.brief.priceMinTzs));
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
    const parsedProdPrice = parseAmountInput(prodPrice);
    if (!selectedSellerId || !prodTitle.trim() || !parsedProdPrice) {
      setNotice({
        kind: 'error',
        text: isServiceProvider
          ? sw
            ? 'Weka jina la huduma na bei (TZS).'
            : 'Enter service title and rate (TZS).'
          : sw
            ? 'Weka jina la bidhaa na bei (TZS).'
            : 'Enter product title and TZS price.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await sellerApi.createListing({
        sellerId: selectedSellerId,
        title: prodTitle.trim(),
        brand: isServiceProvider ? undefined : prodBrand.trim() || undefined,
        categoryId: prodCategory,
        vertical: isServiceProvider ? 'service' : 'product',
        basePriceTzs: parseAmountInput(prodPrice),
        stockQty: isServiceProvider ? 1 : Math.max(1, Number(prodStock) || 1),
        deliveryFeeTzs: isServiceProvider ? 0 : Math.max(0, parseAmountInput(prodDeliveryFee)),
        description: prodDesc.trim(),
        imageUrls: prodPhotos.map((p) => p.dataUri),
        ...(isServiceProvider
          ? {
              pricingModel: svcPricingModel,
              serviceDuration: svcDuration,
              serviceLocationMode: svcLocationMode,
              availabilityNote: svcAvailability.trim() || undefined,
            }
          : {}),
      });
      if (
        isServiceProvider &&
        serviceAddMode === 'new_service' &&
        selectedSeller &&
        !registeredServiceCategoryIds.includes(prodCategory)
      ) {
        const nextCats = [...registeredServiceCategoryIds, prodCategory];
        const updated = await sellerApi.updateSeller(selectedSeller.id, { mainCategoryIds: nextCats });
        setSellers((prev) => prev.map((s) => (s.id === updated.seller.id ? updated.seller : s)));
        onSellerUpdated?.(updated.seller);
      }
      setProdTitle('');
      setProdBrand('');
      setProdPrice('');
      setProdDesc('');
      setProdPhotos([]);
      setShowAddModal(false);
      await loadWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text: isServiceProvider
          ? sw
            ? 'Huduma imepakiwa hewani.'
            : 'Service published live to ITAFUTE.'
          : sw
            ? 'Bidhaa imepakiwa hewani.'
            : 'Product published live to ITAFUTE.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to publish listing.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleServiceAvailability(item: ProductListing) {
    const nextStatus = item.status === 'active' ? 'out_of_stock' : 'active';
    await sellerApi.updateListing(item.id, { status: nextStatus });
    await loadWorkspace(selectedSellerId);
  }

  async function handleQuickStockStep(item: ProductListing, delta: number) {
    const nextStock = Math.max(0, item.stockQty + delta);
    await sellerApi.updateListing(item.id, {
      stockQty: nextStock,
      status: nextStock === 0 ? 'out_of_stock' : 'active',
    });
    await loadWorkspace(selectedSellerId);
  }

  function openEditingListing(item: ProductListing) {
    setEditingListingId(item.id);
    setEditTitle(item.title);
    setEditPrice(formatAmountInput(item.basePriceTzs));
    setEditStock(String(item.stockQty));
    setEditImages([...(item.imageUrls ?? [])]);
  }

  async function pickEditListingPhoto(opts: { fromCamera?: boolean; replaceIndex?: number }) {
    const fromCamera = Boolean(opts.fromCamera);
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setNotice({
        kind: 'error',
        text: sw
          ? 'Ruhusu kamera/picha kwenye simu yako.'
          : 'Camera or photo library permission is required.',
      });
      return;
    }

    const isSingleReplace = typeof opts.replaceIndex === 'number';
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: isSingleReplace,
          quality: 0.48,
          base64: true,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: isSingleReplace,
          allowsMultipleSelection: !isSingleReplace,
          selectionLimit: isSingleReplace ? 1 : 6,
          quality: 0.48,
          base64: true,
        });

    if (result.canceled || !result.assets?.length) return;

    const pickedUris: string[] = [];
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
      if (dataUri) pickedUris.push(dataUri);
    }

    if (pickedUris.length === 0) return;

    if (typeof opts.replaceIndex === 'number') {
      const targetIdx = opts.replaceIndex;
      setEditImages((prev) => {
        if (prev.length === 0) return [pickedUris[0]];
        const copy = [...prev];
        copy[Math.min(targetIdx, copy.length - 1)] = pickedUris[0];
        return copy;
      });
    } else {
      setEditImages((prev) => [...prev, ...pickedUris].slice(0, 6));
    }
  }

  async function handleSaveInlineEdit(item: ProductListing) {
    const p = parseAmountInput(editPrice);
    const s = Math.max(0, Number(editStock));
    if (!p || p <= 0) return;
    setBusy(true);
    try {
      const isServiceItem = isServiceProvider || item.vertical === 'service';
      await sellerApi.updateListing(item.id, {
        title: editTitle.trim() || item.title,
        basePriceTzs: p,
        stockQty: isServiceItem ? Math.max(1, item.stockQty) : s,
        imageUrls: editImages,
        ...(isServiceItem ? {} : { status: s === 0 ? 'out_of_stock' : 'active' }),
      });
      setEditingListingId(null);
      await loadWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text: sw ? 'Bidhaa na picha zimesasishwa.' : 'Product details and photos updated.',
      });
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
    const parsedOfferPrice = parseAmountInput(offerPrice);
    if (!selectedSellerId || !parsedOfferPrice) return;
    setBusy(true);
    setNotice(null);
    try {
      await sellerApi.submitRequestOffer(requestId, {
        sellerId: selectedSellerId,
        offeredPriceTzs: parsedOfferPrice,
        deliveryFeeTzs: Math.max(0, parseAmountInput(offerDelivery)),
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
      setDraftPrices((p) => ({ ...p, [res.draft.id]: formatAmountInput(res.draft.basePriceTzs) }));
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
    const priceTzs = draftPrices[draft.id] !== undefined ? parseAmountInput(draftPrices[draft.id]) : draft.basePriceTzs;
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

  async function handleProviderBookingAction(
    bkg: ServiceBooking,
    nextStatus: 'confirmed' | 'completed' | 'cancelled',
  ) {
    setBusy(true);
    try {
      const quoteNum = Number((bookingQuotes[bkg.id] ?? '').replace(/[^\d]/g, ''));
      const noteText = (bookingNotes[bkg.id] ?? '').trim();
      await sellerApi.updateBookingStatus(bkg.id, {
        status: nextStatus,
        ...(quoteNum > 0 ? { quotedPriceTzs: quoteNum } : {}),
        ...(noteText ? { providerNote: noteText } : {}),
      });
      await loadWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text:
          nextStatus === 'confirmed'
            ? sw ? 'Miadi imethibitishwa na mteja amearifiwa.' : 'Appointment confirmed & client notified.'
            : nextStatus === 'completed'
              ? sw ? 'Huduma imekamilika!' : 'Appointment marked completed.'
              : sw ? 'Miadi imeghairiwa.' : 'Appointment cancelled.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Booking update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddShopWorker() {
    if (!selectedSeller || !newWorkerName.trim()) return;
    setBusy(true);
    try {
      const res = await sellerApi.addShopWorker(selectedSeller.id, {
        name: newWorkerName.trim(),
        phone: newWorkerPhone.trim() || undefined,
      });
      setSellers((prev) =>
        prev.map((s) => (s.id === selectedSeller.id ? { ...s, workers: res.workers } : s)),
      );
      setNewWorkerName('');
      setNewWorkerPhone('');
      setNotice({ kind: 'info', text: sw ? 'Mfanyakazi ameongezwa.' : 'Shop staff added.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Could not add staff.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveShopWorker(worker: ShopWorker) {
    if (!selectedSeller) return;
    setBusy(true);
    try {
      const res = await sellerApi.removeShopWorker(selectedSeller.id, worker.id);
      setSellers((prev) =>
        prev.map((s) => (s.id === selectedSeller.id ? { ...s, workers: res.workers } : s)),
      );
    } finally {
      setBusy(false);
    }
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
              <Text style={styles.primaryBtnText}>{sw ? 'Sajili Biashara Mpya' : 'Register Seller'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* TAB 1: SHOP & INVENTORY (OR SERVICES STUDIO) */}
        {selectedSeller && activeTab === 'inventory' && (
          <View style={styles.stack}>
            {/* Editorial Business Ledger Card */}
            <View style={styles.ledgerCard}>
              <View style={styles.ledgerTop}>
                <View style={[styles.avatar, { backgroundColor: themeAccentSoft }]}>
                  <Text style={[styles.avatarText, { color: themeAccent }]}>{getInitials(selectedSeller.shopName)}</Text>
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
                  <View style={[styles.rowGap, { marginTop: 3, flexWrap: 'wrap' }]}>
                    <View style={[styles.businessTypeBadge, { backgroundColor: themeAccentSoft }]}>
                      <Ionicons
                        name={isServiceProvider ? 'briefcase-outline' : 'bag-handle-outline'}
                        size={11}
                        color={themeAccent}
                      />
                      <Text style={[styles.businessTypeBadgeText, { color: themeAccent }]}>
                        {isServiceProvider
                          ? sw ? 'Mtoa Huduma' : 'Service Provider'
                          : sw ? 'Duka la Bidhaa' : 'Product Shop'}
                      </Text>
                    </View>
                    <Text style={styles.ledgerLocation}>
                      {selectedSeller.ward ? `${selectedSeller.ward}, ` : ''}
                      {selectedSeller.district}
                    </Text>
                  </View>
                </View>
                {!isServiceProvider ? (
                  <TouchableOpacity
                    style={[styles.addHeaderBtn, { backgroundColor: themeAccent }]}
                    onPress={() => openAddModalForCategory(selectedCategoryFilter === 'all' ? undefined : selectedCategoryFilter)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="add" size={16} color={TOKENS.color.white} />
                    <Text style={styles.addHeaderBtnText}>{sw ? 'Bidhaa' : 'Product'}</Text>
                  </TouchableOpacity>
                ) : null}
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
                  <Text style={styles.ledgerLabel}>
                    {isServiceProvider ? (sw ? 'Huduma' : 'Services') : sw ? 'Bidhaa' : 'Active'}
                  </Text>
                  <Text style={styles.ledgerValue}>{analytics?.activeListings ?? 0}</Text>
                </View>
                <View style={styles.ledgerDivider} />
                <View style={styles.ledgerCell}>
                  <Text style={styles.ledgerLabel}>
                    {isServiceProvider ? (sw ? 'Kategoria' : 'Categories') : sw ? 'Maombi' : 'Requests'}
                  </Text>
                  <Text style={styles.ledgerValue}>
                    {isServiceProvider ? Object.keys(categoryCounts).length : (analytics?.openBuyerRequests ?? 0)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Search & Status Filter Bar */}
            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={16} color={TOKENS.color.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={
                  isServiceProvider
                    ? sw ? 'Tafuta huduma zako...' : 'Search your services...'
                    : sw ? 'Tafuta kwenye stoo yako...' : 'Search your inventory...'
                }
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

            {/* Category Section Filter Pills */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={[
                    styles.chip,
                    selectedCategoryFilter === 'all' && { backgroundColor: themeAccent, borderColor: themeAccent },
                  ]}
                  onPress={() => setSelectedCategoryFilter('all')}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedCategoryFilter === 'all' && { color: '#FFFFFF', fontWeight: '700' },
                    ]}
                  >
                    {isServiceProvider
                      ? `${sw ? 'Huduma Zote' : 'All Services'} (${listings.length})`
                      : `${sw ? 'Bidhaa Zote' : 'All Products'} (${listings.length})`}
                  </Text>
                </TouchableOpacity>
                {(isServiceProvider ? industryMatchedCategories : activeCategories).map((cat) => {
                  const count = categoryCounts[cat.id] ?? 0;
                  const active = selectedCategoryFilter === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={[
                        styles.chip,
                        active && { backgroundColor: themeAccent, borderColor: themeAccent },
                      ]}
                      onPress={() => setSelectedCategoryFilter(cat.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && { color: '#FFFFFF', fontWeight: '700' },
                        ]}
                      >
                        {sw ? cat.labelSw : cat.labelEn}
                        {count > 0 ? ` (${count})` : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Status Filter Chips */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rowGap}>
                {(
                  [
                    ['all', sw ? 'Hali Zote' : 'All Status'],
                    ['active', isServiceProvider ? (sw ? 'Inapatikana' : 'Available') : sw ? 'Hewani' : 'Active'],
                    ['out_of_stock', isServiceProvider ? (sw ? 'Imesitishwa' : 'Paused') : sw ? 'Zimeisha' : 'Out of Stock'],
                    ['draft', sw ? 'Rasimu' : 'Draft'],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.chip,
                      invFilter === key && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                    ]}
                    onPress={() => setInvFilter(key)}
                  >
                    <Text style={[styles.chipText, invFilter === key && { color: themeAccent, fontWeight: '600' }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* Categorized Sections List */}
            {groupedListings.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons
                  name={isServiceProvider ? 'briefcase-outline' : 'cube-outline'}
                  size={26}
                  color={TOKENS.color.textMuted}
                />
                <Text style={styles.emptyTitle}>
                  {listings.length === 0
                    ? isServiceProvider
                      ? sw ? 'Hujapakia huduma bado' : 'No services published yet'
                      : sw ? 'Stoo yako iko tupu' : 'Your catalog is empty'
                    : isServiceProvider
                      ? sw ? 'Hakuna huduma katika kategoria hii' : 'No services in this category'
                      : sw ? 'Hakuna bidhaa katika kategoria hii' : 'No matching products in this category'}
                </Text>
                <Text style={styles.emptySub}>
                  {isServiceProvider
                    ? sw
                      ? 'Ongeza huduma zako kwa kategoria (mf. Saluni, Picha, Ufundi) pamoja na bei na muda.'
                      : 'Organize your services by category with transparent pricing, duration, and studio/home-visit options.'
                    : sw
                      ? 'Piga picha ya bidhaa na uipange kwenye kategoria yake au tumia Sync ya Instagram.'
                      : 'Snap product photos and organize your catalog into clear categories for shoppers.'}
                </Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { marginTop: 8, backgroundColor: themeAccent }]}
                  onPress={() => openAddModalForCategory(selectedCategoryFilter === 'all' ? undefined : selectedCategoryFilter, 'package')}
                >
                  <Text style={styles.primaryBtnText}>
                    {isServiceProvider
                      ? sw ? '+ Ongeza Kifurushi cha Huduma' : '+ Add Service Package'
                      : sw ? '+ Pakia Bidhaa' : '+ Publish Product'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              groupedListings.map((section) => (
                <View key={section.categoryId} style={styles.groupCard}>
                  {/* Category Section Header */}
                  <View style={styles.catSectionHeader}>
                    <View style={styles.catSectionLeft}>
                      {(() => {
                        const catMeta = getCategoryById(section.categoryId);
                        return (
                          <View style={[styles.catSectionIcon, { backgroundColor: catMeta?.bg ?? themeAccentSoft, overflow: 'hidden' }]}>
                            {catMeta?.imageUrl ? (
                              <Image
                                source={{ uri: catMeta.imageUrl }}
                                style={{ width: 28, height: 28, borderRadius: 8 }}
                                resizeMode="cover"
                              />
                            ) : (
                              <Ionicons
                                name={section.icon as keyof typeof Ionicons.glyphMap}
                                size={15}
                                color={themeAccent}
                              />
                            )}
                          </View>
                        );
                      })()}
                      <Text style={styles.catSectionTitle}>
                        {isServiceProvider ? resolveServiceCatLabel(section.categoryId) : getCategoryLabel(section.categoryId, lang)}
                      </Text>
                      <View style={styles.catCountPill}>
                        <Text style={styles.catCountText}>{section.items.length}</Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.catAddMiniBtn, { borderColor: themeAccent }]}
                      onPress={() => openAddModalForCategory(section.categoryId, isServiceProvider ? 'new_service' : 'package')}
                    >
                      <Ionicons name="add" size={13} color={themeAccent} />
                      <Text style={[styles.catAddMiniText, { color: themeAccent }]}>
                        {isServiceProvider ? (sw ? 'Huduma' : 'Add Service') : sw ? 'Ongeza' : 'Add'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {section.items.map((item, idx) => {
                    const isEditing = editingListingId === item.id;
                    const isActive = item.status === 'active';
                    const isServiceItem = isServiceProvider || item.vertical === 'service';
                    return (
                      <View key={item.id} style={[styles.catalogRow, idx === 0 && { borderTopWidth: 0 }]}>
                        <View style={styles.catalogTop}>
                          <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() => {
                              if (!isEditing) openEditingListing(item);
                            }}
                            style={{ position: 'relative' }}
                          >
                            {item.imageUrls[0] ? (
                              <Image source={{ uri: item.imageUrls[0] }} style={styles.listThumb} />
                            ) : (
                              <View style={[styles.listThumbPlaceholder, isServiceItem && { backgroundColor: '#F5F3FF' }]}>
                                <Ionicons
                                  name={isServiceItem ? 'briefcase-outline' : 'cube-outline'}
                                  size={20}
                                  color={isServiceItem ? '#6D28D9' : TOKENS.color.textMuted}
                                />
                              </View>
                            )}
                            <View style={styles.thumbEditBadge}>
                              <Ionicons name="camera" size={10} color="#FFFFFF" />
                            </View>
                          </TouchableOpacity>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                            <View style={[styles.rowGap, { marginTop: 4 }]}>
                              <View style={[styles.dot, { backgroundColor: isActive ? TOKENS.color.positive : TOKENS.color.textMuted }]} />
                              <Text style={styles.itemMeta}>
                                {isServiceItem
                                  ? isActive
                                    ? sw ? 'Inapatikana' : 'Available'
                                    : sw ? 'Imesitishwa' : 'Paused'
                                  : isActive
                                    ? sw ? 'Hewani' : 'Live'
                                    : item.status.replace('_', ' ')}
                                {item.brand && !isServiceItem ? ` · ${item.brand}` : ''}
                              </Text>
                            </View>
                            {isServiceItem && (
                              <View style={styles.serviceBadgeRow}>
                                {item.serviceDuration ? (
                                  <View style={styles.serviceMetaBadge}>
                                    <Ionicons name="time-outline" size={11} color="#6D28D9" />
                                    <Text style={styles.serviceMetaText}>{item.serviceDuration}</Text>
                                  </View>
                                ) : null}
                                {item.serviceLocationMode ? (
                                  <View style={styles.serviceMetaBadge}>
                                    <Ionicons name="location-outline" size={11} color="#6D28D9" />
                                    <Text style={styles.serviceMetaText}>
                                      {formatServiceLocationMode(item.serviceLocationMode, sw)}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            )}
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            {isServiceItem && item.pricingModel === 'starting_from' ? (
                              <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '600' }}>
                                {sw ? 'Kuanzia' : 'From'}
                              </Text>
                            ) : null}
                            <Text style={styles.priceText}>
                              {formatTzs(item.basePriceTzs)}
                              {isServiceItem ? formatPricingSuffix(item.pricingModel) : ''}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.catalogActions}>
                          {isServiceItem ? (
                            <TouchableOpacity
                              style={[
                                styles.availToggleBtn,
                                isActive ? styles.availToggleActive : styles.availTogglePaused,
                              ]}
                              onPress={() => handleToggleServiceAvailability(item)}
                            >
                              <Ionicons
                                name={isActive ? 'checkmark-circle' : 'pause-circle'}
                                size={14}
                                color={isActive ? '#059669' : '#64748B'}
                              />
                              <Text
                                style={[
                                  styles.availToggleText,
                                  { color: isActive ? '#059669' : '#64748B' },
                                ]}
                              >
                                {isActive
                                  ? sw ? 'Inapatikana' : 'Available'
                                  : sw ? 'Imesitishwa' : 'Paused'}
                              </Text>
                            </TouchableOpacity>
                          ) : (
                            <View style={styles.stepper}>
                              <TouchableOpacity style={styles.stepBtn} onPress={() => handleQuickStockStep(item, -1)}>
                                <Ionicons name="remove" size={14} color={TOKENS.color.textPrimary} />
                              </TouchableOpacity>
                              <Text style={styles.stepVal}>{item.stockQty}</Text>
                              <TouchableOpacity style={styles.stepBtn} onPress={() => handleQuickStockStep(item, 1)}>
                                <Ionicons name="add" size={14} color={TOKENS.color.textPrimary} />
                              </TouchableOpacity>
                            </View>
                          )}

                          <View style={styles.rowGap}>
                            <TouchableOpacity
                              style={styles.ghostBtn}
                              onPress={() => {
                                if (isEditing) {
                                  setEditingListingId(null);
                                } else {
                                  openEditingListing(item);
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
                            {/* Product / Service Photos Editor (Change, Replace, Add, Remove) */}
                            <View style={styles.editPhotosSection}>
                              <View style={[styles.rowGap, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                                <Text style={styles.miniLabel}>
                                  {sw
                                    ? `Picha (${editImages.length}/6)`
                                    : `Photos (${editImages.length}/6)`}
                                </Text>
                                <View style={styles.rowGap}>
                                  <TouchableOpacity
                                    style={[styles.editPhotoActionBtn, { borderColor: themeAccent }]}
                                    onPress={() => void pickEditListingPhoto({ replaceIndex: 0 })}
                                  >
                                    <Ionicons name="swap-horizontal-outline" size={13} color={themeAccent} />
                                    <Text style={[styles.editPhotoActionText, { color: themeAccent }]}>
                                      {editImages.length > 0
                                        ? sw ? 'Badili Picha' : 'Change Image'
                                        : sw ? 'Weka Picha' : 'Upload Image'}
                                    </Text>
                                  </TouchableOpacity>
                                  {editImages.length < 6 ? (
                                    <>
                                      <TouchableOpacity
                                        style={styles.editPhotoActionBtn}
                                        onPress={() => void pickEditListingPhoto({ fromCamera: false })}
                                      >
                                        <Ionicons name="images-outline" size={13} color={TOKENS.color.textPrimary} />
                                        <Text style={styles.editPhotoActionText}>
                                          {sw ? '+ Picha' : '+ Add'}
                                        </Text>
                                      </TouchableOpacity>
                                      <TouchableOpacity
                                        style={styles.editPhotoActionBtn}
                                        onPress={() => void pickEditListingPhoto({ fromCamera: true })}
                                      >
                                        <Ionicons name="camera-outline" size={13} color={TOKENS.color.textPrimary} />
                                      </TouchableOpacity>
                                    </>
                                  ) : null}
                                </View>
                              </View>

                              {editImages.length > 0 ? (
                                <ScrollView
                                  horizontal
                                  showsHorizontalScrollIndicator={false}
                                  contentContainerStyle={{ gap: 8, paddingTop: 4 }}
                                >
                                  {editImages.map((imgUri, imgIdx) => (
                                    <View key={`edit-img-${imgIdx}`} style={styles.editImgCard}>
                                      <TouchableOpacity
                                        activeOpacity={0.85}
                                        onPress={() => {
                                          if (imgIdx === 0) {
                                            void pickEditListingPhoto({ replaceIndex: 0 });
                                          } else {
                                            // Promote tapped photo to primary cover image
                                            setEditImages((prev) => [
                                              prev[imgIdx],
                                              ...prev.filter((_, i) => i !== imgIdx),
                                            ]);
                                          }
                                        }}
                                      >
                                        <Image source={{ uri: imgUri }} style={styles.editImgThumb} />
                                      </TouchableOpacity>

                                      {imgIdx === 0 ? (
                                        <View style={[styles.editMainBadge, { backgroundColor: themeAccent }]}>
                                          <Text style={styles.editMainBadgeText}>
                                            {sw ? 'Kuu' : 'Main'}
                                          </Text>
                                        </View>
                                      ) : null}

                                      <TouchableOpacity
                                        style={styles.editImgReplaceBtn}
                                        onPress={() => void pickEditListingPhoto({ replaceIndex: imgIdx })}
                                      >
                                        <Ionicons name="camera-outline" size={11} color="#FFFFFF" />
                                      </TouchableOpacity>

                                      <TouchableOpacity
                                        style={styles.editImgRemoveBtn}
                                        onPress={() =>
                                          setEditImages((prev) => prev.filter((_, i) => i !== imgIdx))
                                        }
                                      >
                                        <Ionicons name="close" size={11} color="#FFFFFF" />
                                      </TouchableOpacity>
                                    </View>
                                  ))}
                                </ScrollView>
                              ) : (
                                <TouchableOpacity
                                  style={styles.editEmptyPhotoStrip}
                                  onPress={() => void pickEditListingPhoto({ replaceIndex: 0 })}
                                >
                                  <Ionicons name="image-outline" size={18} color={themeAccent} />
                                  <Text style={[styles.editPhotoActionText, { color: themeAccent }]}>
                                    {sw ? 'Gusa hapa kuchagua picha ya bidhaa' : 'Tap to choose product image'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>

                            <View style={{ marginBottom: 10 }}>
                              <Text style={styles.miniLabel}>
                                {isServiceItem
                                  ? sw ? 'Jina la Huduma' : 'Service Title'
                                  : sw ? 'Jina la Bidhaa' : 'Product Title'}
                              </Text>
                              <TextInput
                                style={[styles.input, { marginBottom: 0 }]}
                                value={editTitle}
                                onChangeText={setEditTitle}
                              />
                            </View>

                            <View style={styles.twoCol}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.miniLabel}>
                                  {isServiceItem ? (sw ? 'Bei ya Huduma (TZS)' : 'Rate (TZS)') : 'Price (TZS)'}
                                </Text>
                                <TextInput
                                  style={[styles.input, { marginBottom: 0 }]}
                                  keyboardType="numeric"
                                  value={editPrice}
                                  onChangeText={(v) => setEditPrice(formatAmountInput(v))}
                                />
                              </View>
                              {!isServiceItem && (
                                <View style={{ width: 76 }}>
                                  <Text style={styles.miniLabel}>Stock</Text>
                                  <TextInput
                                    style={[styles.input, { marginBottom: 0 }]}
                                    keyboardType="numeric"
                                    value={editStock}
                                    onChangeText={setEditStock}
                                  />
                                </View>
                              )}
                              <TouchableOpacity
                                style={[styles.primaryBtn, { alignSelf: 'flex-end', height: 42, backgroundColor: themeAccent }]}
                                disabled={busy}
                                onPress={() => handleSaveInlineEdit(item)}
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
              ))
            )}
          </View>
        )}

        {/* TAB 2: BUYER REQUESTS / SERVICE LEADS */}
        {selectedSeller && activeTab === 'requests' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>
                {isServiceProvider
                  ? sw ? 'Maombi ya Huduma (Leads)' : 'Service Leads & Inquiries'
                  : sw ? 'Maombi ya Wateja' : 'Buyer Requests'}
              </Text>
              <Text style={styles.pageSub}>
                {isServiceProvider
                  ? sw
                    ? 'Wateja wanaotafuta huduma kama zako. Tuma makadirio yako moja kwa moja.'
                    : 'Live client requests looking for services like yours. Send your service quote directly.'
                  : sw
                    ? 'Wateja wanaotafuta bidhaa Dar es Salaam. Tuma bei yako moja kwa moja.'
                    : 'Live ITAFUTE HII requests from Dar es Salaam buyers. Send your quote directly.'}
              </Text>
            </View>

            {requests.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="document-text-outline" size={26} color={TOKENS.color.textMuted} />
                <Text style={styles.emptyTitle}>
                  {isServiceProvider
                    ? sw ? 'Hakuna maombi ya huduma bado' : 'No open service leads yet'
                    : sw ? 'Hakuna maombi bado' : 'No open requests yet'}
                </Text>
                <Text style={styles.emptySub}>
                  {isServiceProvider
                    ? sw
                      ? 'Wateja watakapotuma maombi ya huduma kwenye app, yataonekana hapa.'
                      : 'When clients submit service requests on ITAFUTE, they appear here in real time.'
                    : sw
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
                          setOfferPrice(r.budgetMaxTzs ? formatAmountInput(r.budgetMaxTzs) : '');
                        }}
                      >
                        <Text style={styles.outlineBtnText}>
                          {offerReqId === r.id
                            ? sw ? 'Ghairi' : 'Cancel'
                            : isServiceProvider
                              ? sw ? 'Tuma Makadirio' : 'Send Service Quote'
                              : sw ? 'Tuma Ofa Yako' : 'Send Quote'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}

                    {offerReqId === r.id && (
                      <View style={styles.inlinePanel}>
                        <Text style={styles.miniLabel}>
                          {isServiceProvider
                            ? sw ? 'Gharama ya Huduma (TZS)' : 'Service Fee / Quote (TZS)'
                            : sw ? 'Bei yako (TZS)' : 'Your Price (TZS)'}
                        </Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          placeholder="e.g. 85,000"
                          placeholderTextColor={TOKENS.color.textMuted}
                          value={offerPrice}
                          onChangeText={(v) => setOfferPrice(formatAmountInput(v))}
                        />
                        <View style={styles.twoCol}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.miniLabel}>
                              {isServiceProvider
                                ? sw ? 'Nauli / Usafiri (TZS)' : 'Visit / Transport (TZS)'
                                : 'Delivery (TZS)'}
                            </Text>
                            <TextInput
                              style={styles.input}
                              keyboardType="numeric"
                              value={offerDelivery}
                              onChangeText={(v) => setOfferDelivery(formatAmountInput(v))}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.miniLabel}>
                              {isServiceProvider
                                ? sw ? 'Muda wa Kufika (dak)' : 'Arrival / Turnaround (min)'
                                : 'ETA (min)'}
                            </Text>
                            <TextInput
                              style={styles.input}
                              keyboardType="numeric"
                              value={offerEta}
                              onChangeText={setOfferEta}
                            />
                          </View>
                        </View>
                        <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={() => handleSendOffer(r.id)}>
                          <Text style={styles.primaryBtnText}>
                            {isServiceProvider
                              ? sw ? 'Tuma Makadirio ya Huduma' : 'Send Service Quote'
                              : sw ? 'Tuma Ofa Kwa Mteja' : 'Send Offer to Buyer'}
                          </Text>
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
                        value={draftPrices[d.id] ?? (d.basePriceTzs ? formatAmountInput(d.basePriceTzs) : '')}
                        onChangeText={(val) => setDraftPrices((p) => ({ ...p, [d.id]: formatAmountInput(val) }))}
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

        {/* TAB 4: ORDERS & BODA (OR BOOKINGS) */}
        {selectedSeller && activeTab === 'orders' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text style={styles.pageTitle}>
                {isServiceProvider
                  ? sw ? 'Miadi & Maagizo ya Huduma' : 'Client Bookings'
                  : sw ? 'Oda na Usafirishaji' : 'Orders & Boda'}
              </Text>
              <Text style={styles.pageSub}>
                {isServiceProvider
                  ? sw
                    ? 'Thibitisha miadi ya wateja na malipo ya Mobile Money.'
                    : 'Confirm client bookings, mobile money payments, and appointment completion.'
                  : sw
                    ? 'Thibitisha malipo ya Mobile Money na fuatilia uwasilishaji wa ITAFUTE Boda.'
                    : 'Confirm Mobile Money payments and advance ITAFUTE Boda delivery milestones.'}
              </Text>
            </View>

            {/* Client Service Bookings (for Service Providers or any shop with appointments) */}
            {(isServiceProvider || bookings.length > 0) && (
              bookings.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="calendar-outline" size={26} color={TOKENS.color.textMuted} />
                  <Text style={styles.emptyTitle}>
                    {sw ? 'Hakuna miadi bado' : 'No client bookings yet'}
                  </Text>
                  <Text style={styles.emptySub}>
                    {sw
                      ? 'Wateja watakapoweka miadi ya huduma zako kwenye app, itaonekana hapa papo hapo.'
                      : 'When clients book your services in-app, appointments appear here in real time.'}
                  </Text>
                </View>
              ) : (
                bookings.map((bkg) => {
                  const rate = bkg.quotedPriceTzs ?? bkg.agreedPriceTzs;
                  return (
                    <View key={bkg.id} style={styles.card}>
                      <View style={[styles.rowGap, { justifyContent: 'space-between', marginBottom: 4 }]}>
                        <Text style={[styles.eyebrow, { color: '#6D28D9' }]}>
                          {bkg.id.toUpperCase()} · {bkg.status.toUpperCase()}
                          {bkg.paymentStatus === 'paid' ? ' · PAID' : ''}
                        </Text>
                        <Text style={styles.priceText}>
                          {rate > 0 ? formatTzs(rate) : sw ? 'Inasubiri Bei' : 'Quote Requested'}
                        </Text>
                      </View>
                      <Text style={styles.itemTitle}>{bkg.serviceTitle}</Text>
                      <Text style={[styles.itemMeta, { fontWeight: '600', color: TOKENS.color.textPrimary, marginTop: 2 }]}>
                        {bkg.preferredDate} · {bkg.preferredTimeSlot} ·{' '}
                        {bkg.locationMode === 'mobile_home'
                          ? sw ? 'Huduma Nyumbani' : 'Home Visit'
                          : bkg.locationMode === 'online'
                            ? sw ? 'Mtandaoni' : 'Online'
                            : sw ? 'Studio / Ofisini' : 'At Studio'}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {bkg.customerName} · {bkg.customerPhone} ({bkg.district})
                      </Text>
                      {bkg.serviceAddress ? (
                        <Text style={styles.itemMeta}>
                          {sw ? 'Anwani: ' : 'Address: '}
                          {bkg.serviceAddress}
                        </Text>
                      ) : null}
                      {bkg.notes ? (
                        <Text style={[styles.itemMeta, { marginTop: 4, color: '#334155' }]}>
                          "{bkg.notes}"
                        </Text>
                      ) : null}

                      {bkg.status === 'pending' && (
                        <View style={[styles.inlinePanel, { marginTop: 10 }]}>
                          <Text style={styles.miniLabel}>
                            {rate > 0
                              ? sw ? 'Badili Bei / Nukuu (Hiari, TZS)' : 'Adjust Rate / Quote (Optional, TZS)'
                              : sw ? 'Weka Gharama ya Huduma (TZS) *' : 'Enter Service Quote (TZS)'}
                          </Text>
                          <TextInput
                            style={styles.input}
                            keyboardType="numeric"
                            placeholder={rate > 0 ? formatAmountInput(rate) : 'e.g. 85,000'}
                            placeholderTextColor={TOKENS.color.textMuted}
                            value={bookingQuotes[bkg.id] ?? ''}
                            onChangeText={(v) => setBookingQuotes((prev) => ({ ...prev, [bkg.id]: formatAmountInput(v) }))}
                          />
                          <Text style={styles.miniLabel}>
                            {sw ? 'Ujumbe kwa Mteja (Hiari)' : 'Note to Client (Optional)'}
                          </Text>
                          <TextInput
                            style={[styles.input, { marginBottom: 0 }]}
                            placeholder={sw ? 'Mf. Tutafika saa 4:30 asubuhi' : 'e.g. Confirmed, see you at 10:30 AM'}
                            placeholderTextColor={TOKENS.color.textMuted}
                            value={bookingNotes[bkg.id] ?? ''}
                            onChangeText={(v) => setBookingNotes((prev) => ({ ...prev, [bkg.id]: v }))}
                          />
                        </View>
                      )}

                      <View style={[styles.rowGap, { marginTop: 12, flexWrap: 'wrap' }]}>
                        <TouchableOpacity
                          style={styles.outlineBtn}
                          onPress={() => Linking.openURL(`tel:${bkg.customerPhone}`).catch(() => {})}
                        >
                          <Text style={styles.outlineBtnText}>{bkg.customerPhone}</Text>
                        </TouchableOpacity>

                        {bkg.status === 'pending' && (
                          <>
                            <TouchableOpacity
                              style={[styles.primaryBtn, { backgroundColor: '#6D28D9' }]}
                              disabled={busy}
                              onPress={() => handleProviderBookingAction(bkg, 'confirmed')}
                            >
                              <Text style={styles.primaryBtnText}>
                                {sw ? 'Thibitisha Miadi' : 'Confirm Appointment'}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.outlineBtn}
                              disabled={busy}
                              onPress={() => handleProviderBookingAction(bkg, 'cancelled')}
                            >
                              <Text style={[styles.outlineBtnText, { color: TOKENS.color.negative }]}>
                                {sw ? 'Kataa' : 'Decline'}
                              </Text>
                            </TouchableOpacity>
                          </>
                        )}

                        {bkg.status === 'confirmed' && (
                          <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: '#059669' }]}
                            disabled={busy}
                            onPress={() => handleProviderBookingAction(bkg, 'completed')}
                          >
                            <Text style={styles.primaryBtnText}>
                              {sw ? 'Huduma Imekamilika' : 'Mark Completed'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              )
            )}

            {/* CENTRAL SHOP ORDER MANAGEMENT HUB (1-2 PERSON TANZANIAN SHOPS) */}
            {!isServiceProvider && (
              <>
                <View style={{ gap: 10 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {(
                      [
                        { id: 'all', en: `All (${orders.length})`, sw: `Zote (${orders.length})` },
                        {
                          id: 'pending',
                          en: `To Pack (${orders.filter((o) => ['new_order', 'accepted', 'preparing', 'ready_for_pickup'].includes(resolveOrderStage(o))).length})`,
                          sw: `Za Kuandaa (${orders.filter((o) => ['new_order', 'accepted', 'preparing', 'ready_for_pickup'].includes(resolveOrderStage(o))).length})`,
                        },
                        {
                          id: 'due_soon',
                          en: 'Due Today/Tomorrow',
                          sw: 'Leo / Kesho',
                        },
                        {
                          id: 'dispatched',
                          en: 'Dispatched',
                          sw: 'Zilizotumwa',
                        },
                        {
                          id: 'disputes',
                          en: `Disputes (${sellerDisputes.filter((d) => !d.resolvedAt).length})`,
                          sw: `Disputes (${sellerDisputes.filter((d) => !d.resolvedAt).length})`,
                        },
                      ] as const
                    ).map((f) => {
                      const active = orderTabFilter === f.id;
                      return (
                        <TouchableOpacity
                          key={f.id}
                          style={[
                            styles.chip,
                            active && { backgroundColor: '#111827', borderColor: '#111827' },
                          ]}
                          onPress={() => setOrderTabFilter(f.id)}
                        >
                          <Text style={[styles.chipText, active && { color: '#FFFFFF', fontWeight: '600' }]}>
                            {sw ? f.sw : f.en}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}

                    <TouchableOpacity
                      style={styles.chip}
                      onPress={() => setWorkerPanelOpen((v) => !v)}
                    >
                      <Text style={styles.chipText}>
                        {sw
                          ? `Wasaidizi (${selectedSeller.workers?.length ?? 0})`
                          : `Staff (${selectedSeller.workers?.length ?? 0})`}
                      </Text>
                    </TouchableOpacity>
                  </ScrollView>

                  {workerPanelOpen ? (
                    <View style={styles.card}>
                      <Text style={styles.miniLabel}>
                        {sw
                          ? 'Wafanyakazi wa Duka (Hiari — kuwagawia oda)'
                          : 'Shop Staff (Optional — assign orders to helpers)'}
                      </Text>
                      {(selectedSeller.workers ?? []).length > 0 ? (
                        <View style={[styles.rowGap, { flexWrap: 'wrap', marginBottom: 8 }]}>
                          {(selectedSeller.workers ?? []).map((w) => (
                            <TouchableOpacity
                              key={w.id}
                              style={styles.chip}
                              onPress={() => void handleRemoveShopWorker(w)}
                            >
                              <Text style={styles.chipText}>{w.name} ×</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : null}
                      <View style={styles.twoCol}>
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0 }]}
                          placeholder={sw ? 'Jina la msaidizi' : 'Staff name'}
                          placeholderTextColor={TOKENS.color.textMuted}
                          value={newWorkerName}
                          onChangeText={setNewWorkerName}
                        />
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0 }]}
                          placeholder={sw ? 'Simu (hiari)' : 'Phone (optional)'}
                          placeholderTextColor={TOKENS.color.textMuted}
                          keyboardType="phone-pad"
                          value={newWorkerPhone}
                          onChangeText={setNewWorkerPhone}
                        />
                        <TouchableOpacity
                          style={[styles.primaryBtn, { height: 42 }]}
                          disabled={busy}
                          onPress={() => void handleAddShopWorker()}
                        >
                          <Text style={styles.primaryBtnText}>+</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                </View>

                {orders.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons name="cube-outline" size={26} color={TOKENS.color.textMuted} />
                    <Text style={styles.emptyTitle}>
                      {sw ? 'Hakuna oda bado' : 'No orders yet'}
                    </Text>
                    <Text style={styles.emptySub}>
                      {sw
                        ? 'Oda zote za wateja, ratiba za uwasilishaji, Boda na risiti za mabasi ya mikoani zitaonekana hapa mahali pamoja.'
                        : 'All incoming orders, delivery dates, Boda confirmations, and upcountry bus receipts appear here in one place.'}
                    </Text>
                  </View>
                ) : (
                  (() => {
                    const todayIso = new Date().toISOString().slice(0, 10);
                    const tomorrowIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
                    const visibleOrders = orders.filter((ord) => {
                      const stage = resolveOrderStage(ord);
                      if (orderTabFilter === 'pending') {
                        return ['new_order', 'accepted', 'preparing', 'ready_for_pickup'].includes(stage);
                      }
                      if (orderTabFilter === 'due_soon') {
                        return (
                          !['completed', 'cancelled'].includes(stage) &&
                          Boolean(ord.requestedDeliveryDate) &&
                          (ord.requestedDeliveryDate === tomorrowIso || ord.requestedDeliveryDate! <= todayIso)
                        );
                      }
                      if (orderTabFilter === 'dispatched') {
                        return stage === 'dispatched' || stage === 'delivered';
                      }
                      if (orderTabFilter === 'disputes') {
                        return stage === 'disputed' || sellerDisputes.some((d) => d.orderId === ord.id && !d.resolvedAt);
                      }
                      return true;
                    });

                    if (visibleOrders.length === 0) {
                      return (
                        <View style={styles.emptyCard}>
                          <Text style={styles.emptySub}>
                            {sw ? 'Hakuna oda katika kichujio hiki.' : 'No orders in this filter right now.'}
                          </Text>
                        </View>
                      );
                    }

                    return visibleOrders.map((ord) => {
                      const dsp = sellerDisputes.find((d) => d.orderId === ord.id);
                      return (
                        <ShopOrderCard
                          key={ord.id}
                          order={ord}
                          dispute={dsp}
                          workers={selectedSeller.workers ?? []}
                          shopName={selectedSeller.shopName}
                          lang={lang}
                          onUpdated={() => loadWorkspace(selectedSellerId)}
                        />
                      );
                    });
                  })()
                )}
              </>
            )}
          </View>
        )}

        {/* TAB 5: SHOP PROFILE & ACCOUNT */}
        {selectedSeller && activeTab === 'profile' && (
          <View style={styles.stack}>
            {selectedSeller && (
              <>
                {/* Storefront Hero Card */}
                <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
                  <View style={styles.storeCoverWrap}>
                    {selectedSeller.coverImageUrl ? (
                      <Image source={{ uri: selectedSeller.coverImageUrl }} style={styles.storeCoverImg} resizeMode="cover" />
                    ) : (
                      <View style={[styles.storeCoverImg, styles.storeCoverPlaceholder]}>
                        <Ionicons name="storefront-outline" size={28} color="#94A3B8" />
                      </View>
                    )}
                    <TouchableOpacity
                      style={styles.coverEditBtn}
                      onPress={() => void handlePickStorefrontImage('coverImageUrl')}
                      disabled={busy}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="camera-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.coverEditText}>
                        {selectedSeller.coverImageUrl
                          ? sw ? 'Badili Jalada' : 'Change Cover'
                          : sw ? 'Weka Jalada' : 'Add Cover'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.storeHeroBody}>
                    <View style={styles.storeAvatarRow}>
                      <TouchableOpacity
                        style={styles.storeAvatarWrap}
                        onPress={() => void handlePickStorefrontImage('avatarUrl')}
                        disabled={busy}
                        activeOpacity={0.85}
                      >
                        {selectedSeller.avatarUrl ? (
                          <Image source={{ uri: selectedSeller.avatarUrl }} style={styles.storeAvatarImg} />
                        ) : (
                          <View style={[styles.storeAvatarImg, styles.avatarLg]}>
                            <Text style={styles.avatarLgText}>{getInitials(selectedSeller.shopName)}</Text>
                          </View>
                        )}
                        <View style={styles.avatarCamBadge}>
                          <Ionicons name="camera" size={11} color="#FFFFFF" />
                        </View>
                      </TouchableOpacity>

                      <View style={{ flex: 1, paddingTop: 6 }}>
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
                              ? sw ? 'Biashara Iliyothibitishwa' : 'Verified Storefront'
                              : sw ? 'Inasubiri Uthibitisho' : 'Pending Verification'}{' '}
                            · {selectedSeller.ratingAvg.toFixed(1)} ★
                          </Text>
                        </View>
                      </View>
                    </View>

                    {selectedSeller.bio ? (
                      <Text style={styles.storeBioPreview} numberOfLines={3}>
                        {selectedSeller.bio}
                      </Text>
                    ) : null}

                    <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>{sw ? 'Aina ya Biashara' : 'Business Type'}</Text>
                      <Text style={[styles.profileValue, { color: themeAccent }]}>
                        {isServiceProvider
                          ? sw ? 'Mtoa Huduma (Service)' : 'Service Provider'
                          : sw ? 'Duka la Bidhaa (Product)' : 'Product Shop'}
                      </Text>
                    </View>
                    <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>{sw ? 'Mkoa / Eneo' : 'Region / Location'}</Text>
                      <Text style={styles.profileValue}>
                        {selectedSeller.ward ? `${selectedSeller.ward}, ` : ''}
                        {selectedSeller.district}
                      </Text>
                    </View>
                    {selectedSeller.availabilityHours ? (
                      <View style={styles.profileRow}>
                        <Text style={styles.profileLabel}>{sw ? 'Saa za Kazi' : 'Hours'}</Text>
                        <Text style={styles.profileValue}>{selectedSeller.availabilityHours}</Text>
                      </View>
                    ) : null}
                    {selectedSeller.yearsExperience ? (
                      <View style={styles.profileRow}>
                        <Text style={styles.profileLabel}>{sw ? 'Uzoefu' : 'Experience'}</Text>
                        <Text style={styles.profileValue}>
                          {selectedSeller.yearsExperience}+ {sw ? 'miaka' : 'years'}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>WhatsApp</Text>
                      <Text style={styles.profileValue}>{selectedSeller.whatsappNumber}</Text>
                    </View>
                    {!isServiceProvider ? (
                      <View style={styles.profileRow}>
                        <Text style={styles.profileLabel}>{sw ? 'Sera' : 'Returns'}</Text>
                        <Text style={[styles.profileValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                          {selectedSeller.returnPolicy || '—'}
                        </Text>
                      </View>
                    ) : null}

                    <View style={[styles.rowGap, { marginTop: 14 }]}>
                      <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={openEditModal}>
                        <Text style={styles.primaryBtnText}>{sw ? 'Hariri Storefront' : 'Edit Storefront Details'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>

                {/* Portfolio / Work Gallery Card */}
                <View style={styles.card}>
                  <View style={[styles.rowGap, { justifyContent: 'space-between', marginBottom: 10 }]}>
                    <View>
                      <Text style={[styles.sectionTitle, { marginBottom: 2 }]}>
                        {sw ? 'Picha za Kazi / Portfolio' : 'Portfolio & Work Gallery'}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {sw ? 'Onyesha kazi zako au duka lako kwa wateja' : 'Showcase past work, projects, or your shop'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { paddingHorizontal: 12, paddingVertical: 8 }]}
                      onPress={() => void handlePickPortfolioPhoto()}
                      disabled={busy}
                    >
                      <Text style={styles.secondaryBtnText}>+ {sw ? 'Ongeza' : 'Add Photo'}</Text>
                    </TouchableOpacity>
                  </View>

                  {selectedSeller.portfolioImageUrls?.length ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                      {selectedSeller.portfolioImageUrls.map((uri, idx) => (
                        <View key={`${uri}-${idx}`} style={styles.portfolioThumbWrap}>
                          <Image source={{ uri }} style={styles.portfolioThumb} resizeMode="cover" />
                          <TouchableOpacity
                            style={styles.portfolioRemoveBtn}
                            onPress={() => void handleRemovePortfolioPhoto(idx)}
                          >
                            <Ionicons name="close" size={12} color="#FFFFFF" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </ScrollView>
                  ) : (
                    <TouchableOpacity
                      style={styles.editEmptyPhotoStrip}
                      onPress={() => void handlePickPortfolioPhoto()}
                      disabled={busy}
                    >
                      <Ionicons name="images-outline" size={18} color="#64748B" />
                      <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#475569' }}>
                        {sw ? 'Bonyeza kuongeza picha za kazi zako' : 'Tap to add portfolio or storefront photos'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Notable Clients & Projects Card */}
                <View style={styles.card}>
                  <Text style={[styles.sectionTitle, { marginBottom: 2 }]}>
                    {sw ? 'Wateja & Miradi Maarufu' : 'Clients & Past Projects'}
                  </Text>
                  <Text style={[styles.itemMeta, { marginBottom: 10 }]}>
                    {sw
                      ? 'Ongeza majina ya wateja au kampuni ulizowahi kufanya nazo kazi'
                      : 'Add clients, brands, or notable projects you have delivered for'}
                  </Text>

                  <View style={[styles.rowGap, { marginBottom: 10 }]}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                      value={newClientInput}
                      onChangeText={setNewClientInput}
                      placeholder={sw ? 'mf. Serena Hotel, Azam, Vodacom...' : 'e.g. Serena Hotel, Azam, Vodacom...'}
                      placeholderTextColor={TOKENS.color.textMuted}
                      onSubmitEditing={() => void handleAddNotableClient()}
                    />
                    <TouchableOpacity
                      style={[styles.primaryBtn, { height: 42 }]}
                      onPress={() => void handleAddNotableClient()}
                      disabled={busy || !newClientInput.trim()}
                    >
                      <Text style={styles.primaryBtnText}>{sw ? 'Ongeza' : 'Add'}</Text>
                    </TouchableOpacity>
                  </View>

                  {selectedSeller.notableClients?.length ? (
                    <View style={styles.clientChipWrap}>
                      {selectedSeller.notableClients.map((client) => (
                        <View key={client} style={styles.clientManageChip}>
                          <Ionicons name="business-outline" size={13} color={TOKENS.color.textPrimary} />
                          <Text style={styles.clientManageChipText}>{client}</Text>
                          <TouchableOpacity onPress={() => void handleRemoveNotableClient(client)}>
                            <Ionicons name="close-circle" size={15} color="#94A3B8" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : null}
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
                  {isServiceProvider
                    ? sw ? `Wasifu Wako wa Huduma (${sellers.length})` : `Your Service Profiles (${sellers.length})`
                    : sw ? `Maduka Yako (${sellers.length})` : `Your Shops (${sellers.length})`}
                </Text>
                <TouchableOpacity onPress={openRegisterModal}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: themeAccent }}>
                    {isServiceProvider
                      ? sw ? '+ Ongeza Huduma' : '+ Add Service'
                      : sw ? '+ Ongeza' : '+ Add Shop'}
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
                    {active && <Ionicons name="checkmark-circle" size={18} color={themeAccent} />}
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 12, flexDirection: 'row', gap: 6, backgroundColor: themeAccent }]}
                onPress={openRegisterModal}
                activeOpacity={0.8}
              >
                <Ionicons name="add" size={16} color={TOKENS.color.white} />
                <Text style={styles.primaryBtnText}>
                  {isServiceProvider
                    ? sw ? 'Ongeza Wasifu wa Huduma' : 'Add Service Profile'
                    : sw ? 'Ongeza Duka' : 'Add Shop'}
                </Text>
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

      {/* MODAL 1: ADD NEW PRODUCT OR SERVICE (Separated Forms) */}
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
            <Text style={styles.modalTitle}>
              {isServiceProvider
                ? serviceAddMode === 'new_service'
                  ? sw ? 'Ongeza Huduma Nyingine' : 'Add Another Service'
                  : sw ? 'Ongeza Kifurushi cha Huduma' : 'Add Service Package'
                : sw ? 'Pakia Bidhaa Mpya' : 'Publish New Product'}
            </Text>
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
                  {isServiceProvider
                    ? sw ? `Picha za Kazi (${prodPhotos.length}/6)` : `Work Photos (${prodPhotos.length}/6)`
                    : sw ? `Chagua Picha (${prodPhotos.length}/6)` : `Add Photos (${prodPhotos.length}/6)`}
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
                {!isServiceProvider && prodPhotos[0]?.base64 ? (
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

            <Text style={styles.miniLabel}>
              {isServiceProvider
                ? serviceAddMode === 'package'
                  ? sw ? 'Jina la Kifurushi *' : 'Package Name *'
                  : sw ? 'Jina la Huduma *' : 'Service Title *'
                : sw ? 'Jina la Bidhaa *' : 'Product Title *'}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={
                isServiceProvider
                  ? serviceAddMode === 'package'
                    ? sw ? 'Mf. Kifurushi cha Harusi / Usafi wa Nyumba' : 'e.g. Full Bridal Package, Deep Clean (3-Bed)'
                    : sw ? 'Mf. Upigaji Picha za Matukio / Ufungaji AC' : 'e.g. Event Photography, AC Installation'
                  : sw ? 'Mf. HP EliteBook 840 G11 Ultra 7 16GB 512GB' : 'e.g. HP EliteBook 840 G11 Ultra 7 16GB 512GB'
              }
              placeholderTextColor={TOKENS.color.textMuted}
              value={prodTitle}
              onChangeText={setProdTitle}
            />

            {!isServiceProvider && (
              <>
                <Text style={styles.miniLabel}>{sw ? 'Chapa / Brand' : 'Brand'}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="HP, Apple, Nike..."
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={prodBrand}
                  onChangeText={setProdBrand}
                />
              </>
            )}

            {isServiceProvider && serviceAddMode === 'package' ? (
              industryMatchedCategories.length <= 1 ? (
                <View style={styles.lockedServiceBanner}>
                  <Ionicons name="briefcase-outline" size={15} color={themeAccent} />
                  <Text style={styles.lockedServiceText}>
                    {sw ? 'Chini ya huduma uliyosajili: ' : 'Under your registered service: '}
                    <Text style={{ fontWeight: '700', color: TOKENS.color.textPrimary }}>
                      {registeredProfessions.length > 0
                        ? registeredProfessions.map((p) => (sw ? p.nameSw : p.nameEn)).join(' · ')
                        : resolveServiceCatLabel(prodCategory)}
                    </Text>
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.miniLabel}>
                    {sw ? 'Chagua Huduma Yako Uliyosajili *' : 'Your Registered Service *'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={styles.rowGap}>
                      {industryMatchedCategories.map((c) => {
                        const active = prodCategory === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            style={[
                              styles.chip,
                              active && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                            ]}
                            onPress={() => setProdCategory(c.id)}
                          >
                            <Text style={[styles.chipText, active && { color: themeAccent, fontWeight: '600' }]}>
                              {sw ? c.labelSw : c.labelEn}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>
                </>
              )
            ) : (
              <>
                <Text style={styles.miniLabel}>
                  {isServiceProvider
                    ? sw ? 'Chagua Huduma Nyingine Unayotaka Kuongeza *' : 'Select Another Service to Add *'
                    : sw ? 'Kategoria ya Bidhaa *' : 'Product Category *'}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  <View style={styles.rowGap}>
                    {(isServiceProvider
                      ? allDirectoryServiceOptions.filter((c) => !registeredServiceCategoryIds.includes(c.id))
                      : PRODUCT_CATEGORIES
                    ).map((c) => {
                      const active = prodCategory === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          style={[
                            styles.chip,
                            active && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                          ]}
                          onPress={() => setProdCategory(c.id)}
                        >
                          <Text style={[styles.chipText, active && { color: themeAccent, fontWeight: '600' }]}>
                            {sw ? c.labelSw : c.labelEn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </>
            )}

            {isServiceProvider ? (
              <>
                <Text style={styles.miniLabel}>{sw ? 'Mfumo wa Bei' : 'Pricing Model'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  <View style={styles.rowGap}>
                    {PRICING_MODELS.map((m) => {
                      const active = svcPricingModel === m.id;
                      return (
                        <TouchableOpacity
                          key={m.id}
                          style={[
                            styles.chip,
                            active && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                          ]}
                          onPress={() => setSvcPricingModel(m.id)}
                        >
                          <Text style={[styles.chipText, active && { color: themeAccent, fontWeight: '600' }]}>
                            {sw ? m.labelSw : m.labelEn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.miniLabel}>{sw ? 'Bei / Gharama (TZS) *' : 'Service Rate (TZS) *'}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 150,000"
                  placeholderTextColor={TOKENS.color.textMuted}
                  keyboardType="numeric"
                  value={prodPrice}
                  onChangeText={(v) => setProdPrice(formatAmountInput(v))}
                />

                <Text style={styles.miniLabel}>{sw ? 'Muda wa Huduma' : 'Estimated Duration'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  <View style={styles.rowGap}>
                    {SERVICE_DURATIONS.map((dur) => {
                      const active = svcDuration === dur;
                      return (
                        <TouchableOpacity
                          key={dur}
                          style={[
                            styles.chip,
                            active && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                          ]}
                          onPress={() => setSvcDuration(dur)}
                        >
                          <Text style={[styles.chipText, active && { color: themeAccent, fontWeight: '600' }]}>
                            {dur}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.miniLabel}>{sw ? 'Mahali pa Huduma' : 'Where is the service delivered?'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  <View style={styles.rowGap}>
                    {SERVICE_LOCATION_MODES.map((loc) => {
                      const active = svcLocationMode === loc.id;
                      return (
                        <TouchableOpacity
                          key={loc.id}
                          style={[
                            styles.chip,
                            active && { backgroundColor: themeAccentSoft, borderColor: themeAccent },
                          ]}
                          onPress={() => setSvcLocationMode(loc.id)}
                        >
                          <Text style={[styles.chipText, active && { color: themeAccent, fontWeight: '600' }]}>
                            {sw ? loc.labelSw : loc.labelEn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.miniLabel}>{sw ? 'Siku & Saa za Kazi' : 'Availability Hours'}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Mon–Sat, 9:00 AM – 6:00 PM"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={svcAvailability}
                  onChangeText={setSvcAvailability}
                />
              </>
            ) : (
              <>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.miniLabel}>Price (TZS) *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="1,950,000"
                      placeholderTextColor={TOKENS.color.textMuted}
                      keyboardType="numeric"
                      value={prodPrice}
                      onChangeText={(v) => setProdPrice(formatAmountInput(v))}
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
                  onChangeText={(v) => setProdDeliveryFee(formatAmountInput(v))}
                />
              </>
            )}

            <Text style={styles.miniLabel}>
              {isServiceProvider
                ? sw ? 'Maelezo ya Huduma (nini kinajumuishwa)' : "What's Included & Details"
                : sw ? 'Maelezo & Sifa' : 'Specs & Condition'}
            </Text>
            <TextInput
              style={[styles.input, { height: 84, textAlignVertical: 'top' }]}
              multiline
              placeholder={
                isServiceProvider
                  ? sw ? 'Eleza huduma yako, vifaa unavyotumia, na masharti ya miadi...' : 'Describe your service package, experience, and booking terms...'
                  : sw ? 'Sifa, dhamana, na mahali pa kuchukulia...' : 'Specs, warranty, pickup details...'
              }
              placeholderTextColor={TOKENS.color.textMuted}
              value={prodDesc}
              onChangeText={setProdDesc}
            />

            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 8, backgroundColor: themeAccent }]}
              disabled={busy}
              onPress={handleAddProduct}
            >
              <Text style={styles.primaryBtnText}>
                {busy
                  ? sw ? 'Inapakia...' : 'Publishing...'
                  : isServiceProvider
                    ? serviceAddMode === 'package'
                      ? sw ? 'Chapisha Kifurushi' : 'Publish Package'
                      : sw ? 'Chapisha Huduma Mpya' : 'Publish New Service'
                    : sw ? 'Chapisha Bidhaa Hewani' : 'Publish Product Live'}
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
                ? sw ? 'Hariri Wasifu wa Biashara' : 'Edit Business Profile'
                : sw ? 'Sajili Biashara Mpya' : 'Register New Business'}
            </Text>
            <TouchableOpacity onPress={() => setShopModalMode(null)}>
              <Ionicons name="close" size={22} color={TOKENS.color.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.miniLabel}>{sw ? 'Aina ya Biashara *' : 'Business Type *'}</Text>
            <View style={[styles.twoCol, { marginBottom: 12 }]}>
              <TouchableOpacity
                style={[
                  styles.chip,
                  { flex: 1, paddingVertical: 10, alignItems: 'center' },
                  shopBusinessType === 'product' && { backgroundColor: TOKENS.color.accentSoft, borderColor: TOKENS.color.accent },
                ]}
                onPress={() => setShopBusinessType('product')}
              >
                <Text style={[styles.chipText, shopBusinessType === 'product' && { color: TOKENS.color.accent, fontWeight: '700' }]}>
                  {sw ? 'Duka la Bidhaa' : 'Product Shop'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.chip,
                  { flex: 1, paddingVertical: 10, alignItems: 'center' },
                  shopBusinessType === 'service' && { backgroundColor: '#F5F3FF', borderColor: '#6D28D9' },
                ]}
                onPress={() => setShopBusinessType('service')}
              >
                <Text style={[styles.chipText, shopBusinessType === 'service' && { color: '#6D28D9', fontWeight: '700' }]}>
                  {sw ? 'Mtoa Huduma' : 'Service Provider'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.miniLabel}>
              {shopBusinessType === 'service'
                ? sw ? 'Jina la Biashara / Studio *' : 'Business / Studio Name *'
                : sw ? 'Jina la Duka *' : 'Shop Name *'}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={shopBusinessType === 'service' ? 'e.g. Glamour Studio DSM' : 'e.g. Kariakoo Tech Hub'}
              placeholderTextColor={TOKENS.color.textMuted}
              value={shopName}
              onChangeText={setShopName}
            />

            <Text style={styles.miniLabel}>{sw ? 'Mkoa' : 'Region (Mkoa)'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={styles.rowGap}>
                {TANZANIA_REGIONS.map((d) => (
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

            <Text style={styles.miniLabel}>{sw ? 'Kata / Mtaa' : 'Ward / Neighbourhood'}</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Kawe, Mikocheni, Kariakoo"
              placeholderTextColor={TOKENS.color.textMuted}
              value={shopWard}
              onChangeText={setShopWard}
            />

            {shopBusinessType === 'service' ? (
              <>
                <View style={{ marginBottom: 12 }}>
                  <ServiceProfessionSelector
                    lang={lang}
                    selectedProfessionIds={shopProfessionIds}
                    onChangeProfessionIds={setShopProfessionIds}
                    sellerId={selectedSeller?.id}
                    requesterName={shopName.trim() || undefined}
                    requesterPhone={shopWhatsapp.trim() || undefined}
                  />
                </View>

                <Text style={styles.miniLabel}>{sw ? 'Wilaya (District)' : 'District'}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Kinondoni, Ilala, Temeke"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopDistrictName}
                  onChangeText={setShopDistrictName}
                />

                <Text style={styles.miniLabel}>
                  {sw ? 'Maeneo Unayohudumia (Areas Covered)' : 'Areas Covered (comma-separated)'}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Kawe, Mikocheni, Sinza, Mbezi Beach"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopAreasCovered}
                  onChangeText={setShopAreasCovered}
                />

                <Text style={styles.miniLabel}>
                  {sw ? 'Bei ya Kuanzia (TZS — hiari)' : 'Starting Price (TZS — optional)'}
                </Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  placeholder="e.g. 30,000"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopStartingPrice}
                  onChangeText={(v) => setShopStartingPrice(formatAmountInput(v))}
                />

                <Text style={styles.miniLabel}>
                  {sw ? 'Miaka ya Uzoefu (hiari)' : 'Years of Experience (optional)'}
                </Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  placeholder="e.g. 5"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopYearsExp}
                  onChangeText={(v) => setShopYearsExp(v.replace(/[^\d]/g, ''))}
                />

                <Text style={styles.miniLabel}>
                  {sw ? 'Saa za Kazi' : 'Availability Hours'}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Mon–Sat, 8:00 AM – 6:00 PM"
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopAvailabilityHours}
                  onChangeText={setShopAvailabilityHours}
                />

                <Text style={styles.miniLabel}>
                  {sw ? 'Maelezo ya Huduma' : 'Service Description'}
                </Text>
                <TextInput
                  style={[styles.input, { height: 76, textAlignVertical: 'top' }]}
                  multiline
                  placeholder="Describe your services, coverage, and availability..."
                  placeholderTextColor={TOKENS.color.textMuted}
                  value={shopBio}
                  onChangeText={setShopBio}
                />
              </>
            ) : null}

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

            {shopBusinessType !== 'service' ? (
              <>
                <Text style={styles.miniLabel}>{sw ? 'Sera ya Kurudisha' : 'Return Policy'}</Text>
                <TextInput
                  style={styles.input}
                  value={shopReturnPolicy}
                  onChangeText={setShopReturnPolicy}
                />
              </>
            ) : null}

            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 8 }]} disabled={busy} onPress={handleSaveShopProfile}>
              <Text style={styles.primaryBtnText}>
                {busy
                  ? sw ? 'Inahifadhi...' : 'Saving...'
                  : shopModalMode === 'edit'
                    ? sw ? 'Hifadhi Mabadiliko' : 'Save Changes'
                    : shopBusinessType === 'service'
                      ? sw ? 'Sajili Wasifu wa Huduma' : 'Create Service Profile'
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
  businessTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  businessTypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  catSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: TOKENS.color.bg,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
  },
  catSectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  catSectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: TOKENS.color.textPrimary,
  },
  catCountPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
  },
  catCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  catAddMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  catAddMiniText: {
    fontSize: 11,
    fontWeight: '700',
  },
  serviceBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 5,
  },
  serviceMetaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F5F3FF',
  },
  serviceMetaText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6D28D9',
  },
  availToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  availToggleActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  availTogglePaused: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  availToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  thumbEditBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPhotosSection: {
    marginBottom: 12,
    gap: 6,
  },
  editPhotoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  editPhotoActionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: TOKENS.color.textPrimary,
  },
  editImgCard: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  editImgThumb: {
    width: '100%',
    height: '100%',
  },
  editMainBadge: {
    position: 'absolute',
    left: 4,
    top: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  editMainBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  editImgReplaceBtn: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.74)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editImgRemoveBtn: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(185, 28, 28, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editEmptyPhotoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  storeCoverWrap: {
    height: 112,
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  storeCoverImg: {
    width: '100%',
    height: '100%',
  },
  storeCoverPlaceholder: {
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEditBtn: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
  },
  coverEditText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  storeHeroBody: {
    padding: 16,
    paddingTop: 0,
  },
  storeAvatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    marginTop: -26,
    marginBottom: 12,
  },
  storeAvatarWrap: {
    position: 'relative',
  },
  storeAvatarImg: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#F1F5F9',
  },
  avatarCamBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0F172A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeBioPreview: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
    marginBottom: 12,
  },
  portfolioThumbWrap: {
    position: 'relative',
    width: 116,
    height: 86,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  portfolioThumb: {
    width: '100%',
    height: '100%',
  },
  portfolioRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clientChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  clientManageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
  },
  secondaryBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
  clientManageChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
  addSecondaryLink: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  addSecondaryLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  lockedServiceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    marginBottom: 12,
  },
  lockedServiceText: {
    flex: 1,
    fontSize: 12.5,
    color: TOKENS.color.textSecondary,
  },
});
