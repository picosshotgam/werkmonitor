import { describe, expect, it } from 'vitest'
import type { IncidentRule, Metric } from '../types/monitoring'
import { alertLimitText, alertValueText } from './alerts'
import { alarmBounds, breachesRule, ruleApplies, ruleConditionText, ruleLimitText } from './metrics'

// The limits are the real ones from the manuals (docs/sources.md).

function rule(fields: Partial<IncidentRule>): IncidentRule {
  return {
    id: 'rule',
    name: 'test rule',
    metricKey: 'internalTemperature',
    operator: 'GREATER_THAN',
    thresholdValue: 5.5,
    unit: '°C',
    severity: 'WARNING',
    alarmDelaySeconds: 0,
    clearDelaySeconds: 10,
    deadband: 0.2,
    ...fields,
  } as IncidentRule
}

const celsius = (value: number): Metric => ({ value, unit: '°C' })

// Blood fridge, Thermo Scientific TSX blood bank: alarm below 2 °C or above 5.5 °C.
const fridgeHigh = rule({ id: 'high', operator: 'GREATER_THAN', thresholdValue: 5.5 })
const fridgeLow = rule({ id: 'low', operator: 'LESS_THAN', thresholdValue: 2 })

// Incubator, GE Giraffe OmniBed: +1.5 / -3.0 °C from the air setpoint in air mode, > 38 °C below 37.
const airHigh = rule({
  id: 'air-high', metricKey: 'airTemperature', referenceMetricKey: 'setpointTemperature',
  thresholdValue: 1.5, conditionMetricKey: 'controlMode', conditionOperator: 'EQUALS', conditionValue: 'AIR',
})
const airLow = rule({
  id: 'air-low', metricKey: 'airTemperature', operator: 'LESS_THAN', referenceMetricKey: 'setpointTemperature',
  thresholdValue: -3, conditionMetricKey: 'controlMode', conditionOperator: 'EQUALS', conditionValue: 'AIR',
})
const over38 = rule({
  id: 'over-38', metricKey: 'airTemperature', thresholdValue: 38,
  conditionMetricKey: 'setpointTemperature', conditionOperator: 'LESS_THAN', conditionValue: '37',
})

function incubator(mode: string, air: number, setpoint: number): Record<string, Metric> {
  return { controlMode: { value: mode }, airTemperature: celsius(air), setpointTemperature: celsius(setpoint) }
}

describe('normal range shown on a card', () => {
  it('blood fridge: 2 to 5.5 °C', () => {
    expect(alarmBounds([fridgeHigh, fridgeLow], 'internalTemperature', {})).toEqual({ low: 2, high: 5.5 })
  })

  it('incubator air at setpoint 36.8 °C: 33.8 to 38.0 °C, the 38 °C limit is tighter than 38.3', () => {
    const { low, high } = alarmBounds([airHigh, airLow, over38], 'airTemperature', incubator('AIR', 36.8, 36.8))
    expect(low).toBeCloseTo(33.8)
    expect(high).toBeCloseTo(38.0)
  })

  it('incubator air moves with the setpoint: 35.0 °C gives 32.0 to 36.5 °C', () => {
    const { low, high } = alarmBounds([airHigh, airLow, over38], 'airTemperature', incubator('AIR', 35, 35))
    expect(low).toBeCloseTo(32.0)
    expect(high).toBeCloseTo(36.5)
  })

  it('air limits do not apply in skin mode', () => {
    expect(alarmBounds([airHigh, airLow], 'airTemperature', incubator('SKIN', 36.8, 36.8))).toEqual({
      low: undefined,
      high: undefined,
    })
  })
})

describe('outside the limit', () => {
  it('blood fridge: 5.6 °C is out, 5.5 °C is still in', () => {
    expect(breachesRule(fridgeHigh, { internalTemperature: celsius(5.6) })).toBe(true)
    expect(breachesRule(fridgeHigh, { internalTemperature: celsius(5.5) })).toBe(false)
  })

  it('blood fridge: 1.9 °C is too cold', () => {
    expect(breachesRule(fridgeLow, { internalTemperature: celsius(1.9) })).toBe(true)
    expect(breachesRule(fridgeLow, { internalTemperature: celsius(2) })).toBe(false)
  })

  it('incubator: 38.4 °C at setpoint 36.8 °C is more than +1.5 °C', () => {
    expect(breachesRule(airHigh, incubator('AIR', 38.4, 36.8))).toBe(true)
    expect(breachesRule(airHigh, incubator('SKIN', 38.4, 36.8))).toBe(false)
  })

  it('the 38 °C rule applies only while the setpoint is below 37 °C', () => {
    expect(ruleApplies(over38, incubator('AIR', 38.5, 36.8))).toBe(true)
    expect(ruleApplies(over38, incubator('AIR', 38.5, 37.2))).toBe(false)
  })

  it('a missing reading is never an alarm', () => {
    expect(breachesRule(fridgeHigh, {})).toBe(false)
  })

  it('power on battery is an alarm, mains is not', () => {
    const power = rule({ metricKey: 'powerSource', operator: 'EQUALS', matchValue: 'BATTERY', unit: null })
    expect(breachesRule(power, { powerSource: { value: 'BATTERY' } })).toBe(true)
    expect(breachesRule(power, { powerSource: { value: 'MAINS' } })).toBe(false)
  })
})

describe('texts the nurse reads', () => {
  it('limit texts', () => {
    expect(ruleLimitText(fridgeHigh)).toBe('> 5,5 °C')
    expect(ruleLimitText(fridgeLow)).toBe('< 2 °C')
    expect(ruleLimitText(airHigh)).toBe('> 1,5 °C above setpoint')
    expect(ruleLimitText(airLow)).toBe('> 3 °C below setpoint')
  })

  it('condition texts', () => {
    expect(ruleConditionText(airHigh)).toBe('air mode only')
    expect(ruleConditionText(over38)).toBe('only when setpoint is below 37')
    expect(ruleConditionText(fridgeHigh)).toBe('')
  })

  it('alert values: a setpoint alarm shows the distance, a state alarm its state', () => {
    expect(alertValueText(airHigh, 1.6)).toBe('+1,6 °C from setpoint')
    expect(alertValueText(fridgeHigh, 6.1)).toBe('6,1 °C')
    const power = rule({ metricKey: 'powerSource', operator: 'EQUALS', matchValue: 'BATTERY', unit: null })
    expect(alertValueText(power, 1)).toBe('Power Source: Battery')
    expect(alertValueText(power, 0)).toBe('Power Source back to normal')
  })

  it('alert limit: "limit" for a high alarm, "minimum" for a low one, none for a state alarm', () => {
    expect(alertLimitText(fridgeHigh)).toBe('limit 5,5 °C')
    expect(alertLimitText(fridgeLow)).toBe('minimum 2 °C')
    expect(alertLimitText(rule({ operator: 'EQUALS', matchValue: 'BATTERY' }))).toBeNull()
  })
})
