"""Tests for the Modbus ASCII frames, with the examples from the TSX freezer manual (Appendix D)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from modbus_ascii import (  # noqa: E402
    FrameError, decode, encode, exception_response, int32, parse_read_request, parse_read_response,
    read_request, read_response, to_registers, uint32,
)

DEVICE = 0x19  # the device address used in the manual's examples


class RequestsFromTheManual(unittest.TestCase):
    """The request frames printed in Appendix D, p. 63-74 (LRC included)."""

    def test_requests_match_the_manual(self):
        examples = {
            (0x0530, 2): ":190305300002AD\r\n",  # cabinet setpoint
            (0x0538, 2): ":190305380002A5\r\n",  # warm alarm setpoint
            (0x053C, 2): ":1903053C0002A1\r\n",  # cold alarm setpoint
            (0x0598, 2): ":19030598000245\r\n",  # product ID
            (0x059C, 1): ":1903059C000142\r\n",  # control model
            (0x04C8, 2): ":190304C8000216\r\n",  # TC1
        }
        for (address, count), frame in examples.items():
            with self.subTest(address=hex(address)):
                self.assertEqual(read_request(DEVICE, address, count), frame.encode("ascii"))

    def test_a_request_decodes_back(self):
        data = decode(b":190305300002AD\r\n")
        self.assertEqual(parse_read_request(data), (DEVICE, 0x03, 0x0530, 2))


class DataFromTheManual(unittest.TestCase):
    """The data values of the manual's example answers and how the manual says to read them."""

    def test_setpoints_are_signed_and_in_tenths(self):
        self.assertEqual(int32([0xFFFF, 0xFCE0]) / 10, -80.0)  # cabinet setpoint
        self.assertEqual(int32([0xFFFF, 0xFD44]) / 10, -70.0)  # warm alarm setpoint
        self.assertEqual(int32([0xFFFF, 0xFC7C]) / 10, -90.0)  # cold alarm setpoint

    def test_display_temperature_is_whole_degrees(self):
        # The manual prints "0xFFFFFB2" (one F missing) for -78 °C.
        self.assertEqual(int32([0xFFFF, 0xFFB2]), -78)

    def test_unsigned_values(self):
        self.assertEqual(uint32([0x0001, 0xE240]), 123456)  # product ID example
        self.assertEqual(uint32([0x0000, 0x00E4]), 228)  # line voltage example, 228 V

    def test_the_manuals_one_register_answer_is_one_byte_short(self):
        # Control model, 1 register: the manual's answer ":19030204DE" has a correct LRC, but its byte
        # count says 2 and only 1 data byte (04) follows. A correct answer has 2 data bytes
        # (0004); the gateway refuses the short one instead of guessing.
        data = decode(b":19030204DE\r\n")
        self.assertEqual(data, bytes([DEVICE, 0x03, 0x02, 0x04]))
        with self.assertRaises(FrameError):
            parse_read_response(data, DEVICE, 1)
        self.assertEqual(parse_read_response(decode(read_response(DEVICE, [4])), DEVICE, 1), [4])

    def test_the_manuals_two_register_answers_have_a_wrong_lrc(self):
        # Problem found: the printed 2-register answers end in an LRC 4 too low (02 instead of 06).
        with self.assertRaises(FrameError):
            decode(b":190304FFFFFCE002\r\n")
        self.assertEqual(parse_read_response(decode(b":190304FFFFFCE006\r\n"), DEVICE, 2), [0xFFFF, 0xFCE0])


class RoundTrip(unittest.TestCase):

    def test_answer_round_trip(self):
        registers = to_registers(-800) + to_registers(228)
        frame = read_response(DEVICE, registers)
        self.assertEqual(parse_read_response(decode(frame), DEVICE, 4), registers)

    def test_lrc_of_encoded_frames_is_always_valid(self):
        for data in (b"\x01\x03\x00\x00\x00\x01", b"\xff" * 20, b"\x00"):
            self.assertEqual(decode(encode(data)), data)


class BrokenFrames(unittest.TestCase):

    def test_refuses_a_changed_character(self):
        with self.assertRaises(FrameError):
            decode(b":190305300003AD\r\n")  # count changed from 2 to 3, LRC not

    def test_refuses_frames_without_colon_or_with_bad_hex(self):
        for frame in (b"190305300002AD\r\n", b":19030530000ZAD\r\n", b":1903053\r\n"):
            with self.subTest(frame=frame), self.assertRaises(FrameError):
                decode(frame)

    def test_refuses_an_answer_from_another_device(self):
        with self.assertRaises(FrameError):
            parse_read_response(decode(read_response(0x01, [1, 2])), DEVICE, 2)

    def test_reports_an_error_answer(self):
        with self.assertRaisesRegex(FrameError, "error code 2"):
            parse_read_response(decode(exception_response(DEVICE, 0x03, 2)), DEVICE, 2)


if __name__ == "__main__":
    unittest.main()
