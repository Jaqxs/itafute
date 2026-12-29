import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  DeliverySchedulePreset,
  Order,
  OrderDeliveryMethod,
  OrderDispute,
  OrderDisputeReason,
  OrderFulfillmentStatus,
  ShopWorker,
} from '../../../packages/shared/src/types.ts';
import { notifyRecipient, normalizePhoneKey } from './notifications.ts';
import {
  auditLogs,
  orderDisputes,
  orders,
  refundReserve,
  riders,
  saveStore,
  sellers,
} from './store.ts';

const LOCAL_CONFIRM_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours for local Boda / shop pickup
const UPCOUNTRY_CONFIRM_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours for upcountry bus parcels

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(body));
}

async function readBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

function recordOrderAudit(actorId: string, action: string, entityType: string, entityId: string): void {
  auditLogs.push({
    id: `aud-${auditLogs.length + 1}`,
    actorId,
    action,
    entityType,
    entityId,
    createdAt: new Date().toISOString(),
  });
  saveStore();
}

export function resolveRequestedDeliverySchedule(
  preset?: DeliverySchedulePreset,
  customDate?: string,
  now = new Date(),
): {
  preset: DeliverySchedulePreset;
  requestedDeliveryDate: string;
  requestedDeliveryLabel: string;
} {
  const toIsoDate = (d: Date) => d.toISOString().slice(0, 10);
  const chosenPreset: DeliverySchedulePreset = preset ?? 'asap';

  if (chosenPreset === 'tomorrow') {
    const tmr = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    return {
      preset: 'tomorrow',
      requestedDeliveryDate: toIsoDate(tmr),
      requestedDeliveryLabel: 'Tomorrow',
    };
  }
  if (chosenPreset === 'later_today') {
    return {
      preset: 'later_today',
      requestedDeliveryDate: toIsoDate(now),
      requestedDeliveryLabel: 'Later today',
    };
  }
  if (chosenPreset === 'custom_date' && customDate && /^\d{4}-\d{2}-\d{2}$/.test(customDate.trim())) {
    return {
      preset: 'custom_date',
      requestedDeliveryDate: customDate.trim(),
      requestedDeliveryLabel: customDate.trim(),
    };
  }
  return {
    preset: 'asap',
    requestedDeliveryDate: toIsoDate(now),
    requestedDeliveryLabel: 'As soon as possible',
  };
}

export function getEffectiveFulfillmentStatus(order: Order): OrderFulfillmentStatus {
  if (order.fulfillmentStatus) return order.fulfillmentStatus;
  switch (order.status) {
    case 'cancelled':
      return 'cancelled';
    case 'disputed':
      return 'disputed';
    case 'completed':
      return 'completed';
    case 'delivered':
      return 'delivered';
    case 'picked_up':
    case 'dispatched':
      return 'dispatched';
    case 'ready_for_pickup':
      return 'ready_for_pickup';
    case 'preparing':
      return 'preparing';
    case 'accepted':
      return 'accepted';
    default:
      return 'new_order';
  }
}

export function hasReliableDeliveryEvidence(order: Order): boolean {
  if (Boolean(order.riderCollectedAt && order.riderDeliveredAt)) return true;
  if (Boolean(order.busParcel?.receiptImageUrl || order.busParcel?.trackingNumber)) return true;
  if (Boolean(order.preDispatchPhotoUrls && order.preDispatchPhotoUrls.length > 0)) return true;
  if (order.deliveryMethod === 'shop_pickup' && Boolean(order.deliveredAt)) return true;
  return false;
}

/**
 * Automated background sweep:
 * 1. Reminds shops about pending / active orders due today or tomorrow.
 * 2. Reminds buyers to confirm receipt on delivered orders.
 * 3. Auto-completes delivered orders after 24h (local) or 48h (upcountry bus)
 *    when reliable delivery evidence exists and no dispute was opened.
 */
