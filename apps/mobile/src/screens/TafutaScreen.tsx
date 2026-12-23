import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LanguageCode } from '@itafute/shared';
import type { ListingWithSeller } from '../api/client';
import { ItafuteHiiScreen } from './ItafuteHiiScreen';
import { VisualSearchScreen } from './VisualSearchScreen';
import { TOKENS } from '../theme/tokens';

export type TafutaMode = 'assistant' | 'scan';

interface TafutaScreenProps {
  lang: LanguageCode;
  initialMode?: TafutaMode;
  onSelectListing: (item: ListingWithSeller) => void;
  onStartRequest: (prefill: { descriptionText: string; district?: string }) => void;
}

export function TafutaScreen({
  lang,
  initialMode = 'assistant',
  onSelectListing,
  onStartRequest,
}: TafutaScreenProps) {
  const sw = lang === 'sw';
  const [mode, setMode] = useState<TafutaMode>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  return (
    <View style={styles.root}>
      {/* Unified Tafuta Top Mode Switcher: AI Assistant | Scan Photo */}
      <View style={styles.switcherWrap}>
        <View style={styles.switcherTrack}>
          <TouchableOpacity
            style={[styles.switcherBtn, mode === 'assistant' && styles.switcherBtnActive]}
            onPress={() => setMode('assistant')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="sparkles-outline"
              size={15}
              color={mode === 'assistant' ? '#FFFFFF' : TOKENS.color.textSecondary}
            />
            <Text style={[styles.switcherText, mode === 'assistant' && styles.switcherTextActive]}>
              {sw ? 'Msaidizi (Andika)' : 'AI Assistant'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.switcherBtn, mode === 'scan' && styles.switcherBtnActive]}
            onPress={() => setMode('scan')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="scan-outline"
              size={15}
              color={mode === 'scan' ? '#FFFFFF' : TOKENS.color.textSecondary}
            />
            <Text style={[styles.switcherText, mode === 'scan' && styles.switcherTextActive]}>
              {sw ? 'Tafuta kwa Picha' : 'Scan Photo'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
        {mode === 'assistant' ? (
          <ItafuteHiiScreen
            lang={lang}
            onSelectListing={onSelectListing}
            onStartRequest={onStartRequest}
          />
        ) : (
          <VisualSearchScreen
            lang={lang}
            onSelectListing={onSelectListing}
            onStartRequest={onStartRequest}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  switcherWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  switcherTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  switcherBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
  },
  switcherBtnActive: {
    backgroundColor: '#1D4ED8',
  },
  switcherText: {
    fontSize: 13,
    fontWeight: '600',
    color: TOKENS.color.textSecondary,
  },
  switcherTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
});
