'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PortalShell } from '../components/PortalShell';
import { apiJson, type AdminOverview } from '../lib/api';
import { colors, formatTzs } from '../lib/theme';

export default function HomePage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);

  useEffect(() => {
    apiJson<AdminOverview>('/api/v1/admin/overview')
      .then(setOverview)
      .catch(() => setOverview(null));
  }, []);

  const kpis = overview?.kpis;

  return (
    <PortalShell
      title="Operations Hub"
      subtitle="Manage Dar es Salaam merchant storefronts, live buyer requests, website & Instagram catalog sync, and platform verification."
    >
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12,
          marginBottom: 28,
        }}
      >
        {[
          { label: 'Registered Shops', value: kpis ? String(kpis.totalSellers) : '—', meta: kpis ? `${kpis.verifiedSellers} verified` : '' },
          { label: 'Active Listings', value: kpis ? String(kpis.activeListings) : '—', meta: 'Indexed in real time' },
          { label: 'Open Buyer Requests', value: kpis ? String(kpis.openRequests) : '—', meta: 'ITAFUTE HII queue' },
          { label: 'Platform GMV', value: kpis ? formatTzs(kpis.gmvTzs) : '—', meta: kpis ? `${kpis.totalOrders} orders` : '' },
          { label: 'Online Boda Riders', value: kpis ? String(kpis.onlineRiders) : '—', meta: 'Dar es Salaam dispatch' },
        ].map((metric) => (
          <div
            key={metric.label}
            style={{
              backgroundColor: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: 10,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 12, color: colors.inkMuted, fontWeight: 500 }}>{metric.label}</div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 600, marginTop: 6, color: colors.ink }}>
              {metric.value}
            </div>
            {metric.meta && <div style={{ fontSize: 12, color: colors.inkSecondary, marginTop: 4 }}>{metric.meta}</div>}
          </div>
        ))}
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <Link
          href="/seller"
          style={{
            display: 'block',
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 24,
            textDecoration: 'none',
            color: colors.ink,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: colors.accent, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Merchant Workspace
          </div>
          <h2 style={{ margin: '8px 0 6px', fontSize: 18, fontWeight: 600 }}>Business / Seller Portal</h2>
          <p style={{ margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            Register your Dar es Salaam shop, publish inventory, send offers on live buyer requests, import Instagram captions with AI, sync your Shopify/WooCommerce website, and dispatch Boda orders.
          </p>
          <div style={{ marginTop: 16, fontSize: 14, fontWeight: 600, color: colors.accent }}>
            Open Seller Portal &rarr;
          </div>
        </Link>

        <Link
          href="/admin"
          style={{
            display: 'block',
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 24,
            textDecoration: 'none',
            color: colors.ink,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: colors.inkSecondary, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Trust &amp; Governance
          </div>
          <h2 style={{ margin: '8px 0 6px', fontSize: 18, fontWeight: 600 }}>ITAFUTE Admin Dashboard</h2>
          <p style={{ margin: 0, fontSize: 14, color: colors.inkSecondary }}>
            Review pending Dar es Salaam seller applications, verify or suspend shops, onboard ITAFUTE Boda riders, and inspect the immutable platform audit log.
          </p>
          <div style={{ marginTop: 16, fontSize: 14, fontWeight: 600, color: colors.accent }}>
            Open Admin Dashboard &rarr;
          </div>
        </Link>
      </section>
    </PortalShell>
  );
}
