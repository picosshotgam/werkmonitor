"""Read a GE Giraffe OmniBed's RS-232 data line and forward named values to WerkMonitor.

This is the translation step: one comma-separated ASCII line (service manual 6600-0343-000,
Appendix C) becomes values with names and units. SpO2, pulse rate and the baby's weight are
patient data and are never forwarded.
"""

from __future__ import annotations

import argparse
import socket
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from giraffe_serial import GiraffeLine, LineError, parse  # noqa: E402
from modbus_edge_gateway import post_measurement  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Read a Giraffe OmniBed's RS-232 data and send readings to WerkMonitor.")
    parser.add_argument("--host", default="127.0.0.1", help="Serial device server (here: the simulator).")
    parser.add_argument("--port", type=int, default=15022)
    parser.add_argument("--machine-id", default="NICU-001")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    return parser.parse_args()


def celsius(value: float) -> dict[str, object]:
    return {"value": value, "unit": "°C"}


def translate(line: GiraffeLine) -> dict[str, dict[str, object]]:
    """Turn one data line into WerkMonitor values."""
    skin_mode = line.patient_mode
    values: dict[str, dict[str, object]] = {
        # "P" = patient (skin) mode, "N" = air mode.
        "controlMode": {"value": "SKIN" if skin_mode else "AIR"},
        "airTemperature": celsius(line.air_temperature),
        # The rules compare with the active set temperature: the patient control temperature in
        # skin mode, the DET ("in air mode, this is also the air control temperature") in air mode.
        "setpointTemperature": celsius(line.patient_control_temperature if skin_mode else line.desired_environmental_temperature),
        "heaterOutputPercent": {"value": line.heater_power, "unit": "%"},
        "bedMode": {"value": "CLOSED" if line.closed_bed else "OPEN" if line.open_bed else "UNKNOWN"},
        "relativeHumidity": {"value": line.relative_humidity, "unit": "%RH"},
        "fanSpeed": {"value": "HIGH" if line.fan_speed == "H" else "LOW"},
        # The incubator's own alarms, as codes; the manual does not say what each code means.
        "incubatorAlarms": {"value": " ".join(line.alarm_codes) if line.alarm_codes else "NONE"},
    }
    # "OPEN" represents no probe connected: then there is no skin temperature.
    values["skinProbe"] = {"value": "OPEN" if line.patient_probe_1 is None else "CONNECTED"}
    if line.patient_probe_1 is not None:
        values["skinTemperature"] = celsius(line.patient_probe_1)
    if line.humidity_set_point > 0:  # "00" means the humidifier is not on
        values["humiditySetpoint"] = {"value": line.humidity_set_point, "unit": "%RH"}
    # Oxygen fields exist from software 1.42; both 0 means the oxygen module is not installed.
    if line.oxygen is not None and (line.oxygen or line.oxygen_set_point):
        values["oxygenConcentration"] = {"value": line.oxygen, "unit": "%"}
        if line.oxygen_set_point:
            values["oxygenSetpoint"] = {"value": line.oxygen_set_point, "unit": "%"}
    # Not forwarded: SpO2, pulse rate, weight (patient data); heat sink resistance, air curtain LED.
    return values


def run() -> None:
    args = parse_args()
    last_sequence = 0
    print(
        f"Gateway reading the incubator's RS-232 data at {args.host}:{args.port} for {args.machine_id}; "
        f"forwarding to {args.backend_url}. Press Ctrl+C to stop.",
        flush=True,
    )
    while True:
        try:
            with socket.create_connection((args.host, args.port), timeout=10) as connection:
                for raw in connection.makefile("rb"):
                    try:
                        measurements = translate(parse(raw))
                    except LineError as error:
                        print(f"[GATEWAY] ignored a broken line: {error}", flush=True)
                        continue
                    last_sequence = max(last_sequence + 1, int(time.time() * 1000))
                    try:
                        status, response = post_measurement(args.backend_url, args.machine_id, last_sequence, measurements)
                        print(
                            f"[GATEWAY] {args.machine_id} | air={measurements['airTemperature']['value']} C | "
                            f"mode={measurements['controlMode']['value']} | alarms={measurements['incubatorAlarms']['value']} | "
                            f"HTTP {status} {response.get('status', 'unknown')}",
                            flush=True,
                        )
                    except HTTPError as error:
                        print(f"[GATEWAY] Backend returned HTTP {error.code}: {error.read().decode('utf-8', 'replace')}", flush=True)
                    except (URLError, TimeoutError, OSError) as error:
                        print(f"[GATEWAY] Send failed: {error}", flush=True)
        except KeyboardInterrupt:
            print("Gateway stopped.", flush=True)
            return
        except (TimeoutError, OSError) as error:
            # No line for 10 s (e.g. power failure) or no connection: reconnect.
            print(f"[GATEWAY] No data from the incubator ({error}); reconnecting.", flush=True)
            time.sleep(2)


if __name__ == "__main__":
    run()
