import React, { useCallback, useEffect, useState } from 'react';
import { Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import {
  I18N_STRINGS,
  type AppNotification,
  type CreatorProfile,
  type CustomerProfile,
  type LanguageCode,
  type SellerProfile,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from './src/api/client';
import { CartModal } from './src/components/CartModal';
import { CheckoutModal } from './src/components/CheckoutModal';
import { CustomerAuthModal } from './src/components/CustomerAuthModal';
import { NotificationsModal } from './src/components/NotificationsModal';
import { ProductCompareModal } from './src/components/ProductCompareModal';
import { ServiceBookingModal } from './src/components/ServiceBookingModal';
import { ShopProfileModal } from './src/components/ShopProfileModal';
import { CreatorAuthScreen } from './src/screens/CreatorAuthScreen';
import { CreatorDiscoveryFeedScreen } from './src/screens/CreatorDiscoveryFeedScreen';
import { CreatorsStudioScreen } from './src/screens/CreatorsStudioScreen';
import { CreatorWorkspaceScreen, type CreatorTabKey } from './src/screens/CreatorWorkspaceScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { OrdersScreen, type OrdersSectionKey } from './src/screens/OrdersScreen';
import { ProfessionalsDirectoryScreen } from './src/screens/ProfessionalsDirectoryScreen';
import { RequestsScreen, type RequestPrefill } from './src/screens/RequestsScreen';
import { RolePickerScreen, type AppRole } from './src/screens/RolePickerScreen';
import { SellerAuthScreen } from './src/screens/SellerAuthScreen';
import { SellerPortalScreen, type SellerTabKey } from './src/screens/SellerPortalScreen';
import { TafutaScreen, type TafutaMode } from './src/screens/TafutaScreen';
import { TOKENS } from './src/theme/tokens';
import {
  getFollowedShopIds,
  getGuestFollowerKey,
  getStableFollowerKey,
  hydrateClientState,
  mergeServerFollowIds,
  persistClientState,
  saveExploreSnapshot,
  saveHomeSnapshot,
  type CartEntry,
} from './src/utils/localPersistence';
import { creatorApi } from './src/api/creatorClient';

type TabKey = 'home' | 'explore' | 'tafuta' | 'requests' | 'orders';
type SellerNavKey = SellerTabKey | 'creators';

const SELLER_PRODUCT_TABS: {
  key: SellerNavKey;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'inventory', labelEn: 'Catalog', labelSw: 'Bidhaa', icon: 'cube-outline' },
  { key: 'creators', labelEn: 'Creators', labelSw: 'Creators', icon: 'sparkles-outline' },
  { key: 'requests', labelEn: 'Requests', labelSw: 'Maombi', icon: 'chatbubbles-outline' },
  { key: 'sync', labelEn: 'IG Sync', labelSw: 'Instagram', icon: 'logo-instagram' },
  { key: 'orders', labelEn: 'Orders', labelSw: 'Maagizo', icon: 'bicycle-outline' },
  { key: 'profile', labelEn: 'Shop', labelSw: 'Duka', icon: 'storefront-outline' },
];

const SELLER_SERVICE_TABS: {
  key: SellerNavKey;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'inventory', labelEn: 'Services', labelSw: 'Huduma', icon: 'briefcase-outline' },
  { key: 'creators', labelEn: 'Creators', labelSw: 'Creators', icon: 'sparkles-outline' },
  { key: 'requests', labelEn: 'Leads', labelSw: 'Maombi', icon: 'chatbubbles-outline' },
  { key: 'sync', labelEn: 'Portfolio', labelSw: 'Instagram', icon: 'logo-instagram' },
  { key: 'orders', labelEn: 'Bookings', labelSw: 'Miadi', icon: 'calendar-outline' },
  { key: 'profile', labelEn: 'Studio', labelSw: 'Ofisi', icon: 'business-outline' },
];

