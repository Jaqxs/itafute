'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '../../components/PortalShell';
import {
  apiJson,
  type SellerAnalytics,
  type WebBuyerRequest,
  type WebInstagramConnection,
  type WebListing,
  type WebOrder,
  type WebSeller,
} from '../../lib/api';
import { CATEGORIES, colors, DAR_DISTRICTS, formatTzs } from '../../lib/theme';

type SellerTab = 'inventory' | 'requests' | 'instagram' | 'website' | 'orders';

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 6,
  border: `1px solid ${colors.borderStrong}`,
  backgroundColor: colors.surface,
  color: colors.ink,
  fontSize: 14,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  color: colors.inkSecondary,
  marginBottom: 4,
};

const primaryBtn: React.CSSProperties = {
  backgroundColor: colors.accent,
  color: '#FFFFFF',
  border: 'none',
  padding: '9px 16px',
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 600,
};

const secondaryBtn: React.CSSProperties = {
  backgroundColor: colors.surface,
  color: colors.ink,
  border: `1px solid ${colors.borderStrong}`,
  padding: '8px 14px',
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 500,
};

export default function SellerPortalPage() {
  const [sellers, setSellers] = useState<WebSeller[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const [showRegisterForm, setShowRegisterForm] = useState(false);

  const [tab, setTab] = useState<SellerTab>('inventory');
  const [listings, setListings] = useState<WebListing[]>([]);
  const [drafts, setDrafts] = useState<WebListing[]>([]);
  const [requests, setRequests] = useState<WebBuyerRequest[]>([]);
  const [orders, setOrders] = useState<WebOrder[]>([]);
  const [analytics, setAnalytics] = useState<SellerAnalytics | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Register shop form
  const [shopName, setShopName] = useState('');
  const [shopDistrict, setShopDistrict] = useState<string>('Ilala');
  const [shopWard, setShopWard] = useState('');
  const [shopWhatsapp, setShopWhatsapp] = useState('');
  const [shopInstagram, setShopInstagram] = useState('');
  const [shopReturnPolicy, setShopReturnPolicy] = useState('7-day exchange for unused items with receipt');

  // New product form
  const [prodTitle, setProdTitle] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodCategory, setProdCategory] = useState('electronics');
  const [prodPrice, setProdPrice] = useState('');
  const [prodStock, setProdStock] = useState('3');
  const [prodDeliveryFee, setProdDeliveryFee] = useState('5000');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImage, setProdImage] = useState('');

  // Buyer request offer form
  const [activeOfferReqId, setActiveOfferReqId] = useState<string | null>(null);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerDeliveryFee, setOfferDeliveryFee] = useState('5000');
  const [offerEta, setOfferEta] = useState('60');

  // Instagram caption import form
  const [igCaption, setIgCaption] = useState('');
  const [igImageUrl, setIgImageUrl] = useState('');
  const [igConnection, setIgConnection] = useState<WebInstagramConnection | null>(null);
  const [igConnectHandle, setIgConnectHandle] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [draftStocks, setDraftStocks] = useState<Record<string, string>>({});

  // Website sync form
  const [storeUrl, setStoreUrl] = useState('');

  const selectedSeller = sellers.find((s) => s.id === selectedSellerId) ?? null;

  const loadSellers = useCallback(async () => {
    try {
      const data = await apiJson<{ sellers: WebSeller[] }>('/api/v1/sellers');
      setSellers(data.sellers);
      if (data.sellers.length > 0) {
        setSelectedSellerId((prev) =>
          prev && data.sellers.some((s) => s.id === prev) ? prev : data.sellers[0].id,
        );
      } else {
        setShowRegisterForm(true);
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Unable to reach ITAFUTE API.' });
    }
  }, []);

  const loadSellerWorkspace = useCallback(async (sellerId: string) => {
    if (!sellerId) return;
    try {
      const [listData, draftData, reqData, ordData, statData, igStatus] = await Promise.all([
        apiJson<{ listings: WebListing[] }>(`/api/v1/listings?sellerId=${encodeURIComponent(sellerId)}`),
        apiJson<{ drafts: WebListing[] }>(`/api/v1/seller/instagram/drafts?sellerId=${encodeURIComponent(sellerId)}`),
        apiJson<{ requests: WebBuyerRequest[] }>('/api/v1/requests'),
        apiJson<{ orders: WebOrder[] }>('/api/v1/orders'),
        apiJson<SellerAnalytics>(`/api/v1/seller/${encodeURIComponent(sellerId)}/analytics`),
        apiJson<{ connection: WebInstagramConnection | null }>(
          `/api/v1/seller/instagram/status?sellerId=${encodeURIComponent(sellerId)}`,
        ).catch(() => ({ connection: null })),
      ]);
      setListings(listData.listings);
      setDrafts(draftData.drafts);
      setIgConnection(igStatus.connection);
      setRequests(reqData.requests);
      setOrders(ordData.orders.filter((o) => o.sellerId === sellerId));
      setAnalytics(statData);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to load seller workspace.' });
    }
  }, []);

  useEffect(() => {
    loadSellers();
  }, [loadSellers]);

  useEffect(() => {
    if (selectedSellerId) {
      loadSellerWorkspace(selectedSellerId);
    }
  }, [selectedSellerId, loadSellerWorkspace]);

  async function handleRegisterSeller(e: React.FormEvent) {
    e.preventDefault();
    if (!shopName.trim() || !shopWhatsapp.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiJson<{ seller: WebSeller }>('/api/v1/sellers', {
        method: 'POST',
        body: JSON.stringify({
          shopName: shopName.trim(),
          district: shopDistrict,
          ward: shopWard.trim() || undefined,
          whatsappNumber: shopWhatsapp.trim(),
          instagramHandle: shopInstagram.trim() || undefined,
          returnPolicy: shopReturnPolicy.trim() || undefined,
        }),
      });
      setShopName('');
      setShopWard('');
      setShopWhatsapp('');
      setShopInstagram('');
      setShowRegisterForm(false);
      await loadSellers();
      setSelectedSellerId(res.seller.id);
      setNotice({
        kind: 'info',
        text: `Registered "${res.seller.shopName}". An admin can verify your badge from the Admin Dashboard.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Shop registration failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateListing(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSellerId || !prodTitle.trim() || !Number(prodPrice)) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiJson('/api/v1/listings', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          title: prodTitle.trim(),
          brand: prodBrand.trim() || undefined,
          categoryId: prodCategory,
          basePriceTzs: Number(prodPrice),
          stockQty: Math.max(0, Number(prodStock) || 1),
          deliveryFeeTzs: Math.max(0, Number(prodDeliveryFee) || 0),
          description: prodDesc.trim(),
          imageUrls: prodImage.trim() ? [prodImage.trim()] : [],
          status: 'active',
          source: 'manual',
        }),
      });
      setProdTitle('');
      setProdBrand('');
      setProdPrice('');
      setProdDesc('');
      setProdImage('');
      await loadSellerWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: 'Product published live to ITAFUTE search.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Could not publish product.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleListingStatus(item: WebListing) {
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    await apiJson(`/api/v1/listings/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadSellerWorkspace(selectedSellerId);
  }

  async function handleDeleteListing(listingId: string) {
    await apiJson(`/api/v1/listings/${listingId}`, { method: 'DELETE' });
    await loadSellerWorkspace(selectedSellerId);
  }

  async function handleSendOffer(requestId: string) {
    if (!selectedSellerId || !Number(offerPrice)) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiJson(`/api/v1/requests/${requestId}/offers`, {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          offeredPriceTzs: Number(offerPrice),
          deliveryFeeTzs: Math.max(0, Number(offerDeliveryFee) || 0),
          etaMinutes: Math.max(15, Number(offerEta) || 60),
        }),
      });
      setActiveOfferReqId(null);
      setOfferPrice('');
      await loadSellerWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: 'Offer sent directly to the customer in the ITAFUTE mobile app.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to send offer.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectInstagramAccount() {
    if (!selectedSellerId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiJson<{
        connection: WebInstagramConnection;
        syncResult?: { createdDrafts: WebListing[]; newMediaCount: number; skippedDuplicates: number } | null;
      }>('/api/v1/seller/instagram/connect', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          igUsername: igConnectHandle.trim() || selectedSeller?.instagramHandle || undefined,
          accountType: 'BUSINESS',
          autoSyncNow: true,
        }),
      });
      setIgConnection(res.connection);
      await loadSellerWorkspace(selectedSellerId);
      const count = res.syncResult?.createdDrafts.length ?? 0;
      setNotice({
        kind: 'info',
        text: `Connected @${res.connection.igUsername} via Meta Official API. ${count} AI product draft${count === 1 ? '' : 's'} extracted from Photos & Reels.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram connection failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncInstagramNow() {
    if (!selectedSellerId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiJson<{ connection: WebInstagramConnection }>('/api/v1/seller/instagram/sync', {
        method: 'POST',
        body: JSON.stringify({ sellerId: selectedSellerId }),
      });
      setIgConnection(res.connection);
      await loadSellerWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: res.connection.lastSyncSummary || 'Instagram catalog synced.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram sync failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectInstagram() {
    if (!selectedSellerId) return;
    setBusy(true);
    try {
      const res = await apiJson<{ connection: WebInstagramConnection }>('/api/v1/seller/instagram/disconnect', {
        method: 'POST',
        body: JSON.stringify({ sellerId: selectedSellerId }),
      });
      setIgConnection(res.connection);
      setNotice({ kind: 'info', text: 'Instagram account disconnected.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Disconnect failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportInstagram(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSellerId || !igCaption.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiJson<{ draft: WebListing; aiPowered: boolean }>('/api/v1/seller/instagram/import', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          caption: igCaption.trim(),
          imageUrl: igImageUrl.trim() || undefined,
        }),
      });
      setIgCaption('');
      setIgImageUrl('');
      setDraftPrices((prev) => ({ ...prev, [res.draft.id]: String(res.draft.basePriceTzs || '') }));
      setDraftStocks((prev) => ({ ...prev, [res.draft.id]: String(res.draft.stockQty || 3) }));
      await loadSellerWorkspace(selectedSellerId);
      setNotice({
        kind: 'info',
        text: `Imported draft "${res.draft.title}"${res.aiPowered ? ' with Gemini AI extraction' : ''}. Confirm price & stock below to publish.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Instagram import failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveDraft(draft: WebListing) {
    const priceTzs = Number(draftPrices[draft.id] ?? draft.basePriceTzs);
    const stockQty = Math.max(1, Number(draftStocks[draft.id] ?? draft.stockQty) || 1);
    if (!priceTzs || priceTzs <= 0) {
      setNotice({ kind: 'error', text: 'Enter a valid TZS price before publishing.' });
      return;
    }
    setBusy(true);
    try {
      await apiJson('/api/v1/seller/instagram/approve', {
        method: 'POST',
        body: JSON.stringify({ listingId: draft.id, priceTzs, stockQty }),
      });
      await loadSellerWorkspace(selectedSellerId);
      setNotice({ kind: 'info', text: `"${draft.title}" is now live in ITAFUTE search.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleWebsiteSync(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSellerId || !storeUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiJson<{ importedCount: number; message: string; platformDetected: string }>(
        '/api/v1/seller/website/sync',
        {
          method: 'POST',
          body: JSON.stringify({ sellerId: selectedSellerId, storeUrl: storeUrl.trim(), limit: 15 }),
        },
      );
      await loadSellerWorkspace(selectedSellerId);
      setNotice({ kind: res.importedCount > 0 ? 'info' : 'error', text: res.message });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Website sync failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvanceOrder(orderId: string) {
    await apiJson(`/api/v1/orders/${orderId}/advance`, { method: 'PATCH' });
    await loadSellerWorkspace(selectedSellerId);
    setNotice({ kind: 'info', text: `Updated delivery milestone for order ${orderId}.` });
  }

  return (
    <PortalShell
      title={selectedSeller ? `${selectedSeller.shopName}` : 'Business / Seller Portal'}
      subtitle={
        selectedSeller
          ? `${selectedSeller.ward ? `${selectedSeller.ward}, ` : ''}${selectedSeller.district} · ${selectedSeller.whatsappNumber}${selectedSeller.instagramHandle ? ` · ${selectedSeller.instagramHandle}` : ''} · Status: ${selectedSeller.verificationStatus}`
          : 'Register your Dar es Salaam shop to publish live inventory, respond to buyer requests, and sync Instagram or website catalogs.'
      }
      actions={
        <>
          {sellers.length > 0 && (
            <select
              aria-label="Select shop"
              value={selectedSellerId}
              onChange={(e) => setSelectedSellerId(e.target.value)}
              style={{ ...inputStyle, width: 220 }}
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName} ({s.verificationStatus})
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => setShowRegisterForm((v) => !v)} style={secondaryBtn}>
            {showRegisterForm ? 'Close Form' : '+ Register Shop'}
          </button>
        </>
      }
    >
      {notice && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 8,
            marginBottom: 20,
            fontSize: 14,
            backgroundColor: notice.kind === 'error' ? colors.dangerSoft : colors.accentSoft,
            color: notice.kind === 'error' ? colors.danger : colors.accent,
            border: `1px solid ${notice.kind === 'error' ? '#F5C2C2' : '#DDD0F7'}`,
          }}
        >
          {notice.text}
        </div>
      )}

      {showRegisterForm && (
        <form
          onSubmit={handleRegisterSeller}
          style={{
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 600 }}>Register Dar es Salaam Shop</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div>
              <label style={labelStyle}>Shop Name *</label>
              <input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="e.g. Kariakoo Tech Hub" style={inputStyle} required />
            </div>
            <div>
              <label style={labelStyle}>District *</label>
              <select value={shopDistrict} onChange={(e) => setShopDistrict(e.target.value)} style={inputStyle}>
                {DAR_DISTRICTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Ward / Street</label>
              <input value={shopWard} onChange={(e) => setShopWard(e.target.value)} placeholder="e.g. Kariakoo, Uhuru St" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>WhatsApp Number *</label>
              <input value={shopWhatsapp} onChange={(e) => setShopWhatsapp(e.target.value)} placeholder="+255712345678" style={inputStyle} required />
            </div>
            <div>
              <label style={labelStyle}>Instagram Handle</label>
              <input value={shopInstagram} onChange={(e) => setShopInstagram(e.target.value)} placeholder="@yourshop_tz" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Return Policy</label>
              <input value={shopReturnPolicy} onChange={(e) => setShopReturnPolicy(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            <button type="submit" disabled={busy} style={primaryBtn}>
              {busy ? 'Registering...' : 'Create Shop Profile'}
            </button>
          </div>
        </form>
      )}

      {selectedSeller && (
        <>
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: 12,
              marginBottom: 24,
            }}
          >
            {[
              { label: 'Active Products', value: String(analytics?.activeListings ?? 0), sub: `${analytics?.totalStockUnits ?? 0} units in stock` },
              { label: 'Open Buyer Requests', value: String(analytics?.openBuyerRequests ?? 0), sub: `${analytics?.offersSubmitted ?? 0} offers sent` },
              { label: 'IG Draft Queue', value: String(drafts.length), sub: 'Awaiting price confirm' },
              { label: 'Paid Revenue', value: formatTzs(analytics?.grossRevenueTzs ?? 0), sub: `${analytics?.totalOrders ?? 0} total orders` },
            ].map((k) => (
              <div
                key={k.label}
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 12, color: colors.inkMuted, fontWeight: 500 }}>{k.label}</div>
                <div className="tabular" style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{k.value}</div>
                <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>{k.sub}</div>
              </div>
            ))}
          </section>

          <div
            style={{
              display: 'flex',
              gap: 4,
              borderBottom: `1px solid ${colors.border}`,
              marginBottom: 20,
              overflowX: 'auto',
            }}
          >
            {(
              [
                ['inventory', `Inventory (${listings.length})`],
                ['requests', `Buyer Requests (${requests.length})`],
                ['instagram', `Instagram Sync (${drafts.length})`],
                ['website', 'Website Auto-Sync'],
                ['orders', `Orders & Boda (${orders.length})`],
              ] as const
            ).map(([key, label]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  style={{
                    background: 'none',
                    border: 'none',
                    borderBottom: active ? `2px solid ${colors.accent}` : '2px solid transparent',
                    padding: '10px 14px',
                    fontSize: 14,
                    fontWeight: active ? 600 : 500,
                    color: active ? colors.accent : colors.inkSecondary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {tab === 'inventory' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <form
                onSubmit={handleCreateListing}
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 20,
                }}
              >
                <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 600 }}>Publish New Product</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={labelStyle}>Product Title *</label>
                    <input value={prodTitle} onChange={(e) => setProdTitle(e.target.value)} placeholder="e.g. HP EliteBook 840 G11 Core Ultra 7 16GB 512GB" style={inputStyle} required />
                  </div>
                  <div>
                    <label style={labelStyle}>Brand</label>
                    <input value={prodBrand} onChange={(e) => setProdBrand(e.target.value)} placeholder="e.g. HP, Apple, Nike" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Category</label>
                    <select value={prodCategory} onChange={(e) => setProdCategory(e.target.value)} style={inputStyle}>
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Price (TZS) *</label>
                    <input type="number" value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} placeholder="1950000" style={inputStyle} required />
                  </div>
                  <div>
                    <label style={labelStyle}>Stock Qty</label>
                    <input type="number" value={prodStock} onChange={(e) => setProdStock(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Delivery Fee (TZS)</label>
                    <input type="number" value={prodDeliveryFee} onChange={(e) => setProdDeliveryFee(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Photo URL (optional)</label>
                    <input value={prodImage} onChange={(e) => setProdImage(e.target.value)} placeholder="https://..." style={inputStyle} />
                  </div>
                </div>
                <div style={{ marginTop: 12 }}>
                  <label style={labelStyle}>Specifications &amp; Condition</label>
                  <textarea value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} rows={2} placeholder="Specs, warranty, pickup location..." style={inputStyle} />
                </div>
                <div style={{ marginTop: 14 }}>
                  <button type="submit" disabled={busy} style={primaryBtn}>
                    {busy ? 'Publishing...' : 'Publish Live Product'}
                  </button>
                </div>
              </form>

              <section
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
                  Shop Catalog ({listings.length})
                </div>
                {listings.length === 0 ? (
                  <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
                    No products published yet. Add a product above, import from Instagram, or sync your website.
                  </p>
                ) : (
                  listings.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        padding: '14px 20px',
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      <div style={{ flex: '1 1 280px' }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{item.title}</div>
                        <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>
                          {item.categoryId} · Source: {item.source} · Stock: <span className="tabular">{item.stockQty}</span> · Status: <strong>{item.status}</strong>
                        </div>
                      </div>
                      <div className="tabular" style={{ fontWeight: 600, fontSize: 15 }}>
                        {formatTzs(item.basePriceTzs)}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" onClick={() => handleToggleListingStatus(item)} style={secondaryBtn}>
                          {item.status === 'active' ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteListing(item.id)}
                          style={{ ...secondaryBtn, color: colors.danger, borderColor: '#E5B8B8' }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}

          {tab === 'requests' && (
            <section
              style={{
                backgroundColor: colors.surface,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
                Live Customer Requests (ITAFUTE HII)
              </div>
              {requests.length === 0 ? (
                <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
                  No customer product requests yet. Requests submitted from the mobile app appear here in real time.
                </p>
              ) : (
                requests.map((r) => (
                  <div key={r.id} style={{ padding: '16px 20px', borderBottom: `1px solid ${colors.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>{r.descriptionText}</div>
                        <div style={{ fontSize: 13, color: colors.inkSecondary, marginTop: 4 }}>
                          District: {r.district} · Budget:{' '}
                          <span className="tabular">{r.budgetMaxTzs ? formatTzs(r.budgetMaxTzs) : 'Open'}</span> · Status: {r.status}
                        </div>
                      </div>
                      {r.status !== 'accepted' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOfferReqId(activeOfferReqId === r.id ? null : r.id);
                            setOfferPrice(r.budgetMaxTzs ? String(r.budgetMaxTzs) : '');
                          }}
                          style={primaryBtn}
                        >
                          {activeOfferReqId === r.id ? 'Cancel' : 'Send Offer'}
                        </button>
                      )}
                    </div>
                    {activeOfferReqId === r.id && (
                      <div
                        style={{
                          marginTop: 14,
                          padding: 14,
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: 8,
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                          gap: 10,
                          alignItems: 'end',
                        }}
                      >
                        <div>
                          <label style={labelStyle}>Your Offer Price (TZS) *</label>
                          <input type="number" value={offerPrice} onChange={(e) => setOfferPrice(e.target.value)} style={inputStyle} />
                        </div>
                        <div>
                          <label style={labelStyle}>Delivery Fee (TZS)</label>
                          <input type="number" value={offerDeliveryFee} onChange={(e) => setOfferDeliveryFee(e.target.value)} style={inputStyle} />
                        </div>
                        <div>
                          <label style={labelStyle}>ETA (Minutes)</label>
                          <input type="number" value={offerEta} onChange={(e) => setOfferEta(e.target.value)} style={inputStyle} />
                        </div>
                        <button type="button" disabled={busy} onClick={() => handleSendOffer(r.id)} style={primaryBtn}>
                          Confirm &amp; Send Offer
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>
          )}

          {tab === 'instagram' && (
            <div style={{ display: 'grid', gap: 20 }}>
              {/* Automatic One-Time Instagram Professional Account Connection */}
              <section
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 20,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>
                      Automatic Instagram Shop Connection (Meta Official API)
                    </h2>
                    <p style={{ margin: 0, fontSize: 13, color: colors.inkSecondary }}>
                      Connect your Instagram Business/Creator account once. ITAFUTE automatically imports eligible photos, carousels, and Reels into your AI Draft Queue—you only confirm price, stock, and variations.
                    </p>
                  </div>
                  {igConnection && igConnection.syncStatus !== 'disconnected' ? (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        padding: '4px 10px',
                        borderRadius: 999,
                        backgroundColor: '#ECFDF5',
                        color: '#047857',
                      }}
                    >
                      Connected · @{igConnection.igUsername} (Auto-Sync ON)
                    </span>
                  ) : null}
                </div>

                {igConnection && igConnection.syncStatus !== 'disconnected' ? (
                  <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: colors.inkSecondary }}>
                      Synced posts &amp; Reels: <strong>{igConnection.syncedMediaCount}</strong> · AI drafts generated:{' '}
                      <strong>{igConnection.generatedDraftsCount}</strong> · Scope: <code>instagram_business_basic</code>
                    </span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                      <button type="button" disabled={busy} onClick={handleSyncInstagramNow} style={primaryBtn}>
                        {busy ? 'Syncing...' : 'Sync Now'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleDisconnectInstagram}
                        style={{
                          padding: '9px 14px',
                          borderRadius: 6,
                          border: `1px solid ${colors.borderStrong}`,
                          backgroundColor: colors.surface,
                          color: colors.ink,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <input
                      value={igConnectHandle}
                      onChange={(e) => setIgConnectHandle(e.target.value)}
                      placeholder={selectedSeller?.instagramHandle || '@yourshop_tz'}
                      style={{ ...inputStyle, maxWidth: 260 }}
                    />
                    <button type="button" disabled={busy} onClick={handleConnectInstagramAccount} style={primaryBtn}>
                      {busy ? 'Connecting & Analyzing Reels...' : 'Connect Instagram & Auto-Import'}
                    </button>
                  </div>
                )}
              </section>

              <form
                onSubmit={handleImportInstagram}
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 20,
                }}
              >
                <h2 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>AI Instagram Post Importer</h2>
                <p style={{ margin: '0 0 14px', fontSize: 13, color: colors.inkSecondary }}>
                  Paste any Instagram product caption (Swahili or English). ITAFUTE AI extracts the title, category, and TZS price into your approval queue.
                </p>
                <div style={{ display: 'grid', gap: 12 }}>
                  <div>
                    <label style={labelStyle}>Instagram Post Caption *</label>
                    <textarea
                      value={igCaption}
                      onChange={(e) => setIgCaption(e.target.value)}
                      rows={3}
                      placeholder="e.g. HP EliteBook 840 G11 Core Ultra 7 16GB RAM 512GB SSD brand new sealed, bei TSh 2,350,000 Kariakoo delivery available"
                      style={inputStyle}
                      required
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Post Photo URL (optional)</label>
                    <input value={igImageUrl} onChange={(e) => setIgImageUrl(e.target.value)} placeholder="https://..." style={inputStyle} />
                  </div>
                </div>
                <div style={{ marginTop: 14 }}>
                  <button type="submit" disabled={busy} style={primaryBtn}>
                    {busy ? 'Extracting with AI...' : 'Import to Draft Queue'}
                  </button>
                </div>
              </form>

              <section
                style={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
                  Instagram Draft Queue ({drafts.length})
                </div>
                {drafts.length === 0 ? (
                  <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
                    No pending Instagram drafts. Paste a caption above to create one.
                  </p>
                ) : (
                  drafts.map((d) => (
                    <div
                      key={d.id}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        padding: '14px 20px',
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      <div style={{ flex: '1 1 260px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600, fontSize: 14 }}>{d.title}</span>
                          {(d.mediaType === 'reel' || d.mediaType === 'video') ? (
                            <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, backgroundColor: '#EDE9FE', color: '#5B21B6' }}>
                              {d.mediaType === 'reel' ? 'REEL' : 'VIDEO'}
                              {typeof d.videoTimestampSec === 'number' ? ` 0:${String(d.videoTimestampSec).padStart(2, '0')}` : ''}
                            </span>
                          ) : null}
                          {d.duplicateOfListingId ? (
                            <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, backgroundColor: '#FEF3C7', color: '#B45309' }}>
                              Possible Duplicate
                            </span>
                          ) : null}
                          {d.mediaCopyrightRestricted ? (
                            <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 999, backgroundColor: '#F1F5F9', color: '#475569' }}>
                              Audio Copyright Fallback
                            </span>
                          ) : null}
                        </div>
                        <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>
                          {d.categoryId}
                          {d.colors && d.colors.length > 0 ? ` · ${d.colors.join(', ')}` : ''}
                          {d.sizes && d.sizes.length > 0 ? ` · Sizes: ${d.sizes.join(', ')}` : ''} — {d.description}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="number"
                          aria-label="Confirm price TZS"
                          placeholder="Price TZS"
                          value={draftPrices[d.id] ?? (d.basePriceTzs ? String(d.basePriceTzs) : '')}
                          onChange={(e) => setDraftPrices((p) => ({ ...p, [d.id]: e.target.value }))}
                          style={{ ...inputStyle, width: 130 }}
                        />
                        <input
                          type="number"
                          aria-label="Confirm stock"
                          placeholder="Stock"
                          value={draftStocks[d.id] ?? String(d.stockQty)}
                          onChange={(e) => setDraftStocks((p) => ({ ...p, [d.id]: e.target.value }))}
                          style={{ ...inputStyle, width: 76 }}
                        />
                        <button type="button" disabled={busy} onClick={() => handleApproveDraft(d)} style={primaryBtn}>
                          Confirm &amp; Publish
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}

          {tab === 'website' && (
            <form
              onSubmit={handleWebsiteSync}
              style={{
                backgroundColor: colors.surface,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                padding: 20,
              }}
            >
              <h2 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>1-Click Website Catalog Auto-Sync</h2>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: colors.inkSecondary }}>
                Connect any Shopify or WooCommerce store (for example <code>https://mykariakoo.co.tz</code> or your own <code>.co.tz</code> website). ITAFUTE imports your live catalog directly into real-time search.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <input
                  value={storeUrl}
                  onChange={(e) => setStoreUrl(e.target.value)}
                  placeholder="https://yourstore.co.tz"
                  style={{ ...inputStyle, flex: '1 1 300px' }}
                  required
                />
                <button type="submit" disabled={busy} style={primaryBtn}>
                  {busy ? 'Syncing Catalog...' : 'Sync Website Now'}
                </button>
              </div>
            </form>
          )}

          {tab === 'orders' && (
            <section
              style={{
                backgroundColor: colors.surface,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
                Incoming Orders &amp; ITAFUTE Boda Dispatch ({orders.length})
              </div>
              {orders.length === 0 ? (
                <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
                  No customer orders for this shop yet.
                </p>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      padding: '14px 20px',
                      borderBottom: `1px solid ${colors.border}`,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {ord.id} · {ord.listingTitle} (x{ord.quantity})
                      </div>
                      <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>
                        Deliver to {ord.deliveryAddress} ({ord.deliveryDistrict}) · {ord.paymentMethod.toUpperCase()} ({ord.paymentStatus}) · Status: <strong>{ord.status}</strong>
                        {ord.rider ? ` · Rider: ${ord.rider.fullName} (${ord.rider.plateNumber})` : ''}
                      </div>
                    </div>
                    <div className="tabular" style={{ fontWeight: 600, fontSize: 15 }}>
                      {formatTzs(ord.totalTzs)}
                    </div>
                    {(ord.status === 'rider_assigned' || ord.status === 'picked_up') && (
                      <button type="button" onClick={() => handleAdvanceOrder(ord.id)} style={primaryBtn}>
                        {ord.status === 'rider_assigned' ? 'Mark Picked Up' : 'Mark Delivered'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </section>
          )}
        </>
      )}
    </PortalShell>
  );
}
