"""Simulated Thermo Scientific TSX ultra-low freezer on its "Remote Serial" port (Modbus ASCII).

The registers, their encoding and the alarm bits come from the TSX Series Installation and
Operation manual 328442H01 Rev. L (01/2021), Appendix D, p. 63-74. Only the values the manual
lists are offered; any other address answers with error code 2 (illegal data address).

The real port is a serial cable (RS-232, 7 data bits, even parity). Without a cable, the same
Modbus ASCII frames are sent over local TCP, as a serial device server would.
Synthetic values only; no patient data.
"""

from __future__ import annotations

import argparse
import asyncio
import math
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from modbus_ascii import (  # noqa: E402
    READ_HOLDING_REGISTERS, FrameError, decode, exception_response, parse_read_request, read_response,
    to_registers,
)

# Register addresses (Appendix D).
DISPLAY_TEMPERATURE = 0x500  # signed 32-bit, whole °C (p. 70)
ALARMS = 0x514  # 32 alarm bits, 1 = active (p. 71)
CABINET_SETPOINT = 0x530  # signed 32-bit, tenths of °C (p. 63)
CALIBRATION_OFFSET = 0x534  # signed 32-bit, tenths of °C (p. 74)
WARM_ALARM_SETPOINT = 0x538  # signed 32-bit, tenths of °C (p. 63)
COLD_ALARM_SETPOINT = 0x53C  # signed 32-bit, tenths of °C (p. 64)
LINE_VOLTAGE = 0x4F8  # unsigned 32-bit, volts (p. 74)
SYSTEM_STATUS = 0x66F  # 1 register, status bits (p. 72)
RELAY_ENCLOSURE_STATUS = 0x670  # 32 status bits (p. 73)

# Bits of the alarm register 0x514 (p. 71). The manual's list has no b1.
ALARM_POWER_FAILURE = 0
ALARM_COLD = 2
ALARM_DOOR_OPEN = 3
ALARM_CONTROL_PROBE_FAIL = 4
ALARM_SYSTEM_BATTERY_LOW = 5
ALARM_COMPRESSOR_HEALTH = 7
ALARM_CLEAN_FILTER = 12
ALARM_REFRIGERATION_SYSTEM_FAILURE = 15
# Bits of the system status register 0x66F (p. 72).
STATUS_PULL_DOWN_ATTAINED = 0
STATUS_POWER_FAILURE = 1
# Bit of the relay enclosure status register 0x670 (p. 73).
RELAY_DOOR1_OPEN = 9

