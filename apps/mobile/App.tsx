import React, { useState } from 'react';
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import {
  I18N_STRINGS,
  type CreatorProfile,
  type LanguageCode,
  type SellerProfile,
} from '@itafute/shared';
import type { ListingWithSeller } from './src/api/client';
import { CheckoutModal } from './src/components/CheckoutModal';
import { ProductCompareModal } from './src/components/ProductCompareModal';
import { CreatorAuthScreen } from './src/screens/CreatorAuthScreen';
import { CreatorDiscoveryFeedScreen } from './src/screens/CreatorDiscoveryFeedScreen';
import { CreatorsStudioScreen } from './src/screens/CreatorsStudioScreen';
import { CreatorWorkspaceScreen, type CreatorTabKey } from './src/screens/CreatorWorkspaceScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { RequestsScreen, type RequestPrefill } from './src/screens/RequestsScreen';
import { RolePickerScreen, type AppRole } from './src/screens/RolePickerScreen';
import { SellerAuthScreen } from './src/screens/SellerAuthScreen';
import { SellerPortalScreen, type SellerTabKey } from './src/screens/SellerPortalScreen';
import { TafutaScreen, type TafutaMode } from './src/screens/TafutaScreen';
import { TOKENS } from './src/theme/tokens';

type TabKey = 'home' | 'tafuta' | 'requests' | 'orders';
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
  { key: 'home', labelKey: 'tabHome', icon: 'compass-outline' },
  { key: 'tafuta', labelEn: 'Tafuta', labelSw: 'Tafuta', icon: 'search-outline' },
  { key: 'requests', labelKey: 'tabRequests', icon: 'document-text-outline' },
  { key: 'orders', labelKey: 'tabOrders', icon: 'receipt-outline' },
];

export default function App() {
  const [role, setRole] = useState<AppRole | null>(null);
  const [lang, setLang] = useState<LanguageCode>('en');
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [tafutaMode, setTafutaMode] = useState<TafutaMode>('assistant');
  const [creatorDiscoveryOpen, setCreatorDiscoveryOpen] = useState(false);
  const [sellerTab, setSellerTab] = useState<SellerNavKey>('inventory');
  const [creatorTab, setCreatorTab] = useState<CreatorTabKey>('studio');
  const [authenticatedSeller, setAuthenticatedSeller] = useState<SellerProfile | null>(null);
  const [authenticatedCreator, setAuthenticatedCreator] = useState<CreatorProfile | null>(null);
  const [selectedItem, setSelectedItem] = useState<ListingWithSeller | null>(null);
  const [checkoutOffer, setCheckoutOffer] = useState<ListingWithSeller | null>(null);
  const [requestPrefill, setRequestPrefill] = useState<RequestPrefill | null>(null);
  const [ordersRefreshSignal, setOrdersRefreshSignal] = useState(0);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  const t = I18N_STRINGS[lang];
  const sw = lang === 'sw';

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
    setCheckoutOffer(offer);
  }

  function handleOrderComplete() {
    setCheckoutOffer(null);
    setOrdersRefreshSignal((n) => n + 1);
    setActiveTab('orders');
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
                setCreatorDiscoveryOpen(false);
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
                if (role === 'customer') setActiveTab('requests');
                else setSellerTab('requests');
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="notifications-outline" size={23} color="#0F172A" />
              <View style={styles.notifDot} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                if (role === 'customer') setActiveTab('orders');
                else setSellerTab('orders');
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="cart-outline" size={24} color="#0F172A" />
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
          ) : creatorDiscoveryOpen ? (
            <CreatorDiscoveryFeedScreen
              lang={lang}
              onSelectListing={(item) => {
                setSelectedItem(item);
              }}
              onClose={() => setCreatorDiscoveryOpen(false)}
            />
          ) : (
            <>
              {activeTab === 'home' ? (
                <HomeScreen
                  lang={lang}
                  onSelectListing={setSelectedItem}
                  onOpenHii={() => {
                    setTafutaMode('assistant');
                    setActiveTab('tafuta');
                  }}
                  onOpenVisual={() => {
                    setTafutaMode('scan');
                    setActiveTab('tafuta');
                  }}
                  onOpenCreators={() => setCreatorDiscoveryOpen(true)}
                  onStartRequest={handleStartRequest}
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
                  prefill={requestPrefill}
                  onConsumePrefill={() => setRequestPrefill(null)}
                  onSelectListing={setSelectedItem}
                />
              ) : null}

              {activeTab === 'orders' ? (
                <OrdersScreen
                  lang={lang}
                  refreshSignal={ordersRefreshSignal}
                  onExplore={() => setActiveTab('home')}
                />
              ) : null}
            </>
          )}
        </View>

        {/* Quiet Bottom Navigation (Customer vs Signed-In Seller vs Signed-In Creator) */}
        {(role === 'customer' && !creatorDiscoveryOpen) ||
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
        />

        {/* Phase 2 In-App Checkout Modal */}
        <CheckoutModal
          visible={checkoutOffer !== null}
          offer={checkoutOffer}
          lang={lang}
          onClose={() => setCheckoutOffer(null)}
          onOrderComplete={handleOrderComplete}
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
    backgroundColor: '#1D4ED8',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    shadowColor: '#1D4ED8',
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
