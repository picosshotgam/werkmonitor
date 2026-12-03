"""Synthetic REST simulator for a ULT freezer and neonatal incubator.

Only equipment environment and operating-state values are generated. No patient data is used.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Simulate two hospital equipment types over REST.")
    parser.add_argument("--backend-url", default="http://127.0.0.1:8080")
    parser.add_argument("--interval-seconds", type=float, default=2.0)
    parser.add_argument(
        "--scenario",
        choices=("normal", "temperature-excursion"),
        default="normal",
        help="Generate normal operation or a repeating demo temperature excursion.",
    )
    return parser.parse_args()


def post_measurement(backend_url: str, machine_id: str, sequence: int, measurements: dict) -> None:
    payload = {
        "sequenceNumber": sequence,
        "measuredAt": datetime.now(timezone.utc).isoformat(),
        "measurements": measurements,
    }
    request = Request(
        f"{backend_url.rstrip('/')}/api/v1/machines/{machine_id}/measurements",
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
    print("Sending synthetic ULT freezer and neonatal incubator readings. Press Ctrl+C to stop.", flush=True)
    while True:
        elapsed = time.monotonic() - started_at
        excursion = args.scenario == "temperature-excursion" and elapsed % 90 < 30

        freezer_temperature = -67.0 if excursion else -80.0 + math.sin(elapsed / 38) * 0.25
        incubator_temperature = 38.5 if excursion else 36.8 + math.sin(elapsed / 32) * 0.15
        freezer = {
            "chamberTemperature": {"value": round(freezer_temperature + random.uniform(-0.08, 0.08), 2), "unit": "°C"},
            "doorOpen": {"value": 18 <= elapsed % 60 < 23},
            "compressorState": {"value": "RUNNING" if 10 <= elapsed % 50 < 40 else "IDLE"},
        }
        incubator = {
            "airTemperature": {"value": round(incubator_temperature + random.uniform(-0.08, 0.08), 2), "unit": "°C"},
            "relativeHumidity": {"value": round(55 + math.sin(elapsed / 25) * 2 + random.uniform(-0.5, 0.5), 1), "unit": "%RH"},
            "heaterOutputPercent": {"value": round(42 + math.sin(elapsed / 17) * 8), "unit": "%"},
            "accessDoorOpen": {"value": 24 <= elapsed % 70 < 29},
        }

        for machine_id, values in (("ULT-001", freezer), ("NICU-001", incubator)):
            try:
                post_measurement(args.backend_url, machine_id, sequences[machine_id], values)
                print(f"[SIM] {machine_id} seq={sequences[machine_id]} {values}", flush=True)
                sequences[machine_id] += 1
            except (HTTPError, URLError, TimeoutError) as error:
                print(f"[SIM] {machine_id} send failed: {error}", flush=True)

        time.sleep(args.interval_seconds)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[SIM] stopped", flush=True)