SETPOINT_C = -80.0
WARM_ALARM_C = -70.0
COLD_ALARM_C = -90.0
# "Door open for greater than 3 minutes will cause door open alarm" (Appendix A, p. 46).
DOOR_ALARM_SECONDS = 180.0
CYCLE_SECONDS = 120.0
EVENT_SECONDS = 45.0
# In door-left-open the door stays open 200 s of every 300 s: longer than the 3-minute door alarm.
DOOR_LEFT_OPEN_SECONDS = 200.0
DOOR_CYCLE_SECONDS = 300.0
SCENARIOS = (
    "normal", "temperature-excursion", "power-failure", "door-left-open", "device-fault",
    "probe-failure", "battery-low", "dirty-filter", "compressor-hot",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate a TSX freezer's Modbus ASCII port over local TCP.")
    parser.add_argument("--host", default="127.0.0.1", help="Interface to bind (default: loopback only).")
    parser.add_argument("--port", type=int, default=15021, help="TCP port (default: 15021).")
    parser.add_argument("--device", type=int, default=0x19, help="Modbus address 0-255 (default 25 = 0x19, as in the manual).")
    parser.add_argument("--update-seconds", type=float, default=1.0)
    parser.add_argument("--scenario", choices=SCENARIOS, default="normal")
    return parser.parse_args()


def bits(*active: tuple[int, bool]) -> int:
    return sum(1 << bit for bit, on in active if on)


class Freezer:
    """The freezer's state and its registers."""

    def __init__(self) -> None:
        self.temperature_c = SETPOINT_C
        self.door_open_since: float | None = None
        self.registers: dict[int, int] = {}

    def set32(self, address: int, value: int) -> None:
        high, low = to_registers(value)
        self.registers[address] = high
        self.registers[address + 1] = low

    def update(self, elapsed: float, interval: float, scenario: str) -> str:
        in_event = elapsed % CYCLE_SECONDS < EVENT_SECONDS
        mains_power = not (scenario == "power-failure" and in_event)
        refrigeration_failure = scenario == "device-fault" and in_event
        ambient_c = 22.5 + math.sin(elapsed / 110) * 0.7

        door_open = 18 <= elapsed % 60 < 23
        if scenario == "door-left-open" and elapsed % DOOR_CYCLE_SECONDS < DOOR_LEFT_OPEN_SECONDS:
            door_open = True
        if door_open:
            self.door_open_since = elapsed if self.door_open_since is None else self.door_open_since
        else:
            self.door_open_since = None
        door_alarm = door_open and elapsed - self.door_open_since >= DOOR_ALARM_SECONDS

        if scenario == "temperature-excursion" and in_event:
            self.temperature_c = -67.0
        elif not mains_power or refrigeration_failure:
            self.temperature_c += (ambient_c - self.temperature_c) * 0.0012 * interval
        elif door_open:
            self.temperature_c += (ambient_c - self.temperature_c) * 0.0008 * interval
        else:
            target_c = SETPOINT_C + math.sin(elapsed / 38) * 0.25
            self.temperature_c += (target_c - self.temperature_c) * min(1.0, 0.2 * interval)

        alarms = bits(
            (ALARM_POWER_FAILURE, not mains_power),
            (ALARM_COLD, self.temperature_c < COLD_ALARM_C),
            (ALARM_DOOR_OPEN, door_alarm),
            (ALARM_CONTROL_PROBE_FAIL, scenario == "probe-failure" and in_event),
            (ALARM_SYSTEM_BATTERY_LOW, scenario == "battery-low" and in_event),
            # The freezer decides itself when the compressor sump is too hot (default 94 °C, p. 18).
            (ALARM_COMPRESSOR_HEALTH, scenario == "compressor-hot" and in_event),
            (ALARM_CLEAN_FILTER, scenario == "dirty-filter" and in_event),
            (ALARM_REFRIGERATION_SYSTEM_FAILURE, refrigeration_failure),
        )
        self.set32(DISPLAY_TEMPERATURE, round(self.temperature_c))
        self.set32(ALARMS, alarms)
        self.set32(CABINET_SETPOINT, round(SETPOINT_C * 10))
        self.set32(CALIBRATION_OFFSET, 0)
        self.set32(WARM_ALARM_SETPOINT, round(WARM_ALARM_C * 10))
        self.set32(COLD_ALARM_SETPOINT, round(COLD_ALARM_C * 10))
        self.set32(LINE_VOLTAGE, round(230 + random.uniform(-3, 3)) if mains_power else 0)
        self.registers[SYSTEM_STATUS] = bits(
            (STATUS_PULL_DOWN_ATTAINED, self.temperature_c <= SETPOINT_C + 5),
            (STATUS_POWER_FAILURE, not mains_power),
        )
        self.set32(RELAY_ENCLOSURE_STATUS, bits((RELAY_DOOR1_OPEN, door_open)))
        return (
            f"[SIM] temperature={round(self.temperature_c)} C door={'OPEN' if door_open else 'CLOSED'} "
            f"power={'MAINS' if mains_power else 'BATTERY'} alarms=0x{alarms:08X}"
        )

    def answer(self, frame: bytes, device: int) -> bytes | None:
        """The answer to one request frame, or None if the frame is broken or for another device."""
        try:
            address_of_device, function, start, count = parse_read_request(decode(frame))
        except FrameError as error:
            print(f"[SIM] ignored a broken frame: {error}", flush=True)
            return None
        if address_of_device != device:
            return None
        if function != READ_HOLDING_REGISTERS:
            return exception_response(device, function, 1)  # illegal function
        addresses = range(start, start + count)
        if count < 1 or any(address not in self.registers for address in addresses):
            return exception_response(device, function, 2)  # illegal data address
        return read_response(device, [self.registers[address] for address in addresses])


async def update_loop(freezer: Freezer, interval: float, scenario: str) -> None:
    started_at = time.monotonic()
    while True:
        print(freezer.update(time.monotonic() - started_at, interval, scenario), flush=True)
        await asyncio.sleep(interval)


async def run() -> None:
    args = parse_args()
    if args.update_seconds <= 0:
        raise SystemExit("--update-seconds must be greater than zero.")
    freezer = Freezer()
    freezer.update(0.0, args.update_seconds, args.scenario)

    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while frame := await reader.readline():
                answer = freezer.answer(frame, args.device)
                if answer is not None:
                    writer.write(answer)
                    await writer.drain()
        except ConnectionError:
            pass
        finally:
            writer.close()

    server = await asyncio.start_server(serve, args.host, args.port)
    updater = asyncio.create_task(update_loop(freezer, args.update_seconds, args.scenario))
    print(
        f"Freezer Modbus ASCII simulator on {args.host}:{args.port} (device {args.device}, "
        f"scenario: {args.scenario}). Press Ctrl+C to stop.",
        flush=True,
    )
    try:
        async with server:
            await server.serve_forever()
    finally:
        updater.cancel()


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        print("\n[SIM] stopped", flush=True)
