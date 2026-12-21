import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { I18N_STRINGS, type LanguageCode, type SellerProfile } from '@itafute/shared';
import type { ListingWithSeller } from './src/api/client';
import { CheckoutModal } from './src/components/CheckoutModal';
import { ProductCompareModal } from './src/components/ProductCompareModal';
import { HomeScreen } from './src/screens/HomeScreen';
import { ItafuteHiiScreen } from './src/screens/ItafuteHiiScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { RequestsScreen, type RequestPrefill } from './src/screens/RequestsScreen';
import { RolePickerScreen, type AppRole } from './src/screens/RolePickerScreen';
import { SellerAuthScreen } from './src/screens/SellerAuthScreen';
import { SellerPortalScreen, type SellerTabKey } from './src/screens/SellerPortalScreen';
import { VisualSearchScreen } from './src/screens/VisualSearchScreen';
import { TOKENS } from './src/theme/tokens';

type TabKey = 'home' | 'hii' | 'visual' | 'requests' | 'orders';

const SELLER_TABS: {
  key: SellerTabKey;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'inventory', labelEn: 'Catalog', labelSw: 'Bidhaa', icon: 'cube-outline' },
  { key: 'requests', labelEn: 'Requests', labelSw: 'Maombi', icon: 'chatbubbles-outline' },
  { key: 'sync', labelEn: 'IG Sync', labelSw: 'Instagram', icon: 'logo-instagram' },
  { key: 'orders', labelEn: 'Orders', labelSw: 'Maagizo', icon: 'bicycle-outline' },
  { key: 'profile', labelEn: 'Shop', labelSw: 'Duka', icon: 'storefront-outline' },
];

const TABS: {
  key: TabKey;
  labelKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', labelKey: 'tabHome', icon: 'compass-outline' },
  { key: 'hii', labelKey: 'tabHii', icon: 'chatbubble-outline' },
  { key: 'visual', labelKey: 'tabVisual', icon: 'scan-outline' },
  { key: 'requests', labelKey: 'tabRequests', icon: 'document-text-outline' },
  { key: 'orders', labelKey: 'tabOrders', icon: 'receipt-outline' },
];

