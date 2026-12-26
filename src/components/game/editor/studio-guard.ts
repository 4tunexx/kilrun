'use client';

/**
 * Studios keep edits in their own state until "Save". Each one reports here
 * while it has unsaved work, and anything that would unmount it asks first.
 */
import { useEffect } from 'react';
import { confirmDialog } from '@/components/ui/ask-dialog';

const unsaved = new Map<symbol, string>();

export function hasUnsavedStudio(): boolean {
  return unsaved.size > 0;
}

/** True when nothing is unsaved, or the author agrees to lose it. */
export async function confirmLeaveStudio(): Promise<boolean> {
  if (!unsaved.size) return true;
  const what = [...new Set(unsaved.values())].join(' and ');
  return confirmDialog(`You have unsaved changes in ${what}. Leave and lose them? Cancel lets you save first.`);
}

export function useUnsavedGuard(label: string, dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const id = Symbol(label);
    unsaved.set(id, label);
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved.delete(id);
      window.removeEventListener('beforeunload', warn);
    };
  }, [label, dirty]);
}
