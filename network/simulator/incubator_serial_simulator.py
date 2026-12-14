"""Simulated GE Giraffe OmniBed on its RS-232 serial data output.

Every two seconds it sends one ASCII data line in the format of the service manual
(6600-0343-000, Appendix C, p. 249-251). The incubator model (temperatures, humidity, oxygen)
comes from rest_equipment_simulator.py. Without a serial cable the lines go over local TCP, as
through a serial device server. Synthetic values only: SpO2, pulse rate and weight stay 0.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from giraffe_serial import format_line  # noqa: E402
from rest_equipment_simulator import (  # noqa: E402
    CYCLE_SECONDS, EVENT_SECONDS, INCUBATOR_SETPOINT_C, MachineState, incubator_reading,
)

SOFTWARE_REVISION = "1.42"  # the first revision that sends the oxygen fields
SEND_EVERY_SECONDS = 2.0  # "The data stream ... is repeated every two seconds."
# The manual prints alarm code 03 in its example but does not say what it means.
EXAMPLE_ALARM_CODE = "03"
SCENARIOS = (
    "normal", "temperature-excursion", "power-failure", "oxygen-drop", "skin-probe-off", "device-alarm",
)
# No "humidifier-empty" or "door-left-open": the data line has no humidifier status and no door.


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate a Giraffe OmniBed's RS-232 data output over local TCP.")
    parser.add_argument("--host", default="127.0.0.1", help="Interface to bind (default: loopback only).")
    parser.add_argument("--port", type=int, default=15022, help="TCP port (default: 15022).")
    parser.add_argument("--scenario", choices=SCENARIOS, default="normal")
    parser.add_argument("--incubator-mode", choices=("air", "skin"), default="air")
    return parser.parse_args()


def data_line(state: MachineState, elapsed: float, scenario: str, mode: str) -> str | None:
    """The next line, or None while the power has failed ("all serial communication will cease")."""
    in_event = elapsed % CYCLE_SECONDS < EVENT_SECONDS
    values = incubator_reading(state, elapsed, SEND_EVERY_SECONDS, scenario, in_event, mode=mode)
    if scenario == "power-failure" and in_event:
        return None
    probe_off = scenario == "skin-probe-off" and in_event
    oxygen = values["oxygenConcentration"]["value"]
    return format_line(
        revision=SOFTWARE_REVISION,
        probe_1=None if probe_off else values["skinTemperature"]["value"],
        air=values["airTemperature"]["value"],
        det=INCUBATOR_SETPOINT_C["air"],
        patient_control=INCUBATOR_SETPOINT_C["skin"],
        heater=int(values["heaterOutputPercent"]["value"]),
        patient_mode=mode == "skin",
        closed_bed=True,
        humidity_set_point=round(values["humiditySetpoint"]["value"]),
        humidity=round(values["relativeHumidity"]["value"]),
        fan_speed="L",
        oxygen_set_point=round(values["oxygenSetpoint"]["value"]),
        oxygen=round(oxygen),
        alarm_codes=(EXAMPLE_ALARM_CODE,) if scenario == "device-alarm" and in_event else (),
    )


async def run() -> None:
    args = parse_args()
    clients: set[asyncio.StreamWriter] = set()

    async def connect(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        clients.add(writer)
        try:
            await reader.read()  # the output port only sends; wait until the client leaves
        except ConnectionError:
            pass
        finally:
            clients.discard(writer)
            writer.close()

    server = await asyncio.start_server(connect, args.host, args.port)
    state = MachineState(temperature_c=INCUBATOR_SETPOINT_C[args.incubator_mode])
    started_at = time.monotonic()
    print(
        f"Incubator RS-232 simulator on {args.host}:{args.port} (scenario: {args.scenario}, "
        f"mode: {args.incubator_mode}). Press Ctrl+C to stop.",
        flush=True,
    )
    async with server:
        while True:
            line = data_line(state, time.monotonic() - started_at, args.scenario, args.incubator_mode)
            print(f"[SIM] {line.strip() if line else '(power failure: no data)'}", flush=True)
            if line:
                for writer in list(clients):
                    try:
                        writer.write(line.encode("ascii"))
                        await writer.drain()
                    except ConnectionError:
                        clients.discard(writer)
            await asyncio.sleep(SEND_EVERY_SECONDS)


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        print("\n[SIM] stopped", flush=True)
