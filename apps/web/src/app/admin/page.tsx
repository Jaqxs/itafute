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

interface AdminOrderDispute {
  id: string;
  orderId: string;
  listingTitle: string;
  orderTotalTzs: number;
  sellerId: string;
  sellerName: string;
  customerName?: string;
  customerPhone: string;
  reason: string;
  buyerExplanation: string;
  buyerEvidenceUrls: string[];
  sellerResponse?: string;
  sellerEvidenceUrls?: string[];
  adminEvidenceRequestNote?: string;
  status: string;
  resolutionDecision?: string;
  refundAmountTzs?: number;
  refundFundingSource?: string;
  resolutionNotes?: string;
  resolvedAt?: string;
  createdAt: string;
}

interface AdminRefundReserveOverview {
  refundReserve: {
    balanceTzs: number;
    totalFundedTzs: number;
    totalDisbursedTzs: number;
    transactions: Array<{
      id: string;
      kind: string;
      amountTzs: number;
      orderId?: string;
      disputeId?: string;
      note: string;
      createdAt: string;
    }>;
  };
  segregatedPools: {
    escrowHeldOrdersTzs: number;
    pausedDisputeOrdersTzs: number;
    strictSegregationEnforced: boolean;
  };
}

interface AdminServicesOverview {
  mainCategories: Array<{
    id: string;
    code: string;
    nameEn: string;
    nameSw: string;
    requiresCredentialVerification?: boolean;
    isActive: boolean;
  }>;
  professions: Array<{
    id: string;
    mainCategoryId: string;
    nameEn: string;
    nameSw: string;
    aliases: string[];
    isActive: boolean;
  }>;
  problemRules: Array<{
    id: string;
    problemPattern: string;
    exampleEn: string;
    exampleSw: string;
    mainCategoryId: string;
    professionIds: string[];
  }>;
  professionRequests: Array<{
    id: string;
    sellerId?: string;
    requesterName?: string;
    professionName: string;
    description: string;
    suggestedMainCategoryId: string;
    status: string;
    linkedProfessionId?: string;
    approvedProfessionId?: string;
  }>;
  reportedProviders: Array<{
    id: string;
    sellerId: string;
    sellerName: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  serviceProviders: Array<{
    id: string;
    shopName: string;
    region?: string;
    district: string;
    ward?: string;
    professionIds?: string[];
    verificationStatus: string;
    credentialLicenseNumber?: string;
    credentialVerified?: boolean;
  }>;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [creatorOverview, setCreatorOverview] = useState<AdminCreatorOverview | null>(null);
  const [servicesOverview, setServicesOverview] = useState<AdminServicesOverview | null>(null);
  const [disputes, setDisputes] = useState<AdminOrderDispute[]>([]);
  const [reserveOverview, setReserveOverview] = useState<AdminRefundReserveOverview | null>(null);
  const [reserveTopUpInput, setReserveTopUpInput] = useState('500000');
  const [commissionInput, setCommissionInput] = useState('10');
  const [featuredFeeInput, setFeaturedFeeInput] = useState('75000');
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Dynamic Services & Professionals Directory forms
  const [newCatEn, setNewCatEn] = useState('');
  const [newCatSw, setNewCatSw] = useState('');
  const [newCatNeedsCred, setNewCatNeedsCred] = useState(false);
  const [newProfCatId, setNewProfCatId] = useState('cat-construction');
  const [newProfEn, setNewProfEn] = useState('');
  const [newProfSw, setNewProfSw] = useState('');
  const [newProfAliases, setNewProfAliases] = useState('');
  const [newProfKeywords, setNewProfKeywords] = useState('');
  const [newProfPhrases, setNewProfPhrases] = useState('');
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleExampleEn, setNewRuleExampleEn] = useState('');
  const [newRuleProfId, setNewRuleProfId] = useState('');
  const [linkTargets, setLinkTargets] = useState<Record<string, string>>({});