export function reconcileOrdersAndReminders(nowMs = Date.now()): {
  sellerRemindersSent: number;
  buyerRemindersSent: number;
  autoCompletedCount: number;
} {
  let sellerRemindersSent = 0;
  let buyerRemindersSent = 0;
  let autoCompletedCount = 0;
  let changed = false;

  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const tomorrowIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  for (const order of orders) {
    const fStatus = getEffectiveFulfillmentStatus(order);

    // 1. Shop reminder for pending / un-dispatched orders scheduled for today or tomorrow
    if (
      order.paymentStatus === 'paid' &&
      !order.sellerReminderSentAt &&
      ['new_order', 'accepted', 'preparing', 'ready_for_pickup'].includes(fStatus) &&
      order.requestedDeliveryDate &&
      (order.requestedDeliveryDate === tomorrowIso || order.requestedDeliveryDate <= todayIso)
    ) {
      const seller = sellers.find((s) => s.id === order.sellerId);
      order.sellerReminderSentAt = new Date(nowMs).toISOString();
      changed = true;
      sellerRemindersSent += 1;

      notifyRecipient({
        recipientRole: 'seller',
        recipientId: order.sellerId,
        recipientPhone: seller?.whatsappNumber,
        type: 'delivery_reminder',
        title:
          order.requestedDeliveryDate === tomorrowIso
            ? `Reminder: Order Due Tomorrow (${order.id.toUpperCase()})`
            : `Reminder: Pending Order Due (${order.id.toUpperCase()})`,
        body: `${order.listingTitle} × ${order.quantity} for ${order.customerName || order.customerPhone} is scheduled for ${order.requestedDeliveryLabel || order.requestedDeliveryDate}.`,
        entityId: order.id,
      });
    }

    // 2. Buyer confirmation reminder & 24h/48h auto-completion
    if (fStatus === 'delivered' && !order.disputeId) {
      const deliveredMs = order.deliveredAt ? Date.parse(order.deliveredAt) : 0;
      const eligibleMs = order.autoCompleteEligibleAt ? Date.parse(order.autoCompleteEligibleAt) : 0;

      // Send reminder halfway through window if buyer hasn't confirmed yet
      if (
        !order.buyerReminderSentAt &&
        deliveredMs > 0 &&
        nowMs - deliveredMs >= 6 * 60 * 60 * 1000
      ) {
        order.buyerReminderSentAt = new Date(nowMs).toISOString();
        changed = true;
        buyerRemindersSent += 1;
        notifyRecipient({
          recipientRole: 'customer',
          recipientId: order.customerId || '',
          recipientPhone: order.customerPhone,
          type: 'buyer_confirm_receipt',
          title: `Have you received your order? (${order.id.toUpperCase()})`,
          body: `Please confirm receipt of ${order.listingTitle} or report a problem in ITAFUTE Orders.`,
          entityId: order.id,
        });
      }

      // Auto-complete once window (24h local / 48h upcountry) expires WITH reliable delivery evidence
      if (eligibleMs > 0 && nowMs >= eligibleMs && hasReliableDeliveryEvidence(order)) {
        order.fulfillmentStatus = 'completed';
        order.status = 'completed';
        order.autoCompleted = true;
        order.payoutStatus = 'released';
        order.updatedAt = new Date(nowMs).toISOString();
        allocatePlatformReserveFromCompletedOrder(order);
        changed = true;
        autoCompletedCount += 1;

        notifyRecipient({
          recipientRole: 'seller',
          recipientId: order.sellerId,
          type: 'order_update',
          title: `Order Auto-Completed (${order.id.toUpperCase()})`,
          body: `Confirmation window closed with verified delivery proof. Payout for ${order.listingTitle} is now released.`,
          entityId: order.id,
        });
      }
    }
  }

  if (changed) saveStore();
  return { sellerRemindersSent, buyerRemindersSent, autoCompletedCount };
}

function allocatePlatformReserveFromCompletedOrder(order: Order): void {
  // Allocate 1.5% from ITAFUTE's own platform fee into the segregated Refund Reserve
  // (never touches seller payout principal or other customers' funds)
  const alreadyAllocated = refundReserve.transactions.some(
    (t) => t.kind === 'platform_fee_allocation' && t.orderId === order.id,
  );
  if (alreadyAllocated || order.totalTzs <= 0) return;
  const contrib = Math.max(500, Math.round(order.totalTzs * 0.015));
  refundReserve.balanceTzs += contrib;
  refundReserve.totalFundedTzs += contrib;
  refundReserve.transactions.unshift({
    id: `rsv-${Date.now().toString(36)}-${refundReserve.transactions.length + 1}`,
    kind: 'platform_fee_allocation',
    amountTzs: contrib,
    orderId: order.id,
    note: `Platform commission allocation from completed order ${order.id.toUpperCase()}`,
    createdAt: new Date().toISOString(),
  });
}

function computeAutoCompleteDeadlineIso(method?: OrderDeliveryMethod, fromMs = Date.now()): string {
  const windowMs = method === 'bus_upcountry' ? UPCOUNTRY_CONFIRM_WINDOW_MS : LOCAL_CONFIRM_WINDOW_MS;
  return new Date(fromMs + windowMs).toISOString();
}

