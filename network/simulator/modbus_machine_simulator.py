"""Loopback Modbus TCP simulator for a blood refrigerator.

Register map (zero-based addresses, device ID 1):

Input registers (function code 4, signed 16-bit):
    0  internal temperature, tenths of °C
    1  temperature setpoint, tenths of °C
    2  ambient (room) temperature, tenths of °C
    3  backup battery level, percent
    4  device fault code: 0 none, 1 temperature probe fault, 2 compressor fault

Coils (function code 1):
    0  door open
    1  compressor running
    2  mains power present (0 means the unit runs on its backup battery)
    3  battery low indicator (the refrigerator decides itself, TSX manual p. 26)
"""

from __future__ import annotations

import argparse
import asyncio
import math
import random
import time

from pymodbus.server import ModbusTcpServer
from pymodbus.simulator import DataType, SimData, SimDevice

INPUT_REGISTER_KEYS = (
    "temperature_tenths_c",
    "setpoint_tenths_c",
    "ambient_tenths_c",
    "battery_percent",
    "fault_code",
)
COIL_KEYS = ("door_open", "compressor_running", "mains_power", "battery_low")

SETPOINT_C = 4.0
CYCLE_SECONDS = 120.0
EXCURSION_SECONDS = 45.0
# In the door-left-open scenario the door stays open 200 s of every 300 s: longer than the
# 3-minute door alarm of the TSX blood bank refrigerator manual.
DOOR_LEFT_OPEN_SECONDS = 200.0
DOOR_CYCLE_SECONDS = 300.0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate a blood refrigerator over Modbus TCP.")
    parser.add_argument("--host", default="127.0.0.1", help="Interface to bind (default: loopback only).")
    parser.add_argument("--port", type=int, default=15020, help="Modbus TCP port (default: 15020).")
    parser.add_argument("--update-seconds", type=float, default=1.0, help="Simulator update interval.")
    parser.add_argument(
        "--scenario",
        choices=("normal", "warm-excursion", "power-failure", "door-left-open", "device-fault", "battery-low"),
        default="normal",
        help="Data pattern to simulate (default: normal).",
    )
    return parser.parse_args()


def build_device(state: dict[str, int | bool]) -> SimDevice:
    async def update_read_values(
        function_code: int,
        start_address: int,
        address: int,
        count: int,
        current_registers: list[int] | list[bool],
        set_values: list[int] | list[bool] | None,
    ) -> None:
        if set_values is not None:
            return

        if function_code == 1:
            # The simulator stores coils packed 16 per register; coils 0-3 live in the first register.
            if current_registers:
                current_registers[0] = sum(
                    1 << bit for bit, key in enumerate(COIL_KEYS) if state[key]
                )
            return
        if function_code != 4:
            return

        for index in range(count):
            register_address = address + index
            offset = register_address - start_address
            if not 0 <= offset < len(current_registers) or register_address >= len(INPUT_REGISTER_KEYS):
                continue
            current_registers[offset] = int(state[INPUT_REGISTER_KEYS[register_address]])

    coils = SimData(address=0, values=[False] * len(COIL_KEYS), datatype=DataType.BITS, readonly=True)
    input_registers = SimData(
        address=0,
        values=[0] * len(INPUT_REGISTER_KEYS),
        datatype=DataType.INT16,
        readonly=True,
    )
    unused_discrete_input = SimData(address=0, values=False, datatype=DataType.BITS, readonly=True)
    unused_holding_register = SimData(address=0, values=0, datatype=DataType.INT16, readonly=True)
    return SimDevice(
        id=1,
        simdata=(
            [coils],
            [unused_discrete_input],
            [unused_holding_register],
            [input_registers],
        ),
        action=update_read_values,
    )


