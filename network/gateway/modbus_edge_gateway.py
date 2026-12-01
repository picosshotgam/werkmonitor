"""Read the simulated Modbus device and forward normalized readings to WerkMonitor."""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from pymodbus.client import ModbusTcpClient
from pymodbus.exceptions import ModbusException


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Poll a Modbus TCP device and send readings to WerkMonitor.")
    parser.add_argument("--modbus-host", default="127.0.0.1")
    parser.add_argument("--modbus-port", type=int, default=15020)
    parser.add_argument("--device-id", type=int, default=1)
    parser.add_argument("--machine-id", default="BBR-001")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--poll-seconds", type=float, default=5.0)
    return parser.parse_args()


def post_measurement(backend_url: str, machine_id: str, sequence_number: int, temperature_c: float, door_open: bool) -> tuple[int, dict[str, object]]:
    measured_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = {
        "sequenceNumber": sequence_number,
        "measuredAt": measured_at,
        "measurements": {
            "internalTemperature": {"value": temperature_c, "unit": "°C"},
            "doorStatus": {"value": "OPEN" if door_open else "CLOSED"},
        },
    }
    endpoint = f"{backend_url.rstrip('/')}/api/v1/machines/{quote(machine_id, safe='')}/measurements"
    request = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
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

                temperature_response = client.read_input_registers(
                    address=0,
                    count=1,
                    device_id=args.device_id,
                )
                door_response = client.read_coils(
                    address=0,
                    count=1,
                    device_id=args.device_id,
                )
                if temperature_response.isError() or door_response.isError():
                    raise RuntimeError("Modbus device returned an error response.")

                temperature_c = round(temperature_response.registers[0] / 10.0, 1)
                door_open = bool(door_response.bits[0])
                last_sequence = max(last_sequence + 1, int(time.time() * 1000))
                status, response = post_measurement(
                    args.backend_url,
                    args.machine_id,
                    last_sequence,
                    temperature_c,
                    door_open,
                )
                door_label = "OPEN" if door_open else "CLOSED"
                received_at = response.get("receivedAt", "unknown-time")
                print(
                    f"[GATEWAY] {received_at} | {args.machine_id} | "
                    f"temperature={temperature_c:.1f} C | door={door_label} | "
                    f"HTTP {status} {response.get('status', 'unknown')}",
                    flush=True,
                )
            except HTTPError as error:
                body = error.read().decode("utf-8", errors="replace")
                print(f"[GATEWAY] Backend returned HTTP {error.code}: {body}", flush=True)
            except (URLError, TimeoutError, OSError, ModbusException, RuntimeError) as error:
                client.close()
                print(f"[GATEWAY] Read/send failed: {error}", flush=True)

            time.sleep(args.poll_seconds)
    except KeyboardInterrupt:
        print("Gateway stopped.", flush=True)
    finally:
        client.close()


if __name__ == "__main__":
    run()
