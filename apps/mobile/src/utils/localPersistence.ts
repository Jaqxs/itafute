import { Platform } from 'react-native';
import type { CustomerProfile } from '@itafute/shared';
import type { ListingWithSeller } from '../api/client';

export interface CartEntry {
  offer: ListingWithSeller;
  quantity: number;
}

export interface PersistedClientState {
  guestFollowerKey: string;
  cart: CartEntry[];
  customer: CustomerProfile | null;
  lastBookingPhone?: string;
}

const STORAGE_KEY = 'itafute_client_state_v1';
const FILE_NAME = 'itafute_client_state_v1.json';

function generateGuestKey(): string {
  return `viewer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let memoryState: PersistedClientState = {
  guestFollowerKey: generateGuestKey(),
  cart: [],
  customer: null,
  lastBookingPhone: undefined,
};

let hydrated = false;

function sanitizeLoadedState(raw: unknown): PersistedClientState {
  if (!raw || typeof raw !== 'object') return memoryState;
  const obj = raw as Partial<PersistedClientState>;
  const guestFollowerKey =
    typeof obj.guestFollowerKey === 'string' && obj.guestFollowerKey.trim()
      ? obj.guestFollowerKey.trim()
      : memoryState.guestFollowerKey;
  const cart = Array.isArray(obj.cart)
    ? obj.cart.filter(
        (entry): entry is CartEntry =>
          Boolean(
            entry &&
              typeof entry === 'object' &&
              entry.offer?.listing?.id &&
              entry.offer?.seller?.id &&
              typeof entry.quantity === 'number' &&
              entry.quantity >= 1,
          ),
      )
    : [];
  const customer =
    obj.customer && typeof obj.customer === 'object' && typeof obj.customer.id === 'string'
      ? obj.customer
      : null;
  const lastBookingPhone =
    typeof obj.lastBookingPhone === 'string' && obj.lastBookingPhone.trim()
      ? obj.lastBookingPhone.trim()
      : undefined;

  return {
    guestFollowerKey,
    cart,
    customer,
    lastBookingPhone,
  };
}

async function readFromNativeFile(): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const FileSystem = require('expo-file-system');
    if (FileSystem?.documentDirectory && typeof FileSystem.readAsStringAsync === 'function') {
      const path = `${FileSystem.documentDirectory}${FILE_NAME}`;
      const info = await FileSystem.getInfoAsync?.(path);
      if (info && !info.exists) return null;
      return await FileSystem.readAsStringAsync(path);
    }
    if (FileSystem?.File && FileSystem?.Paths?.document) {
      const file = new FileSystem.File(FileSystem.Paths.document, FILE_NAME);
      if (file.exists) {
        return await file.text();
      }
    }
  } catch {
    // Safe fallback to in-memory cache
  }
  return null;
}

async function writeToNativeFile(serialized: string): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const FileSystem = require('expo-file-system');
    if (FileSystem?.documentDirectory && typeof FileSystem.writeAsStringAsync === 'function') {
      const path = `${FileSystem.documentDirectory}${FILE_NAME}`;
      await FileSystem.writeAsStringAsync(path, serialized);
      return;
    }
    if (FileSystem?.File && FileSystem?.Paths?.document) {
      const file = new FileSystem.File(FileSystem.Paths.document, FILE_NAME);
      file.write(serialized);
    }
  } catch {
    // Safe fallback to in-memory cache
  }
}

export async function hydrateClientState(): Promise<PersistedClientState> {
  if (hydrated) return memoryState;
  try {
    if (Platform.OS === 'web' && typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (raw) {
        memoryState = sanitizeLoadedState(JSON.parse(raw));
        hydrated = true;
        return memoryState;
      }
    } else {
      const raw = await readFromNativeFile();
      if (raw) {
        memoryState = sanitizeLoadedState(JSON.parse(raw));
        hydrated = true;
        return memoryState;
      }
    }
  } catch {
    // Ignore corrupt state and persist fresh guest key below
  }
  hydrated = true;
  await persistClientState({});
  return memoryState;
}

export async function persistClientState(
  patch: Partial<PersistedClientState>,
): Promise<PersistedClientState> {
  memoryState = {
    ...memoryState,
    ...patch,
    guestFollowerKey:
      patch.guestFollowerKey?.trim() || memoryState.guestFollowerKey || generateGuestKey(),
  };
  const serialized = JSON.stringify(memoryState);
  try {
    if (Platform.OS === 'web' && typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      globalThis.localStorage?.setItem(STORAGE_KEY, serialized);
    } else {
      await writeToNativeFile(serialized);
    }
  } catch {
    // Ignore write failures
  }
  return memoryState;
}

export function getGuestFollowerKey(): string {
  return memoryState.guestFollowerKey;
}

export function getStableFollowerKey(customer?: CustomerProfile | null): string {
  if (customer?.id) return customer.id;
  if (memoryState.customer?.id) return memoryState.customer.id;
  return memoryState.guestFollowerKey;
}

export function getCachedBookingPhoneHint(): string | undefined {
  return memoryState.customer?.phone || memoryState.lastBookingPhone;
}

export function recordCustomerPhoneHint(phone: string): void {
  const cleaned = phone.trim();
  if (!cleaned) return;
  void persistClientState({ lastBookingPhone: cleaned });
}
