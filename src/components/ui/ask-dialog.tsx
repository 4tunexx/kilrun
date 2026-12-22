'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type Ask = {
  kind: 'confirm' | 'prompt';
  message: string;
  value: string;
  resolve: (value: string | null) => void;
};

let show: ((ask: Ask) => void) | null = null;

function ask(kind: Ask['kind'], message: string, value: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) return resolve(null);
    show({ kind, message, value, resolve });
  });
}

/** In-page replacement for window.confirm (which webviews may not implement). */
export async function confirmDialog(message: string): Promise<boolean> {
  return (await ask('confirm', message, '')) !== null;
}

/** In-page replacement for window.prompt. Resolves null when cancelled. */
export function promptDialog(message: string, defaultValue = ''): Promise<string | null> {
  return ask('prompt', message, defaultValue);
}

/** Mounted once in the root layout; renders whatever is being asked. */
export function AskDialogHost() {
  const [current, setCurrent] = useState<Ask | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    show = (next) => {
      setValue(next.value);
      setCurrent((previous) => {
        previous?.resolve(null);
        return next;
      });
    };
    return () => {
      show = null;
    };
  }, []);

  const done = (result: string | null) => {
    current?.resolve(result);
    setCurrent(null);
  };

  return (
    <AlertDialog open={!!current} onOpenChange={(open) => !open && done(null)}>
      {/* Above the map editor's layers, and keys typed here never reach its shortcuts. */}
      <AlertDialogContent
        className="z-[11001]"
        overlayClassName="z-[11000]"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            done(current?.kind === 'prompt' ? value : 'yes');
          }}
          className="space-y-4"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {current?.kind === 'prompt' ? 'Enter a value' : 'Are you sure?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line">
              {current?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {current?.kind === 'prompt' && (
            <Input
              autoFocus
              aria-label={current.message}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
          <AlertDialogFooter>
            <Button type="button" variant="outline" onClick={() => done(null)}>
              Cancel
            </Button>
            <Button type="submit">{current?.kind === 'prompt' ? 'OK' : 'Confirm'}</Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
