import { create } from 'zustand';

export interface OutputExtra {
  duration?: number | null;
  framePreviews?: string[];
  frameCount?: number;
}

interface VideoState {
  // FFmpeg
  ffmpegLoaded: boolean;
  ffmpegLoading: boolean;
  ffmpegProgress: number;

  // Current file
  file: File | null;
  fileUrl: string | null;
  fileDuration: number;
  fileWidth: number;
  fileHeight: number;
  fileSize: number;
  fileName: string;

  // Processing
  isProcessing: boolean;
  processingProgress: number;
  processingLog: string[];
  processingLabel: string;

  // Output
  outputUrl: string | null;
  outputSize: number;
  outputFileName: string;
  outputDuration: number | null;
  outputFramePreviews: string[];
  outputFrameCount: number;

  // Actions
  setFFmpegState: (loaded: boolean, loading: boolean) => void;
  setFFmpegProgress: (p: number) => void;
  setFile: (file: File, meta: { url: string; duration: number; width: number; height: number; size: number; name: string }) => void;
  clearFile: () => void;
  setProcessing: (v: boolean, label?: string) => void;
  setProgress: (p: number) => void;
  setOutput: (url: string, size: number, name: string, extra?: OutputExtra) => void;
  resetOutput: () => void;
  appendLog: (log: string) => void;
}

export const useVideoStore = create<VideoState>((set) => ({
  ffmpegLoaded: false,
  ffmpegLoading: false,
  ffmpegProgress: 0,
  file: null,
  fileUrl: null,
  fileDuration: 0,
  fileWidth: 0,
  fileHeight: 0,
  fileSize: 0,
  fileName: '',
  isProcessing: false,
  processingProgress: 0,
  processingLog: [],
  processingLabel: '',
  outputUrl: null,
  outputSize: 0,
  outputFileName: '',
  outputDuration: null,
  outputFramePreviews: [],
  outputFrameCount: 0,

  setFFmpegState: (loaded, loading) => set({ ffmpegLoaded: loaded, ffmpegLoading: loading }),
  setFFmpegProgress: (p) => set({ ffmpegProgress: p }),
  setFile: (file, meta) => set({
    file,
    fileUrl: meta.url,
    fileDuration: meta.duration,
    fileWidth: meta.width,
    fileHeight: meta.height,
    fileSize: meta.size,
    fileName: meta.name,
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    outputDuration: null,
    outputFramePreviews: [],
    outputFrameCount: 0,
  }),
  clearFile: () => set({
    file: null, fileUrl: null, fileDuration: 0, fileWidth: 0, fileHeight: 0, fileSize: 0, fileName: '',
    outputUrl: null, outputSize: 0, outputFileName: '', outputDuration: null, outputFramePreviews: [], outputFrameCount: 0,
  }),
  setProcessing: (v, label = '') => set({ isProcessing: v, processingLabel: label, processingProgress: 0, processingLog: [] }),
  setProgress: (p) => set({ processingProgress: p }),
  setOutput: (url, size, name, extra) => set({
    outputUrl: url,
    outputSize: size,
    outputFileName: name,
    outputDuration: extra?.duration ?? null,
    outputFramePreviews: extra?.framePreviews ?? [],
    outputFrameCount: extra?.frameCount ?? 0,
    isProcessing: false,
  }),
  resetOutput: () => set({
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    outputDuration: null,
    outputFramePreviews: [],
    outputFrameCount: 0,
  }),
  appendLog: (log) => set((s) => ({ processingLog: [...s.processingLog.slice(-100), log] })),
}));
