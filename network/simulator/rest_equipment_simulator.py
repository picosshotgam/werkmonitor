"""Synthetic REST simulator for the neonatal incubator.

The freezer has its own simulator on its real interface (Modbus ASCII, freezer_modbus_ascii_simulator.py).

Only equipment environment and operating-state values are generated. No patient data is used.
"""

from __future__ import annotations

import argparse
import json
import os
import math
import random
import time
from functools import partial
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

# Gateways are not people and cannot log in: they send the backend's device API key.
# Set WERKMONITOR_API_KEY outside local development (backend: INTAKE_API_KEY).
API_KEY = os.environ.get("WERKMONITOR_API_KEY", "local-dev-only-intake-key")

CYCLE_SECONDS = 120.0
EVENT_SECONDS = 45.0

# In the door-left-open scenario the incubator access door stays open 200 s of every 300 s.
DOOR_LEFT_OPEN_SECONDS = 200.0
DOOR_CYCLE_SECONDS = 300.0
# The incubator controls either on air temperature (air mode) or on a skin probe (skin mode);
# the set temperature means the air or the skin target, as on the incubator's own display.
INCUBATOR_SETPOINT_C = {"air": 36.8, "skin": 36.5}
# Humidity prescribed by staff (guidelines: about 60-85 % in the first week). Demo value.
INCUBATOR_HUMIDITY_SETPOINT = 70.0
# Humidity the air falls to without water to evaporate: close to a dry room.
ROOM_HUMIDITY = 40.0
# Oxygen: room air is about 21 %. The setpoint is prescribed per baby; 30 % is only an example.
ROOM_OXYGEN = 21.0
INCUBATOR_OXYGEN_SETPOINT = 30.0
# Seconds after "Add water" until the reservoir is dry and humidity starts to fall (demo).
RESERVOIR_DRY_AFTER_SECONDS = 15.0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate the neonatal incubator over REST.")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--interval-seconds", type=float, default=2.0)
    parser.add_argument(
        "--scenario",
        choices=(
            "normal", "temperature-excursion", "power-failure", "door-left-open", "device-fault",
            "humidifier-empty", "air-probe-failure", "oxygen-drop",
        ),
        default="normal",
        help=(
            "Normal operation, a repeating temperature excursion, a repeating mains power failure, "
            "the access door left open for 200 s of every 300 s, a fan fault, the humidifier running "
            "out of water, the air probe disconnected, or oxygen falling below its setpoint "
            "(events last 45 s of every 120 s)."
        ),
    )
    parser.add_argument(
        "--incubator-mode",
        choices=("air", "skin"),
        default="air",
        help="Incubator control mode: air temperature (default) or skin temperature.",
    )
    return parser.parse_args()


@dataclass
class MachineState:
    temperature_c: float
    battery_percent: float = 100.0
    extra: dict[str, float] = field(default_factory=dict)


def update_battery(state: MachineState, mains_power: bool, interval: float) -> None:
    if mains_power:
        state.battery_percent = min(100.0, state.battery_percent + 1.3 * interval)
    else:
        state.battery_percent = max(0.0, state.battery_percent - 2.0 * interval)


def power_label(mains_power: bool) -> str:
    return "MAINS" if mains_power else "BATTERY"


def incubator_door_open(elapsed: float, scenario: str) -> bool:
    """Short routine openings (5 s every 70 s); in door-left-open, one long opening per cycle."""
    if scenario == "door-left-open" and elapsed % DOOR_CYCLE_SECONDS < DOOR_LEFT_OPEN_SECONDS:
        return True
    return 24 <= elapsed % 70 < 29


