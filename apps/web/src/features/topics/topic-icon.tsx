import {
  BookOpen,
  Briefcase,
  Code,
  Cpu,
  FlaskConical,
  Globe,
  GraduationCap,
  Hash,
  HeartPulse,
  Landmark,
  Leaf,
  Palette,
  Plane,
  Rocket,
  Sparkles,
  Sun,
  Timer,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/** Mirrors TOPIC_ICONS in the API topic catalog. */
export const TOPIC_ICONS: Record<string, LucideIcon> = {
  cpu: Cpu,
  sparkles: Sparkles,
  code: Code,
  briefcase: Briefcase,
  flask: FlaskConical,
  'graduation-cap': GraduationCap,
  wallet: Wallet,
  'heart-pulse': HeartPulse,
  plane: Plane,
  timer: Timer,
  palette: Palette,
  sun: Sun,
  'book-open': BookOpen,
  globe: Globe,
  leaf: Leaf,
  landmark: Landmark,
  rocket: Rocket,
  hash: Hash,
};

export function TopicIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = TOPIC_ICONS[icon] ?? Hash;
  return <Icon className={className} aria-hidden />;
}
