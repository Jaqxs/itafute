import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import type { LanguageCode } from '@itafute/shared';
import { SellerPortalScreen, type SellerTabKey } from './src/screens/SellerPortalScreen';
import { TOKENS } from './src/theme/tokens';

const SELLER_TABS: {
  key: SellerTabKey;
  labelEn: string;
  labelSw: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'inventory', labelEn: 'Shop', labelSw: 'Duka', icon: 'storefront-outline' },
  { key: 'requests', labelEn: 'Requests', labelSw: 'Maombi', icon: 'document-text-outline' },
  { key: 'sync', labelEn: 'Sync', labelSw: 'Unganisha', icon: 'sync-outline' },
  { key: 'orders', labelEn: 'Orders', labelSw: 'Oda', icon: 'bicycle-outline' },
  { key: 'profile', labelEn: 'Profile', labelSw: 'Wasifu', icon: 'person-outline' },
];

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [activeTab, setActiveTab] = useState<SellerTabKey>('inventory');

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {/* Quiet Top Bar */}
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <Text style={styles.wordmark}>ITAFUTE</Text>
            <Text style={styles.roleTag}>Seller</Text>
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

        <View style={styles.screenContainer}>
          <SellerPortalScreen lang={lang} activeTab={activeTab} />
        </View>

        {/* Quiet Bottom Navigation */}
        <View style={styles.tabBar}>
          {SELLER_TABS.map((tab) => {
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
                  {lang === 'sw' ? tab.labelSw : tab.labelEn}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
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
  roleTag: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: TOKENS.color.accent,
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
