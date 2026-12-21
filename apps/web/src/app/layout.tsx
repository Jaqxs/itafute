import React from 'react';
import './globals.css';

export const metadata = {
  title: 'ITAFUTE — Seller Portal & Admin Dashboard',
  description: 'Dar es Salaam Commerce Operations, Inventory Sync, Customer Requests & Administration',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
