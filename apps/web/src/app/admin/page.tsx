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

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Rider registration form
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderPlate, setRiderPlate] = useState('');
  const [riderDistrict, setRiderDistrict] = useState<string>('Kinondoni');

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiJson<AdminOverview>('/api/v1/admin/overview');
      setOverview(data);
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
