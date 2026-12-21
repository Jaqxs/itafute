import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { I18N_STRINGS, type LanguageCode } from '@itafute/shared';
import type { ListingWithSeller } from './src/api/client';
import { CheckoutModal } from './src/components/CheckoutModal';
import { ProductCompareModal } from './src/components/ProductCompareModal';
import { HomeScreen } from './src/screens/HomeScreen';
import { ItafuteHiiScreen } from './src/screens/ItafuteHiiScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { RequestsScreen, type RequestPrefill } from './src/screens/RequestsScreen';
import { VisualSearchScreen } from './src/screens/VisualSearchScreen';
import { TOKENS } from './src/theme/tokens';

type TabKey = 'home' | 'hii' | 'visual' | 'requests' | 'orders';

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
  const [lang, setLang] = useState<LanguageCode>('en');
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [selectedItem, setSelectedItem] = useState<ListingWithSeller | null>(null);
  const [checkoutOffer, setCheckoutOffer] = useState<ListingWithSeller | null>(null);
  const [requestPrefill, setRequestPrefill] = useState<RequestPrefill | null>(null);
  const [ordersRefreshSignal, setOrdersRefreshSignal] = useState(0);

  const t = I18N_STRINGS[lang];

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

        {/* Quiet Top Bar */}
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <Text style={styles.wordmark}>{t.appName}</Text>
            <Text style={styles.cityLabel}>Dar es Salaam</Text>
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

        {/* Active Screen */}
        <View style={styles.screenContainer}>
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
        </View>

        {/* Quiet Bottom Navigation */}
        <View style={styles.tabBar}>
          {TABS.map((tab) => {
            const focused = activeTab === tab.key;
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
                  size={18}
                  color={focused ? TOKENS.color.accent : TOKENS.color.textMuted}
                />
                <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
                  {t[tab.labelKey]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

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
    alignItems: 'baseline',
    gap: TOKENS.space[2],
  },
  wordmark: {
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
    letterSpacing: 0.4,
  },
  cityLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.textMuted,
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
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: TOKENS.space[1],
    position: 'relative',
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
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.textMuted,
  },
  tabLabelActive: {
    color: TOKENS.color.accent,
    fontWeight: '500',
  },
});
