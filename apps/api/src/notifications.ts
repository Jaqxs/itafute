import type {
  AppNotification,
  NotificationType,
  PushDeviceRegistration,
} from '../../../packages/shared/src/types.ts';
import { notifications, pushDevices, saveStore } from './store.ts';

export function normalizePhoneKey(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length >= 10) return `255${digits.slice(1, 10)}`;
  if (digits.startsWith('255') && digits.length >= 12) return digits.slice(0, 12);
  if (digits.length === 9) return `255${digits}`;
  return digits;
}

function isLivePushDisabled(): boolean {
  return process.env.NODE_ENV === 'test' || process.env.ITAFUTE_DISABLE_PUSH === '1';
}

async function dispatchExpoPush(tokens: string[], title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  if (isLivePushDisabled() || tokens.length === 0) return;
  const validTokens = tokens.filter((t) => /^ExponentPushToken\[.+\]$|^ExpoPushToken\[.+\]$/.test(t));
  if (validTokens.length === 0) return;

  const messages = validTokens.map((to) => ({
    to,
    sound: 'default',
    title,
    body,
    data: data ?? {},
  }));

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Never fail an API request if Expo push relay is unreachable
  }
}

export function notifyRecipient(params: {
  recipientRole: 'customer' | 'seller' | 'creator';
  recipientId: string;
  recipientPhone?: string;
  type: NotificationType;
  title: string;
  body: string;
  entityId?: string;
}): AppNotification {
  const phoneKey = normalizePhoneKey(params.recipientPhone);
  const entry: AppNotification = {
    id: `ntf-${Date.now().toString(36)}-${notifications.length + 1}`,
    recipientRole: params.recipientRole,
    recipientId: params.recipientId || (phoneKey ? `phone:${phoneKey}` : 'guest'),
    recipientPhoneNormalized: phoneKey || undefined,
    type: params.type,
    title: params.title,
    body: params.body,
    entityId: params.entityId,
    read: false,
    createdAt: new Date().toISOString(),
  };

  notifications.push(entry);
  if (notifications.length > 500) {
    notifications.splice(0, notifications.length - 500);
  }
  saveStore();

  // Match registered push devices by userId or normalized phone
  const matchingTokens = pushDevices
    .filter(
      (d) =>
        d.role === params.recipientRole &&
        ((params.recipientId && d.userId === params.recipientId) ||
          (phoneKey && d.phoneNormalized === phoneKey)),
    )
    .map((d) => d.token);

  if (matchingTokens.length > 0) {
    void dispatchExpoPush([...new Set(matchingTokens)], params.title, params.body, {
      notificationId: entry.id,
      type: params.type,
      entityId: params.entityId,
    });
  }

  return entry;
}

export function listRecipientNotifications(params: {
  role: 'customer' | 'seller' | 'creator';
  userId?: string;
  phone?: string;
}): { notifications: AppNotification[]; unreadCount: number } {
  const uid = params.userId?.trim() || '';
  const phoneKey = normalizePhoneKey(params.phone);

  const matched = notifications
    .filter((n) => {
      if (n.recipientRole !== params.role) return false;
      if (uid && n.recipientId === uid) return true;
      if (phoneKey && (n.recipientPhoneNormalized === phoneKey || n.recipientId === `phone:${phoneKey}`)) {
        return true;
      }
      // Guest customer fallback when no account signed in yet (matches default 'cust-1' requests)
      if (params.role === 'customer' && !uid && !phoneKey && n.recipientId === 'cust-1') {
        return true;
      }
      return false;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60);

  const unreadCount = matched.filter((n) => !n.read).length;
  return { notifications: matched, unreadCount };
}

export function markNotificationsRead(params: {
  role?: 'customer' | 'seller' | 'creator';
  userId?: string;
  phone?: string;
  notificationId?: string;
}): number {
  let updated = 0;
  if (params.notificationId) {
    const target = notifications.find((n) => n.id === params.notificationId);
    if (target && !target.read) {
      target.read = true;
      updated = 1;
      saveStore();
    }
    return updated;
  }

  const uid = params.userId?.trim() || '';
  const phoneKey = normalizePhoneKey(params.phone);
  for (const n of notifications) {
    if (params.role && n.recipientRole !== params.role) continue;
    const hit =
      (uid && n.recipientId === uid) ||
      (phoneKey && (n.recipientPhoneNormalized === phoneKey || n.recipientId === `phone:${phoneKey}`)) ||
      (params.role === 'customer' && !uid && !phoneKey && n.recipientId === 'cust-1');
    if (hit && !n.read) {
      n.read = true;
      updated += 1;
    }
  }
  if (updated > 0) saveStore();
  return updated;
}

export function registerPushDevice(params: {
  token: string;
  role: 'customer' | 'seller' | 'creator';
  userId: string;
  phone?: string;
  platform?: 'ios' | 'android' | 'web';
}): PushDeviceRegistration {
  const cleanToken = params.token.trim();
  const phoneNormalized = normalizePhoneKey(params.phone) || undefined;
  const now = new Date().toISOString();

  const existing = pushDevices.find((d) => d.token === cleanToken && d.role === params.role);
  if (existing) {
    existing.userId = params.userId;
    existing.phoneNormalized = phoneNormalized ?? existing.phoneNormalized;
    existing.platform = params.platform ?? existing.platform;
    existing.updatedAt = now;
    saveStore();
    return existing;
  }

  const reg: PushDeviceRegistration = {
    token: cleanToken,
    role: params.role,
    userId: params.userId,
    phoneNormalized,
    platform: params.platform ?? 'ios',
    updatedAt: now,
  };
  pushDevices.push(reg);
  saveStore();
  return reg;
}
