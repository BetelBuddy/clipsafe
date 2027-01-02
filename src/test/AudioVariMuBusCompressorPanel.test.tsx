import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioVariMuBusCompressorPanel } from '@/components/editor/AudioVariMuBusCompressorPanel';

describe('Wave 235 — AudioVariMuBusCompressorPanel (100% Astryx UI)', () => {
  it('renders 100% Astryx controls with zero raw HTML form controls, zero duplicate role="status", and handles preset/mode/TC/reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioVariMuBusCompressorPanel, {
          onAudioVariMuBusCompressorChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('audio-vari-mu-bus-compressor-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Strictly preserve audio-mixer-status as sole role="status" and enforce zero raw HTML form controls
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('audio-vari-mu-bus-compressor-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Fairchild 670 Master Glue preset
    const masterGlueBtn = screen.getByTestId(
      'audio-vari-mu-preset-fairchild-670-master-glue',
    );
    fireEvent.click(masterGlueBtn);
    expect(masterGlueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Fairchild Stereo Link/i);
    expect(status).toHaveTextContent(/TC2/i);
    expect(onChange).toHaveBeenCalled();

    // Select Lat/Vert M/S Wide Master preset
    const latVertBtn = screen.getByTestId(
      'audio-vari-mu-preset-lat-vert-ms-wide-master',
    );
    fireEvent.click(latVertBtn);
    expect(latVertBtn).toHaveAttribute('aria-pressed', 'true');
    expect(masterGlueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Lateral\/Vertical M\/S/i);
    expect(status).toHaveTextContent(/TC6/i);

    // Switch directly to Tube Overdrive Limit mode and TC5 dual-stage auto release
    const overdriveModeBtn = screen.getByTestId(
      'audio-vari-mu-mode-tube-overdrive-limit',
    );
    fireEvent.click(overdriveModeBtn);
    expect(overdriveModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(latVertBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Tube Overdrive Limit/i);

    const tc5Btn = screen.getByTestId('audio-vari-mu-tc-5');
    fireEvent.click(tc5Btn);
    expect(tc5Btn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/TC5/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('audio-vari-mu-bus-compressor-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(overdriveModeBtn).toHaveAttribute('aria-pressed', 'false');
  });
});
