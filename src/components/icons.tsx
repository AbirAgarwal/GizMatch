import type { CategoryId } from "@/types";

type IconProps = { className?: string; title?: string };

function Svg({ className, title, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {children}
    </svg>
  );
}

export function PhoneIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </Svg>
  );
}

export function LaptopIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4.5" y="5" width="15" height="10.5" rx="1.5" />
      <path d="M2.5 18.5h19" />
    </Svg>
  );
}

export function TabletIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </Svg>
  );
}

export function WatchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="7" y="6.5" width="10" height="11" rx="2.5" />
      <path d="M9 6.5 9.6 3h4.8l.6 3.5M9 17.5l.6 3.5h4.8l.6-3.5" />
      <path d="M12 9.5v2.6l1.6 1" />
    </Svg>
  );
}

export function HeadphonesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13.5" width="4" height="6.5" rx="1.5" />
      <rect x="17" y="13.5" width="4" height="6.5" rx="1.5" />
    </Svg>
  );
}

export function GamepadIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 8h10a4.5 4.5 0 0 1 4.3 5.8l-.9 3a2 2 0 0 1-3.6.4L15 15H9l-1.8 2.2a2 2 0 0 1-3.6-.4l-.9-3A4.5 4.5 0 0 1 7 8Z" />
      <path d="M8 10.5v2M7 11.5h2M15.5 10.8h.01M17.5 12.5h.01" />
    </Svg>
  );
}

export function MouseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="5.5" />
      <path d="M12 2.5v6M6.5 8.5h11" />
    </Svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </Svg>
  );
}

export function HeartIcon(props: IconProps & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={props.filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinejoin="round"
      className={props.className}
      aria-hidden="true"
    >
      <path d="M12 20.5s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.7a4.2 4.2 0 0 1 7.5 2.8c0 5.4-7.5 10-7.5 10Z" />
    </svg>
  );
}

export function ScaleIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3v18M5 7h14M7 7l-3 6a3 3 0 0 0 6 0L7 7Zm10 0-3 6a3 3 0 0 0 6 0l-3-6Z" />
    </Svg>
  );
}

export function ChevronRight(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m9 6 6 6-6 6" />
    </Svg>
  );
}

export function CategoryIcon({ id, className }: { id: CategoryId; className?: string }) {
  switch (id) {
    case "smartphones": return <PhoneIcon className={className} />;
    case "laptops": return <LaptopIcon className={className} />;
    case "tablets": return <TabletIcon className={className} />;
    case "smartwatches": return <WatchIcon className={className} />;
    case "audio": return <HeadphonesIcon className={className} />;
    case "gaming": return <GamepadIcon className={className} />;
    case "accessories": return <MouseIcon className={className} />;
  }
}
