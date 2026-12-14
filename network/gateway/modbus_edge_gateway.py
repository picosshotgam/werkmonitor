"""Read the simulated Modbus device and forward normalized readings to WerkMonitor."""

from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from pymodbus.client import ModbusTcpClient
from pymodbus.exceptions import ModbusException

# Gateways are not people and cannot log in: they send the backend's device API key.
# Set WERKMONITOR_API_KEY outside local development (backend: INTAKE_API_KEY).
API_KEY = os.environ.get("WERKMONITOR_API_KEY", "local-dev-only-intake-key")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Poll a Modbus TCP device and send readings to WerkMonitor.")
    parser.add_argument("--modbus-host", default="127.0.0.1")
    parser.add_argument("--modbus-port", type=int, default=15020)
    parser.add_argument("--device-id", type=int, default=1)
    parser.add_argument("--machine-id", default="BBR-001")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--poll-seconds", type=float, default=5.0)
    return parser.parse_args()


# The device reports a number; WerkMonitor stores the code as text, like the other machines send it.
FAULT_CODES = {0: "NONE", 1: "PROBE_FAULT", 2: "COMPRESSOR_FAULT"}


def to_signed16(value: int) -> int:
    return value - 0x10000 if value >= 0x8000 else value


def build_measurements(registers: list[int], coils: list[bool]) -> dict[str, dict[str, object]]:
    """Convert the simulator's register map into WerkMonitor metric values."""
    temperature_c, setpoint_c, ambient_c = (to_signed16(value) / 10.0 for value in registers[:3])
    battery_percent = registers[3]
    fault_code = FAULT_CODES.get(registers[4], f"UNKNOWN_{registers[4]}")
    door_open, compressor_running, mains_power, battery_low = coils[:4]
    return {
        "internalTemperature": {"value": round(temperature_c, 1), "unit": "°C"},
        "setpointTemperature": {"value": round(setpoint_c, 1), "unit": "°C"},
        "ambientTemperature": {"value": round(ambient_c, 1), "unit": "°C"},
        "backupBatteryLevel": {"value": battery_percent, "unit": "%"},
        "doorStatus": {"value": "OPEN" if door_open else "CLOSED"},
        "compressorState": {"value": "RUNNING" if compressor_running else "IDLE"},
        "powerSource": {"value": "MAINS" if mains_power else "BATTERY"},
        "batteryStatus": {"value": "LOW" if battery_low else "OK"},
        "deviceFault": {"value": fault_code},
    }


def post_measurement(
    backend_url: str,
    machine_id: str,
    sequence_number: int,
    measurements: dict[str, dict[str, object]],
) -> tuple[int, dict[str, object]]:
    measured_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    payload = {
        "sequenceNumber": sequence_number,
        "measuredAt": measured_at,
        "measurements": measurements,
    }
    endpoint = f"{backend_url.rstrip('/')}/api/v1/machines/{quote(machine_id, safe='')}/measurements"
    request = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Api-Key": API_KEY},
        method="POST",
    )
    with urlopen(request, timeout=5) as response:
        result = json.loads(response.read().decode("utf-8"))
        return response.status, result


def run() -> None:
    args = parse_args()
    if args.poll_seconds <= 0:
        raise SystemExit("--poll-seconds must be greater than zero.")

    client = ModbusTcpClient(
        args.modbus_host,
        port=args.modbus_port,
        timeout=3,
        retries=1,
    )
    last_sequence = 0

    print(
        f"Gateway polling {args.modbus_host}:{args.modbus_port} "
        f"for {args.machine_id}; forwarding to {args.backend_url}. Press Ctrl+C to stop.",
        flush=True,
    )
    try:
        while True:
            try:
                if not client.connected and not client.connect():
                    print("[GATEWAY] Modbus device offline; retrying.", flush=True)
                    time.sleep(args.poll_seconds)
                    continue

                register_response = client.read_input_registers(
                    address=0,
                    count=5,
                    device_id=args.device_id,
                )
                coil_response = client.read_coils(
                    address=0,
                    count=4,
                    device_id=args.device_id,
                )
                if register_response.isError() or coil_response.isError():
                    raise RuntimeError("Modbus device returned an error response.")

                measurements = build_measurements(
                    list(register_response.registers),
                    [bool(bit) for bit in coil_response.bits],
                )
                last_sequence = max(last_sequence + 1, int(time.time() * 1000))
                status, response = post_measurement(
                    args.backend_url,
                    args.machine_id,
                    last_sequence,
                    measurements,
                )
                received_at = response.get("receivedAt", "unknown-time")
                print(
                    f"[GATEWAY] {received_at} | {args.machine_id} | "
                    f"temperature={measurements['internalTemperature']['value']:.1f} C | "
                    f"door={measurements['doorStatus']['value']} | "
                    f"power={measurements['powerSource']['value']} "
                    f"battery={measurements['backupBatteryLevel']['value']}% | "
                    f"fault={measurements['deviceFault']['value']} | "
                    f"HTTP {status} {response.get('status', 'unknown')}",
                    flush=True,
                )
            except HTTPError as error:
                body = error.read().decode("utf-8", errors="replace")
                print(f"[GATEWAY] Backend returned HTTP {error.code}: {body}", flush=True)
            except (URLError, TimeoutError, OSError, ModbusException, RuntimeError, IndexError) as error:
                client.close()
                print(f"[GATEWAY] Read/send failed: {error}", flush=True)

            time.sleep(args.poll_seconds)
    except KeyboardInterrupt:
        print("Gateway stopped.", flush=True)
    finally:
        client.close()


if __name__ == "__main__":
    run()
