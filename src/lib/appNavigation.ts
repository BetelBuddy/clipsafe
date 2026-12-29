import { TOOLS, CATEGORIES, type ToolDef } from '@/lib/toolRegistry';

export interface AppQuickNavLink {
  to: string;
  label: string;
  compactLabel: string;
  icon: 'editor' | 'tools';
}

export const APP_QUICK_NAV_LINKS: readonly AppQuickNavLink[] = [
  { to: '/editor', label: 'Video Editor', compactLabel: 'Editor', icon: 'editor' },
  { to: '/tools', label: 'All Tools', compactLabel: 'All Tools', icon: 'tools' },
] as const;

export function getCurrentToolId(pathname: string): string {
  return pathname.replace(/^\/app\/?/, '').split('/')[0];
}

export function filterTools(search: string, includeDescription = true): ToolDef[] {
  const trimmed = search.trim().toLowerCase();
  if (!trimmed) return TOOLS;
  return TOOLS.filter(
    (t) =>
      t.title.toLowerCase().includes(trimmed) ||
      (includeDescription && t.description.toLowerCase().includes(trimmed)) ||
      t.keywords.some((k) => k.toLowerCase().includes(trimmed)),
  );
}

export function groupToolsByCategory(tools: ToolDef[]): Record<string, ToolDef[]> {
  const grouped: Record<string, ToolDef[]> = {};
  for (const cat of CATEGORIES) {
    grouped[cat.id] = tools.filter((t) => t.category === cat.id);
  }
  return grouped;
}
