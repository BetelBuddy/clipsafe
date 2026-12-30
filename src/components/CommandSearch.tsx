import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, Grid2x2, Home, Shield } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { Text } from '@astryxdesign/core/Text';
import { TOOLS } from '@/lib/toolRegistry';
import { ToolIcon } from '@/components/ToolIcon';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';

interface CommandSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandSearch({ open, onOpenChange }: CommandSearchProps) {
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const handleSelect = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search tools, editor, or pages..." />
      <CommandList>
        <CommandEmpty>No matching tools found.</CommandEmpty>
        <CommandGroup heading="Quick Navigation">
          <CommandItem value="Open Video Editor timeline studio" onSelect={() => handleSelect('/editor')}>
            <Film className="mr-2.5 h-4 w-4 text-primary" />
            <Text as="span">Open Video Editor</Text>
          </CommandItem>
          <CommandItem value="Browse All Tools catalog" onSelect={() => handleSelect('/tools')}>
            <Grid2x2 className="mr-2.5 h-4 w-4 text-muted-foreground" />
            <Text as="span">Browse All Tools</Text>
          </CommandItem>
          <CommandItem value="Home landing page" onSelect={() => handleSelect('/')}>
            <Home className="mr-2.5 h-4 w-4 text-muted-foreground" />
            <Text as="span">Home</Text>
          </CommandItem>
          <CommandItem value="Privacy local browser architecture" onSelect={() => handleSelect('/privacy')}>
            <Shield className="mr-2.5 h-4 w-4 text-muted-foreground" />
            <Text as="span">Privacy</Text>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Tools">
          {TOOLS.map((tool) => (
            <CommandItem
              key={tool.id}
              value={`${tool.title} ${tool.description} ${tool.keywords.join(' ')}`}
              onSelect={() => handleSelect(`/app/${tool.id}`)}
            >
              <ToolIcon name={tool.icon} className="mr-2.5 h-4 w-4 text-muted-foreground" />
              <VStack gap={0} className="min-w-0">
                <Text as="span" className="truncate font-medium">
                  {tool.title}
                </Text>
                <Text as="span" className="truncate text-xs text-muted-foreground">
                  {tool.description}
                </Text>
              </VStack>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
