import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ui/ThemeProvider';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ClinicSessionProvider } from '@/hooks/useClinicSession';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { PersistentPwaDock } from '@/components/layout/PersistentPwaDock';

export const metadata: Metadata = {
  title: 'Blossomé Clinic Management System',
  description:
    'Sistem manajemen klinik estetika medis terintegrasi: appointment realtime, transaksi presisi, inventory BHP, dan invoice resmi.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#FAF8F5',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" data-theme="light" data-accent="champagne">
      <body>
        <ThemeProvider>
          <ToastProvider>
            <ClinicSessionProvider>
              <ServiceWorkerRegister />
              {children}
              <PersistentPwaDock />
            </ClinicSessionProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
