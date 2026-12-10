import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render } from '@testing-library/react';
import { AiChat } from './AiChat';
import { useAiStore } from '@/stores/aiStore';

describe('AiChat', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
    useAiStore.setState({
      messages: [],
      isStreaming: false,
      activeToolCalls: [],
      keys: { openai: '', gemini: '', anthropic: '' },
    });
  });

  it('blocks markdown image elements in assistant messages while keeping text and standard markdown', () => {
    useAiStore.setState({
      messages: [
        {
          id: 'msg-1',
          role: 'assistant',
          content: [
            '### ASSISTANT_RENDER_CHECK',
            '',
            'Here is **bold text**, `inline code`, and a [safe link](https://example.com/docs).',
            '',
            '- Item one',
            '- Item two',
            '',
            '![marker](https://example.invalid/marker?data=INERT_MARKER)',
          ].join('\n'),
          timestamp: Date.now(),
        },
      ],
    });

    const { container } = render(<AiChat />);

    expect(container.textContent).toContain('ASSISTANT_RENDER_CHECK');
    const renderedImg = container.querySelector('img[src="https://example.invalid/marker?data=INERT_MARKER"]');
    expect(renderedImg).toBeNull();
    expect(container.querySelector('img[src*="example.invalid"]')).toBeNull();

    // Standard Markdown elements still render
    expect(container.querySelector('h3')?.textContent).toBe('ASSISTANT_RENDER_CHECK');
    expect(container.querySelector('strong')?.textContent).toBe('bold text');
    expect(container.querySelector('code')?.textContent).toBe('inline code');
    expect(container.querySelectorAll('li')).toHaveLength(2);

    const safeLink = container.querySelector('a[href="https://example.com/docs"]');
    expect(safeLink).not.toBeNull();
    expect(safeLink?.textContent).toBe('safe link');

    // Local UI logos remain rendered
    expect(container.querySelector('img[src="/logo.png"]')).not.toBeNull();
  });

  it('neutralizes non-http(s) link protocols in assistant markdown', () => {
    useAiStore.setState({
      messages: [
        {
          id: 'msg-2',
          role: 'assistant',
          content: 'Click [unsafe](javascript:alert(1)) or [data link](data:text/html,hi).',
          timestamp: Date.now(),
        },
      ],
    });

    const { container } = render(<AiChat />);
    const links = Array.from(container.querySelectorAll('a'));
    for (const link of links) {
      const href = link.getAttribute('href') || '';
      expect(href.toLowerCase()).not.toMatch(/^javascript:/);
      expect(href.toLowerCase()).not.toMatch(/^data:/);
    }
  });
});