const CREATOR_TABS: {
  key: CreatorTabKey;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'studio', labelEn: 'Studio', labelSw: 'Studio', icon: 'sparkles-outline' },
  { key: 'jobs', labelEn: 'Jobs', labelSw: 'Kazi', icon: 'videocam-outline' },
  { key: 'portfolio', labelEn: 'Portfolio', labelSw: 'Wasifu', icon: 'person-circle-outline' },
  { key: 'wallet', labelEn: 'Wallet', labelSw: 'Malipo', icon: 'wallet-outline' },
  { key: 'insights', labelEn: 'Insights', labelSw: 'Takwimu', icon: 'bar-chart-outline' },
];

const TABS: {
  key: TabKey;
  labelKey?: string;
  labelEn?: string;
  labelSw?: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', labelKey: 'tabHome', icon: 'home-outline' },
  { key: 'explore', labelKey: 'tabExplore', icon: 'compass-outline' },
  { key: 'tafuta', labelEn: 'Tafuta', labelSw: 'Tafuta', icon: 'search-outline' },
  { key: 'requests', labelKey: 'tabRequests', icon: 'document-text-outline' },
  { key: 'orders', labelKey: 'tabOrders', icon: 'receipt-outline' },
];

export default function App() {
  const [role, setRole] = useState<AppRole | null>(null);
  const [lang, setLang] = useState<LanguageCode>('en');
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [tafutaMode, setTafutaMode] = useState<TafutaMode>('assistant');
  const [professionalsDirectoryOpen, setProfessionalsDirectoryOpen] = useState(false);
  const [sellerTab, setSellerTab] = useState<SellerNavKey>('inventory');
  const [creatorTab, setCreatorTab] = useState<CreatorTabKey>('studio');
  const [authenticatedSeller, setAuthenticatedSeller] = useState<SellerProfile | null>(null);
  const [authenticatedCreator, setAuthenticatedCreator] = useState<CreatorProfile | null>(null);
  const [authenticatedCustomer, setAuthenticatedCustomer] = useState<CustomerProfile | null>(null);
  const [selectedItem, setSelectedItem] = useState<ListingWithSeller | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [checkoutOffer, setCheckoutOffer] = useState<ListingWithSeller | null>(null);
  const [bookingOffer, setBookingOffer] = useState<ListingWithSeller | null>(null);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersSection, setOrdersSection] = useState<OrdersSectionKey>('orders');
  const [requestPrefill, setRequestPrefill] = useState<RequestPrefill | null>(null);
  const [ordersRefreshSignal, setOrdersRefreshSignal] = useState(0);
  const [followRefreshSignal, setFollowRefreshSignal] = useState(0);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [customerAuthOpen, setCustomerAuthOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';

  // Hydrate persistent client state AND silently pre-warm backend + SWR caches on launch
  useEffect(() => {
    void (async () => {
      const saved = await hydrateClientState();
      if (saved.cart.length > 0) setCartItems(saved.cart);
      if (saved.customer) setAuthenticatedCustomer(saved.customer);

      // Silent background warmup so Home & Explore appear instantly when opened
      try {
        const followerKey = getStableFollowerKey(saved.customer);
        const localShopIds = getFollowedShopIds();
        const [searchRes, feedRes, crtRes, proRes, sellersRes, flwRes] = await Promise.all([
          itafuteApi.searchListings({ sort: 'recommended', registeredOnly: true }).catch(() => null),
          itafuteApi.getDiscoveryFeed({ followerKey, followedShopIds: localShopIds }).catch(() => null),
          creatorApi.listCreators({ sort: 'featured' }).catch(() => null),
          itafuteApi.searchProfessionals({ scope: 'nationwide' }).catch(() => null),
          itafuteApi.listSellers().catch(() => null),
          itafuteApi.getFollowing({ followerKey, customerId: saved.customer?.id }).catch(() => null),
        ]);
        if (flwRes) mergeServerFollowIds(flwRes.shopIds, flwRes.creatorIds);
        const allShops = sellersRes
          ? sellersRes.sellers.filter(
              (s) =>
                !s.id.startsWith('idx-') &&
                s.verificationStatus !== 'suspended' &&
                s.businessType !== 'service',
            )
          : [];
        const allCreators = crtRes?.creators ?? [];
        saveHomeSnapshot({
          results: searchRes?.results ?? [],
          discoveryFeed: feedRes,
          trendingCreators: allCreators.slice(0, 6),
          registeredShops: allShops,
          serviceProviders: proRes?.professionals.slice(0, 10) ?? [],
          followedShops: flwRes?.shops ?? [],
          followedCreators: flwRes?.creators ?? [],
        });
        saveExploreSnapshot({
          creators: allCreators,
          discoveryFeed: feedRes,
          shopProducts: searchRes?.results ?? [],
        });
      } catch {
        // Silent background warmup never interrupts startup
      }
    })();
  }, []);

  const totalCartCount = React.useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartItems],
  );

  const handleAddToCart = useCallback((offer: ListingWithSeller) => {
    if (offer.listing.vertical === 'service') {
      setBookingOffer(offer);
      return;
    }
    setCartItems((prev) => {
      const maxStock = Math.max(1, offer.listing.stockQty || 20);
      const existingIdx = prev.findIndex((e) => e.offer.listing.id === offer.listing.id);
      let next: CartEntry[];
      if (existingIdx >= 0) {
        next = prev.map((e, i) =>
          i === existingIdx
            ? { ...e, offer, quantity: Math.min(maxStock, e.quantity + 1) }
            : e,
        );
      } else {
        next = [...prev, { offer, quantity: 1 }];
      }
      void persistClientState({ cart: next });
      return next;
    });
  }, []);

  const handleUpdateCartQty = useCallback((listingId: string, nextQty: number) => {
    setCartItems((prev) => {
      const next =
        nextQty <= 0
          ? prev.filter((e) => e.offer.listing.id !== listingId)
          : prev.map((e) =>
              e.offer.listing.id === listingId ? { ...e, quantity: nextQty } : e,
            );
      void persistClientState({ cart: next });
      return next;
    });
  }, []);

  const handleRemoveCartItem = useCallback((listingId: string) => {
    setCartItems((prev) => {
      const next = prev.filter((e) => e.offer.listing.id !== listingId);
      void persistClientState({ cart: next });
      return next;
    });
  }, []);

  const handleClearCart = useCallback(() => {
    setCartItems([]);
    void persistClientState({ cart: [] });
  }, []);

  const activeNotifIdentity = React.useMemo(() => {
    if (role === 'seller' && authenticatedSeller) {
      return { role: 'seller' as const, userId: authenticatedSeller.id, phone: authenticatedSeller.whatsappNumber };
    }
    if (role === 'creator' && authenticatedCreator) {
      return { role: 'creator' as const, userId: authenticatedCreator.id, phone: authenticatedCreator.whatsappNumber };
    }
    return {
      role: 'customer' as const,
      userId: authenticatedCustomer?.id,
      phone: authenticatedCustomer?.phone,
    };
  }, [role, authenticatedSeller, authenticatedCreator, authenticatedCustomer]);

  const refreshNotifications = useCallback(async () => {
    if (!role) return;
    try {
      const res = await itafuteApi.listNotifications(activeNotifIdentity);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // Offline silent ignore
    }
  }, [role, activeNotifIdentity]);

  useEffect(() => {
    if (!role) return;
    void refreshNotifications();
    const timer = setInterval(() => {
      void refreshNotifications();
    }, 12000);
    return () => clearInterval(timer);
  }, [role, refreshNotifications, ordersRefreshSignal]);

  // Safely attempt Expo Push token registration if expo-notifications is present on device
  useEffect(() => {
    if (!role || !activeNotifIdentity.userId) return;
    void (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ExpoNotifications = require('expo-notifications');
        const perm = await ExpoNotifications.getPermissionsAsync();
        let granted = perm?.status === 'granted';
        if (!granted) {
          const req = await ExpoNotifications.requestPermissionsAsync();
          granted = req?.status === 'granted';
        }
        if (!granted) return;
        const tokenRes = await ExpoNotifications.getExpoPushTokenAsync({
          projectId: 'ce02f406-4bd6-49c4-9441-9b56b43fc154',
        });
        if (tokenRes?.data) {
          await itafuteApi.registerPushToken({
            token: String(tokenRes.data),
            role: activeNotifIdentity.role,
            userId: activeNotifIdentity.userId!,
            phone: activeNotifIdentity.phone,
            platform: Platform.OS === 'android' ? 'android' : Platform.OS === 'web' ? 'web' : 'ios',
          });
        }
      } catch {
        // Safe no-op when running in environments without native push entitlement
      }
    })();
  }, [role, activeNotifIdentity.role, activeNotifIdentity.userId, activeNotifIdentity.phone]);

  if (role === null) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <StatusBar style="dark" />
          <RolePickerScreen lang={lang} onChangeLang={setLang} onSelectRole={setRole} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  function handleStartRequest(prefill: RequestPrefill) {
    setRequestPrefill(prefill);
    setActiveTab('requests');
  }

  function handleCheckoutOffer(offer: ListingWithSeller) {
    setSelectedItem(null);
    if (offer.listing.vertical === 'service') {
      setBookingOffer(offer);
      return;
    }
    setCheckoutOffer(offer);
  }

  function handleBookService(offer: ListingWithSeller) {
    setSelectedItem(null);
    setBookingOffer(offer);
  }

  function handleOrderComplete() {
    setCheckoutOffer(null);
    setOrdersSection('orders');
    setOrdersRefreshSignal((n) => n + 1);
    setActiveTab('orders');
  }

  function handleBookingComplete() {
    setBookingOffer(null);
    setOrdersSection('bookings');
    setOrdersRefreshSignal((n) => n + 1);
    setActiveTab('orders');
  }

  async function handleMarkAllRead() {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await itafuteApi.markAllNotificationsRead(activeNotifIdentity);
    } catch {
      // ignore
    }
  }

  function handleSelectNotification(notif: AppNotification) {
    setNotificationsOpen(false);
    if (!notif.read) {
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      void itafuteApi.markNotificationRead(notif.id).catch(() => {});
    }
    if (role === 'customer') {
      setProfessionalsDirectoryOpen(false);
      if (notif.type === 'booking_created' || notif.type === 'booking_updated') {
        setOrdersSection(notif.entityId?.startsWith('cbk-') ? 'creators' : 'bookings');
        setOrdersRefreshSignal((n) => n + 1);
        setActiveTab('orders');
      } else if (notif.type === 'order_update') {
        setOrdersSection('orders');
        setOrdersRefreshSignal((n) => n + 1);
        setActiveTab('orders');
      } else {
        setActiveTab('requests');
      }
    } else if (role === 'seller') {
      if (notif.type === 'booking_created' || notif.type === 'booking_updated' || notif.type === 'order_update') {
        setSellerTab('orders');
      } else if (notif.type === 'campaign_invite' || notif.type === 'campaign_payout') {
        setSellerTab('creators');
      } else {
        setSellerTab('requests');
      }
    } else if (role === 'creator') {
      setCreatorTab(notif.type === 'campaign_payout' ? 'wallet' : 'jobs');
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {/* Inspiration Mockup Clean Header: Bold ITAFUTE logo + crisp Bell, Bag & Account icons */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.brandBlock}
            onPress={() => {
              if (role === 'customer') {
                setProfessionalsDirectoryOpen(false);
                setActiveTab('home');
              } else if (role === 'seller') {
                setSellerTab('inventory');
              } else {
                setCreatorTab('studio');
              }
            }}
            activeOpacity={0.75}
          >
            <Image
              source={require('./assets/logo.png')}
              style={{ width: 112, height: 44 }}
              resizeMode="contain"
            />
          </TouchableOpacity>

          <View style={styles.headerIcons}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                void refreshNotifications();
                setNotificationsOpen(true);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="notifications-outline" size={23} color="#0F172A" />
              {unreadCount > 0 ? (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                if (role === 'customer') setCartOpen(true);
                else setSellerTab('orders');
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="cart-outline" size={24} color="#0F172A" />
              {role === 'customer' && totalCartCount > 0 ? (
                <View style={[styles.notifBadge, { backgroundColor: '#11182A' }]}>
                  <Text style={styles.notifBadgeText}>
                    {totalCartCount > 9 ? '9+' : totalCartCount}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.accountAvatarBtn}
              onPress={() => setAccountSheetOpen(true)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={
                  role === 'seller'
                    ? 'storefront-outline'
                    : role === 'creator'
                      ? 'videocam-outline'
                      : 'person-outline'
                }
                size={18}
                color="#0F172A"
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Active Screen */}
        <View style={styles.screenContainer}>
          {role === 'creator' ? (
            authenticatedCreator ? (
              <CreatorWorkspaceScreen
                lang={lang}
                activeTab={creatorTab}
                authenticatedCreator={authenticatedCreator}
                onProfileUpdated={setAuthenticatedCreator}
                onSignOut={() => setAuthenticatedCreator(null)}
              />
            ) : (
              <CreatorAuthScreen
                lang={lang}
                onAuthenticated={(creator) => {
                  setAuthenticatedCreator(creator);
                  setCreatorTab('studio');
                }}
              />
            )
          ) : role === 'seller' ? (
            authenticatedSeller ? (
              sellerTab === 'creators' ? (
                <CreatorsStudioScreen
                  lang={lang}
                  mode="business"
                  initialView="discover"
                  seller={authenticatedSeller}
                />
              ) : (
                <SellerPortalScreen
                  lang={lang}
                  activeTab={sellerTab}
                  authenticatedSeller={authenticatedSeller}
                  onSellerUpdated={setAuthenticatedSeller}
                  onSignOut={() => setAuthenticatedSeller(null)}
                />
              )
            ) : (
              <SellerAuthScreen
                lang={lang}
                onAuthenticated={(seller) => {
                  setAuthenticatedSeller(seller);
                  setSellerTab('inventory');
                }}
              />
            )
          ) : professionalsDirectoryOpen ? (
            <ProfessionalsDirectoryScreen
              lang={lang}
              customer={authenticatedCustomer}
              onClose={() => setProfessionalsDirectoryOpen(false)}
              onBookService={handleBookService}
            />
          ) : (
            <>
              {activeTab === 'home' ? (
                <HomeScreen
                  lang={lang}
                  customer={authenticatedCustomer}
                  followRefreshSignal={followRefreshSignal}
                  onSelectListing={setSelectedItem}
                  onOpenHii={() => {
                    setTafutaMode('assistant');
                    setActiveTab('tafuta');
                  }}
                  onOpenVisual={() => {
                    setTafutaMode('scan');
                    setActiveTab('tafuta');
                  }}
                  onOpenCreators={() => setActiveTab('explore')}
                  onOpenDirectory={() => setProfessionalsDirectoryOpen(true)}
                  onOpenFollowing={() => {
                    setOrdersSection('following');
                    setOrdersRefreshSignal((n) => n + 1);
                    setActiveTab('orders');
                  }}
                  onOpenShop={(sellerId) => setSelectedShopId(sellerId)}
                  onBookService={handleBookService}
                  onStartRequest={handleStartRequest}
                />
              ) : null}

              {activeTab === 'explore' ? (
                <CreatorDiscoveryFeedScreen
                  lang={lang}
                  customer={authenticatedCustomer}
                  onSelectListing={(item) => {
                    setSelectedItem(item);
                  }}
                />
              ) : null}

              {activeTab === 'tafuta' ? (
                <TafutaScreen
                  lang={lang}
                  initialMode={tafutaMode}
                  onSelectListing={setSelectedItem}
                  onStartRequest={handleStartRequest}
                />
              ) : null}

              {activeTab === 'requests' ? (
                <RequestsScreen
                  lang={lang}
                  customer={authenticatedCustomer}
                  prefill={requestPrefill}
                  onConsumePrefill={() => setRequestPrefill(null)}
                  onSelectListing={setSelectedItem}
                />
              ) : null}

              {activeTab === 'orders' ? (
                <OrdersScreen
                  lang={lang}
                  customer={authenticatedCustomer}
                  initialSection={ordersSection}
                  refreshSignal={ordersRefreshSignal}
                  onExplore={() => setActiveTab('home')}
                  onOpenShop={(sellerId) => setSelectedShopId(sellerId)}
                  onOpenCreators={() => setActiveTab('explore')}
                />
              ) : null}
            </>
          )}
        </View>

        {/* Quiet Bottom Navigation (Customer vs Signed-In Seller vs Signed-In Creator) */}
        {(role === 'customer' && !professionalsDirectoryOpen) ||
        (role === 'seller' && authenticatedSeller) ||
        (role === 'creator' && authenticatedCreator) ? (
        <View style={styles.tabBar}>
          {role === 'creator'
            ? CREATOR_TABS.map((tab) => {
                const focused = creatorTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={styles.tabItem}
                    onPress={() => setCreatorTab(tab.key)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.tabRule, focused && { backgroundColor: '#6D28D9' }]} />
                    <Ionicons
                      name={tab.icon}
                      size={19}
                      color={focused ? '#6D28D9' : TOKENS.color.textMuted}
                    />
                    <Text style={[styles.tabLabel, focused && { color: '#6D28D9', fontWeight: '700' }]}>
                      {sw ? tab.labelSw : tab.labelEn}
                    </Text>
                  </TouchableOpacity>
                );
              })
            : role === 'seller'
            ? (authenticatedSeller?.businessType === 'service' ? SELLER_SERVICE_TABS : SELLER_PRODUCT_TABS).map((tab) => {
                const focused = sellerTab === tab.key;
                const sellerAccent = authenticatedSeller?.businessType === 'service' ? '#6D28D9' : TOKENS.color.accent;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={styles.tabItem}
                    onPress={() => setSellerTab(tab.key)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.tabRule, focused && { backgroundColor: sellerAccent }]} />
                    <Ionicons
                      name={tab.icon}
                      size={19}
                      color={focused ? sellerAccent : TOKENS.color.textMuted}
                    />
                    <Text style={[styles.tabLabel, focused && { color: sellerAccent, fontWeight: '700' }]}>
                      {sw ? tab.labelSw : tab.labelEn}
                    </Text>
                  </TouchableOpacity>
                );
              })
            : TABS.map((tab) => {
                const focused = activeTab === tab.key;
                const tabLabel = tab.labelKey ? t[tab.labelKey] : sw ? (tab.labelSw ?? '') : (tab.labelEn ?? '');
                const isTafuta = tab.key === 'tafuta';
                if (isTafuta) {
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={styles.centerTabItem}
                      onPress={() => setActiveTab(tab.key)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.centerActionBtn}>
                        <Ionicons name="search-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.centerActionLabel}>{tabLabel}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={styles.tabItem}
                    onPress={() => setActiveTab(tab.key)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.tabRule, focused && styles.tabRuleActive]} />
                    <Ionicons
                      name={tab.icon}
                      size={19}
                      color={focused ? TOKENS.color.accent : TOKENS.color.textMuted}
                    />
                    <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
                      {tabLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
        </View>
        ) : null}

        {/* Product Detail & Price Comparison Ledger */}
        <ProductCompareModal
          visible={selectedItem !== null}
          item={selectedItem}
          lang={lang}
          onClose={() => setSelectedItem(null)}
          onCheckoutOffer={handleCheckoutOffer}
          onAddToCart={handleAddToCart}
          onBookService={handleBookService}
          onOpenShop={(sellerId) => setSelectedShopId(sellerId)}
          onSelectProduct={(nextItem) => setSelectedItem(nextItem)}
        />

        {/* In-App Seller Shop Storefront (Shop Products & Book Services Directly) */}
        <ShopProfileModal
          visible={selectedShopId !== null}
          sellerId={selectedShopId}
          customer={authenticatedCustomer}
          lang={lang}
          cartCount={totalCartCount}
          onClose={() => setSelectedShopId(null)}
          onCheckoutOffer={handleCheckoutOffer}
          onAddToCart={handleAddToCart}
          onOpenCart={() => setCartOpen(true)}
          onBookService={handleBookService}
          onFollowChanged={() => setFollowRefreshSignal((n) => n + 1)}
        />

        {/* Multi-Item Shopping Bag & Per-Shop Consolidated Checkout */}
        <CartModal
          visible={cartOpen}
          items={cartItems}
          customer={authenticatedCustomer}
          lang={lang}
          onClose={() => setCartOpen(false)}
          onUpdateQty={handleUpdateCartQty}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onOpenShop={(sellerId) => setSelectedShopId(sellerId)}
          onOrdersCompleted={() => {
            setCartOpen(false);
            setProfessionalsDirectoryOpen(false);
            setOrdersSection('orders');
            setOrdersRefreshSignal((n) => n + 1);
            setActiveTab('orders');
          }}
        />

        {/* Phase 2 In-App Checkout Modal */}
        <CheckoutModal
          visible={checkoutOffer !== null}
          offer={checkoutOffer}
          customer={authenticatedCustomer}
          lang={lang}
          onClose={() => setCheckoutOffer(null)}
          onOrderComplete={handleOrderComplete}
        />

        {/* In-App Service Appointment Booking Modal */}
        <ServiceBookingModal
          visible={bookingOffer !== null}
          offer={bookingOffer}
          customer={authenticatedCustomer}
          lang={lang}
          onClose={() => setBookingOffer(null)}
          onBookingComplete={handleBookingComplete}
        />

        {/* Customer Phone + PIN Account Modal */}
        <CustomerAuthModal
          visible={customerAuthOpen}
          customer={authenticatedCustomer}
          lang={lang}
          onClose={() => setCustomerAuthOpen(false)}
          onAuthenticated={(cust) => {
            setAuthenticatedCustomer(cust);
            void persistClientState({ customer: cust });
            void itafuteApi
              .syncGuestFollowing({
                guestFollowerKey: getGuestFollowerKey(),
                customerId: cust.id,
                customerName: cust.fullName,
              })
              .catch(() => {});
            setOrdersRefreshSignal((n) => n + 1);
          }}
          onSignOut={() => {
            setAuthenticatedCustomer(null);
            void persistClientState({ customer: null });
          }}
        />

        {/* Real-Time Notifications Center */}
        <NotificationsModal
          visible={notificationsOpen}
          notifications={notifications}
          unreadCount={unreadCount}
          lang={lang}
          onClose={() => setNotificationsOpen(false)}
          onMarkAllRead={handleMarkAllRead}
          onSelectNotification={handleSelectNotification}
        />

        {/* Clean Account, Role Switcher & Language Slide-Up Sheet */}
        <Modal
          visible={accountSheetOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setAccountSheetOpen(false)}
        >
          <TouchableOpacity
            style={styles.sheetBackdrop}
            activeOpacity={1}
            onPress={() => setAccountSheetOpen(false)}
          >
            <TouchableOpacity activeOpacity={1} style={styles.sheetCard}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>{sw ? 'Akaunti & Mipangilio' : 'Account & Mode'}</Text>

              {/* Customer Account Quick Card */}
              <TouchableOpacity
                style={styles.customerAccStrip}
                onPress={() => {
                  setAccountSheetOpen(false);
                  setCustomerAuthOpen(true);
                }}
                activeOpacity={0.82}
              >
                <View style={styles.customerAccIcon}>
                  <Ionicons name="person-circle-outline" size={24} color="#1D4ED8" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.customerAccTitle}>
                    {authenticatedCustomer
                      ? authenticatedCustomer.fullName
                      : sw ? 'Ingia / Fungua Akaunti ya Mteja' : 'Customer Sign In / Register'}
                  </Text>
                  <Text style={styles.customerAccSub}>
                    {authenticatedCustomer
                      ? `${authenticatedCustomer.phone} · ${authenticatedCustomer.district}`
                      : sw ? 'Hifadhi oda, miadi ya huduma na upate arifa' : 'Sync orders, service bookings & live alerts'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#64748B" />
              </TouchableOpacity>

              <Text style={styles.sheetLabel}>{sw ? 'Chagua Hali' : 'Switch Mode'}</Text>
              <View style={styles.sheetRow}>
                <TouchableOpacity
                  style={[styles.sheetOption, role === 'customer' && styles.sheetOptionActive]}
                  onPress={() => {
                    setRole('customer');
                    setAccountSheetOpen(false);
                  }}
                >
                  <Ionicons
                    name="bag-handle-outline"
                    size={18}
                    color={role === 'customer' ? '#1D4ED8' : '#475569'}
                  />
                  <Text style={[styles.sheetOptionText, role === 'customer' && styles.sheetOptionTextActive]}>
                    {sw ? 'Mnunuzi (Shop)' : 'Customer (Shop)'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sheetOption, role === 'seller' && styles.sheetOptionActive]}
                  onPress={() => {
                    setRole('seller');
                    setAccountSheetOpen(false);
                  }}
                >
                  <Ionicons
                    name="storefront-outline"
                    size={18}
                    color={role === 'seller' ? '#1D4ED8' : '#475569'}
                  />
                  <Text style={[styles.sheetOptionText, role === 'seller' && styles.sheetOptionTextActive]}>
                    {sw ? 'Muuzaji (Sell)' : 'Seller (Shop)'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sheetRow}>
                <TouchableOpacity
                  style={[styles.sheetOption, role === 'creator' && styles.sheetOptionActive]}
                  onPress={() => {
                    setRole('creator');
                    setAccountSheetOpen(false);
                  }}
                >
                  <Ionicons
                    name="videocam-outline"
                    size={18}
                    color={role === 'creator' ? '#6D28D9' : '#475569'}
                  />
                  <Text style={[styles.sheetOptionText, role === 'creator' && styles.sheetOptionTextActive]}>
                    {sw ? 'Creator Studio (Influencer)' : 'Creator Studio (Influencer)'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.sheetLabel}>{sw ? 'Lugha' : 'Language'}</Text>
              <View style={styles.sheetRow}>
                <TouchableOpacity
                  style={[styles.sheetOption, lang === 'en' && styles.sheetOptionActive]}
                  onPress={() => setLang('en')}
                >
                  <Text style={[styles.sheetOptionText, lang === 'en' && styles.sheetOptionTextActive]}>
                    English (EN)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sheetOption, lang === 'sw' && styles.sheetOptionActive]}
                  onPress={() => setLang('sw')}
                >
                  <Text style={[styles.sheetOptionText, lang === 'sw' && styles.sheetOptionTextActive]}>
                    Kiswahili (SW)
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.sheetCloseBtn}
                onPress={() => setAccountSheetOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.sheetCloseText}>{sw ? 'Funga' : 'Done'}</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: TOKENS.color.bg,
  },
  header: {
    height: 58,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  logoLens: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontSize: 23,
    lineHeight: 26,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.9,
  },
  wordmarkDot: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  notifBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  customerAccStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  customerAccIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerAccTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  customerAccSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  accountAvatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    gap: 14,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 4,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  sheetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sheetRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sheetOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  sheetOptionActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  sheetOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  sheetOptionTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  sheetCloseBtn: {
    height: 46,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  sheetCloseText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  screenContainer: {
    flex: 1,
    backgroundColor: TOKENS.color.bg,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.surface,
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
    paddingHorizontal: TOKENS.space[2],
    paddingBottom: TOKENS.space[1],
  },
  tabItem: {
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: TOKENS.space[1],
    position: 'relative',
  },
  centerTabItem: {
    flex: 1.15,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerActionBtn: {
    backgroundColor: '#D24400',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    shadowColor: '#D24400',
    shadowOpacity: 0.24,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  centerActionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tabRule: {
    position: 'absolute',
    top: 0,
    width: 24,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'transparent',
  },
  tabRuleActive: {
    backgroundColor: TOKENS.color.accent,
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  tabLabelActive: {
    color: TOKENS.color.accent,
    fontWeight: '700',
  },
});
