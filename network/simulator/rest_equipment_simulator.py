"""Synthetic REST simulator for a ULT freezer and neonatal incubator.

Only equipment environment and operating-state values are generated. No patient data is used.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

CYCLE_SECONDS = 120.0
EVENT_SECONDS = 45.0

FREEZER_SETPOINT_C = -80.0
INCUBATOR_SETPOINT_C = 36.8


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate two hospital equipment types over REST.")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--interval-seconds", type=float, default=2.0)
    parser.add_argument(
        "--scenario",
        choices=("normal", "temperature-excursion", "power-failure"),
        default="normal",
        help="Normal operation, a repeating demo temperature excursion, or a repeating mains power failure.",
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


def freezer_reading(state: MachineState, elapsed: float, interval: float, scenario: str, in_event: bool) -> dict:
    mains_power = not (scenario == "power-failure" and in_event)
    update_battery(state, mains_power, interval)
    ambient_c = 22.5 + math.sin(elapsed / 110) * 0.7 + random.uniform(-0.1, 0.1)

    if scenario == "temperature-excursion" and in_event:
        compressor_running = True
        state.temperature_c = -67.0
    elif not mains_power:
        compressor_running = False
        state.temperature_c += (ambient_c - state.temperature_c) * 0.0012 * interval
    else:
        target_c = FREEZER_SETPOINT_C + math.sin(elapsed / 38) * 0.25
        state.temperature_c += (target_c - state.temperature_c) * min(1.0, 0.2 * interval)
        compressor_running = 10 <= elapsed % 50 < 40 or state.temperature_c > FREEZER_SETPOINT_C + 1

    return {
        "chamberTemperature": {"value": round(state.temperature_c + random.uniform(-0.08, 0.08), 2), "unit": "°C"},
        "setpointTemperature": {"value": FREEZER_SETPOINT_C, "unit": "°C"},
        "ambientTemperature": {"value": round(ambient_c, 1), "unit": "°C"},
        "backupBatteryLevel": {"value": round(state.battery_percent), "unit": "%"},
        "doorOpen": {"value": 18 <= elapsed % 60 < 23},
        "compressorState": {"value": "RUNNING" if compressor_running else "IDLE"},
        "powerSource": {"value": power_label(mains_power)},
    }


def incubator_reading(state: MachineState, elapsed: float, interval: float, scenario: str, in_event: bool) -> dict:
    mains_power = not (scenario == "power-failure" and in_event)
    update_battery(state, mains_power, interval)
    ambient_c = 24.0 + math.sin(elapsed / 140) * 0.6 + random.uniform(-0.1, 0.1)

    if scenario == "temperature-excursion" and in_event:
        heater_percent = 85.0
        state.temperature_c = 38.5
    elif not mains_power:
        # Heater output is reduced on battery, so the air cools slowly.
        heater_percent = 0.0
        state.temperature_c += (ambient_c - state.temperature_c) * 0.004 * interval
    else:
        target_c = INCUBATOR_SETPOINT_C + math.sin(elapsed / 32) * 0.15
        state.temperature_c += (target_c - state.temperature_c) * min(1.0, 0.2 * interval)
        heater_percent = 42 + math.sin(elapsed / 17) * 8 + max(0.0, target_c - state.temperature_c) * 20

    return {
        "airTemperature": {"value": round(state.temperature_c + random.uniform(-0.08, 0.08), 2), "unit": "°C"},
        "setpointTemperature": {"value": INCUBATOR_SETPOINT_C, "unit": "°C"},
        "relativeHumidity": {"value": round(55 + math.sin(elapsed / 25) * 2 + random.uniform(-0.5, 0.5), 1), "unit": "%RH"},
        "heaterOutputPercent": {"value": round(min(100.0, heater_percent)), "unit": "%"},
        "ambientTemperature": {"value": round(ambient_c, 1), "unit": "°C"},
        "backupBatteryLevel": {"value": round(state.battery_percent), "unit": "%"},
        "accessDoorOpen": {"value": 24 <= elapsed % 70 < 29},
        "powerSource": {"value": power_label(mains_power)},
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
        headers={"Content-Type": "application/json", "Accept": "application/json"},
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
    sequences = {"ULT-001": start_sequence, "NICU-001": start_sequence}
    states = {
        "ULT-001": MachineState(temperature_c=FREEZER_SETPOINT_C),
        "NICU-001": MachineState(temperature_c=INCUBATOR_SETPOINT_C),
    }
    builders = {"ULT-001": freezer_reading, "NICU-001": incubator_reading}
    print(
        f"Sending synthetic ULT freezer and neonatal incubator readings (scenario: {args.scenario}). "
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
