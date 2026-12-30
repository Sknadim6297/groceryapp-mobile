import type { LucideIcon, LucideProps } from 'lucide-react-native';
import {
  ArrowDownUp,
  ArrowRight,
  Bell,
  Bike,
  Briefcase,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock,
  Copy,
  CreditCard,
  Crosshair,
  Crown,
  EllipsisVertical,
  Flame,
  Flashlight,
  Gift,
  Headset,
  Heart,
  History,
  House,
  Image as ImageIcon,
  Info,
  Lamp,
  LayoutGrid,
  Leaf,
  Link,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MapPinned,
  Menu,
  MessageCircle,
  Minus,
  Package,
  ArrowUp,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Percent,
  Phone,
  Plug,
  Plus,
  ReceiptText,
  RotateCcw,
  RotateCw,
  ScanLine,
  Search,
  SendHorizontal,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  SlidersHorizontal,
  Sprout,
  Star,
  Store,
  Tag,
  ThumbsDown,
  ThumbsUp,
  TicketPercent,
  Trash2,
  Truck,
  UserRound,
  UsersRound,
  Wallet,
  X,
  Zap,
} from 'lucide-react-native';
import type { ColorValue } from 'react-native';

import { colors, iconSizes } from '@/constants/theme';

const icons = {
  // Primary navigation & core commerce
  home: House,
  homeFocused: House,
  categories: LayoutGrid,
  grid: LayoutGrid,
  shop: ShoppingBag,
  bag: ShoppingBag,
  store: Store,
  cart: ShoppingCart,
  basket: ShoppingBasket,
  orders: Package,
  box: Package,
  tracking: Truck,
  truck: Truck,
  mapPin: MapPin,
  stores: MapPinned,
  addresses: MapPinned,
  profile: UserRound,

  // Account, payments & offers
  card: CreditCard,
  wallet: Wallet,
  ticket: TicketPercent,
  coupons: TicketPercent,
  returns: RotateCcw,
  bell: Bell,
  transactions: ReceiptText,
  users: UsersRound,
  help: CircleHelp,
  settings: Settings,
  heart: Heart,
  heartFill: Heart,
  search: Search,

  // Utility & UI controls
  clock: Clock,
  menu: Menu,
  more: EllipsisVertical,
  chevron: ChevronRight,
  chevronDown: ChevronDown,
  back: ChevronLeft,
  arrow: ArrowRight,
  bolt: Zap,
  percent: Percent,
  leaf: Leaf,
  leafLine: Leaf,
  camera: Camera,
  copy: Copy,
  phone: Phone,
  pencil: Pencil,
  check: Check,
  lock: Lock,
  mail: Mail,
  calendar: Calendar,
  briefcase: Briefcase,
  scan: ScanLine,
  plus: Plus,
  minus: Minus,
  crown: Crown,
  shield: ShieldCheck,
  headset: Headset,
  chat: MessageCircle,
  flame: Flame,
  plug: Plug,
  plant: Sprout,
  gift: Gift,
  refresh: RotateCw,
  star: Star,
  close: X,
  link: Link,
  share: Share2,
  lamp: Lamp,
  sliders: SlidersHorizontal,
  sort: ArrowDownUp,
  history: History,
  tag: Tag,
  trash: Trash2,
  bike: Bike,
  crosshair: Crosshair,
  flashlight: Flashlight,
  image: ImageIcon,
  thumbsUp: ThumbsUp,
  thumbsDown: ThumbsDown,
  paperclip: Paperclip,
  send: SendHorizontal,
  info: Info,
  logout: LogOut,
  arrowUp: ArrowUp,
  pause: Pause,
  play: Play,
} as const satisfies Record<string, LucideIcon>;

export type AppIconName = keyof typeof icons;
export { iconSizes };

type AppIconProps = {
  name: AppIconName;
  color?: ColorValue;
  size?: number;
  /** Kept for backwards compatibility; all icons follow a unified stroke system. */
  weight?: 'medium' | 'light';
  /** Solid fill for hearts/stars when selected. */
  filled?: boolean;
  strokeWidth?: number;
};

const baseStroke: Pick<LucideProps, 'strokeLinecap' | 'strokeLinejoin'> = {
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export function AppIcon({
  name,
  color = colors.text,
  size = iconSizes.nav,
  filled = false,
  strokeWidth = 1.85,
}: AppIconProps) {
  const Icon = icons[name];
  const resolved = typeof color === 'string' ? color : colors.text;
  const useFill = filled || name === 'heartFill';
  return (
    <Icon
      color={resolved}
      size={size}
      fill={useFill ? resolved : 'none'}
      strokeWidth={strokeWidth}
      {...baseStroke}
    />
  );
}
