import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function IconFrame({
  size = 16,
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function ArrowUpRightIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M6 14L14 6" />
      <path d="M7.5 6H14V12.5" />
    </IconFrame>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4 10H16" />
      <path d="M11 5L16 10L11 15" />
    </IconFrame>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M16 10H4" />
      <path d="M9 5L4 10L9 15" />
    </IconFrame>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4.5 10.5L8.25 14L15.5 6" />
    </IconFrame>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <rect x="7" y="7" width="9" height="9" rx="1.5" />
      <path d="M4 13V4.5C4 4.22 4.22 4 4.5 4H13" />
    </IconFrame>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M5 5L15 15" />
      <path d="M15 5L5 15" />
    </IconFrame>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M11 4H16V9" />
      <path d="M10 10L16 4" />
      <path d="M14 12.5V15.5C14 15.78 13.78 16 13.5 16H4.5C4.22 16 4 15.78 4 15.5V6.5C4 6.22 4.22 6 4.5 6H7.5" />
    </IconFrame>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M5 7.5L10 12.5L15 7.5" />
    </IconFrame>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M7.5 5L12.5 10L7.5 15" />
    </IconFrame>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path d="M7 9V6.5C7 4.84 8.34 3.5 10 3.5C11.66 3.5 13 4.84 13 6.5V9" />
    </IconFrame>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M10 2.5L16 5V9.8C16 13.5 13.4 16.4 10 17.5C6.6 16.4 4 13.5 4 9.8V5L10 2.5Z" />
    </IconFrame>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <rect x="3" y="5" width="14" height="10.5" rx="2" />
      <path d="M13 10.25H17" />
      <circle cx="13" cy="10.25" r="0.75" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function TriangleAlertIcon(props: IconProps) {
  return (
    <IconFrame size={14} {...props}>
      <path d="M10 3.5L17 15.5H3L10 3.5Z" />
      <path d="M10 8.5V11.5" />
      <circle cx="10" cy="13.5" r="0.6" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function OctagonAlertIcon(props: IconProps) {
  return (
    <IconFrame size={14} {...props}>
      <path d="M7 2.5H13L17.5 7V13L13 17.5H7L2.5 13V7L7 2.5Z" />
      <path d="M10 6.5V10.5" />
      <circle cx="10" cy="13.3" r="0.7" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function DashedRingIcon(props: IconProps) {
  return (
    <IconFrame size={14} {...props}>
      <circle cx="10" cy="10" r="6.5" strokeDasharray="3 2.5" />
    </IconFrame>
  );
}

export function CoinsIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <ellipse cx="8.5" cy="7" rx="5" ry="2.25" />
      <path d="M3.5 7V12.5C3.5 13.74 5.74 14.75 8.5 14.75C11.26 14.75 13.5 13.74 13.5 12.5V7" />
      <path d="M13.5 9.8C15.3 10.2 16.5 11 16.5 12C16.5 13.24 14.26 14.25 11.5 14.25" />
    </IconFrame>
  );
}

export function ActivityIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M2.5 10H6L8.2 5L11.8 15L14 10H17.5" />
    </IconFrame>
  );
}

export function LandmarkIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M3 7.5L10 3.5L17 7.5H3Z" />
      <path d="M5 10V15" />
      <path d="M8.3 10V15" />
      <path d="M11.7 10V15" />
      <path d="M15 10V15" />
      <path d="M3 16.5H17" />
    </IconFrame>
  );
}

export function SlidersIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4 6H16" />
      <path d="M4 14H16" />
      <circle cx="8" cy="6" r="1.75" fill="var(--vellum)" />
      <circle cx="12.5" cy="14" r="1.75" fill="var(--vellum)" />
    </IconFrame>
  );
}

export function FileCheckIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M5 3H12L15.5 6.5V16.5C15.5 16.78 15.28 17 15 17H5C4.72 17 4.5 16.78 4.5 16.5V3.5C4.5 3.22 4.72 3 5 3Z" />
      <path d="M7.5 11.5L9.3 13.2L12.8 9.2" />
    </IconFrame>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M16 10A6 6 0 1 1 14.2 5.7" />
      <path d="M16 4V7.5H12.5" />
    </IconFrame>
  );
}

export function MoreGridIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <circle cx="5.5" cy="10" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="10" cy="10" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="10" r="1.25" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6.5V10L12.5 11.5" />
    </IconFrame>
  );
}

export function TerminalIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <rect x="3" y="4" width="14" height="12" rx="2" />
      <path d="M6.5 8.5L9 10.5L6.5 12.5" />
      <path d="M10.5 12.5H13.5" />
    </IconFrame>
  );
}