export default function App() {
  const [role, setRole] = useState<AppRole | null>(null);
  const [lang, setLang] = useState<LanguageCode>('en');
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [sellerTab, setSellerTab] = useState<SellerTabKey>('inventory');
  const [authenticatedSeller, setAuthenticatedSeller] = useState<SellerProfile | null>(null);
  const [selectedItem, setSelectedItem] = useState<ListingWithSeller | null>(null);
  const [checkoutOffer, setCheckoutOffer] = useState<ListingWithSeller | null>(null);
  const [requestPrefill, setRequestPrefill] = useState<RequestPrefill | null>(null);
  const [ordersRefreshSignal, setOrdersRefreshSignal] = useState(0);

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

        {/* Quiet Top Bar with Role Switcher (Shop / Sell) + Language Toggle */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.brandBlock} onPress={() => setRole(null)} activeOpacity={0.75}>
            <View style={styles.logoMark}>
              <Ionicons name="bag-handle" size={14} color="#FFFFFF" />
            </View>
            <Text style={styles.wordmark}>{t.appName}</Text>
          </TouchableOpacity>

          <View style={styles.headerRight}>
            <View style={styles.roleSwitchTrack}>
              <TouchableOpacity
                style={[styles.roleSwitchBtn, role === 'customer' && styles.roleSwitchBtnActive]}
                onPress={() => setRole('customer')}
                activeOpacity={0.75}
              >
                <Text style={[styles.roleSwitchText, role === 'customer' && styles.roleSwitchTextActive]}>
                  {sw ? 'Nunua' : 'Shop'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.roleSwitchBtn, role === 'seller' && styles.roleSwitchBtnActive]}
                onPress={() => setRole('seller')}
                activeOpacity={0.75}
              >
                <Text style={[styles.roleSwitchText, role === 'seller' && styles.roleSwitchTextActive]}>
                  {sw ? 'Uza' : 'Sell'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.langTrack}>
              <TouchableOpacity
                style={[styles.langCell, lang === 'en' && styles.langCellActive]}
                onPress={() => setLang('en')}
                activeOpacity={0.75}
              >
                <Text style={[styles.langText, lang === 'en' && styles.langTextActive]}>EN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.langCell, lang === 'sw' && styles.langCellActive]}
                onPress={() => setLang('sw')}
                activeOpacity={0.75}
              >
                <Text style={[styles.langText, lang === 'sw' && styles.langTextActive]}>SW</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Active Screen */}
        <View style={styles.screenContainer}>
          {role === 'seller' ? (
            authenticatedSeller ? (
              <SellerPortalScreen
                lang={lang}
                activeTab={sellerTab}
                authenticatedSeller={authenticatedSeller}
                onSignOut={() => setAuthenticatedSeller(null)}
              />
            ) : (
              <SellerAuthScreen
                lang={lang}
                onAuthenticated={(seller) => {
                  setAuthenticatedSeller(seller);
                  setSellerTab('inventory');
                }}
              />
            )
          ) : (
            <>
              {activeTab === 'home' ? (
                <HomeScreen
                  lang={lang}
                  onSelectListing={setSelectedItem}
                  onOpenHii={() => setActiveTab('hii')}
                  onOpenVisual={() => setActiveTab('visual')}
                  onStartRequest={handleStartRequest}
                />
              ) : null}

              {activeTab === 'hii' ? (
                <ItafuteHiiScreen
                  lang={lang}
                  onSelectListing={setSelectedItem}
                  onStartRequest={handleStartRequest}
                />
              ) : null}

              {activeTab === 'visual' ? (
                <VisualSearchScreen
                  lang={lang}
                  onSelectListing={setSelectedItem}
                  onStartRequest={handleStartRequest}
                />
              ) : null}

              {activeTab === 'requests' ? (
                <RequestsScreen
                  lang={lang}
                  prefill={requestPrefill}
                  onConsumePrefill={() => setRequestPrefill(null)}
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

        {/* Quiet Bottom Navigation (Customer vs Signed-In Seller) */}
        {role === 'customer' || authenticatedSeller ? (
        <View style={styles.tabBar}>
          {role === 'seller'
            ? SELLER_TABS.map((tab) => {
                const focused = sellerTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={styles.tabItem}
                    onPress={() => setSellerTab(tab.key)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.tabRule, focused && styles.tabRuleActive]} />
                    <Ionicons
                      name={tab.icon}
                      size={19}
                      color={focused ? TOKENS.color.accent : TOKENS.color.textMuted}
                    />
                    <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
                      {sw ? tab.labelSw : tab.labelEn}
                    </Text>
                  </TouchableOpacity>
                );
              })
            : TABS.map((tab) => {
                const focused = activeTab === tab.key;
                const isCenterScan = tab.key === 'visual';
                if (isCenterScan) {
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={styles.centerTabItem}
                      onPress={() => setActiveTab(tab.key)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.centerActionBtn}>
                        <Ionicons name="scan-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.centerActionLabel}>{t[tab.labelKey]}</Text>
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
                      {t[tab.labelKey]}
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
    height: 56,
    paddingHorizontal: TOKENS.space[5],
    backgroundColor: TOKENS.color.bg,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.color.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logoMark: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontSize: 19,
    lineHeight: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.6,
  },
  cityLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.textMuted,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  roleSwitchTrack: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.raised,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: 2,
    gap: 2,
  },
  roleSwitchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleSwitchBtnActive: {
    backgroundColor: TOKENS.color.accent,
  },
  roleSwitchText: {
    fontSize: 11,
    fontWeight: '600',
    color: TOKENS.color.textSecondary,
  },
  roleSwitchTextActive: {
    color: TOKENS.color.white,
  },
  langTrack: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.raised,
    borderRadius: TOKENS.radius.control,
    borderWidth: 1,
    borderColor: TOKENS.color.hairline,
    padding: 2,
    gap: 2,
  },
  langCell: {
    paddingHorizontal: TOKENS.space[3],
    paddingVertical: TOKENS.space[1],
    borderRadius: TOKENS.radius.tag,
  },
  langCellActive: {
    backgroundColor: TOKENS.color.surface,
    ...TOKENS.shadow.subtle,
  },
  langText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textMuted,
  },
  langTextActive: {
    color: TOKENS.color.textPrimary,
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
