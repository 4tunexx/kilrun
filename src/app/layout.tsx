import type { Metadata } from 'next';
import { Space_Grotesk as SpaceGrotesk } from 'next/font/google';
import { SessionProvider } from 'next-auth/react';
import { ClerkProvider } from '@clerk/nextjs';
import './globals.css';
import { Toaster } from '@/components/ui/toaster';
import { AskDialogHost } from '@/components/ui/ask-dialog';
import { CookieConsent } from '@/components/cookie-consent';
import { SiteThemeProvider } from '@/components/site-theme-provider';
import { cn } from '@/lib/utils';

const spaceGrotesk = SpaceGrotesk({
  subsets: ['latin'],
  variable: '--font-sans',
});

const DESCRIPTION =
  'Kilrun is a browser and desktop deathrun game: Deathrun, Horde, Competitive and Battle Royale, with ranks, missions and cosmetics.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://kilrun.vercel.app'),
  title: 'Kilrun',
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'Kilrun',
    title: 'Kilrun',
    description: DESCRIPTION,
    images: ['/K2.png'],
  },
  icons: {
    icon: [{ url: '/api/site-favicon', type: 'image/png' }],
    apple: [{ url: '/api/site-favicon', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider
      appearance={{
        baseTheme: undefined,
        variables: {
          colorPrimary: 'hsl(var(--primary))',
          colorBackground: 'hsl(var(--background))',
          colorTextOnPrimaryBackground: 'hsl(var(--primary-foreground))',
        },
      }}
    >
      <html lang="en" className="dark" style={{ colorScheme: 'dark' }}>
        <body
          suppressHydrationWarning
          className={cn(
            'min-h-screen bg-background font-sans antialiased',
            spaceGrotesk.variable
          )}
        >
          <SessionProvider>
            <SiteThemeProvider>
              {children}
              <Toaster />
              <AskDialogHost />
              <CookieConsent />
            </SiteThemeProvider>
          </SessionProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
