"""Loopback Modbus TCP simulator for a blood refrigerator."""

from __future__ import annotations

import argparse
import asyncio
import math
import random
import time

from pymodbus.server import ModbusTcpServer
from pymodbus.simulator import DataType, SimData, SimDevice


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate a blood refrigerator over Modbus TCP.")
    parser.add_argument("--host", default="127.0.0.1", help="Interface to bind (default: loopback only).")
    parser.add_argument("--port", type=int, default=15020, help="Modbus TCP port (default: 15020).")
    parser.add_argument("--update-seconds", type=float, default=1.0, help="Simulator update interval.")
    parser.add_argument(
        "--scenario",
        choices=("normal", "warm-excursion"),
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

        offset = address - start_address
        if not 0 <= offset < len(current_registers):
            return

        if function_code == 1:
            current_registers[offset] = bool(state["door_open"])
        elif function_code == 4:
            current_registers[offset] = int(state["temperature_tenths_c"])

    coils = SimData(
        address=0,
        values=False,
        datatype=DataType.BITS,
        readonly=True,
    )
    temperature_input_register = SimData(
        address=0,
        values=40,
        datatype=DataType.INT16,
        readonly=True,
    )
    unused_discrete_input = SimData(
        address=0,
        values=False,
        datatype=DataType.BITS,
        readonly=True,
    )
    unused_holding_register = SimData(
        address=0,
        values=0,
        datatype=DataType.INT16,
        readonly=True,
    )
    return SimDevice(
        id=1,
        simdata=(
            [coils],
            [unused_discrete_input],
            [unused_holding_register],
            [temperature_input_register],
        ),
        action=update_read_values,
    )


async def update_environment(
    state: dict[str, int | bool],
    interval: float,
    scenario: str,
) -> None:
    started_at = time.monotonic()
    while True:
        elapsed = time.monotonic() - started_at
        warm_excursion_active = scenario == "warm-excursion" and elapsed % 90.0 < 30.0
        if warm_excursion_active:
            temperature_c = 6.0 + random.uniform(-0.05, 0.05)
        else:
            slow_temperature_drift = math.sin(elapsed / 45.0) * 0.2
            sensor_noise = random.uniform(-0.05, 0.05)
            temperature_c = 4.0 + slow_temperature_drift + sensor_noise
        door_open = 20.0 <= elapsed % 60.0 < 30.0

        state["temperature_tenths_c"] = round(temperature_c * 10)
        state["door_open"] = door_open

        door = "OPEN" if door_open else "CLOSED"
        print(
            f"[SIM] temperature={state['temperature_tenths_c'] / 10:.1f} C "
            f"door={door}",
            flush=True,
        )
        await asyncio.sleep(interval)


async def run() -> None:
    args = parse_args()
    if args.update_seconds <= 0:
        raise SystemExit("--update-seconds must be greater than zero.")

    state: dict[str, int | bool] = {"temperature_tenths_c": 40, "door_open": False}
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
