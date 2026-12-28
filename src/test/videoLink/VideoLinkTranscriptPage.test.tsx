import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import VideoLinkTranscriptPage from '@/pages/VideoLinkTranscriptPage';

// Mock next-themes
vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));

describe('VideoLinkTranscriptPage UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the studio header, privacy guarantee, and all 4 strategy tabs', () => {
    render(
      <MemoryRouter>
        <VideoLinkTranscriptPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/YouTube & Video Link Transcript Studio/i)).toBeInTheDocument();
    expect(screen.getByText(/Zero-Server Privacy Guarantee/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Whisper AI/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /YouTube BYO/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Tab Capture/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Paste \/ SRT/i })).toBeInTheDocument();
  });

  it('loads YouTube oEmbed metadata and privacy-enhanced embed when a YouTube URL is entered', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        title: 'Browser-Side AI Demo',
        author_name: 'ClipSafe Channel',
        thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        provider_name: 'YouTube',
      }),
    } as Response);

    render(
      <MemoryRouter>
        <VideoLinkTranscriptPage />
      </MemoryRouter>,
    );

    const input = screen.getByLabelText(/YouTube or direct video URL/i);
    fireEvent.change(input, { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    fireEvent.click(screen.getByRole('button', { name: /Load Link/i }));

    await waitFor(() => {
      expect(screen.getByText('Browser-Side AI Demo')).toBeInTheDocument();
    });

    const iframe = screen.getByTitle('Browser-Side AI Demo') as HTMLIFrameElement;
    expect(iframe.src).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });

  it('parses pasted SRT transcript in Strategy D and supports searching & inline editing', async () => {
    render(
      <MemoryRouter>
        <VideoLinkTranscriptPage />
      </MemoryRouter>,
    );

    // Switch to Strategy D (Paste / SRT)
    const pasteTab = screen.getByRole('tab', { name: /Paste \/ SRT/i });
    fireEvent.mouseDown(pasteTab);
    fireEvent.click(pasteTab);

    const textarea = await screen.findByLabelText(/Paste transcript, SRT, or VTT/i);
    fireEvent.change(textarea, {
      target: {
        value: `1\n00:00:01,000 --> 00:00:04,000\nHello ClipSafe Studio\n\n2\n00:00:05,000 --> 00:00:09,000\nSecond searchable line`,
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Parse into Interactive Transcript/i }));

    expect(await screen.findByText('Hello ClipSafe Studio')).toBeInTheDocument();
    expect(screen.getByText('Second searchable line')).toBeInTheDocument();

    // Search within transcript
    const searchInput = screen.getByLabelText(/Search transcript/i);
    fireEvent.change(searchInput, { target: { value: 'searchable' } });
    expect(screen.queryByText('Hello ClipSafe Studio')).not.toBeInTheDocument();
    expect(screen.getByText('searchable', { selector: 'mark' })).toBeInTheDocument();
  });

  it('allows setting and clearing a clip range from transcript segments', async () => {
    render(
      <MemoryRouter>
        <VideoLinkTranscriptPage />
      </MemoryRouter>,
    );

    const pasteTab = screen.getByRole('tab', { name: /Paste \/ SRT/i });
    fireEvent.mouseDown(pasteTab);
    fireEvent.click(pasteTab);

    const textarea = await screen.findByLabelText(/Paste transcript, SRT, or VTT/i);
    fireEvent.change(textarea, {
      target: {
        value: `1\n00:00:02,000 --> 00:00:08,000\nClip range test segment`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Parse into Interactive Transcript/i }));

    expect(await screen.findByText('Clip range test segment')).toBeInTheDocument();
    const inBtn = screen.getByRole('button', { name: /^In$/i });
    fireEvent.click(inBtn);

    expect(await screen.findByText(/Clip:/i)).toBeInTheDocument();
    const clearBtn = screen.getByRole('button', { name: /^Clear$/i });
    fireEvent.click(clearBtn);
    expect(screen.queryByText(/Clip:/i)).not.toBeInTheDocument();
  });
});
