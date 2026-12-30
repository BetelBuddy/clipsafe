import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { SHORTCUTS } from '@/hooks/useKeyboardShortcuts';
import { useSingleCharShortcutsPreference } from '@/lib/shortcutPreferences';
import {
  NLE_KEYMAP_PROFILES,
  getNleKeymapProfile,
  loadNleKeymapProfileId,
  saveNleKeymapProfileId,
  type NleKeymapProfileId,
} from '@/lib/nleKeymapProfiles';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function KeyboardShortcutsModal({ open, onOpenChange }: Props) {
  const [singleCharEnabled, setSingleCharEnabled] = useSingleCharShortcutsPreference();
  const [profileId, setProfileId] = useState<NleKeymapProfileId>(() => loadNleKeymapProfileId());
  const activeProfile = getNleKeymapProfile(profileId);

  const handleSelectProfile = (nextId: NleKeymapProfileId) => {
    const saved = saveNleKeymapProfileId(nextId);
    setProfileId(saved);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
        </DialogHeader>

        {/* NLE Keymap Profile Switcher */}
        <div className="space-y-2 rounded-lg border border-border bg-surface px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">NLE Keymap Profile</span>
            <span className="text-3xs font-mono text-muted-foreground">{activeProfile.name}</span>
          </div>
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            role="group"
            aria-label="NLE keymap profiles"
          >
            {NLE_KEYMAP_PROFILES.map((profile) => {
              const isSelected = profile.id === activeProfile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`nle-keymap-profile-${profile.id}`}
                  title={profile.description}
                  onClick={() => handleSelectProfile(profile.id)}
                  className={cn(
                    'min-h-[32px] min-w-[24px] px-2 py-1 rounded-md border text-2xs font-medium transition-colors text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                  )}
                >
                  {profile.shortName}
                </button>
              );
            })}
          </div>
          <p
            role="status"
            aria-live="polite"
            data-testid="nle-keymap-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            Active keymap: {activeProfile.name} — {activeProfile.summary}
          </p>
          <div className="grid gap-1.5 pt-1 border-t border-border/60">
            {activeProfile.bindings.map((binding) => (
              <div key={binding.action} className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{binding.action}</span>
                <div className="flex gap-1">
                  {binding.keys.map((keyLabel) => (
                    <kbd
                      key={keyLabel}
                      className="min-w-[24px] h-6 px-1.5 flex items-center justify-center rounded bg-muted border border-border text-3xs font-mono-tech text-foreground"
                    >
                      {keyLabel}
                    </kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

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