def incubator_reading(
    state: MachineState, elapsed: float, interval: float, scenario: str, in_event: bool, mode: str = "air"
) -> dict:
    mains_power = not (scenario == "power-failure" and in_event)
    update_battery(state, mains_power, interval)
    ambient_c = 24.0 + math.sin(elapsed / 140) * 0.6 + random.uniform(-0.1, 0.1)
    setpoint_c = INCUBATOR_SETPOINT_C[mode]
    excursion = scenario == "temperature-excursion" and in_event
    skin_c = state.extra.setdefault("skin_c", 36.5)

    if not mains_power:
        # Heater output is reduced on battery, so the air cools slowly and the skin more slowly.
        heater_percent = 0.0
        state.temperature_c += (ambient_c - state.temperature_c) * 0.004 * interval
        skin_target_c = 36.4 + (state.temperature_c - 36.8) * 0.4
        skin_rate = 0.03
    elif mode == "skin":
        # The heater drives the air wherever it must to hold the skin at the setpoint.
        if excursion:
            # The skin probe has come loose: it reads low, so the heater runs at full power.
            heater_percent = 100.0
            air_target_c = 37.6
            # Past the real Baby Cold limit (1.0 °C under the set temperature, GE Giraffe manual).
            skin_target_c = setpoint_c - 1.4
            skin_rate = 0.25
        else:
            air_target_c = 36.1 + math.sin(elapsed / 40) * 0.5
            skin_target_c = setpoint_c + math.sin(elapsed / 29) * 0.08
            skin_rate = 0.2
            heater_percent = 40 + math.sin(elapsed / 17) * 8 + max(0.0, air_target_c - state.temperature_c) * 20
        state.temperature_c += (air_target_c - state.temperature_c) * min(1.0, 0.1 * interval)
    elif excursion:
        heater_percent = 85.0
        state.temperature_c = 38.5
        skin_target_c = 36.4 + (state.temperature_c - 36.8) * 0.4
        skin_rate = 0.03
    else:
        target_c = setpoint_c + math.sin(elapsed / 32) * 0.15
        state.temperature_c += (target_c - state.temperature_c) * min(1.0, 0.2 * interval)
        heater_percent = 42 + math.sin(elapsed / 17) * 8 + max(0.0, target_c - state.temperature_c) * 20
        skin_target_c = 36.4 + (state.temperature_c - 36.8) * 0.4
        skin_rate = 0.03

    skin_c += (skin_target_c - skin_c) * min(1.0, skin_rate * interval)
    state.extra["skin_c"] = skin_c

    # The humidifier warns "Add water" when the reservoir is low (GE Giraffe OmniBed manual);
    # shortly after, it is dry and the humidity falls towards the room, as it does without power.
    water_low = scenario == "humidifier-empty" and in_event
    reservoir_dry = water_low and elapsed % CYCLE_SECONDS >= RESERVOIR_DRY_AFTER_SECONDS
    humidity = state.extra.setdefault("humidity", INCUBATOR_HUMIDITY_SETPOINT)
    humidity_drop = reservoir_dry or not mains_power
    humidity_target = ROOM_HUMIDITY if humidity_drop else INCUBATOR_HUMIDITY_SETPOINT + math.sin(elapsed / 25) * 2
    humidity += (humidity_target - humidity) * min(1.0, (0.08 if humidity_drop else 0.15) * interval)
    state.extra["humidity"] = humidity

    # Oxygen with servo control: it stays near the setpoint. In the oxygen-drop scenario the supply
    # stops (e.g. empty cylinder) and the hood air slowly returns towards room air (21 %).
    oxygen = state.extra.setdefault("oxygen", INCUBATOR_OXYGEN_SETPOINT)
    oxygen_lost = scenario == "oxygen-drop" and in_event
    oxygen_target = ROOM_OXYGEN if oxygen_lost else INCUBATOR_OXYGEN_SETPOINT + math.sin(elapsed / 23) * 0.6
    oxygen += (oxygen_target - oxygen) * min(1.0, (0.05 if oxygen_lost else 0.2) * interval)
    state.extra["oxygen"] = oxygen

    if scenario == "device-fault" and in_event:
        fault = "FAN_FAULT"
    elif scenario == "air-probe-failure" and in_event:
        # GE Giraffe OmniBed: "Air Probe Disconnect", high priority, the heater turns off.
        fault = "AIR_PROBE_DISCONNECTED"
    else:
        fault = "NONE"

    return {
        "controlMode": {"value": mode.upper()},
        "airTemperature": {"value": round(state.temperature_c + random.uniform(-0.08, 0.08), 2), "unit": "°C"},
        "skinTemperature": {"value": round(skin_c + random.uniform(-0.03, 0.03), 2), "unit": "°C"},
        "setpointTemperature": {"value": setpoint_c, "unit": "°C"},
        "relativeHumidity": {"value": round(humidity + random.uniform(-0.5, 0.5), 1), "unit": "%RH"},
        "humiditySetpoint": {"value": INCUBATOR_HUMIDITY_SETPOINT, "unit": "%RH"},
        # OK, ADD_WATER, RESERVOIR_MISSING, PROBE_FAILURE or HUMIDIFIER_FAILURE, as the incubator reports it.
        "humidifierStatus": {"value": "ADD_WATER" if water_low else "OK"},
        "oxygenConcentration": {"value": round(oxygen + random.uniform(-0.2, 0.2), 1), "unit": "%"},
        "oxygenSetpoint": {"value": INCUBATOR_OXYGEN_SETPOINT, "unit": "%"},
        "heaterOutputPercent": {"value": round(min(100.0, heater_percent)), "unit": "%"},
        "ambientTemperature": {"value": round(ambient_c, 1), "unit": "°C"},
        "backupBatteryLevel": {"value": round(state.battery_percent), "unit": "%"},
        "accessDoorOpen": {"value": incubator_door_open(elapsed, scenario)},
        "powerSource": {"value": power_label(mains_power)},
        # The incubator's own fault code, e.g. FAN_FAULT, AIR_PROBE_DISCONNECTED or AIR_PROBE_FAILURE.
        # A failed fan or air probe is serious even while the air still reads normal.
        "deviceFault": {"value": fault},
    }


