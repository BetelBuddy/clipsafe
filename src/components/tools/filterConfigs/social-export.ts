import type { FilterToolConfig } from '../GenericFilterTool';
import { buildScalePadArgs } from './builders';

const configs: Record<string, FilterToolConfig> = {
  'tiktok-916': {
    title: 'TikTok 9:16',
    description: 'Export video optimized for TikTok vertical.',
    params: [],
    buildArgs: buildScalePadArgs(1080, 1920),
  },
  'instagram-reels': {
    title: 'Instagram Reels',
    description: 'Export video optimized for Instagram Reels.',
    params: [],
    buildArgs: buildScalePadArgs(1080, 1920),
  },
  'youtube-shorts': {
    title: 'YouTube Shorts',
    description: 'Export vertical Shorts format.',
    params: [],
    buildArgs: buildScalePadArgs(1080, 1920),
  },
  'stories-export': {
    title: 'Stories Export',
    description: 'Export 9:16 stories format.',
    params: [],
    buildArgs: buildScalePadArgs(1080, 1920),
  },
  'twitter-x-video': {
    title: 'Twitter/X Video',
    description: 'Export in a Twitter/X-friendly ratio.',
    params: [],
    buildArgs: buildScalePadArgs(1280, 720),
  },
  'linkedin-video': {
    title: 'LinkedIn Video',
    description: 'Export in a LinkedIn-friendly 16:9 format.',
    params: [],
    buildArgs: buildScalePadArgs(1280, 720),
  },
  'facebook-cover': {
    title: 'Facebook Cover',
    description: 'Export video sized for Facebook cover use.',
    params: [],
    buildArgs: buildScalePadArgs(820, 312),
  },
  'pinterest-pin': {
    title: 'Pinterest Pin',
    description: 'Export in vertical 2:3 pin format.',
    params: [],
    buildArgs: buildScalePadArgs(1000, 1500),
  },
  'thumbnail-generator': {
    title: 'Thumbnail Generator',
    description: 'Generate a social thumbnail frame.',
    params: [{ id: 'time', label: 'Time (s)', type: 'number', defaultValue: 1, min: 0, step: 0.1 }],
    buildArgs: (p) => ({ args: ['-ss', String(p.time), '-i', 'input', '-vframes', '1', 'output.jpg'], outputFileName: 'output.jpg' }),
  },
  'square-export': {
    title: 'Square 1:1 Export',
    description: 'Export video in square format.',
    params: [],
    buildArgs: buildScalePadArgs(1080, 1080),
  },
};

export default configs;