async def update_environment(
    state: dict[str, int | bool],
    interval: float,
    scenario: str,
) -> None:
    started_at = time.monotonic()
    battery_percent = 100.0
    temperature_c = SETPOINT_C
    while True:
        elapsed = time.monotonic() - started_at
        in_event = elapsed % CYCLE_SECONDS < EXCURSION_SECONDS
        mains_power = not (scenario == "power-failure" and in_event)

        if mains_power:
            battery_percent = min(100.0, battery_percent + 1.3 * interval)
        else:
            battery_percent = max(0.0, battery_percent - 2.0 * interval)

        ambient_c = 22.0 + math.sin(elapsed / 120.0) * 0.8 + random.uniform(-0.1, 0.1)
        door_open = 20.0 <= elapsed % 60.0 < 30.0
        if scenario == "door-left-open" and elapsed % DOOR_CYCLE_SECONDS < DOOR_LEFT_OPEN_SECONDS:
            door_open = True

        if scenario == "warm-excursion" and in_event:
            compressor_running = True
            temperature_c = 6.0 + random.uniform(-0.05, 0.05)
        elif not mains_power:
            # The refrigeration unit is off; the cabinet warms slowly toward room temperature.
            compressor_running = False
            temperature_c += (ambient_c - temperature_c) * 0.004 * interval
        elif door_open and scenario == "door-left-open":
            # Warm room air flows in faster than the compressor can remove it.
            compressor_running = True
            temperature_c += (ambient_c - temperature_c) * 0.002 * interval
        else:
            slow_drift = math.sin(elapsed / 45.0) * 0.2
            target_c = SETPOINT_C + slow_drift + random.uniform(-0.05, 0.05)
            # Pull back toward the setpoint after a power or warm event.
            temperature_c += (target_c - temperature_c) * min(1.0, 0.15 * interval)
            compressor_running = temperature_c > SETPOINT_C - 0.05 or 10.0 <= elapsed % 40.0 < 28.0

        # device-fault: the temperature probe fails. The display value freezes at its last reading,
        # so the temperature looks normal; only the fault code shows that it can no longer be trusted.
        probe_fault = scenario == "device-fault" and in_event
        state["fault_code"] = 1 if probe_fault else 0
        if not probe_fault:
            state["temperature_tenths_c"] = round(temperature_c * 10)
        state["setpoint_tenths_c"] = round(SETPOINT_C * 10)
        state["ambient_tenths_c"] = round(ambient_c * 10)
        state["battery_percent"] = round(battery_percent)
        state["door_open"] = door_open
        state["compressor_running"] = compressor_running
        state["mains_power"] = mains_power
        state["battery_low"] = scenario == "battery-low" and in_event

        print(
            f"[SIM] temperature={state['temperature_tenths_c'] / 10:.1f} C "
            f"door={'OPEN' if door_open else 'CLOSED'} "
            f"compressor={'RUNNING' if compressor_running else 'IDLE'} "
            f"power={'MAINS' if mains_power else 'BATTERY'} battery={state['battery_percent']}% "
            f"fault={state['fault_code']}",
            flush=True,
        )
        await asyncio.sleep(interval)


async def run() -> None:
    args = parse_args()
    if args.update_seconds <= 0:
        raise SystemExit("--update-seconds must be greater than zero.")

    state: dict[str, int | bool] = {
        "temperature_tenths_c": 40,
        "setpoint_tenths_c": 40,
        "ambient_tenths_c": 220,
        "battery_percent": 100,
        "fault_code": 0,
        "door_open": False,
        "compressor_running": True,
        "mains_power": True,
        "battery_low": False,
    }
    device = build_device(state)
    server = ModbusTcpServer(device, address=(args.host, args.port))
    updater = asyncio.create_task(update_environment(state, args.update_seconds, args.scenario))

    print(
        f"Modbus simulator listening on {args.host}:{args.port} "
        f"(device ID 1, scenario: {args.scenario}). Press Ctrl+C to stop.",
        flush=True,
    )
    try:
        await server.serve_forever()
    finally:
        updater.cancel()
        try:
            await updater
        except asyncio.CancelledError:
            pass


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        print("Simulator stopped.", flush=True)
