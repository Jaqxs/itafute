'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '../../components/PortalShell';
import { apiJson, type AdminOverview, type WebSeller } from '../../lib/api';
import { colors, DAR_DISTRICTS, formatTzs } from '../../lib/theme';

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
  padding: '8px 14px',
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

interface AdminCreatorOverview {
  kpis: {
    totalCreators: number;
    verifiedCreators: number;
    featuredCreators: number;
    totalCampaigns: number;
    fundedCampaigns: number;
    totalCampaignVolumeTzs: number;
    totalCommissionRevenueTzs: number;
    readyPayoutsCount: number;
  };
  config: {
    defaultCommissionPct: number;
    featuredCreatorWeeklyTzs: number;
    creatorProMonthlyTzs: number;
    businessProMonthlyTzs: number;
    sponsoredCampaignTzs: number;
  };
  creators: Array<{
    id: string;
    displayName: string;
    handle: string;
    location: string;
    followersCount: number;
    engagementRate: number;
    statsSource: string;
    verificationStatus: 'pending' | 'verified' | 'suspended';
    isFeatured: boolean;
    startingPriceTzs: number;
    payoutMethod?: string;
    payoutAccount?: string;
    payoutAccountName?: string;
    payoutBankName?: string;
  }>;
  campaigns: Array<{
    id: string;
    title: string;
    sellerName: string;
    totalBudgetTzs: number;
    platformCommissionTzs: number;
    creatorsPoolTzs: number;
    paymentStatus: string;
    status: string;
    invites: Array<{
      id: string;
      creatorHandle: string;
      proposedFeeTzs: number;
      status: string;
      payoutStatus: string;
      eligibleForPayoutAt?: string;
      disputeReason?: string;
    }>;
  }>;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [creatorOverview, setCreatorOverview] = useState<AdminCreatorOverview | null>(null);
  const [commissionInput, setCommissionInput] = useState('10');
  const [featuredFeeInput, setFeaturedFeeInput] = useState('75000');
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Rider registration form
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderPlate, setRiderPlate] = useState('');
  const [riderDistrict, setRiderDistrict] = useState<string>('Kinondoni');

  const loadOverview = useCallback(async () => {
    try {
      const [data, creatorsData] = await Promise.all([
        apiJson<AdminOverview>('/api/v1/admin/overview'),
        apiJson<AdminCreatorOverview>('/api/v1/admin/creators/overview').catch(() => null),
      ]);
      setOverview(data);
      if (creatorsData) {
        setCreatorOverview(creatorsData);
        setCommissionInput(String(creatorsData.config.defaultCommissionPct));
        setFeaturedFeeInput(String(creatorsData.config.featuredCreatorWeeklyTzs));
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Unable to connect to ITAFUTE API.' });
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function updateSellerStatus(seller: WebSeller, verificationStatus: WebSeller['verificationStatus']) {
    setBusy(true);
    setNotice(null);
    try {
      await apiJson(`/api/v1/admin/sellers/${seller.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus }),
      });
      await loadOverview();
      setNotice({
        kind: 'info',
        text: `Updated "${seller.shopName}" to ${verificationStatus} and recorded event in the immutable audit log.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to update seller status.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterRider(e: React.FormEvent) {
    e.preventDefault();
    if (!riderName.trim() || !riderPhone.trim() || !riderPlate.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiJson('/api/v1/admin/riders', {
        method: 'POST',
        body: JSON.stringify({
          fullName: riderName.trim(),
          phone: riderPhone.trim(),
          plateNumber: riderPlate.trim(),
          district: riderDistrict,
        }),
      });
      setRiderName('');
      setRiderPhone('');
      setRiderPlate('');
      await loadOverview();
      setNotice({ kind: 'info', text: 'Boda rider registered. Verify below to enable live Dar es Salaam dispatch.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Rider registration failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function verifyRider(riderId: string) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/admin/riders/${riderId}/verify`, { method: 'PATCH' });
      await loadOverview();
      setNotice({ kind: 'info', text: `Rider ${riderId} verified and online for ITAFUTE Boda dispatch.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to verify rider.' });
    } finally {
      setBusy(false);
    }
  }

  async function updateCreatorStatus(
    creatorId: string,
    payload: { verificationStatus?: 'verified' | 'suspended'; isFeatured?: boolean },
  ) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/admin/creators/${creatorId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Updated creator ${creatorId} settings.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Creator update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function saveCreatorConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiJson('/api/v1/admin/creators/config', {
        method: 'PATCH',
        body: JSON.stringify({
          defaultCommissionPct: Number(commissionInput) || 10,
          featuredCreatorWeeklyTzs: Number(featuredFeeInput) || 75000,
        }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: 'Updated Creator Marketplace commission & featured placement pricing.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Config update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function releaseCreatorPayout(campaignId: string, inviteId: string) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/payout`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Released creator payout for deliverable ${inviteId}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Payout release failed.' });
    } finally {
      setBusy(false);
    }
  }

  const kpis = overview?.kpis;
  const sellers = overview?.sellers ?? [];
  const riders = overview?.riders ?? [];
  const auditLogs = overview?.auditLogs ?? [];

  return (
    <PortalShell
      title="ITAFUTE Admin Dashboard"
      subtitle="Seller verification, ITAFUTE Boda rider onboarding, platform GMV oversight, and immutable audit trail."
      actions={
        <button type="button" onClick={loadOverview} style={secondaryBtn}>
          Refresh Live Data
        </button>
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

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: 12,
          marginBottom: 24,
        }}
      >
        {[
          { label: 'Total Shops', value: String(kpis?.totalSellers ?? 0), sub: `${kpis?.pendingSellers ?? 0} pending review` },
          { label: 'Verified Shops', value: String(kpis?.verifiedSellers ?? 0), sub: 'Trusted Dar es Salaam badge' },
          { label: 'Active Listings', value: String(kpis?.activeListings ?? 0), sub: `${kpis?.openRequests ?? 0} open requests` },
          { label: 'Paid GMV', value: formatTzs(kpis?.gmvTzs ?? 0), sub: `${kpis?.totalOrders ?? 0} orders` },
          { label: 'Online Riders', value: String(kpis?.onlineRiders ?? 0), sub: `${riders.length} total registered` },
        ].map((m) => (
          <div
            key={m.label}
            style={{
              backgroundColor: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: 10,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 12, color: colors.inkMuted, fontWeight: 500 }}>{m.label}</div>
            <div className="tabular" style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{m.value}</div>
            <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>{m.sub}</div>
          </div>
        ))}
      </section>

      <section
        style={{
          backgroundColor: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 24,
        }}
      >
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
          Seller Verification Queue ({sellers.length})
        </div>
        {sellers.length === 0 ? (
          <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            No shops registered yet. Shops created in the Seller Portal appear here immediately for verification.
          </p>
        ) : (
          sellers.map((s) => (
            <div
              key={s.id}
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
                  {s.shopName} <span style={{ fontWeight: 400, color: colors.inkMuted }}>({s.id})</span>
                </div>
                <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>
                  {s.ward ? `${s.ward}, ` : ''}{s.district} · {s.whatsappNumber}
                  {s.instagramHandle ? ` · ${s.instagramHandle}` : ''} · Status:{' '}
                  <strong
                    style={{
                      color:
                        s.verificationStatus === 'verified'
                          ? colors.success
                          : s.verificationStatus === 'suspended'
                            ? colors.danger
                            : colors.warning,
                    }}
                  >
                    {s.verificationStatus}
                  </strong>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {s.verificationStatus !== 'verified' && (
                  <button type="button" disabled={busy} onClick={() => updateSellerStatus(s, 'verified')} style={primaryBtn}>
                    Approve &amp; Verify
                  </button>
                )}
                {s.verificationStatus !== 'suspended' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateSellerStatus(s, 'suspended')}
                    style={{ ...secondaryBtn, color: colors.danger, borderColor: '#E5B8B8' }}
                  >
                    Suspend
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </section>

      <section
        style={{
          backgroundColor: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 24,
        }}
      >
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
          ITAFUTE Boda Rider Fleet ({riders.length})
        </div>
        <form
          onSubmit={handleRegisterRider}
          style={{
            padding: 16,
            borderBottom: `1px solid ${colors.border}`,
            backgroundColor: colors.surfaceMuted,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 10,
            alignItems: 'end',
          }}
        >
          <div>
            <label style={labelStyle}>Rider Full Name *</label>
            <input value={riderName} onChange={(e) => setRiderName(e.target.value)} placeholder="e.g. Juma Hassan" style={inputStyle} required />
          </div>
          <div>
            <label style={labelStyle}>Phone *</label>
            <input value={riderPhone} onChange={(e) => setRiderPhone(e.target.value)} placeholder="+255754110201" style={inputStyle} required />
          </div>
          <div>
            <label style={labelStyle}>Plate Number *</label>
            <input value={riderPlate} onChange={(e) => setRiderPlate(e.target.value)} placeholder="MC 482 DZM" style={inputStyle} required />
          </div>
          <div>
            <label style={labelStyle}>District</label>
            <select value={riderDistrict} onChange={(e) => setRiderDistrict(e.target.value)} style={inputStyle}>
              {DAR_DISTRICTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={busy} style={primaryBtn}>
            + Add Rider
          </button>
        </form>

        {riders.length === 0 ? (
          <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            No ITAFUTE Boda riders onboarded yet. Add a rider above to enable auto-dispatch on paid orders.
          </p>
        ) : (
          riders.map((r) => (
            <div
              key={r.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '12px 20px',
                borderBottom: `1px solid ${colors.border}`,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {r.fullName} · <span className="tabular">{r.plateNumber}</span>
                </div>
                <div style={{ fontSize: 12, color: colors.inkSecondary }}>
                  {r.district} · {r.phone} · Status: <strong>{r.verificationStatus}</strong>
                </div>
              </div>
              {r.verificationStatus !== 'verified' && (
                <button type="button" disabled={busy} onClick={() => verifyRider(r.id)} style={primaryBtn}>
                  Verify Rider
                </button>
              )}
            </div>
          ))
        )}
      </section>

      <section
        style={{
          backgroundColor: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 24,
        }}
      >
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
          ITAFUTE Creators &amp; Campaign Revenue ({creatorOverview?.kpis.totalCreators ?? 0} creators ·{' '}
          {formatTzs(creatorOverview?.kpis.totalCommissionRevenueTzs ?? 0)} commission)
        </div>
        <form
          onSubmit={saveCreatorConfig}
          style={{
            padding: 16,
            borderBottom: `1px solid ${colors.border}`,
            backgroundColor: colors.surfaceMuted,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
            alignItems: 'end',
          }}
        >
          <div>
            <label style={labelStyle}>Campaign Commission (%)</label>
            <input
              type="number"
              min={0}
              max={40}
              value={commissionInput}
              onChange={(e) => setCommissionInput(e.target.value)}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Featured Creator Weekly (TZS)</label>
            <input
              type="number"
              value={featuredFeeInput}
              onChange={(e) => setFeaturedFeeInput(e.target.value)}
              style={inputStyle}
            />
          </div>
          <button type="submit" disabled={busy} style={primaryBtn}>
            Save Revenue Rules
          </button>
        </form>

        {(creatorOverview?.creators ?? []).map((c) => (
          <div
            key={c.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              padding: '12px 20px',
              borderBottom: `1px solid ${colors.border}`,
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {c.handle} ({c.displayName}) {c.isFeatured ? '★ Featured' : ''}
              </div>
              <div style={{ fontSize: 12, color: colors.inkSecondary }}>
                {c.location} · {c.followersCount.toLocaleString()} followers · {c.engagementRate}% eng ({c.statsSource}) ·{' '}
                From {formatTzs(c.startingPriceTzs)} · Status: <strong>{c.verificationStatus}</strong>
                {c.payoutAccount ? (
                  <> · Payout: {c.payoutAccountName ?? c.displayName} ({c.payoutBankName ?? c.payoutMethod ?? 'Mobile'} · {c.payoutAccount})</>
                ) : null}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {c.verificationStatus !== 'verified' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateCreatorStatus(c.id, { verificationStatus: 'verified' })}
                  style={primaryBtn}
                >
                  Verify Creator
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => updateCreatorStatus(c.id, { isFeatured: !c.isFeatured })}
                style={secondaryBtn}
              >
                {c.isFeatured ? 'Unfeature' : 'Feature'}
              </button>
            </div>
          </div>
        ))}

        {(creatorOverview?.campaigns ?? []).map((camp) => (
          <div
            key={camp.id}
            style={{
              padding: '12px 20px',
              borderBottom: `1px solid ${colors.border}`,
              backgroundColor: '#FAFAFC',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Campaign: {camp.title} ({camp.sellerName}) — Budget {formatTzs(camp.totalBudgetTzs)} · ITAFUTE Fee{' '}
              {formatTzs(camp.platformCommissionTzs)} · Payment: <strong>{camp.paymentStatus.toUpperCase()}</strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {camp.invites.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: `1px solid ${colors.border}`,
                    backgroundColor: colors.surface,
                    fontSize: 12,
                  }}
                >
                  <span>
                    {inv.creatorHandle} · {formatTzs(inv.proposedFeeTzs)} · <strong>{inv.payoutStatus}</strong>
                    {inv.eligibleForPayoutAt && inv.payoutStatus === 'scheduled'
                      ? ` (Auto: ${inv.eligibleForPayoutAt.slice(0, 10)})`
                      : ''}
                    {inv.disputeReason ? ` · DISPUTED: ${inv.disputeReason}` : ''}
                  </span>
                  {(inv.payoutStatus === 'ready' || inv.payoutStatus === 'scheduled' || inv.payoutStatus === 'held') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => releaseCreatorPayout(camp.id, inv.id)}
                      style={{ ...primaryBtn, padding: '4px 9px', fontSize: 11 }}
                    >
                      Release Payout
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section
        style={{
          backgroundColor: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.border}`, fontWeight: 600, fontSize: 15 }}>
          Immutable Audit Trail ({auditLogs.length})
        </div>
        {auditLogs.length === 0 ? (
          <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            No audit events recorded yet.
          </p>
        ) : (
          auditLogs.map((log) => (
            <div
              key={log.id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 20px',
                fontSize: 13,
                borderBottom: `1px solid ${colors.border}`,
              }}
            >
              <div>
                <strong>{log.action}</strong> on {log.entityType} <code>{log.entityId}</code> by {log.actorId}
              </div>
              <div className="tabular" style={{ color: colors.inkMuted, fontSize: 12 }}>
                {new Date(log.createdAt).toLocaleString()}
              </div>
            </div>
          ))
        )}
      </section>
    </PortalShell>
  );
}
