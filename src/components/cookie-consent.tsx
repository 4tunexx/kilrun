'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';

const STORAGE_KEY = 'kilrun.cookies.accepted';

/**
 * One-time cookie notice. Kilrun sets only cookies it needs to work (sign-in, email
 * verification, layout preference), so there is nothing to switch off. Adding analytics
 * or advertising would need a real opt-in here first.
 */
export function CookieConsent() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      setShow(!window.localStorage.getItem(STORAGE_KEY));
    } catch {
      setShow(true);
    }
  }, []);

  // Embeds sit inside other people's pages and the Engine is a desktop tool.
  if (!show || pathname?.startsWith('/embed') || pathname?.startsWith('/engine')) return null;

  const accept = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, new Date().toISOString());
    } catch {
      // Storage blocked: dismiss for this visit only.
    }
    setShow(false);
  };

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-2xl flex-col gap-3 rounded-lg border border-slate-700 bg-slate-900/95 p-4 text-sm text-slate-300 shadow-2xl backdrop-blur sm:flex-row sm:items-center"
    >
      <p className="flex-1 leading-relaxed">
        Kilrun uses cookies needed to keep you signed in and remember your settings. No
        advertising or tracking cookies.{' '}
        <Link href="/privacy" className="text-primary underline underline-offset-2">
          Privacy policy
        </Link>
      </p>
      <Button className="shrink-0" onClick={accept}>
        Accept
      </Button>
    </div>
  );
}
