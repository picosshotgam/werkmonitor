"""Tests for the freezer gateway's translation and for the simulated freezer port."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "gateway"))
sys.path.insert(0, str(ROOT / "simulator"))

from freezer_modbus_ascii_gateway import READS, translate  # noqa: E402
from freezer_modbus_ascii_simulator import Freezer  # noqa: E402
from modbus_ascii import decode, parse_read_response, read_request, to_registers  # noqa: E402

DEVICE = 0x19


def raw(alarms: int = 0, status: int = 0, relay: int = 0, temperature: int = -78) -> dict[str, list[int]]:
    """Registers with the manual's example values."""
    return {
        "display_temperature": to_registers(temperature),
        "alarms": to_registers(alarms),
        "cabinet_setpoint": [0xFFFF, 0xFCE0],  # -80.0 °C (p. 63)
        "warm_alarm_setpoint": [0xFFFF, 0xFD44],  # -70.0 °C (p. 63)
        "cold_alarm_setpoint": [0xFFFF, 0xFC7C],  # -90.0 °C (p. 64)
        "line_voltage": [0x0000, 0x00E4],  # 228 V (p. 74)
        "system_status": [status],
        "relay_enclosure_status": to_registers(relay),
    }


class Translation(unittest.TestCase):

    def test_values_with_names_and_units(self):
        values = translate(raw())
        self.assertEqual(values["chamberTemperature"], {"value": -78, "unit": "°C"})
        self.assertEqual(values["setpointTemperature"], {"value": -80.0, "unit": "°C"})
        self.assertEqual(values["warmAlarmSetpoint"], {"value": -70.0, "unit": "°C"})
        self.assertEqual(values["coldAlarmSetpoint"], {"value": -90.0, "unit": "°C"})
        self.assertEqual(values["lineVoltage"], {"value": 228, "unit": "V"})

    def test_everything_normal(self):
        values = translate(raw())
        self.assertEqual(
            {key: values[key]["value"] for key in ("doorOpen", "powerSource", "batteryStatus", "filterStatus", "compressorHealth", "deviceFault")},
            {"doorOpen": False, "powerSource": "MAINS", "batteryStatus": "OK", "filterStatus": "OK", "compressorHealth": "OK", "deviceFault": "NONE"},
        )

    def test_status_bits(self):
        self.assertTrue(translate(raw(relay=1 << 9))["doorOpen"]["value"])  # 0x670 b9 Door1 Open
        self.assertEqual(translate(raw(status=1 << 1))["powerSource"]["value"], "BATTERY")  # 0x66F b1
        self.assertEqual(translate(raw(alarms=1 << 5))["batteryStatus"]["value"], "LOW")  # b5
        self.assertEqual(translate(raw(alarms=1 << 12))["filterStatus"]["value"], "CLEAN_FILTER")  # b12
        self.assertEqual(translate(raw(alarms=1 << 7))["compressorHealth"]["value"], "ALARM")  # b7
        self.assertEqual(translate(raw(alarms=1 << 4))["deviceFault"]["value"], "CONTROL_PROBE_FAIL")  # b4
        self.assertEqual(translate(raw(alarms=1 << 15))["deviceFault"]["value"], "REFRIGERATION_SYSTEM_FAILURE")  # b15

    def test_the_door_alarm_bit_is_not_the_door(self):
        # 0x514 b3 is the freezer's own door alarm after 3 minutes, not the door state.
        self.assertFalse(translate(raw(alarms=1 << 3))["doorOpen"]["value"])


class SimulatedPort(unittest.TestCase):

    def setUp(self):
        self.freezer = Freezer()
        self.freezer.update(0.0, 1.0, "normal")

    def ask(self, address: int, count: int, device: int = DEVICE) -> bytes | None:
        return self.freezer.answer(read_request(device, address, count), DEVICE)

    def test_every_register_the_gateway_reads_is_answered(self):
        registers = {name: parse_read_response(decode(self.ask(address, count)), DEVICE, count) for name, address, count in READS}
        values = translate(registers)
        self.assertEqual(values["setpointTemperature"]["value"], -80.0)
        self.assertEqual(values["chamberTemperature"]["value"], -80)

    def test_unknown_address_gets_error_code_2(self):
        self.assertEqual(decode(self.ask(0x0001, 1)), bytes([DEVICE, 0x83, 0x02]))

    def test_another_device_gets_no_answer(self):
        self.assertIsNone(self.ask(0x530, 2, device=0x01))

    def test_power_failure_scenario(self):
        self.freezer.update(1.0, 1.0, "power-failure")
        registers = {name: parse_read_response(decode(self.ask(address, count)), DEVICE, count) for name, address, count in READS}
        values = translate(registers)
        self.assertEqual(values["powerSource"]["value"], "BATTERY")
        self.assertEqual(values["lineVoltage"]["value"], 0)


if __name__ == "__main__":
    unittest.main()
