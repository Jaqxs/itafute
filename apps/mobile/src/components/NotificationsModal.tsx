import React from 'react';
import {
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AppNotification, LanguageCode, NotificationType } from '@itafute/shared';

interface NotificationsModalProps {
  visible: boolean;
  notifications: AppNotification[];
  unreadCount: number;
  lang: LanguageCode;
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (notif: AppNotification) => void;
}

function getNotifVisual(type: NotificationType): {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
} {
  switch (type) {
    case 'booking_created':
    case 'booking_updated':
      return { icon: 'calendar', color: '#6D28D9', bg: '#F5F3FF' };
    case 'offer_received':
    case 'offer_accepted':
      return { icon: 'pricetag', color: '#1D4ED8', bg: '#EFF6FF' };
    case 'order_update':
      return { icon: 'bicycle', color: '#059669', bg: '#ECFDF5' };
    case 'campaign_invite':
    case 'campaign_payout':
      return { icon: 'sparkles', color: '#BE185D', bg: '#FDF2F8' };
    default:
      return { icon: 'notifications', color: '#0F172A', bg: '#F1F5F9' };
  }
}

function formatRelativeTime(iso: string, sw: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return sw ? 'Sasa hivi' : 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return sw ? `dk ${mins}` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return sw ? `saa ${hrs}` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return sw ? `siku ${days}` : `${days}d ago`;
}

export function NotificationsModal({
  visible,
  notifications,
  unreadCount,
  lang,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsModalProps) {
  const sw = lang === 'sw';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>{sw ? 'Arifa' : 'Notifications'}</Text>
            {unreadCount > 0 ? (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillText}>{unreadCount}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.headerRight}>
            {unreadCount > 0 ? (
              <TouchableOpacity onPress={onMarkAllRead} style={styles.markAllBtn}>
                <Text style={styles.markAllText}>{sw ? 'Soma zote' : 'Mark all read'}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#0F172A" />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {notifications.length === 0 ? (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="notifications-off-outline" size={26} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>
                {sw ? 'Hakuna arifa mpya bado' : 'No notifications yet'}
              </Text>
              <Text style={styles.emptySub}>
                {sw
                  ? 'Utapokea arifa hapa kwa maagizo, miadi ya huduma, ofa za wauzaji na kampeni.'
                  : 'Real-time updates for your orders, service bookings, seller quotes, and campaigns appear here.'}
              </Text>
            </View>
          ) : (
            notifications.map((item) => {
              const vis = getNotifVisual(item.type);
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.card, !item.read && styles.cardUnread]}
                  onPress={() => onSelectNotification(item)}
                  activeOpacity={0.82}
                >
                  <View style={[styles.iconBox, { backgroundColor: vis.bg }]}>
                    <Ionicons name={vis.icon} size={18} color={vis.color} />
                  </View>
                  <View style={styles.bodyCol}>
                    <View style={styles.topLine}>
                      <Text style={styles.title} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.time}>{formatRelativeTime(item.createdAt, sw)}</Text>
                    </View>
                    <Text style={styles.body} numberOfLines={3}>
                      {item.body}
                    </Text>
                  </View>
                  {!item.read ? <View style={styles.unreadDot} /> : null}
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    height: 56,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  unreadPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#1D4ED8',
  },
  unreadPillText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  markAllBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  markAllText: { fontSize: 12.5, fontWeight: '600', color: '#1D4ED8' },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 16, paddingBottom: 48, gap: 10 },
  emptyBox: {
    paddingVertical: 64,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  emptySub: { fontSize: 13.5, lineHeight: 19, color: '#64748B', textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardUnread: {
    backgroundColor: '#F8FAFC',
    borderColor: '#BFDBFE',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyCol: { flex: 1, gap: 3 },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0F172A' },
  time: { fontSize: 11.5, color: '#64748B' },
  body: { fontSize: 13, lineHeight: 18, color: '#475569' },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1D4ED8',
    marginTop: 6,
  },
});
