import { useRef } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEditorStore } from '@/stores/editorStore';

export interface OfflineMediaBannerProps {
  offlineMediaCount: number;
}

export function OfflineMediaBanner({ offlineMediaCount }: OfflineMediaBannerProps) {
  const relinkBannerInputRef = useRef<HTMLInputElement>(null);

  if (offlineMediaCount <= 0) return null;

  return (
    <div
      role="status"
      data-testid="editor-missing-media-banner"
      className="px-3 py-1.5 border-b border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200 flex-shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">
          Missing Media ({offlineMediaCount}) — Relink local source {offlineMediaCount === 1 ? 'file' : 'files'} to restore playback and export.
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => relinkBannerInputRef.current?.click()}
        className="min-h-6 h-6 px-2 text-3xs gap-1 flex-shrink-0 border-amber-500/40"
      >
        <RefreshCw className="w-3 h-3" aria-hidden="true" />
        Relink All...
      </Button>
      <input
        ref={relinkBannerInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            void useEditorStore.getState().relinkMediaFiles(files);
          }
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
