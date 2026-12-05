import { BatteryIcon, DropletIcon, GaugeIcon, ThermometerIcon } from './Icons'

export function metricIcon(metricKey: string, unit: string | null | undefined) {
  if (metricKey === 'backupBatteryLevel') return BatteryIcon
  if (unit === '%RH') return DropletIcon
  if (unit === '°C') return ThermometerIcon
  return GaugeIcon
}
