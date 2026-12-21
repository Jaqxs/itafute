'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { API_BASE } from '../lib/api';
import { colors } from '../lib/theme';

interface PortalShellProps {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function PortalShell({ title, subtitle, actions, children }: PortalShellProps) {
  const pathname = usePathname();
  const [apiState, setApiState] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/health`)
      .then((r) => {
        if (!cancelled) setApiState(r.ok ? 'online' : 'offline');
      })
      .catch(() => {
        if (!cancelled) setApiState('offline');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const navItems = [
    { href: '/', label: 'Overview' },
    { href: '/seller', label: 'Seller Portal' },
    { href: '/admin', label: 'Admin Dashboard' },
  ];

  return (
    <div style={{ minHeight: '100vh', backgroundColor: colors.bg, color: colors.ink }}>
      <header
        style={{
          backgroundColor: colors.surface,
          borderBottom: `1px solid ${colors.border}`,
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            padding: '0 24px',
            height: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <Link
              href="/"
              style={{
                textDecoration: 'none',
                color: colors.ink,
                fontWeight: 600,
                fontSize: 16,
                letterSpacing: '0.04em',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: colors.accent,
                  display: 'inline-block',
                }}
              />
              ITAFUTE
            </Link>
            <nav style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    style={{
                      textDecoration: 'none',
                      fontSize: 14,
                      fontWeight: active ? 600 : 500,
                      color: active ? colors.accent : colors.inkSecondary,
                      backgroundColor: active ? colors.accentSoft : 'transparent',
                      padding: '6px 12px',
                      borderRadius: 6,
                    }}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: colors.inkSecondary }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor:
                  apiState === 'online'
                    ? '#16A34A'
                    : apiState === 'offline'
                      ? '#DC2626'
                      : colors.borderStrong,
              }}
            />
            <span>
              {apiState === 'online'
                ? 'API live · Dar es Salaam'
                : apiState === 'offline'
                  ? 'API offline (start npm run dev:api)'
                  : 'Checking API...'}
            </span>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '28px 24px 64px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 16,
            paddingBottom: 20,
            marginBottom: 24,
            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', color: colors.ink }}>
              {title}
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: 14, color: colors.inkSecondary }}>{subtitle}</p>
          </div>
          {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}
