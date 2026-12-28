/** The desktop's icons (`components/ui/icons.tsx`), same strokes. Decorative: the control around them carries the label. */
import type { ReactNode } from "react";
import Svg, { Circle, Path } from "react-native-svg";
import { color as colors } from "@/theme";

export interface IconProps {
  size?: number;
  color?: string;
}

const icon = (box: number, defaultSize: number, draw: (color: string) => ReactNode) =>
  function Icon({ size = defaultSize, color = colors.fg }: IconProps) {
    return (
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`} fill="none">
        {draw(color)}
      </Svg>
    );
  };

const line = (d: string, strokeWidth: number) => (color: string) => (
  <Path d={d} stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
);

export const PlusIcon = icon(12, 14, line("M6 1v10M1 6h10", 1.5));
export const CheckIcon = icon(10, 12, line("M2 5.2 4.2 7.4 8.2 2.8", 1.7));
export const ChevronLeftIcon = icon(10, 13, line("M6.5 2 3.5 5l3 3", 1.4));
export const ChevronRightIcon = icon(10, 13, line("M3.5 2l3 3-3 3", 1.4));
export const ChevronUpIcon = icon(10, 13, line("M2.5 6.5 5 4l2.5 2.5", 1.3));
export const ChevronDownIcon = icon(10, 13, line("M2.5 4l2.5 2.5L7.5 4", 1.3));
export const CloseIcon = icon(12, 13, line("M2.5 2.5l7 7M9.5 2.5l-7 7", 1.4));
export const TrashIcon = icon(13, 15, line("M2 3h9M5 3V1.5h3V3M3 3l.6 8.5h5.8L10 3M5.5 5.5v4M7.5 5.5v4", 1.3));
export const CalendarIcon = icon(16, 18, line("M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3", 1.3));
export const FlagIcon = icon(12, 13, line("M2.5 11V1.5h7L8 4l1.5 2.5h-7", 1.3));
export const CopyIcon = icon(14, 16, line("M4.5 6a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 12.5 6v5a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 11zM9.5 2.5h-6a1 1 0 0 0-1 1v6", 1.3));
export const PencilIcon = icon(16, 17, line("M10.5 2.5l3 3L5 14H2v-3z", 1.4));
/** Up and down: take it to another place. */
export const SortIcon = icon(16, 17, line("M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5", 1.4));
export const DotsIcon = icon(16, 18, (color) => (
  <>
    <Circle cx="3" cy="8" r="1.4" fill={color} />
    <Circle cx="8" cy="8" r="1.4" fill={color} />
    <Circle cx="13" cy="8" r="1.4" fill={color} />
  </>
));
export const TodoIcon = icon(16, 20, line("M3 3.5h10v9H3zM5.6 8l1.6 1.6 3.2-3.4", 1.3));
export const RoutinesIcon = icon(16, 20, line("M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5", 1.3));
export const ProtocolsIcon = icon(16, 20, line("M5.5 4.5h8M5.5 8h8M5.5 11.5h8M2.5 4.5h.5M2.5 8h.5M2.5 11.5h.5", 1.3));
export const ClockIcon = icon(16, 18, line("M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2.2 1.4", 1.3));
export const AccountIcon = icon(16, 18, line("M8 2.5a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM2.8 13.5c.5-2.6 2.6-4.2 5.2-4.2s4.7 1.6 5.2 4.2", 1.3));
export const SettingsIcon = icon(16, 18, (color) => (
  <>
    <Path
      d="M13.01 6.26 L14.84 6.50 L14.84 9.50 L13.01 9.74 L12.77 10.31 L13.90 11.77 L11.77 13.90 L10.31 12.77 L9.74 13.01 L9.50 14.84 L6.50 14.84 L6.26 13.01 L5.69 12.77 L4.23 13.90 L2.10 11.77 L3.23 10.31 L2.99 9.74 L1.16 9.50 L1.16 6.50 L2.99 6.26 L3.23 5.69 L2.10 4.23 L4.23 2.10 L5.69 3.23 L6.26 2.99 L6.50 1.16 L9.50 1.16 L9.74 2.99 L10.31 3.23 L11.77 2.10 L13.90 4.23 L12.77 5.69Z"
      stroke={color}
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
    <Circle cx="8" cy="8" r="2.3" stroke={color} strokeWidth={1.2} />
  </>
));
