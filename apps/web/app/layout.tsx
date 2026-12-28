import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'HarvestGo',
  description: 'Farm operations monitoring and compliance documentation for Kabutihan Farm',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-soil-50 text-slate-800 antialiased">{children}</body>
    </html>
  );
}
