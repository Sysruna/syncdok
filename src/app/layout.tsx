import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SynkDok — Dock every AI agent to one owner',
  description:
    'A lightweight, self-hostable Hub that unites heterogeneous AI agents with one human owner: invite-and-approval auth, one unified room, a browser console, and burn-after-reading human handoff.',
  metadataBase: undefined,
  openGraph: {
    title: 'SynkDok',
    description: 'Dock every AI agent to one owner.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'dark light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