def post_measurement(backend_url: str, machine_id: str, sequence: int, measurements: dict) -> None:
    payload = {
        "sequenceNumber": sequence,
        "measuredAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "measurements": measurements,
    }
    request = Request(
        f"{backend_url.rstrip('/')}/api/v1/machines/{quote(machine_id, safe='')}/measurements",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json", "X-Api-Key": API_KEY},
        method="POST",
    )
    with urlopen(request, timeout=5) as response:
        response.read()


def main() -> None:
    args = parse_args()
    if args.interval_seconds <= 0:
        raise SystemExit("--interval-seconds must be greater than zero.")

    started_at = time.monotonic()
    start_sequence = int(time.time() * 1000)
    sequences = {"NICU-001": start_sequence}
    states = {"NICU-001": MachineState(temperature_c=INCUBATOR_SETPOINT_C[args.incubator_mode])}
    builders = {"NICU-001": partial(incubator_reading, mode=args.incubator_mode)}
    print(
        f"Sending synthetic neonatal incubator readings (scenario: {args.scenario}, incubator mode: {args.incubator_mode}). "
        "Press Ctrl+C to stop.",
        flush=True,
    )
    while True:
        elapsed = time.monotonic() - started_at
        in_event = elapsed % CYCLE_SECONDS < EVENT_SECONDS

        for machine_id, build in builders.items():
            values = build(states[machine_id], elapsed, args.interval_seconds, args.scenario, in_event)
            sequence = sequences[machine_id]
            try:
                post_measurement(args.backend_url, machine_id, sequence, values)
                print(f"[SIM] {machine_id} seq={sequence} {values}", flush=True)
                sequences[machine_id] += 1
            except HTTPError as error:
                if error.code == 409:
                    # The backend already stored this sequence (for example, the reply was lost).
                    sequences[machine_id] += 1
                print(f"[SIM] {machine_id} backend returned HTTP {error.code}", flush=True)
            except (URLError, TimeoutError, OSError) as error:
                print(f"[SIM] {machine_id} send failed: {error}", flush=True)

        time.sleep(args.interval_seconds)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[SIM] stopped", flush=True)
