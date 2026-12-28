import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/AppSidebar';
import { ExportModal } from '@/components/editor/ExportModal';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import LandingPage from '@/pages/LandingPage';
import ToolsBrowserPage from '@/pages/ToolsBrowserPage';
import PrivacyPage from '@/pages/PrivacyPage';
import ComparePage from '@/pages/seo/ComparePage';
import NoUploadPage from '@/pages/seo/NoUploadPage';
import OfflinePage from '@/pages/seo/OfflinePage';
import IsItSafePage from '@/pages/seo/IsItSafePage';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element.prototype.scrollTo !== 'function') {
    Element.prototype.scrollTo = () => {};
  }
});

describe('Wave 3 Workstream 1: WCAG 2.2 AA non-text contrast tokens & UI primitives', () => {
  it('defines --control-border and --control-track in both :root and .dark and aliases --input', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const rootBlock = css.match(/:root\s*\{[\s\S]*?\}/)?.[0] ?? '';
    const darkBlock = css.match(/\.dark\s*\{[\s\S]*?\}/)?.[0] ?? '';

    expect(rootBlock).toContain('--control-border:');
    expect(rootBlock).toContain('--control-track:');
    expect(rootBlock).toContain('--input: var(--control-border);');

    expect(darkBlock).toContain('--control-border:');
    expect(darkBlock).toContain('--control-track:');
    expect(darkBlock).toContain('--input: var(--control-border);');
  });

  it('applies control-border and control-track classes to shared interactive form primitives', () => {
    const { container } = render(
      <div>
        <Input aria-label="Text input" />
        <Textarea aria-label="Text area" />
        <Select defaultValue="a">
          <SelectTrigger aria-label="Choice">
            <SelectValue />
          </SelectTrigger>
        </Select>
        <Switch aria-label="Toggle switch" />
        <Slider value={[50]} min={0} max={100} aria-label="Range slider" />
        <Button variant="outline">Outline action</Button>
      </div>,
    );

    expect(screen.getByRole('textbox', { name: 'Text input' }).className).toContain('border-control-border');
    expect(screen.getByRole('textbox', { name: 'Text area' }).className).toContain('border-control-border');

    const trigger = screen.getByRole('combobox', { name: 'Choice' });
    expect(trigger.className).toContain('border-control-border');
    const chevron = trigger.querySelector('svg');
    expect(chevron?.getAttribute('class') ?? '').toContain('text-muted-foreground');
    expect(chevron?.getAttribute('class') ?? '').not.toContain('opacity-50');

    expect(screen.getByRole('switch', { name: 'Toggle switch' }).className).toContain(
      'data-[state=unchecked]:bg-control-track',
    );

    const sliderThumb = screen.getByRole('slider', { name: 'Range slider' });
    expect(sliderThumb.className).toContain('border-2');
    expect(sliderThumb.className).toContain('border-primary');
    expect(sliderThumb.className).toContain('bg-background');
    const sliderTrack = container.querySelector('.bg-control-track');
    expect(sliderTrack).not.toBeNull();

    expect(screen.getByRole('button', { name: 'Outline action' }).className).toContain('border-control-border');
  });
});

describe('Wave 3 Workstream 2: Zero nested interactive controls (<Link><Button> / <a><Button>)', () => {
  const routes: Array<{ name: string; element: React.ReactNode }> = [
    { name: 'LandingPage', element: <LandingPage /> },
    { name: 'ToolsBrowserPage', element: <ToolsBrowserPage /> },
    { name: 'PrivacyPage', element: <PrivacyPage /> },
    { name: 'ComparePage', element: <ComparePage /> },
    { name: 'NoUploadPage', element: <NoUploadPage /> },
    { name: 'OfflinePage', element: <OfflinePage /> },
    { name: 'IsItSafePage', element: <IsItSafePage /> },
    {
      name: 'SEOPageLayout',
      element: (
        <SEOPageLayout>
          <p>Body</p>
        </SEOPageLayout>
      ),
    },
  ];

  for (const { name, element } of routes) {
    it(`renders zero nested interactive controls (a button / button a) in ${name}`, () => {
      const { container } = render(<MemoryRouter>{element}</MemoryRouter>);
      expect(container.querySelectorAll('a button, button a')).toHaveLength(0);
    });
  }
});

describe('Wave 3 Workstream 3: SelectTrigger accessible names & AppSidebar ⌘K label alignment', () => {
  it('enforces compile-time accessible name requirement on SelectTrigger', () => {
    render(
      <div>
        <label htmlFor="select-by-id">By ID</label>
        <Select defaultValue="a">
          <SelectTrigger id="select-by-id">
            <SelectValue />
          </SelectTrigger>
        </Select>
        <Select defaultValue="a">
          <SelectTrigger aria-label="By aria-label">
            <SelectValue />
          </SelectTrigger>
        </Select>
        <span id="select-lbl">By labelledby</span>
        <Select defaultValue="a">
          <SelectTrigger aria-labelledby="select-lbl">
            <SelectValue />
          </SelectTrigger>
        </Select>
      </div>,
    );

    expect(screen.getByRole('combobox', { name: 'By ID' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'By aria-label' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'By labelledby' })).toBeInTheDocument();

    const _compileCheck = () => (
      <Select>
        {/* @ts-expect-error SelectTrigger requires id, aria-label, or aria-labelledby */}
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
      </Select>
    );
    expect(typeof _compileCheck).toBe('function');
  });

  it('wires Format, Resolution, and Frame Rate labels to SelectTriggers in ExportModal', () => {
    render(<ExportModal onClose={() => {}} />);

    expect(screen.getByRole('combobox', { name: 'Format' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Resolution' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Frame Rate' })).toBeInTheDocument();
  });

  it('aligns AppSidebar ⌘K button accessible name with visible label and exposes aria-keyshortcuts', () => {
    render(
      <MemoryRouter>
        <SidebarProvider defaultOpen={true}>
          <AppSidebar onShortcutsClick={() => {}} onSearchClick={() => {}} />
        </SidebarProvider>
      </MemoryRouter>,
    );

    const cmdBtn = screen.getByRole('button', { name: '⌘K Open command search' });
    expect(cmdBtn).toHaveAttribute('aria-keyshortcuts', 'Meta+K Control+K');
    const kbd = cmdBtn.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd?.textContent).toBe('⌘K');
  });
});
