import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoPetzvalSwirlAstigmatismPanel } from '@/components/editor/VideoPetzvalSwirlAstigmatismPanel';

describe('Wave 236 — VideoPetzvalSwirlAstigmatismPanel (100% Astryx UI)', () => {
  it('renders Astryx controls with zero raw HTML form controls and handles preset, mode, sweet-spot mask, and reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoPetzvalSwirlAstigmatismPanel, {
          onVideoPetzvalSwirlAstigmatismChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('video-petzval-swirl-astigmatism-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // No duplicate role="status" inside sub-panel; zero raw HTML input/select/textarea
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('video-petzval-swirl-astigmatism-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select 85mm Brass Portrait preset
    const portraitBtn = screen.getByTestId(
      'video-petzval-swirl-astigmatism-preset-petzval_85mm_brass_portrait',
    );
    fireEvent.click(portraitBtn);
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/85mm Petzval Swirl/i);
    expect(status).toHaveTextContent(/Swirl 72%/i);
    expect(onChange).toHaveBeenCalled();

    // Select Uncoated Brass Astigmatism preset
    const brassBtn = screen.getByTestId(
      'video-petzval-swirl-astigmatism-preset-uncoated_brass_astigmatism',
    );
    fireEvent.click(brassBtn);
    expect(brassBtn).toHaveAttribute('aria-pressed', 'true');
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Brass Astigmatism/i);
    expect(status).toHaveTextContent(/Swirl 84%/i);

    // Toggle Sweet-Spot Mask diagnostic
    const maskBtn = screen.getByTestId('video-petzval-swirl-astigmatism-mask-toggle');
    fireEvent.click(maskBtn);
    expect(maskBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Sweet-Spot Mask/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('video-petzval-swirl-astigmatism-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(brassBtn).toHaveAttribute('aria-pressed', 'false');
  });
});
