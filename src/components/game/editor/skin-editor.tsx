'use client';

/**
 * The Skin Editor: ready-made templates first, the hand-building tools behind
 * "Advanced". The advanced tools stay mounted once opened, so switching back and
 * forth keeps their unsaved work.
 */
import { useState, type ComponentProps } from 'react';
import { LayoutGrid } from 'lucide-react';
import { ModelSkinEditor } from './model-skin-editor';
import { SkinTemplateStudio } from './skin-template-studio';

export function SkinEditor(props: ComponentProps<typeof ModelSkinEditor>) {
  const [mode, setMode] = useState<'templates' | 'advanced'>('templates');
  const [opened, setOpened] = useState(false);
  return (
    <div className="flex flex-col h-full min-h-0 w-full">
      {mode === 'templates' && (
        <SkinTemplateStudio
          onClose={props.onClose}
          onPublishToShop={props.onPublishToShop}
          onAdvanced={() => {
            setOpened(true);
            setMode('advanced');
          }}
        />
      )}
      {opened && (
        <div className={mode === 'advanced' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
          <button
            type="button"
            onClick={() => setMode('templates')}
            className="shrink-0 h-9 flex items-center gap-2 px-3 text-[11px] font-bold uppercase text-amber-200 bg-[#121a24] border-b border-white/10 hover:bg-white/10"
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Back to templates
          </button>
          <div className="flex-1 min-h-0">
            <ModelSkinEditor {...props} />
          </div>
        </div>
      )}
    </div>
  );
}
