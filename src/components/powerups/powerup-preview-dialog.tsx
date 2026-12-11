'use client';

import { useState } from 'react';
import { Eye } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { PowerupDef } from '@shared/powerups';
import { cn } from '@/lib/utils';
import { PowerupPreview } from './powerup-preview';

/**
 * An eye button that opens the live 3D preview of a power or trail. The
 * preview (one WebGL context) only exists while the dialog is open, so a grid
 * of cards never holds more than one.
 */
export function PowerupPreviewButton({ def, className }: { def: PowerupDef; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Preview ${def.name}`}
        title="Preview"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn('rounded-md border border-slate-700/60 p-1.5 text-slate-300 hover:text-white', className)}
      >
        <Eye className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{def.name}</DialogTitle>
            <DialogDescription>{def.description || 'Live preview'}</DialogDescription>
          </DialogHeader>
          {open && <PowerupPreview def={def} className="h-80" defaultMode={def.effect === 'trail' ? 'run' : 'auto'} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
