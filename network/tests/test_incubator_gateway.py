"""Tests for the incubator gateway: one Giraffe OmniBed data line becomes WerkMonitor values."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "gateway"))

from giraffe_serial import parse  # noqa: E402
from incubator_serial_gateway import translate  # noqa: E402

# The manual's example line (6600-0343-000, Appendix C, p. 249), as software 1.42 sends it,
# with SpO2 97, pulse rate 152 and a weight of 1250 g filled in.
LINE = "HYB_1.42,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,1250,00,43,097,152,03,00"


def values(line: str = LINE) -> dict:
    return translate(parse(line))


class NoPatientData(unittest.TestCase):

    def test_spo2_pulse_and_weight_are_never_forwarded(self):
        result = values()
        sent = {str(v["value"]) for v in result.values()}
        for key in result:
            self.assertNotRegex(key.lower(), "spo2|pulse|weight")
        self.assertFalse({"97", "097", "152", "1250"} & sent)


class Translation(unittest.TestCase):

    def test_air_mode_uses_the_det_as_setpoint(self):
        result = values()
        self.assertEqual(result["controlMode"]["value"], "AIR")
        self.assertEqual(result["setpointTemperature"]["value"], 33.0)
        self.assertEqual(result["airTemperature"], {"value": 28.3, "unit": "°C"})

    def test_skin_mode_uses_the_patient_control_temperature(self):
        result = values(LINE.replace(",N,N,C,", ",P,N,C,"))
        self.assertEqual(result["controlMode"]["value"], "SKIN")
        self.assertEqual(result["setpointTemperature"]["value"], 36.5)
        self.assertEqual(result["skinTemperature"]["value"], 36.1)
        self.assertEqual(result["skinProbe"]["value"], "CONNECTED")

    def test_open_probe_means_no_skin_temperature(self):
        result = values(LINE.replace("HYB_1.42,36.1,", "HYB_1.42,OPEN,"))
        self.assertEqual(result["skinProbe"]["value"], "OPEN")
        self.assertNotIn("skinTemperature", result)

    def test_humidifier_off_sends_no_humidity_setpoint(self):
        result = values()
        self.assertEqual(result["relativeHumidity"]["value"], 63)
        self.assertNotIn("humiditySetpoint", result)
        on = values(LINE.replace(",C,00,063,", ",C,70,068,"))
        self.assertEqual(on["humiditySetpoint"]["value"], 70)

    def test_oxygen(self):
        result = values()  # set point 00, measured 43
        self.assertEqual(result["oxygenConcentration"]["value"], 43)
        self.assertNotIn("oxygenSetpoint", result)
        servo = values(LINE.replace(",1250,00,43,", ",1250,30,31,"))
        self.assertEqual((servo["oxygenSetpoint"]["value"], servo["oxygenConcentration"]["value"]), (30, 31))

    def test_no_oxygen_module(self):
        # "If both oxygen set point and oxygen measurement are 0, the GSOCS module is not installed."
        result = values(LINE.replace(",1250,00,43,", ",1250,00,00,"))
        self.assertNotIn("oxygenConcentration", result)
        self.assertNotIn("oxygenSetpoint", result)

    def test_alarm_codes(self):
        self.assertEqual(values()["incubatorAlarms"]["value"], "03")
        self.assertEqual(values(LINE.replace(",03,00", ",00"))["incubatorAlarms"]["value"], "NONE")
        self.assertEqual(values(LINE.replace(",03,00", ",03,12,00"))["incubatorAlarms"]["value"], "03 12")

    def test_bed_heater_and_fan(self):
        result = values()
        self.assertEqual(result["bedMode"]["value"], "CLOSED")
        self.assertEqual(result["heaterOutputPercent"]["value"], 100)
        self.assertEqual(result["fanSpeed"]["value"], "LOW")


if __name__ == "__main__":
    unittest.main()
