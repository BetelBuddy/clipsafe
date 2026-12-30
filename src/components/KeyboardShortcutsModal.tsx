import { useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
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
        <Card padding={0} className="rounded-lg border border-border bg-surface px-3 py-2.5">
          <VStack gap={2}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" weight="medium" className="text-xs text-foreground">
                NLE Keymap Profile
              </Text>
              <Text as="span" color="secondary" className="text-3xs font-mono">
                {activeProfile.name}
              </Text>
            </HStack>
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
            <Text
              as="p"
              role="status"
              aria-live="polite"
              data-testid="nle-keymap-status"
              color="secondary"
              className="text-3xs font-mono"
            >
              Active keymap: {activeProfile.name} — {activeProfile.summary}
            </Text>
            <Divider variant="subtle" />
            <VStack gap={1.5}>
              {activeProfile.bindings.map((binding) => (
                <HStack key={binding.action} align="center" justify="between" className="text-xs">
                  <Text as="span" color="secondary" className="text-xs">
                    {binding.action}
                  </Text>
                  <HStack gap={1}>
                    {binding.keys.map((keyLabel) => (
                      <Kbd
                        key={keyLabel}
                        keys={keyLabel}
                        className="min-w-[24px] h-6 px-1.5 text-3xs font-mono-tech"
                      />
                    ))}
                  </HStack>
                </HStack>
              ))}
            </VStack>
          </VStack>
        </Card>

        <Card padding={0} className="rounded-lg border border-border bg-surface px-3 py-2.5">
          <HStack align="center" justify="between" gap={3}>
            <VStack gap={0.5}>
              <Label htmlFor="single-char-shortcuts-toggle" className="text-xs font-medium text-foreground cursor-pointer">
                Single-character shortcuts
              </Label>
              <Text as="p" color="secondary" className="text-2xs">
                Disable unmodified keys (I, O, J, K, L, M, S, ,, ., 1–8, Space, ?) to avoid conflicts with speech input.
              </Text>
            </VStack>
            <Switch
              id="single-char-shortcuts-toggle"
              checked={singleCharEnabled}
              onCheckedChange={setSingleCharEnabled}
              aria-label="Enable single-character keyboard shortcuts"
            />
          </HStack>
        </Card>

        <VStack gap={3} className="py-2">
          {SHORTCUTS.map((s, i) => (
            <HStack key={i} align="center" justify="between">
              <Text as="span" color="secondary" className="text-sm">
                {s.action}
              </Text>
              <HStack gap={1.5}>
                {s.keys.map((k) => (
                  <Kbd
                    key={k}
                    keys={k}
                    className="min-w-[28px] h-7 px-2 text-xs font-mono-tech"
                  />
                ))}
              </HStack>
            </HStack>
          ))}
        </VStack>
      </DialogContent>
    </Dialog>
  );
}