export async function handleOrderProtectionRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  const path = url.pathname;

  // -------------------------------------------------------------------------
  // 1. SHOP WORKERS (OPTIONAL FOR 1-3 PERSON TANZANIAN SHOPS)
  // -------------------------------------------------------------------------
  const addWorkerMatch = path.match(/^\/api\/v1\/sellers\/([^/]+)\/workers$/);
  if (req.method === 'POST' && addWorkerMatch) {
    const seller = sellers.find((s) => s.id === addWorkerMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Seller not found' });
      return true;
    }
    const body = await readBody<{ name?: string; phone?: string; roleLabel?: string }>(req);
    const name = body.name?.trim();
    if (!name) {
      sendJson(res, 400, { error: 'Worker name is required' });
      return true;
    }
    const worker: ShopWorker = {
      id: `wrk-${Date.now().toString(36)}-${(seller.workers?.length ?? 0) + 1}`,
      name,
      phone: body.phone?.trim() || undefined,
      roleLabel: body.roleLabel?.trim() || 'Shop Assistant',
    };
    seller.workers = [...(seller.workers ?? []), worker];
    saveStore();
    sendJson(res, 201, { worker, workers: seller.workers });
    return true;
  }

  const delWorkerMatch = path.match(/^\/api\/v1\/sellers\/([^/]+)\/workers\/([^/]+)$/);
  if (req.method === 'DELETE' && delWorkerMatch) {
    const seller = sellers.find((s) => s.id === delWorkerMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Seller not found' });
      return true;
    }
    seller.workers = (seller.workers ?? []).filter((w) => w.id !== delWorkerMatch[2]);
    saveStore();
    sendJson(res, 200, { workers: seller.workers });
    return true;
  }

  // Assign / unassign order to a shop worker
  const assignWorkerMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/assign-worker$/);
  if (req.method === 'PATCH' && assignWorkerMatch) {
    const order = orders.find((o) => o.id === assignWorkerMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const body = await readBody<{ workerId?: string | null; workerName?: string; workerPhone?: string }>(req);
    const seller = sellers.find((s) => s.id === order.sellerId);

    if (!body.workerId && !body.workerName) {
      order.assignedWorker = undefined;
      order.updatedAt = new Date().toISOString();
      saveStore();
      sendJson(res, 200, { order });
      return true;
    }

    const found = seller?.workers?.find((w) => w.id === body.workerId);
    const assigned: ShopWorker = found ?? {
      id: body.workerId || `wrk-${Date.now().toString(36)}`,
      name: body.workerName?.trim() || 'Shop Staff',
      phone: body.workerPhone?.trim() || undefined,
    };
    order.assignedWorker = assigned;
    order.updatedAt = new Date().toISOString();
    recordOrderAudit(order.sellerId, 'ASSIGN_ORDER_WORKER', 'order', order.id);

    notifyRecipient({
      recipientRole: 'worker',
      recipientId: assigned.id,
      recipientPhone: assigned.phone,
      type: 'worker_assigned',
      title: `Order Assigned to You (${order.id.toUpperCase()})`,
      body: `${order.listingTitle} × ${order.quantity} — scheduled: ${order.requestedDeliveryLabel || 'ASAP'}.`,
      entityId: order.id,
    });
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: order.sellerId,
      type: 'worker_assigned',
      title: `Assigned ${order.id.toUpperCase()} to ${assigned.name}`,
      body: `${assigned.name} is now handling ${order.listingTitle} × ${order.quantity}.`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  // -------------------------------------------------------------------------
  // 2. SIMPLE 7-STEP SHOP ORDER STATUS SYSTEM
  // -------------------------------------------------------------------------
  const statusMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/status$/);
  if (req.method === 'PATCH' && statusMatch) {
    const order = orders.find((o) => o.id === statusMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const body = await readBody<{
      fulfillmentStatus: OrderFulfillmentStatus;
      actorName?: string;
      preDispatchPhotoUrls?: string[];
    }>(req);

    const valid: OrderFulfillmentStatus[] = [
      'new_order',
      'accepted',
      'preparing',
      'ready_for_pickup',
      'dispatched',
      'delivered',
      'completed',
      'cancelled',
    ];
    if (!valid.includes(body.fulfillmentStatus)) {
      sendJson(res, 400, { error: 'Invalid fulfillmentStatus' });
      return true;
    }

    const now = new Date().toISOString();
    order.fulfillmentStatus = body.fulfillmentStatus;
    order.status = body.fulfillmentStatus;
    order.updatedAt = now;

    // Optional pre-dispatch photos (never mandatory for small shops)
    if (Array.isArray(body.preDispatchPhotoUrls) && body.preDispatchPhotoUrls.length > 0) {
      order.preDispatchPhotoUrls = body.preDispatchPhotoUrls;
    }

    if (body.fulfillmentStatus === 'ready_for_pickup') {
      order.readyForPickupAt = now;
      if ((order.deliveryMethod ?? 'boda') === 'boda' && !order.rider) {
        const matchedRider =
          riders.find((r) => r.isOnline && r.verificationStatus === 'verified' && r.district === order.sellerDistrict) ??
          riders.find((r) => r.isOnline && r.verificationStatus === 'verified');
        if (matchedRider) {
          order.rider = matchedRider;
          order.etaMinutes = order.sellerDistrict === order.deliveryDistrict ? 35 : 55;
        }
      }
      if (order.rider) {
        notifyRecipient({
          recipientRole: 'rider',
          recipientId: order.rider.id,
          recipientPhone: order.rider.phone,
          type: 'rider_assigned',
          title: `Pickup Ready at ${order.sellerName} (${order.id.toUpperCase()})`,
          body: `Collect ${order.listingTitle} × ${order.quantity} in ${order.sellerDistrict} → deliver to ${order.deliveryDistrict}.`,
          entityId: order.id,
        });
      }
    }

    if (body.fulfillmentStatus === 'dispatched') {
      notifyRecipient({
        recipientRole: 'customer',
        recipientId: order.customerId || '',
        recipientPhone: order.customerPhone,
        type: 'order_update',
        title: `Order Dispatched (${order.id.toUpperCase()})`,
        body: `${order.listingTitle} is on the way from ${order.sellerName} to ${order.deliveryAddress}.`,
        entityId: order.id,
      });
    }

    if (body.fulfillmentStatus === 'delivered') {
      order.deliveredAt = now;
      order.etaMinutes = 0;
      order.autoCompleteEligibleAt = computeAutoCompleteDeadlineIso(order.deliveryMethod);
      notifyRecipient({
        recipientRole: 'customer',
        recipientId: order.customerId || '',
        recipientPhone: order.customerPhone,
        type: 'buyer_confirm_receipt',
        title: `Have you received your order? (${order.id.toUpperCase()})`,
        body: `${order.sellerName} marked ${order.listingTitle} as delivered. Tap "Yes, I received my order" or "There's a problem".`,
        entityId: order.id,
      });
    }

    if (body.fulfillmentStatus === 'completed' && !order.disputeId) {
      order.payoutStatus = 'released';
      allocatePlatformReserveFromCompletedOrder(order);
    }

    recordOrderAudit(
      body.actorName?.trim() || order.assignedWorker?.name || order.sellerId,
      `ORDER_STATUS_${body.fulfillmentStatus.toUpperCase()}`,
      'order',
      order.id,
    );

    sendJson(res, 200, { order });
    return true;
  }

  // -------------------------------------------------------------------------
  // 3. BODA BODA DELIVERY CONFIRMATION (STRICT COLLECT -> DELIVER ORDER)
  // -------------------------------------------------------------------------
  const riderCollectMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/rider\/collect$/);
  if (req.method === 'POST' && riderCollectMatch) {
    const order = orders.find((o) => o.id === riderCollectMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const now = new Date().toISOString();
    order.riderCollectedAt = now;
    order.fulfillmentStatus = 'dispatched';
    order.status = 'dispatched';
    order.etaMinutes = 20;
    order.updatedAt = now;

    recordOrderAudit(order.rider?.id ?? 'rider', 'RIDER_CONFIRM_COLLECTION', 'order', order.id);

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: order.customerId || '',
      recipientPhone: order.customerPhone,
      type: 'order_update',
      title: `Rider Collected Your Order (${order.id.toUpperCase()})`,
      body: `${order.rider?.fullName ?? 'ITAFUTE Boda'} collected ${order.listingTitle} from ${order.sellerName} and is heading to ${order.deliveryAddress}.`,
      entityId: order.id,
    });
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: order.sellerId,
      type: 'order_update',
      title: `Parcel Collected by Boda (${order.id.toUpperCase()})`,
      body: `${order.rider?.fullName ?? 'Rider'} confirmed collection of ${order.listingTitle}.`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  const riderDeliverMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/rider\/deliver$/);
  if (req.method === 'POST' && riderDeliverMatch) {
    const order = orders.find((o) => o.id === riderDeliverMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    // STRICT RULE: Rider MUST NOT mark an order delivered before collecting it
    if (!order.riderCollectedAt && order.status !== 'picked_up') {
      sendJson(res, 400, {
        error: 'Rider cannot mark an order as delivered before confirming parcel collection.',
      });
      return true;
    }

    const now = new Date().toISOString();
    order.riderDeliveredAt = now;
    order.deliveredAt = now;
    order.etaMinutes = 0;
    order.fulfillmentStatus = 'delivered';
    order.status = 'delivered';
    order.autoCompleteEligibleAt = computeAutoCompleteDeadlineIso('boda');
    order.updatedAt = now;

    recordOrderAudit(order.rider?.id ?? 'rider', 'RIDER_CONFIRM_DELIVERY', 'order', order.id);

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: order.customerId || '',
      recipientPhone: order.customerPhone,
      type: 'buyer_confirm_receipt',
      title: `Have you received your order? (${order.id.toUpperCase()})`,
      body: `${order.rider?.fullName ?? 'ITAFUTE Boda'} delivered ${order.listingTitle}. Please confirm receipt within 24 hours or report an issue.`,
      entityId: order.id,
    });
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: order.sellerId,
      type: 'order_update',
      title: `Order Delivered by Boda (${order.id.toUpperCase()})`,
      body: `Waiting for buyer confirmation (auto-completes in 24h if no issue is reported).`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  // -------------------------------------------------------------------------
  // 4. BUS & UPCOUNTRY PARCEL DISPATCH + RECEIPT UPLOAD
  // -------------------------------------------------------------------------
  const busDispatchMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/bus-dispatch$/);
  if (req.method === 'POST' && busDispatchMatch) {
    const order = orders.find((o) => o.id === busDispatchMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const body = await readBody<{
      transportCompany?: string;
      receiptImageUrl?: string;
      trackingNumber?: string;
      expectedArrivalDate?: string;
      collectionPointInfo?: string;
      preDispatchPhotoUrls?: string[];
    }>(req);

    const transportCompany = body.transportCompany?.trim();
    if (!transportCompany) {
      sendJson(res, 400, { error: 'Bus or transport company name is required' });
      return true;
    }

    const now = new Date().toISOString();
    order.deliveryMethod = 'bus_upcountry';
    order.busParcel = {
      transportCompany,
      receiptImageUrl: body.receiptImageUrl?.trim() || undefined,
      trackingNumber: body.trackingNumber?.trim() || undefined,
      expectedArrivalDate: body.expectedArrivalDate?.trim() || undefined,
      collectionPointInfo: body.collectionPointInfo?.trim() || undefined,
      dispatchedAt: now,
    };
    if (Array.isArray(body.preDispatchPhotoUrls) && body.preDispatchPhotoUrls.length > 0) {
      order.preDispatchPhotoUrls = body.preDispatchPhotoUrls;
    }
    order.fulfillmentStatus = 'dispatched';
    order.status = 'dispatched';
    order.updatedAt = now;

    recordOrderAudit(order.sellerId, 'DISPATCH_UPCOUNTRY_BUS_PARCEL', 'order', order.id);

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: order.customerId || '',
      recipientPhone: order.customerPhone,
      type: 'order_update',
      title: `Sent via ${transportCompany} (${order.id.toUpperCase()})`,
      body: `${order.listingTitle} was dispatched via ${transportCompany}${order.busParcel.trackingNumber ? ` (Receipt #${order.busParcel.trackingNumber})` : ''}${order.busParcel.expectedArrivalDate ? ` · Expected: ${order.busParcel.expectedArrivalDate}` : ''}. View your parcel ticket in Orders.`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  // Mark upcountry bus parcel arrived at destination terminal -> starts 48h buyer confirmation window
  const busArrivedMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/bus-arrived$/);
  if (req.method === 'POST' && busArrivedMatch) {
    const order = orders.find((o) => o.id === busArrivedMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const now = new Date().toISOString();
    order.deliveredAt = now;
    order.fulfillmentStatus = 'delivered';
    order.status = 'delivered';
    order.autoCompleteEligibleAt = computeAutoCompleteDeadlineIso('bus_upcountry');
    order.updatedAt = now;

    recordOrderAudit(order.sellerId, 'CONFIRM_BUS_PARCEL_ARRIVAL', 'order', order.id);

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: order.customerId || '',
      recipientPhone: order.customerPhone,
      type: 'buyer_confirm_receipt',
      title: `Parcel Arrived — Confirm Collection (${order.id.toUpperCase()})`,
      body: `Your ${order.busParcel?.transportCompany ?? 'bus'} parcel has arrived${order.busParcel?.collectionPointInfo ? ` at ${order.busParcel.collectionPointInfo}` : ''}. Please confirm receipt within 48 hours or report a problem.`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  // -------------------------------------------------------------------------
  // 5. BUYER DELIVERY CONFIRMATION ("Yes, I received my order")
  // -------------------------------------------------------------------------
  const buyerConfirmMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/confirm-receipt$/);
  if (req.method === 'POST' && buyerConfirmMatch) {
    const order = orders.find((o) => o.id === buyerConfirmMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    if (order.disputeId) {
      sendJson(res, 400, { error: 'Cannot complete an order while an active dispute is open' });
      return true;
    }

    const now = new Date().toISOString();
    order.buyerConfirmedAt = now;
    order.deliveredAt = order.deliveredAt ?? now;
    order.fulfillmentStatus = 'completed';
    order.status = 'completed';
    if (order.paymentStatus === 'paid') {
      order.payoutStatus = 'released';
      allocatePlatformReserveFromCompletedOrder(order);
    }
    order.updatedAt = now;

    recordOrderAudit(order.customerId ?? 'customer', 'BUYER_CONFIRM_ORDER_RECEIPT', 'order', order.id);

    notifyRecipient({
      recipientRole: 'seller',
      recipientId: order.sellerId,
      type: 'order_update',
      title: `Buyer Confirmed Receipt (${order.id.toUpperCase()})`,
      body: `Customer confirmed receiving ${order.listingTitle}. Order is Completed and your payout is released!`,
      entityId: order.id,
    });

    sendJson(res, 200, { order });
    return true;
  }

  // Trigger automated reminders & 24h/48h auto-completion sweep
  if (req.method === 'POST' && path === '/api/v1/orders/reconcile') {
    const body = await readBody<{ nowIso?: string }>(req);
    const nowMs = body.nowIso ? Date.parse(body.nowIso) : Date.now();
    const summary = reconcileOrdersAndReminders(Number.isFinite(nowMs) ? nowMs : Date.now());
    sendJson(res, 200, summary);
    return true;
  }

  // -------------------------------------------------------------------------
  // 6. BUYER & SELLER PROTECTION / DISPUTE CENTRE
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && path === '/api/v1/disputes') {
    const sellerId = url.searchParams.get('sellerId')?.trim();
    const customerId = url.searchParams.get('customerId')?.trim();
    const customerPhoneKey = normalizePhoneKey(url.searchParams.get('customerPhone') ?? undefined);
    const orderId = url.searchParams.get('orderId')?.trim();

    const list = orderDisputes
      .filter((d) => {
        if (orderId && d.orderId !== orderId) return false;
        if (sellerId && d.sellerId !== sellerId) return false;
        if (customerId || customerPhoneKey) {
          const byId = Boolean(customerId && d.customerId === customerId);
          const byPhone = Boolean(customerPhoneKey && normalizePhoneKey(d.customerPhone) === customerPhoneKey);
          return byId || byPhone;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    sendJson(res, 200, { disputes: list });
    return true;
  }

  const openDisputeMatch = path.match(/^\/api\/v1\/orders\/([^/]+)\/dispute$/);
  if (req.method === 'POST' && openDisputeMatch) {
    const order = orders.find((o) => o.id === openDisputeMatch[1]);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return true;
    }
    const existing = orderDisputes.find((d) => d.orderId === order.id && !d.resolvedAt);
    if (existing) {
      sendJson(res, 409, { error: 'An active dispute already exists for this order', dispute: existing });
      return true;
    }

    const body = await readBody<{
      reason?: OrderDisputeReason;
      buyerExplanation?: string;
      buyerEvidenceUrls?: string[];
    }>(req);

    const validReasons: OrderDisputeReason[] = [
      'wrong_product',
      'damaged_product',
      'missing_items',
      'not_as_described',
      'not_received',
    ];
    if (!body.reason || !validReasons.includes(body.reason) || !body.buyerExplanation?.trim()) {
      sendJson(res, 400, { error: 'Valid dispute reason and short explanation are required' });
      return true;
    }

    const now = new Date().toISOString();
    const dispute: OrderDispute = {
      id: `dsp-${101 + orderDisputes.length}`,
      orderId: order.id,
      listingTitle: order.listingTitle,
      orderTotalTzs: order.totalTzs,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      customerId: order.customerId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      reason: body.reason,
      buyerExplanation: body.buyerExplanation.trim(),
      buyerEvidenceUrls: Array.isArray(body.buyerEvidenceUrls) ? body.buyerEvidenceUrls : [],
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };

    orderDisputes.push(dispute);
    order.disputeId = dispute.id;
    order.fulfillmentStatus = 'disputed';
    order.status = 'disputed';
    // Immediately pause seller payout while dispute is under review
    if (order.payoutStatus !== 'released' && order.payoutStatus !== 'refunded') {
      order.payoutStatus = 'paused_dispute';
    }
    order.updatedAt = now;

    recordOrderAudit(order.customerId ?? 'customer', 'OPEN_ORDER_DISPUTE', 'dispute', dispute.id);

    const seller = sellers.find((s) => s.id === order.sellerId);
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: order.sellerId,
      recipientPhone: seller?.whatsappNumber,
      type: 'dispute_update',
      title: `Dispute Opened on ${order.id.toUpperCase()}`,
      body: `Buyer reported "${body.reason.replace(/_/g, ' ')}" on ${order.listingTitle}. Payout is paused — respond with your details in Orders.`,
      entityId: order.id,
    });
    notifyRecipient({
      recipientRole: 'customer',
      recipientId: order.customerId || '',
      recipientPhone: order.customerPhone,
      type: 'dispute_update',
      title: `Protection Claim Opened (${dispute.id.toUpperCase()})`,
      body: `ITAFUTE Buyer Protection has paused seller payout for ${order.listingTitle} and notified ${order.sellerName}.`,
      entityId: order.id,
    });

    sendJson(res, 201, { dispute, order });
    return true;
  }

  const sellerRespMatch = path.match(/^\/api\/v1\/disputes\/([^/]+)\/seller-response$/);
  if (req.method === 'POST' && sellerRespMatch) {
    const dispute = orderDisputes.find((d) => d.id === sellerRespMatch[1]);
    if (!dispute) {
      sendJson(res, 404, { error: 'Dispute not found' });
      return true;
    }
    const body = await readBody<{
      sellerResponse?: string;
      sellerEvidenceUrls?: string[];
    }>(req);
    if (!body.sellerResponse?.trim()) {
      sendJson(res, 400, { error: 'sellerResponse is required' });
      return true;
    }

    const now = new Date().toISOString();
    dispute.sellerResponse = body.sellerResponse.trim();
    dispute.sellerEvidenceUrls = Array.isArray(body.sellerEvidenceUrls) ? body.sellerEvidenceUrls : [];
    dispute.sellerRespondedAt = now;
    dispute.status = 'seller_responded';
    dispute.updatedAt = now;

    recordOrderAudit(dispute.sellerId, 'SELLER_RESPOND_DISPUTE', 'dispute', dispute.id);

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: dispute.customerId || '',
      recipientPhone: dispute.customerPhone,
      type: 'dispute_update',
      title: `Seller Responded to Claim (${dispute.id.toUpperCase()})`,
      body: `${dispute.sellerName} submitted a response on ${dispute.listingTitle}. ITAFUTE Protection is reviewing both sides.`,
      entityId: dispute.orderId,
    });

    sendJson(res, 200, { dispute });
    return true;
  }

  const reqEvidenceMatch = path.match(/^\/api\/v1\/admin\/disputes\/([^/]+)\/request-evidence$/);
  if (req.method === 'POST' && reqEvidenceMatch) {
    const dispute = orderDisputes.find((d) => d.id === reqEvidenceMatch[1]);
    if (!dispute) {
      sendJson(res, 404, { error: 'Dispute not found' });
      return true;
    }
    const body = await readBody<{ note?: string }>(req);
    const note = body.note?.trim() || 'Please upload additional photo/receipt proof for this high-value order.';
    dispute.adminEvidenceRequestNote = note;
    dispute.status = 'additional_evidence_requested';
    dispute.updatedAt = new Date().toISOString();

    recordOrderAudit('admin-1', 'REQUEST_DISPUTE_EVIDENCE', 'dispute', dispute.id);

    notifyRecipient({
      recipientRole: 'seller',
      recipientId: dispute.sellerId,
      type: 'dispute_update',
      title: `Additional Evidence Requested (${dispute.id.toUpperCase()})`,
      body: note,
      entityId: dispute.orderId,
    });
    notifyRecipient({
      recipientRole: 'customer',
      recipientId: dispute.customerId || '',
      recipientPhone: dispute.customerPhone,
      type: 'dispute_update',
      title: `Additional Evidence Requested (${dispute.id.toUpperCase()})`,
      body: note,
      entityId: dispute.orderId,
    });

    sendJson(res, 200, { dispute });
    return true;
  }

  const resolveDisputeMatch = path.match(/^\/api\/v1\/admin\/disputes\/([^/]+)\/resolve$/);
  if (req.method === 'POST' && resolveDisputeMatch) {
    const dispute = orderDisputes.find((d) => d.id === resolveDisputeMatch[1]);
    if (!dispute) {
      sendJson(res, 404, { error: 'Dispute not found' });
      return true;
    }
    const order = orders.find((o) => o.id === dispute.orderId);
    if (!order) {
      sendJson(res, 404, { error: 'Associated order not found' });
      return true;
    }

    const body = await readBody<{
      decision?: 'refund_buyer' | 'partial_refund' | 'release_seller';
      refundAmountTzs?: number;
      resolutionNotes?: string;
    }>(req);

    if (!body.decision || !['refund_buyer', 'partial_refund', 'release_seller'].includes(body.decision)) {
      sendJson(res, 400, { error: 'decision must be refund_buyer, partial_refund, or release_seller' });
      return true;
    }

    const now = new Date().toISOString();
    let refundAmount = 0;
    let fundingSource: 'escrow_hold' | 'platform_refund_reserve' | undefined;

    if (body.decision === 'refund_buyer' || body.decision === 'partial_refund') {
      refundAmount =
        body.decision === 'refund_buyer'
          ? order.totalTzs
          : Math.min(order.totalTzs, Math.max(1000, Math.round(body.refundAmountTzs ?? order.totalTzs * 0.5)));

      if (order.payoutStatus === 'held_in_escrow' || order.payoutStatus === 'paused_dispute') {
        // Order's own escrowed payment is still held — refund directly from THIS order's held funds
        fundingSource = 'escrow_hold';
      } else {
        // Post-release goodwill/protection claim: draw ONLY from ITAFUTE's segregated Refund Reserve
        // NEVER commingle or touch funds belonging to other customers or other sellers!
        if (refundReserve.balanceTzs < refundAmount) {
          sendJson(res, 400, {
            error: `Insufficient segregated Refund Reserve balance (available TZS ${refundReserve.balanceTzs.toLocaleString('en-US')}). Top up the dedicated Refund Reserve first — other customers'/sellers' funds cannot be used.`,
          });
          return true;
        }
        fundingSource = 'platform_refund_reserve';
        refundReserve.balanceTzs -= refundAmount;
        refundReserve.totalDisbursedTzs += refundAmount;
        refundReserve.transactions.unshift({
          id: `rsv-${Date.now().toString(36)}-${refundReserve.transactions.length + 1}`,
          kind: 'dispute_refund_payout',
          amountTzs: refundAmount,
          orderId: order.id,
          disputeId: dispute.id,
          note: `Post-release buyer protection refund for ${order.id.toUpperCase()} (${dispute.id.toUpperCase()})`,
          createdAt: now,
        });
      }

      order.payoutStatus = body.decision === 'refund_buyer' ? 'refunded' : 'released';
      if (body.decision === 'refund_buyer') {
        order.paymentStatus = 'refunded';
        order.fulfillmentStatus = 'cancelled';
        order.status = 'cancelled';
      } else {
        order.fulfillmentStatus = 'completed';
        order.status = 'completed';
      }
    } else {
      // release_seller
      order.payoutStatus = 'released';
      order.fulfillmentStatus = 'completed';
      order.status = 'completed';
      allocatePlatformReserveFromCompletedOrder(order);
    }

    order.disputeId = undefined;
    order.updatedAt = now;

    dispute.resolutionDecision = body.decision;
    dispute.refundAmountTzs = refundAmount;
    dispute.refundFundingSource = fundingSource;
    dispute.resolutionNotes = body.resolutionNotes?.trim() || 'Reviewed evidence from both buyer and seller.';
    dispute.status =
      body.decision === 'refund_buyer'
        ? 'resolved_refund_buyer'
        : body.decision === 'partial_refund'
          ? 'resolved_partial_refund'
          : 'resolved_release_seller';
    dispute.resolvedAt = now;
    dispute.updatedAt = now;

    recordOrderAudit('admin-1', `RESOLVE_DISPUTE_${body.decision.toUpperCase()}`, 'dispute', dispute.id);

    const decisionSummary =
      body.decision === 'refund_buyer'
        ? `Full refund of TZS ${refundAmount.toLocaleString('en-US')} approved for buyer.`
        : body.decision === 'partial_refund'
          ? `Partial refund of TZS ${refundAmount.toLocaleString('en-US')} approved; remainder released to seller.`
          : `Claim closed in seller's favour; order payout released.`;

    notifyRecipient({
      recipientRole: 'customer',
      recipientId: dispute.customerId || '',
      recipientPhone: dispute.customerPhone,
      type: 'dispute_update',
      title: `Dispute Resolved (${dispute.id.toUpperCase()})`,
      body: `${decisionSummary} ${dispute.resolutionNotes}`,
      entityId: order.id,
    });
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: dispute.sellerId,
      type: 'dispute_update',
      title: `Dispute Resolved (${dispute.id.toUpperCase()})`,
      body: `${decisionSummary} ${dispute.resolutionNotes}`,
      entityId: order.id,
    });

    sendJson(res, 200, { dispute, order, refundReserve });
    return true;
  }

  // -------------------------------------------------------------------------
  // 7. SEPARATELY FUNDED REFUND RESERVE LEDGER (ADMIN OVERSIGHT)
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && path === '/api/v1/admin/refund-reserve') {
    const escrowHeldOrdersTzs = orders
      .filter((o) => o.paymentStatus === 'paid' && (o.payoutStatus === 'held_in_escrow' || o.payoutStatus === 'paused_dispute'))
      .reduce((sum, o) => sum + o.totalTzs, 0);
    const pausedDisputeOrdersTzs = orders
      .filter((o) => o.payoutStatus === 'paused_dispute')
      .reduce((sum, o) => sum + o.totalTzs, 0);

    sendJson(res, 200, {
      refundReserve,
      segregatedPools: {
        escrowHeldOrdersTzs,
        pausedDisputeOrdersTzs,
        strictSegregationEnforced: true,
      },
    });
    return true;
  }

  if (req.method === 'POST' && path === '/api/v1/admin/refund-reserve/top-up') {
    const body = await readBody<{ amountTzs?: number; note?: string }>(req);
    const amount = Math.round(Number(body.amountTzs ?? 0));
    if (amount <= 0) {
      sendJson(res, 400, { error: 'Positive amountTzs is required' });
      return true;
    }
    refundReserve.balanceTzs += amount;
    refundReserve.totalFundedTzs += amount;
    refundReserve.transactions.unshift({
      id: `rsv-${Date.now().toString(36)}-${refundReserve.transactions.length + 1}`,
      kind: 'top_up',
      amountTzs: amount,
      note: body.note?.trim() || 'Admin capital injection into dedicated ITAFUTE Refund Reserve',
      createdAt: new Date().toISOString(),
    });
    recordOrderAudit('admin-1', 'TOP_UP_REFUND_RESERVE', 'refund_reserve', 'primary');
    sendJson(res, 200, { refundReserve });
    return true;
  }

  return false;
}
