"""Read a Thermo Scientific TSX freezer over Modbus ASCII and forward named values to WerkMonitor.

This is the translation step: raw registers (e.g. 0xFFFF 0xFCE0) become values with names and
units (setpointTemperature -80.0 °C). Register map: TSX manual 328442H01, Appendix D, p. 63-74.
"""

from __future__ import annotations

import argparse
import socket
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from modbus_ascii import FrameError, decode, int32, parse_read_response, read_request, uint32  # noqa: E402
from modbus_edge_gateway import post_measurement  # noqa: E402

# (name, address, number of registers), as listed in Appendix D.
READS = (
    ("display_temperature", 0x500, 2),
    ("alarms", 0x514, 2),
    ("cabinet_setpoint", 0x530, 2),
    ("warm_alarm_setpoint", 0x538, 2),
    ("cold_alarm_setpoint", 0x53C, 2),
    ("line_voltage", 0x4F8, 2),
    ("system_status", 0x66F, 1),
    ("relay_enclosure_status", 0x670, 2),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Poll a TSX freezer over Modbus ASCII and send readings to WerkMonitor.")
    parser.add_argument("--host", default="127.0.0.1", help="Serial device server (here: the simulator).")
    parser.add_argument("--port", type=int, default=15021)
    parser.add_argument("--device", type=int, default=0x19, help="Freezer Modbus address (default 25 = 0x19).")
    parser.add_argument("--machine-id", default="ULT-001")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--poll-seconds", type=float, default=2.0)
    return parser.parse_args()


def bit(value: int, number: int) -> bool:
    return bool(value >> number & 1)


def translate(raw: dict[str, list[int]]) -> dict[str, dict[str, object]]:
    """Turn the freezer's registers into WerkMonitor values, as the manual says to read them."""
    alarms = uint32(raw["alarms"])
    if bit(alarms, 15):
        fault = "REFRIGERATION_SYSTEM_FAILURE"  # b15 Refrigeration System Failure
    elif bit(alarms, 4):
        fault = "CONTROL_PROBE_FAIL"  # b4 Control Probe Fail
    else:
        fault = "NONE"
    return {
        # 0x500 Display Managed RTD Temperature: signed, whole °C (p. 70).
        "chamberTemperature": {"value": int32(raw["display_temperature"]), "unit": "°C"},
        # 0x530 / 0x538 / 0x53C: signed, tenths of °C (p. 63-64).
        "setpointTemperature": {"value": int32(raw["cabinet_setpoint"]) / 10, "unit": "°C"},
        "warmAlarmSetpoint": {"value": int32(raw["warm_alarm_setpoint"]) / 10, "unit": "°C"},
        "coldAlarmSetpoint": {"value": int32(raw["cold_alarm_setpoint"]) / 10, "unit": "°C"},
        # 0x4F8 Line Voltage: volts (p. 74).
        "lineVoltage": {"value": uint32(raw["line_voltage"]), "unit": "V"},
        # 0x670 Relay Enclosure Status b9 Door1 Open: the door itself, at once (p. 73). The alarm
        # bit 0x514 b3 only comes after 3 minutes; WerkMonitor's door rule times the door itself.
        "doorOpen": {"value": bit(uint32(raw["relay_enclosure_status"]), 9)},
        # 0x66F System Status b1 Power failure (p. 72).
        "powerSource": {"value": "BATTERY" if bit(raw["system_status"][0], 1) else "MAINS"},
        # 0x514 Alarms (p. 71): b5 System Battery Low, b12 Clean filter, b7 Health of compressor.
        "batteryStatus": {"value": "LOW" if bit(alarms, 5) else "OK"},
        "filterStatus": {"value": "CLEAN_FILTER" if bit(alarms, 12) else "OK"},
        "compressorHealth": {"value": "ALARM" if bit(alarms, 7) else "OK"},
        "deviceFault": {"value": fault},
    }


class FreezerPort:
    """One TCP connection that carries Modbus ASCII frames, like a serial line."""

    def __init__(self, host: str, port: int, device: int) -> None:
        self.host, self.port, self.device = host, port, device
        self.connection: socket.socket | None = None
        self.lines = None

    def read(self, address: int, count: int) -> list[int]:
        if self.connection is None:
            self.connection = socket.create_connection((self.host, self.port), timeout=3)
            self.lines = self.connection.makefile("rb")
        self.connection.sendall(read_request(self.device, address, count))
        frame = self.lines.readline()
        if not frame:
            raise ConnectionError("The freezer closed the connection.")
        return parse_read_response(decode(frame), self.device, count)

    def close(self) -> None:
        if self.connection is not None:
            self.connection.close()
        self.connection = None


def run() -> None:
    args = parse_args()
    if args.poll_seconds <= 0:
        raise SystemExit("--poll-seconds must be greater than zero.")
    port = FreezerPort(args.host, args.port, args.device)
    last_sequence = 0
    print(
        f"Gateway polling the freezer at {args.host}:{args.port} (Modbus ASCII, device {args.device}) "
        f"for {args.machine_id}; forwarding to {args.backend_url}. Press Ctrl+C to stop.",
        flush=True,
    )
    try:
        while True:
            try:
                raw = {name: port.read(address, count) for name, address, count in READS}
                measurements = translate(raw)
                last_sequence = max(last_sequence + 1, int(time.time() * 1000))
                status, response = post_measurement(args.backend_url, args.machine_id, last_sequence, measurements)
                print(
                    f"[GATEWAY] {args.machine_id} | temperature={measurements['chamberTemperature']['value']} C | "
                    f"door={'OPEN' if measurements['doorOpen']['value'] else 'CLOSED'} | "
                    f"power={measurements['powerSource']['value']} | battery={measurements['batteryStatus']['value']} | "
                    f"filter={measurements['filterStatus']['value']} | compressor={measurements['compressorHealth']['value']} | "
                    f"fault={measurements['deviceFault']['value']} | HTTP {status} {response.get('status', 'unknown')}",
                    flush=True,
                )
            except HTTPError as error:
                body = error.read().decode("utf-8", errors="replace")
                print(f"[GATEWAY] Backend returned HTTP {error.code}: {body}", flush=True)
            except (FrameError, URLError, TimeoutError, OSError) as error:
                port.close()
                print(f"[GATEWAY] Read/send failed: {error}", flush=True)
            time.sleep(args.poll_seconds)
    except KeyboardInterrupt:
        print("Gateway stopped.", flush=True)
    finally:
        port.close()


if __name__ == "__main__":
    run()
