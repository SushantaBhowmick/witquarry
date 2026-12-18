export const CONTENT_LOCALES = ['en'] as const;
export const DEFAULT_CONTENT_LOCALE = 'en';
export const MAX_SELECTED_TOPICS = 5;
export const TOPIC_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Icon keys the web app can render; stored per topic. */
export const TOPIC_ICONS = [
  'cpu',
  'sparkles',
  'code',
  'briefcase',
  'flask',
  'graduation-cap',
  'wallet',
  'heart-pulse',
  'plane',
  'timer',
  'palette',
  'sun',
  'book-open',
  'globe',
  'leaf',
  'landmark',
  'rocket',
  'hash',
] as const;

export type TopicIcon = (typeof TOPIC_ICONS)[number];

type TopicSeed = {
  slug: string;
  icon: TopicIcon;
  name: string;
  description: string;
  isDefault: boolean;
};

/**
 * Initial catalog, created only when a slug is missing so admin edits persist.
 * `isDefault` is the initial default selection; admins can change it later.
 */
export const TOPIC_SEED: readonly TopicSeed[] = [
  { slug: 'technology', icon: 'cpu', isDefault: true, name: 'Technology', description: 'How modern tools, platforms and devices work, and how to choose them.' },
  { slug: 'artificial-intelligence', icon: 'sparkles', isDefault: true, name: 'Artificial Intelligence', description: 'Practical, well-sourced writing on AI models, tools and their limits.' },
  { slug: 'programming', icon: 'code', isDefault: true, name: 'Programming', description: 'Languages, frameworks and engineering practices explained clearly.' },
  { slug: 'business', icon: 'briefcase', isDefault: false, name: 'Business', description: 'Strategy, operations and the decisions that shape companies.' },
  { slug: 'science', icon: 'flask', isDefault: false, name: 'Science', description: 'Research and discoveries, explained without hype.' },
  { slug: 'career-education', icon: 'graduation-cap', isDefault: false, name: 'Career & Education', description: 'Learning paths, skills and growing in your work.' },
  { slug: 'finance', icon: 'wallet', isDefault: false, name: 'Finance', description: 'Money, markets and personal finance fundamentals.' },
  { slug: 'health-wellness', icon: 'heart-pulse', isDefault: false, name: 'Health & Wellness', description: 'Evidence-based guidance on health and everyday wellbeing.' },
  { slug: 'travel', icon: 'plane', isDefault: false, name: 'Travel', description: 'Places, planning and travelling thoughtfully.' },
  { slug: 'productivity', icon: 'timer', isDefault: true, name: 'Productivity', description: 'Systems, habits and tools for focused, sustainable work.' },
  { slug: 'culture', icon: 'palette', isDefault: false, name: 'Culture', description: 'Arts, media and ideas that shape how we live.' },
  { slug: 'lifestyle', icon: 'sun', isDefault: false, name: 'Lifestyle', description: 'Home, food, hobbies and living well day to day.' },
];

export function resolveContentLocale(locale: string | null | undefined): string {
  const base = (locale ?? '').toLowerCase().split('-')[0];
  return CONTENT_LOCALES.find((candidate) => candidate === base) ?? DEFAULT_CONTENT_LOCALE;
}
