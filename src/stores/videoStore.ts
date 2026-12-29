import { create } from 'zustand';
import type { ClassifiedFFmpegError } from '@/lib/ffmpegErrors';

export type JobStatus = 'idle' | 'running' | 'cancelled' | 'error';
export type ProcessingStage = 'idle' | 'loading' | 'staging' | 'encoding' | 'finalizing';

export interface LastJobDescriptor {
  label: string;
  retry: () => Promise<unknown>;
}

export interface OutputExtra {
  duration?: number | null;
  framePreviews?: string[];
  frameCount?: number;
  processingMs?: number | null;
}

interface VideoState {
  // FFmpeg
  ffmpegLoaded: boolean;
  ffmpegLoading: boolean;
  ffmpegError: ClassifiedFFmpegError | null;

  // Current file
  file: File | null;
  fileUrl: string | null;
  fileDuration: number;
  fileWidth: number;
  fileHeight: number;
  fileSize: number;
  fileName: string;
  fileDecodeFailed: boolean;

  // Processing & job lifecycle
  isProcessing: boolean;
  processingProgress: number;
  processingLog: string[];
  processingLabel: string;
  processingStage: ProcessingStage;
  processingStartedAt: number | null;
  jobStatus: JobStatus;
  jobError: ClassifiedFFmpegError | null;
  lastJob: LastJobDescriptor | null;

  // Output
  outputUrl: string | null;
  outputSize: number;
  outputFileName: string;
  outputDuration: number | null;
  outputFramePreviews: string[];
  outputFrameCount: number;
  outputProcessingMs: number | null;

  // Actions
  setFFmpegState: (loaded: boolean, loading: boolean) => void;
  setFFmpegError: (error: ClassifiedFFmpegError | null) => void;
  setFile: (file: File, meta: { url: string; duration: number; width: number; height: number; size: number; name: string; decodeFailed?: boolean }) => void;
  clearFile: () => void;
  setProcessing: (v: boolean, label?: string, stage?: ProcessingStage) => void;
  setProcessingStage: (stage: ProcessingStage, label?: string) => void;
  setProgress: (p: number) => void;
  setJobStatus: (status: JobStatus) => void;
  setJobError: (error: ClassifiedFFmpegError | null) => void;
  setLastJob: (job: LastJobDescriptor | null) => void;
  clearJobError: () => void;
  setOutput: (url: string, size: number, name: string, extra?: OutputExtra) => void;
  resetOutput: () => void;
  appendLog: (log: string) => void;
  clearLogs: () => void;
}

export const useVideoStore = create<VideoState>((set) => ({
  ffmpegLoaded: false,
  ffmpegLoading: false,
  ffmpegError: null,
  file: null,
  fileUrl: null,
  fileDuration: 0,
  fileWidth: 0,
  fileHeight: 0,
  fileSize: 0,
  fileName: '',
  fileDecodeFailed: false,
  isProcessing: false,
  processingProgress: 0,
  processingLog: [],
  processingLabel: '',
  processingStage: 'idle',
  processingStartedAt: null,
  jobStatus: 'idle',
  jobError: null,
  lastJob: null,
  outputUrl: null,
  outputSize: 0,
  outputFileName: '',
  outputDuration: null,
  outputFramePreviews: [],
  outputFrameCount: 0,
  outputProcessingMs: null,

  setFFmpegState: (loaded, loading) => set((s) => ({
    ffmpegLoaded: loaded,
    ffmpegLoading: loading,
    ffmpegError: loaded || loading ? null : s.ffmpegError,
  })),
  setFFmpegError: (error) => set({ ffmpegError: error }),
  setFile: (file, meta) => set({
    file,
    fileUrl: meta.url,
    fileDuration: meta.duration,
    fileWidth: meta.width,
    fileHeight: meta.height,
    fileSize: meta.size,
    fileName: meta.name,
    fileDecodeFailed: Boolean(meta.decodeFailed),
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    outputDuration: null,
    outputFramePreviews: [],
    outputFrameCount: 0,
    outputProcessingMs: null,
    jobError: null,
    jobStatus: 'idle',
  }),
  clearFile: () => set({
    file: null, fileUrl: null, fileDuration: 0, fileWidth: 0, fileHeight: 0, fileSize: 0, fileName: '', fileDecodeFailed: false,
    outputUrl: null, outputSize: 0, outputFileName: '', outputDuration: null, outputFramePreviews: [], outputFrameCount: 0, outputProcessingMs: null,
    processingStage: 'idle', processingStartedAt: null,
    jobError: null, jobStatus: 'idle', lastJob: null,
  }),
  setProcessing: (v, label, stage) => set((s) => ({
    isProcessing: v,
    processingLabel: label !== undefined ? label : (v ? s.processingLabel : ''),
    processingProgress: v ? 0 : s.processingProgress,
    processingLog: v ? [] : s.processingLog,
    processingStage: v ? (stage ?? (s.processingStage === 'idle' ? 'staging' : s.processingStage)) : 'idle',
    processingStartedAt: v ? (s.processingStartedAt ?? Date.now()) : null,
    jobStatus: v ? 'running' : s.jobStatus,
    jobError: v ? null : s.jobError,
  })),
  setProcessingStage: (stage, label) => set((s) => ({
    processingStage: stage,
    processingLabel: label !== undefined ? label : s.processingLabel,
  })),
  setProgress: (p) => set({ processingProgress: p }),
  setJobStatus: (status) => set({ jobStatus: status }),
  setJobError: (error) => set({
    jobError: error,
    jobStatus: error ? 'error' : 'idle',
  }),
  setLastJob: (job) => set({ lastJob: job }),
  clearJobError: () => set({ jobError: null, jobStatus: 'idle' }),
  setOutput: (url, size, name, extra) => set({
    outputUrl: url,
    outputSize: size,
    outputFileName: name,
    outputDuration: extra?.duration ?? null,
    outputFramePreviews: extra?.framePreviews ?? [],
    outputFrameCount: extra?.frameCount ?? 0,
    outputProcessingMs: extra?.processingMs ?? null,
    isProcessing: false,
    processingStage: 'idle',
    processingStartedAt: null,
    jobStatus: 'idle',
    jobError: null,
  }),
  resetOutput: () => set({
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    outputDuration: null,
    outputFramePreviews: [],
    outputFrameCount: 0,
    outputProcessingMs: null,
  }),
  appendLog: (log) => set((s) => ({ processingLog: [...s.processingLog.slice(-100), log] })),
  clearLogs: () => set({ processingLog: [] }),
}));
