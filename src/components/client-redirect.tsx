'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { HubBootLoading } from '@/components/hub-boot-loading';

/**
 * Navigates from the client. Used for redirects decided after a page has
 * already started streaming behind a Suspense fallback: calling `redirect()`
 * there crashes the app router on the client (React error #310).
 */
export function ClientRedirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return <HubBootLoading />;
}
