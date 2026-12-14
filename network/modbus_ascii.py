"""Modbus ASCII frames, as the Thermo Scientific TSX freezer uses them on its "Remote Serial" port.

Source: TSX Series Installation and Operation 328442H01 Rev. L (01/2021), Appendix D, p. 63-74:
MODBUS ASCII, 2400 bps to 57.6 kbps, 7 data bits, even parity, 1 stop bit, address 0-255,
function code 0x03 (read holding registers).

A frame is ':' + bytes as hex text + LRC + CR LF. Example from the manual, reading the cabinet
setpoint (2 registers at 0x0530) from device 0x19: ":190305300002AD\\r\\n".

The real port is a serial cable (RS-232). Without the cable, the simulator and the gateway send
the same frames over local TCP, as a serial device server would.
"""

from __future__ import annotations

READ_HOLDING_REGISTERS = 0x03


class FrameError(ValueError):
    """A frame that is not valid Modbus ASCII (wrong start, odd length, bad hex, wrong LRC)."""


def lrc(data: bytes) -> int:
    """Longitudinal redundancy check: the two's complement of the byte sum (Modbus ASCII)."""
    return (-sum(data)) & 0xFF


def encode(data: bytes) -> bytes:
    """':' + data as uppercase hex + LRC + CR LF."""
    return b":" + (data + bytes([lrc(data)])).hex().upper().encode("ascii") + b"\r\n"


def decode(frame: bytes) -> bytes:
    """The data bytes of a frame, without ':', LRC and CR LF. Raises FrameError if it is not valid."""
    frame = frame.strip(b"\r\n")
    if not frame.startswith(b":"):
        raise FrameError("A Modbus ASCII frame starts with ':'.")
    text = frame[1:]
    if len(text) < 4 or len(text) % 2:
        raise FrameError("A Modbus ASCII frame has an even number of hex characters.")
    try:
        raw = bytes.fromhex(text.decode("ascii"))
    except ValueError as error:
        raise FrameError("A Modbus ASCII frame contains only hex characters.") from error
    data, check = raw[:-1], raw[-1]
    if lrc(data) != check:
        raise FrameError(f"Wrong LRC: got {check:02X}, expected {lrc(data):02X}.")
    return data


def read_request(device: int, address: int, count: int) -> bytes:
    """Read `count` holding registers from `address` (function code 0x03)."""
    return encode(bytes([device, READ_HOLDING_REGISTERS]) + address.to_bytes(2, "big") + count.to_bytes(2, "big"))


def parse_read_request(data: bytes) -> tuple[int, int, int, int]:
    """(device, function code, address, count) of a decoded request."""
    if len(data) != 6:
        raise FrameError("A read request has 6 bytes.")
    return data[0], data[1], int.from_bytes(data[2:4], "big"), int.from_bytes(data[4:6], "big")


def read_response(device: int, registers: list[int]) -> bytes:
    """The answer to a read: device, 0x03, byte count, then each register as 2 bytes (high byte first)."""
    payload = b"".join((value & 0xFFFF).to_bytes(2, "big") for value in registers)
    return encode(bytes([device, READ_HOLDING_REGISTERS, len(payload)]) + payload)


def exception_response(device: int, function: int, code: int) -> bytes:
    """An error answer, e.g. code 2 'illegal data address'."""
    return encode(bytes([device, function | 0x80, code]))


def parse_read_response(data: bytes, device: int, count: int) -> list[int]:
    """The register values of a decoded answer. Raises FrameError for a wrong or error answer."""
    if len(data) < 3 or data[0] != device:
        raise FrameError("The answer comes from another device.")
    if data[1] == READ_HOLDING_REGISTERS | 0x80:
        raise FrameError(f"The device answered with error code {data[2]}.")
    if data[1] != READ_HOLDING_REGISTERS or data[2] != 2 * count or len(data) != 3 + 2 * count:
        raise FrameError("The answer does not match the request.")
    return [int.from_bytes(data[3 + 2 * i:5 + 2 * i], "big") for i in range(count)]


def int32(registers: list[int]) -> int:
    """Two registers, high word first, as a signed 32-bit number (two's complement)."""
    value = (registers[0] << 16) | registers[1]
    return value - (1 << 32) if value & 0x80000000 else value


def uint32(registers: list[int]) -> int:
    """Two registers, high word first, as an unsigned 32-bit number."""
    return (registers[0] << 16) | registers[1]


def to_registers(value: int) -> list[int]:
    """A signed or unsigned 32-bit number as two registers, high word first."""
    value &= 0xFFFFFFFF
    return [value >> 16, value & 0xFFFF]
