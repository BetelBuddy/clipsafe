import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import EditorLayout from '@/components/editor/EditorLayout';
import { AiChat, isSafeHref } from '@/components/ai/AiChat';
import { useAiStore } from '@/stores/aiStore';
import { useEditorStore } from '@/stores/editorStore';

describe('Editor UI & Multi-AI Chat security rendering', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useAiStore.getState().clearMessages();
    useAiStore.getState().clearAllCredentials();
  });

  it('renders the modern multi-track EditorLayout with Media, Effects & Tools, Inspector, AI Copilot, and Timeline', () => {
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <EditorLayout />
        </TooltipProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('ClipSafe')).toBeInTheDocument();
    expect(screen.getByText('Media Bin')).toBeInTheDocument();
    expect(screen.getAllByText('Inspector').length).toBeGreaterThan(0);
    expect(screen.getByText('AI Copilot')).toBeInTheDocument();
    expect(screen.getByText('Add Track')).toBeInTheDocument();
    expect(screen.getByText('16:9')).toBeInTheDocument();
    expect(screen.getByText('9:16')).toBeInTheDocument();
  });

  it('blocks markdown images and unsafe javascript: links in AiChat', () => {
    expect(isSafeHref('https://openrouter.ai')).toBe(true);
    expect(isSafeHref('http://localhost:11434')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);

    useAiStore.getState().addMessage({
      id: 'm1',
      role: 'assistant',
      content:
        'Check this ![tracking-pixel](https://evil.example/pixel.png) and [bad link](javascript:alert(1)) and [safe link](https://openrouter.ai).',
      timestamp: Date.now(),
    });

    const { container } = render(<AiChat />);

    // No <img> element should be rendered from markdown
    expect(container.querySelector('img')).toBeNull();

    // Unsafe javascript: link must not be an anchor
    const badText = screen.getByText('bad link');
    expect(badText.tagName.toLowerCase()).not.toBe('a');

    // Safe https link should be rendered with noopener noreferrer
    const safeLink = screen.getByRole('link', { name: 'safe link' });
    expect(safeLink).toHaveAttribute('href', 'https://openrouter.ai');
    expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('allows clearing credentials and applying suggested AI timeline actions with 1 click', () => {
    useAiStore.getState().setKey('openai', 'sk-test-123');
    useAiStore.getState().addMessage({
      id: 'm2',
      role: 'assistant',
      content: 'I suggest switching to 9:16 vertical for TikTok.',
      toolCalls: [
        {
          id: 'tc-1',
          name: 'set_aspect_ratio',
          args: { aspectRatio: '9:16' },
          status: 'suggested',
        },
      ],
      timestamp: Date.now(),
    });

    render(<AiChat />);

    // 1-Click Apply to Timeline
    const applyBtn = screen.getByRole('button', { name: /apply to timeline/i });
    fireEvent.click(applyBtn);
    expect(useEditorStore.getState().aspectRatio).toBe('9:16');

    // Open provider settings & verify OpenRouter PKCE + Clear credentials
    const settingsBtn = screen.getByRole('button', { name: /ai provider settings/i });
    fireEvent.click(settingsBtn);

    expect(screen.getByText(/100% browser-direct & account-safe/i)).toBeInTheDocument();
    const clearBtn = screen.getByRole('button', { name: /clear credentials/i });
    fireEvent.click(clearBtn);
    expect(useAiStore.getState().getKey('openai')).toBe('');
  });
});
