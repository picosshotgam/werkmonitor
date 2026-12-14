import type { ReactNode } from 'react'

type IconProps = { className?: string }

function Svg({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className ?? 'icon'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const OverviewIcon = (props: IconProps) => (
  <Svg {...props}><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></Svg>
)

export const BellIcon = (props: IconProps) => (
  <Svg {...props}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></Svg>
)

export const MachineIcon = (props: IconProps) => (
  <Svg {...props}><rect x="4" y="3.5" width="16" height="17" rx="1.5" /><path d="M4 9.5h16" /><path d="M8 6.5h2" /><path d="M8 14h8" /><path d="M8 17h5" /></Svg>
)

export const ThermometerIcon = (props: IconProps) => (
  <Svg {...props}><path d="M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z" /><path d="M12 9v7" /></Svg>
)

export const BatteryIcon = (props: IconProps) => (
  <Svg {...props}><rect x="2.5" y="7" width="17" height="10" rx="1.5" /><path d="M21.5 10.5v3" /><path d="M6 10v4" /><path d="M9.5 10v4" /></Svg>
)

export const DropletIcon = (props: IconProps) => (
  <Svg {...props}><path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" /></Svg>
)

export const GaugeIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4.5 17a8 8 0 1 1 15 0" /><path d="M12 13l3.5-4" /><circle cx="12" cy="13.5" r="1" /></Svg>
)

export const ChevronDownIcon = (props: IconProps) => (
  <Svg {...props}><path d="M6 9l6 6 6-6" /></Svg>
)

export const ChevronRightIcon = (props: IconProps) => (
  <Svg {...props}><path d="M9 6l6 6-6 6" /></Svg>
)

export const DownloadIcon = (props: IconProps) => (
  <Svg {...props}><path d="M12 4v11" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M4.5 19.5h15" /></Svg>
)

export const RefreshIcon = (props: IconProps) => (
  <Svg {...props}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></Svg>
)

export const WarningIcon = (props: IconProps) => (
  <Svg {...props}><path d="M12 4l9 16H3z" /><path d="M12 10v4.5" /><path d="M12 17.5v.01" /></Svg>
)

export const CheckIcon = (props: IconProps) => (
  <Svg {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
)

export const DoorIcon = (props: IconProps) => (
  <Svg {...props}><path d="M5 20.5h14" /><path d="M7 20.5V4.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" /><path d="M14 12v.01" /></Svg>
)

export const DoorOpenIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4 20.5h16" /><path d="M6 20.5V4.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16" /><path d="M6 3.8l7 2.2v15" /><path d="M10.5 12.5v.01" /></Svg>
)

export const SoundOnIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></Svg>
)

export const SoundOffIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5" /><path d="M21 9.5l-5 5" /></Svg>
)

export const UsersIcon = (props: IconProps) => (
  <Svg {...props}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></Svg>
)

export const PencilIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></Svg>
)

export const TrashIcon = (props: IconProps) => (
  <Svg {...props}><path d="M4 7h16" /><path d="M9 7V4.5h6V7" /><path d="M6 7l1 13h10l1-13" /><path d="M10 11v6" /><path d="M14 11v6" /></Svg>
)