  // Rider registration form
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderPlate, setRiderPlate] = useState('');
  const [riderDistrict, setRiderDistrict] = useState<string>('Kinondoni');

  const loadOverview = useCallback(async () => {
    try {
      const [data, creatorsData, disputesData, reserveData, servicesData] = await Promise.all([
        apiJson<AdminOverview>('/api/v1/admin/overview'),
        apiJson<AdminCreatorOverview>('/api/v1/admin/creators/overview').catch(() => null),
        apiJson<{ disputes: AdminOrderDispute[] }>('/api/v1/disputes').catch(() => ({ disputes: [] })),
        apiJson<AdminRefundReserveOverview>('/api/v1/admin/refund-reserve').catch(() => null),
        apiJson<AdminServicesOverview>('/api/v1/admin/services/overview').catch(() => null),
      ]);
      setOverview(data);
      setDisputes(disputesData.disputes);
      if (reserveData) setReserveOverview(reserveData);
      if (servicesData) {
        setServicesOverview(servicesData);
        if (!newRuleProfId && servicesData.professions[0]) {
          setNewRuleProfId(servicesData.professions[0].id);
        }
      }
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

  async function resolveMarketplaceDispute(
    disputeId: string,
    decision: 'refund_buyer' | 'partial_refund' | 'release_seller',
  ) {
    setBusy(true);
    setNotice(null);
    try {
      await apiJson(`/api/v1/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          resolutionNotes: `ITAFUTE Protection decision: ${decision.replace(/_/g, ' ')} after reviewing buyer and seller evidence.`,
        }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Resolved dispute ${disputeId.toUpperCase()} (${decision}).` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Dispute resolution failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function requestAdditionalDisputeEvidence(disputeId: string) {
    setBusy(true);
    setNotice(null);
    try {
      await apiJson(`/api/v1/admin/disputes/${disputeId}/request-evidence`, {
        method: 'POST',
        body: JSON.stringify({
          note: 'ITAFUTE Protection requests clear unboxing / dispatch receipt photos within 24 hours.',
        }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Requested additional evidence on ${disputeId.toUpperCase()}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Request evidence failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMainCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatEn.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiJson('/api/v1/admin/services/categories', {
        method: 'POST',
        body: JSON.stringify({
          nameEn: newCatEn.trim(),
          nameSw: newCatSw.trim() || newCatEn.trim(),
          requiresCredentialVerification: newCatNeedsCred,
        }),
      });
      setNewCatEn('');
      setNewCatSw('');
      setNewCatNeedsCred(false);
      await loadOverview();
      setNotice({ kind: 'info', text: 'Added new main service category dynamically (live immediately).' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to create category.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMainCategory(catId: string, patch: { isActive?: boolean; requiresCredentialVerification?: boolean }) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/admin/services/categories/${catId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Updated main category ${catId}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddProfession(e: React.FormEvent) {
    e.preventDefault();
    if (!newProfEn.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const splitList = (raw: string) => raw.split(',').map((s) => s.trim()).filter(Boolean);
      await apiJson('/api/v1/admin/services/professions', {
        method: 'POST',
        body: JSON.stringify({
          mainCategoryId: newProfCatId,
          nameEn: newProfEn.trim(),
          nameSw: newProfSw.trim() || newProfEn.trim(),
          aliases: splitList(newProfAliases),
          keywords: splitList(newProfKeywords),
          problemPhrases: splitList(newProfPhrases),
        }),
      });
      setNewProfEn('');
      setNewProfSw('');
      setNewProfAliases('');
      setNewProfKeywords('');
      setNewProfPhrases('');
      await loadOverview();
      setNotice({ kind: 'info', text: 'Added new profession with bilingual aliases & problem phrases.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to add profession.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddProblemRule(e: React.FormEvent) {
    e.preventDefault();
    if (!newRulePattern.trim() || !newRuleProfId) return;
    setBusy(true);
    try {
      await apiJson('/api/v1/admin/services/problem-rules', {
        method: 'POST',
        body: JSON.stringify({
          problemPattern: newRulePattern.trim(),
          exampleEn: newRuleExampleEn.trim() || newRulePattern.trim(),
          exampleSw: newRuleExampleEn.trim() || newRulePattern.trim(),
          professionIds: [newRuleProfId],
        }),
      });
      setNewRulePattern('');
      setNewRuleExampleEn('');
      await loadOverview();
      setNotice({ kind: 'info', text: 'Added problem-to-profession matching rule.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to add problem rule.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDecideProfessionRequest(
    requestId: string,
    action: 'approve_new' | 'link_existing' | 'reject',
  ) {
    setBusy(true);
    try {
      const existingProfessionId = linkTargets[requestId] || servicesOverview?.professions[0]?.id;
      await apiJson(`/api/v1/admin/services/requests/${requestId}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action === 'link_existing' ? { existingProfessionId } : {}),
        }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Processed profession request (${action.replace(/_/g, ' ')}).` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Request decision failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyProviderCredentials(sellerId: string, credentialVerified: boolean) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/admin/sellers/${sellerId}/credentials`, {
        method: 'PATCH',
        body: JSON.stringify({ credentialVerified, verificationStatus: credentialVerified ? 'verified' : 'pending' }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Updated credential verification for ${sellerId}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Credential update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveProviderReport(reportId: string, status: 'resolved' | 'dismissed', suspendSeller = false) {
    setBusy(true);
    try {
      await apiJson(`/api/v1/admin/services/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, suspendSeller }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Report ${reportId} marked ${status}${suspendSeller ? ' & provider suspended' : ''}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Report update failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleTopUpRefundReserve(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(reserveTopUpInput);
    if (!amount || amount <= 0) return;
    setBusy(true);
    try {
      await apiJson('/api/v1/admin/refund-reserve/top-up', {
        method: 'POST',
        body: JSON.stringify({
          amountTzs: amount,
          note: 'Dedicated ITAFUTE Refund Reserve funding (segregated from seller payouts & buyer deposits)',
        }),
      });
      await loadOverview();
      setNotice({ kind: 'info', text: `Funded ${formatTzs(amount)} into dedicated Buyer Protection Refund Reserve.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Reserve top-up failed.' });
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

      {/* MARKETPLACE BUYER & SELLER PROTECTION / DISPUTE CENTRE & SEGREGATED REFUND RESERVE */}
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
          Buyer &amp; Seller Protection · Dispute Centre ({disputes.length}) &amp; Segregated Refund Reserve
        </div>

        {reserveOverview && (
          <div
            style={{
              padding: 16,
              borderBottom: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
              <div>
                <div style={{ fontSize: 12, color: colors.inkMuted }}>Dedicated Refund Reserve</div>
                <div className="tabular" style={{ fontSize: 18, fontWeight: 700, color: colors.success }}>
                  {formatTzs(reserveOverview.refundReserve.balanceTzs)}
                </div>
                <div style={{ fontSize: 11, color: colors.inkSecondary }}>
                  Separately funded · Never touches other buyers/sellers
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: colors.inkMuted }}>Escrow-Held Orders Pool</div>
                <div className="tabular" style={{ fontSize: 18, fontWeight: 600 }}>
                  {formatTzs(reserveOverview.segregatedPools.escrowHeldOrdersTzs)}
                </div>
                <div style={{ fontSize: 11, color: colors.inkSecondary }}>
                  Paused on disputes: {formatTzs(reserveOverview.segregatedPools.pausedDisputeOrdersTzs)}
                </div>
              </div>
            </div>

            <form onSubmit={handleTopUpRefundReserve} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="number"
                value={reserveTopUpInput}
                onChange={(e) => setReserveTopUpInput(e.target.value)}
                style={{ ...inputStyle, width: 150 }}
                placeholder="Amount TZS"
              />
              <button type="submit" disabled={busy} style={secondaryBtn}>
                + Fund Reserve
              </button>
            </form>
          </div>
        )}

        {disputes.length === 0 ? (
          <p style={{ padding: 20, margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            No buyer/seller order disputes reported. Active Trade Assurance claims appear here with paused payout controls.
          </p>
        ) : (
          disputes.map((d) => (
            <div
              key={d.id}
              style={{
                padding: '14px 20px',
                borderBottom: `1px solid ${colors.border}`,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
              }}
            >
              <div style={{ maxWidth: 640 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {d.id.toUpperCase()} · Order {d.orderId.toUpperCase()} — {d.listingTitle} ({formatTzs(d.orderTotalTzs)})
                </div>
                <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 2 }}>
                  Shop: <strong>{d.sellerName}</strong> · Buyer: {d.customerName || d.customerPhone} · Reason:{' '}
                  <strong>{d.reason.replace(/_/g, ' ')}</strong> · Status: <strong>{d.status}</strong>
                </div>
                <div style={{ fontSize: 13, marginTop: 6 }}>
                  Buyer claim: &ldquo;{d.buyerExplanation}&rdquo; ({d.buyerEvidenceUrls.length} evidence files)
                </div>
                {d.sellerResponse && (
                  <div style={{ fontSize: 13, marginTop: 4, color: colors.inkSecondary }}>
                    Seller response: &ldquo;{d.sellerResponse}&rdquo; ({d.sellerEvidenceUrls?.length ?? 0} evidence files)
                  </div>
                )}
                {d.resolvedAt && (
                  <div style={{ fontSize: 12, marginTop: 4, color: colors.success, fontWeight: 600 }}>
                    Resolved: {d.resolutionDecision}
                    {d.refundAmountTzs ? ` · Refund ${formatTzs(d.refundAmountTzs)} (${d.refundFundingSource})` : ''}
                  </div>
                )}
              </div>

              {!d.resolvedAt && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => requestAdditionalDisputeEvidence(d.id)}
                    style={secondaryBtn}
                  >
                    Request Evidence
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => resolveMarketplaceDispute(d.id, 'refund_buyer')}
                    style={{ ...secondaryBtn, color: colors.danger, borderColor: '#E5B8B8' }}
                  >
                    Full Refund Buyer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => resolveMarketplaceDispute(d.id, 'partial_refund')}
                    style={secondaryBtn}
                  >
                    50% Partial Refund
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => resolveMarketplaceDispute(d.id, 'release_seller')}
                    style={primaryBtn}
                  >
                    Release to Seller
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </section>

      {/* SERVICES & PROFESSIONALS DYNAMIC DIRECTORY MANAGEMENT */}
      {servicesOverview && (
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
            Services &amp; Professionals Directory — {servicesOverview.mainCategories.length} Main Categories ·{' '}
            {servicesOverview.professions.length} Professions · {servicesOverview.problemRules.length} Problem Rules
          </div>

          <div style={{ padding: 20, display: 'grid', gap: 20 }}>
            {/* Dynamic Main Category Creator */}
            <form onSubmit={handleAddMainCategory} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label style={labelStyle}>New Main Category (EN)</label>
                <input style={inputStyle} value={newCatEn} onChange={(e) => setNewCatEn(e.target.value)} placeholder="e.g. Maritime & Boating" />
              </div>
              <div style={{ flex: '1 1 180px' }}>
                <label style={labelStyle}>New Main Category (SW)</label>
                <input style={inputStyle} value={newCatSw} onChange={(e) => setNewCatSw(e.target.value)} placeholder="e.g. Huduma za Bahari" />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, paddingBottom: 10 }}>
                <input type="checkbox" checked={newCatNeedsCred} onChange={(e) => setNewCatNeedsCred(e.target.checked)} />
                Requires license check
              </label>
              <button type="submit" disabled={busy} style={primaryBtn}>+ Add Main Category</button>
            </form>

            {/* Existing Main Categories Table */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {servicesOverview.mainCategories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    border: `1px solid ${colors.border}`,
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 12,
                    backgroundColor: cat.isActive ? colors.surface : colors.surfaceMuted,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>
                    <strong>{cat.code}.</strong> {cat.nameEn}
                    {cat.requiresCredentialVerification ? ' (Licensed)' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleMainCategory(cat.id, { isActive: !cat.isActive })}
                    style={{ ...secondaryBtn, padding: '2px 7px', fontSize: 11 }}
                  >
                    {cat.isActive ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>

            {/* Dynamic Profession / Subcategory + Aliases Form */}
            <form onSubmit={handleAddProfession} style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}`, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              <div>
                <label style={labelStyle}>Main Category</label>
                <select style={inputStyle} value={newProfCatId} onChange={(e) => setNewProfCatId(e.target.value)}>
                  {servicesOverview.mainCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.code}. {c.nameEn}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Profession Name (EN)</label>
                <input style={inputStyle} value={newProfEn} onChange={(e) => setNewProfEn(e.target.value)} placeholder="e.g. Solar Borehole Driller" />
              </div>
              <div>
                <label style={labelStyle}>Profession Name (SW)</label>
                <input style={inputStyle} value={newProfSw} onChange={(e) => setNewProfSw(e.target.value)} placeholder="e.g. Fundi Kisima" />
              </div>
              <div>
                <label style={labelStyle}>Aliases (comma-separated)</label>
                <input style={inputStyle} value={newProfAliases} onChange={(e) => setNewProfAliases(e.target.value)} placeholder="fundi kisima, borehole" />
              </div>
              <div>
                <label style={labelStyle}>Keywords (comma-separated)</label>
                <input style={inputStyle} value={newProfKeywords} onChange={(e) => setNewProfKeywords(e.target.value)} placeholder="water, pump, drilling" />
              </div>
              <div>
                <label style={labelStyle}>Problem Phrases</label>
                <input style={inputStyle} value={newProfPhrases} onChange={(e) => setNewProfPhrases(e.target.value)} placeholder="no water, drill well" />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" disabled={busy} style={primaryBtn}>+ Add Profession</button>
              </div>
            </form>

            {/* Problem-to-Profession Rule Form */}
            <form onSubmit={handleAddProblemRule} style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}`, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
              <div style={{ flex: '1 1 200px' }}>
                <label style={labelStyle}>Problem Pattern Keywords</label>
                <input style={inputStyle} value={newRulePattern} onChange={(e) => setNewRulePattern(e.target.value)} placeholder="e.g. fridge not cooling freezer warm" />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label style={labelStyle}>Customer Example Prompt</label>
                <input style={inputStyle} value={newRuleExampleEn} onChange={(e) => setNewRuleExampleEn(e.target.value)} placeholder="e.g. My fridge is not cooling" />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label style={labelStyle}>Maps to Profession</label>
                <select style={inputStyle} value={newRuleProfId} onChange={(e) => setNewRuleProfId(e.target.value)}>
                  {servicesOverview.professions.map((p) => (
                    <option key={p.id} value={p.id}>{p.nameEn} ({p.nameSw})</option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={busy} style={secondaryBtn}>+ Add Problem Rule</button>
            </form>

            {/* New Profession Requests Queue */}
            <div style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>
                New Profession Requests ({servicesOverview.professionRequests.filter((r) => r.status === 'pending').length} pending)
              </div>
              {servicesOverview.professionRequests.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: colors.inkSecondary }}>No user-submitted category requests yet.</p>
              ) : (
                servicesOverview.professionRequests.map((rq) => (
                  <div
                    key={rq.id}
                    style={{
                      padding: '10px 0',
                      borderBottom: `1px solid ${colors.border}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div style={{ maxWidth: 460 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {rq.professionName} <span style={{ fontWeight: 400, color: colors.inkMuted }}>({rq.status})</span>
                      </div>
                      <div style={{ fontSize: 12, color: colors.inkSecondary }}>{rq.description}</div>
                    </div>
                    {rq.status === 'pending' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <select
                          style={{ ...inputStyle, width: 180, padding: '6px 8px', fontSize: 12 }}
                          value={linkTargets[rq.id] ?? servicesOverview.professions[0]?.id ?? ''}
                          onChange={(e) => setLinkTargets((prev) => ({ ...prev, [rq.id]: e.target.value }))}
                        >
                          {servicesOverview.professions.map((p) => (
                            <option key={p.id} value={p.id}>Link → {p.nameEn}</option>
                          ))}
                        </select>
                        <button type="button" disabled={busy} onClick={() => handleDecideProfessionRequest(rq.id, 'link_existing')} style={secondaryBtn}>
                          Link as Alias
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleDecideProfessionRequest(rq.id, 'approve_new')} style={primaryBtn}>
                          Approve New
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleDecideProfessionRequest(rq.id, 'reject')} style={{ ...secondaryBtn, color: colors.danger }}>
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Regulated Healthcare Credential Verification */}
            <div style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>
                Service Providers &amp; Healthcare Credential Verification ({servicesOverview.serviceProviders.length})
              </div>
              {servicesOverview.serviceProviders.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: colors.inkSecondary }}>No service providers registered yet.</p>
              ) : (
                servicesOverview.serviceProviders.map((sp) => (
                  <div
                    key={sp.id}
                    style={{
                      padding: '8px 0',
                      borderBottom: `1px solid ${colors.border}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 13 }}>
                      <strong>{sp.shopName}</strong> · {sp.ward ? `${sp.ward}, ` : ''}{sp.region || sp.district}
                      {sp.credentialLicenseNumber ? ` · License: ${sp.credentialLicenseNumber}` : ''}
                      {' '}· <span style={{ color: sp.credentialVerified ? colors.success : colors.inkMuted }}>
                        {sp.credentialVerified ? 'Credential Verified' : sp.verificationStatus}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyProviderCredentials(sp.id, !sp.credentialVerified)}
                        style={sp.credentialVerified ? secondaryBtn : primaryBtn}
                      >
                        {sp.credentialVerified ? 'Revoke Credential' : 'Verify Credential'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Reported Provider Listings */}
            <div style={{ paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>
                Reported Provider Listings ({servicesOverview.reportedProviders.filter((r) => r.status === 'open').length} open)
              </div>
              {servicesOverview.reportedProviders.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: colors.inkSecondary }}>No reported provider listings.</p>
              ) : (
                servicesOverview.reportedProviders.map((rp) => (
                  <div
                    key={rp.id}
                    style={{
                      padding: '8px 0',
                      borderBottom: `1px solid ${colors.border}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 13 }}>
                      <strong>{rp.sellerName}</strong> — &ldquo;{rp.reason}&rdquo; ({rp.status})
                    </div>
                    {rp.status === 'open' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" disabled={busy} onClick={() => handleResolveProviderReport(rp.id, 'dismissed')} style={secondaryBtn}>
                          Dismiss
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleResolveProviderReport(rp.id, 'resolved', true)} style={{ ...secondaryBtn, color: colors.danger }}>
                          Resolve &amp; Suspend
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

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
