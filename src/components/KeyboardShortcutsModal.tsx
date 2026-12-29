import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { SHORTCUTS } from '@/hooks/useKeyboardShortcuts';
import { useSingleCharShortcutsPreference } from '@/lib/shortcutPreferences';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function KeyboardShortcutsModal({ open, onOpenChange }: Props) {
  const [singleCharEnabled, setSingleCharEnabled] = useSingleCharShortcutsPreference();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
        </DialogHeader>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5">
          <div className="space-y-0.5">
            <Label htmlFor="single-char-shortcuts-toggle" className="text-xs font-medium text-foreground cursor-pointer">
              Single-character shortcuts
            </Label>
            <p className="text-2xs text-muted-foreground">
              Disable unmodified keys (I, O, J, K, L, M, S, ,, ., 1–8, Space, ?) to avoid conflicts with speech input.
            </p>
          </div>
          <Switch
            id="single-char-shortcuts-toggle"
            checked={singleCharEnabled}
            onCheckedChange={setSingleCharEnabled}
            aria-label="Enable single-character keyboard shortcuts"
          />
        </div>
        <div className="grid gap-3 py-2">
          {SHORTCUTS.map((s, i) => (
            <div key={i} className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{s.action}</span>
              <div className="flex gap-1.5">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="min-w-[28px] h-7 px-2 flex items-center justify-center rounded-md bg-muted border border-border text-xs font-mono-tech text-foreground"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
