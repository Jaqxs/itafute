import React from 'react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main style={{ maxWidth: 560, margin: '80px auto', padding: '0 24px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 8 }}>Page not found</h1>
      <p style={{ fontSize: 14, color: '#57534E', marginBottom: 20 }}>
        The requested ITAFUTE portal route does not exist.
      </p>
      <Link
        href="/"
        style={{
          display: 'inline-block',
          backgroundColor: '#5B21B6',
          color: '#FFFFFF',
          padding: '9px 16px',
          borderRadius: 6,
          textDecoration: 'none',
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        Return to Operations Hub
      </Link>
    </main>
  );
}
