"""Tests for the Giraffe OmniBed RS-232 data line, with the example from the service manual."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from giraffe_serial import LineError, format_line, parse  # noqa: E402

# Service manual 6600-0343-000, Appendix C, p. 249.
MANUAL_EXAMPLE = "HYB_1.40,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,0000,00,43,000,000,03,00"


class TheManualsExample(unittest.TestCase):

    def setUp(self):
        self.line = parse(MANUAL_EXAMPLE + "\r\n")

    def test_product_and_revision(self):
        self.assertEqual((self.line.product, self.line.software_revision), ("OmniBed", "1.40"))

    def test_temperatures(self):
        self.assertEqual(self.line.patient_probe_1, 36.1)
        self.assertIsNone(self.line.patient_probe_2)  # "OPEN": no probe connected
        self.assertEqual(self.line.air_temperature, 28.3)
        self.assertEqual(self.line.desired_environmental_temperature, 33.0)
        self.assertEqual(self.line.patient_control_temperature, 36.5)

    def test_modes_heater_humidity_fan(self):
        self.assertEqual(self.line.heater_power, 100)
        self.assertFalse(self.line.patient_mode)
        self.assertFalse(self.line.open_bed)
        self.assertTrue(self.line.closed_bed)
        self.assertEqual(self.line.humidity_set_point, 0)  # humidifier not on
        self.assertEqual(self.line.relative_humidity, 63)
        self.assertEqual((self.line.air_curtain_led, self.line.fan_speed), ("D", "L"))
        self.assertEqual(self.line.last_weight_grams, 0)

    def test_the_example_says_1_40_but_has_the_oxygen_fields(self):
        # Problem found: the manual says oxygen, SpO2 and pulse come only from software 1.42, but
        # its own 1.40 example has them. Read strictly, the line has 4 extra fields; the parser
        # then takes them as alarm codes, so the codes are 00, 43, 000, 000, 03.
        self.assertIsNone(self.line.oxygen)
        self.assertEqual(self.line.alarm_codes, ("00", "43", "000", "000", "03"))

    def test_the_same_line_from_software_1_42(self):
        line = parse(MANUAL_EXAMPLE.replace("HYB_1.40", "HYB_1.42"))
        self.assertEqual((line.oxygen_set_point, line.oxygen, line.spo2, line.pulse_rate), (0, 43, 0, 0))
        self.assertEqual(line.alarm_codes, ("03",))


class AlarmCodes(unittest.TestCase):

    def test_no_alarm_and_several_alarms(self):
        base = "HYB_1.42,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,0000,00,43,000,000"
        self.assertEqual(parse(base + ",00").alarm_codes, ())
        self.assertEqual(parse(base + ",03,12,00").alarm_codes, ("03", "12"))


class BrokenLines(unittest.TestCase):

    def test_refused(self):
        good = MANUAL_EXAMPLE.replace("HYB_1.40", "HYB_1.42")
        broken = {
            "unknown product": good.replace("HYB_", "XYZ_"),
            "no end 00": good[:-3],
            "too short": "HYB_1.42,36.1,OPEN,28.3,00",
            "bad temperature": good.replace("28.3", "2x.3"),
            "bad mode": good.replace(",N,N,C,", ",X,N,C,"),
            "bad fan": good.replace(",D,L,", ",D,Q,"),
            "bad revision": good.replace("HYB_1.42", "HYB_one"),
        }
        for name, line in broken.items():
            with self.subTest(name), self.assertRaises(LineError):
                parse(line)


class SimulatorLines(unittest.TestCase):

    def test_round_trip(self):
        text = format_line(
            revision="1.42", probe_1=36.4, air=36.8, det=36.8, patient_control=36.5, heater=42,
            patient_mode=False, closed_bed=True, humidity_set_point=70, humidity=69, fan_speed="L",
            oxygen_set_point=30, oxygen=30, alarm_codes=("03",),
        )
        self.assertTrue(text.endswith(",03,00\r\n"))
        line = parse(text)
        self.assertEqual((line.patient_probe_1, line.air_temperature, line.heater_power), (36.4, 36.8, 42))
        self.assertEqual((line.humidity_set_point, line.relative_humidity), (70, 69))
        self.assertEqual((line.oxygen_set_point, line.oxygen, line.alarm_codes), (30, 30, ("03",)))

    def test_skin_probe_off(self):
        text = format_line(
            revision="1.42", probe_1=None, air=36.8, det=36.8, patient_control=36.5, heater=42,
            patient_mode=True, closed_bed=True, humidity_set_point=0, humidity=50, fan_speed="L",
            oxygen_set_point=0, oxygen=0,
        )
        self.assertIsNone(parse(text).patient_probe_1)


if __name__ == "__main__":
    unittest.main()
