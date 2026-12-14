"""The GE Giraffe OmniBed's RS-232 data line ("ThermaLink" serial data output).

Source: Giraffe OmniBed Service Manual, Datex-Ohmeda 6600-0343-000, Appendix C "RS-232 Serial
Data", p. 249-251: 19200 bps, no parity, 8 data bits, 1 stop bit; ASCII; repeated every two
seconds. Example from the manual:

    HYB_1.40,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,0000,00,43,000,000,03,00

The fields are comma-separated. Oxygen set point, oxygen, SpO2 and pulse rate are only sent from
software revision 1.42 on. The alarm field lists every active alarm code, and the line ends with
"00". The manual does not say how a line is terminated; CR LF is assumed here. It also does not
list what each alarm code means.

The real port is a serial cable. Without one, the simulator and the gateway send the same lines
over local TCP, as through a serial device server.
"""

from __future__ import annotations

from dataclasses import dataclass

FIRST_REVISION_WITH_OXYGEN = (1, 42)
PRODUCTS = {"HYB": "OmniBed", "INC": "Incubator"}


class LineError(ValueError):
    """A line that does not follow the format in Appendix C."""


@dataclass(frozen=True)
class GiraffeLine:
    product: str
    software_revision: str
    patient_probe_1: float | None  # None = "OPEN", no probe
    patient_probe_2: float | None
    air_temperature: float
    desired_environmental_temperature: float  # DET; in air mode the air control temperature
    patient_control_temperature: float
    heater_power: int
    patient_mode: bool  # "P": controls on the patient (skin) probe, "N": not
    open_bed: bool
    closed_bed: bool
    humidity_set_point: int  # 0 = humidifier not on
    relative_humidity: int
    air_curtain_led: str  # D off, A on, L fan forced low
    fan_speed: str  # L or H
    heat_sink_resistance: int
    last_weight_grams: int
    oxygen_set_point: int | None  # None before software 1.42
    oxygen: int | None
    spo2: int | None
    pulse_rate: int | None
    alarm_codes: tuple[str, ...]


def _revision(text: str) -> tuple[int, int]:
    major, _, minor = text.partition(".")
    if not (major.isdigit() and minor.isdigit()):
        raise LineError(f"Software revision {text!r} is not like 1.40.")
    return int(major), int(minor)


def _temperature(text: str, allow_open: bool = False) -> float | None:
    if allow_open and text == "OPEN":
        return None
    try:
        return float(text)
    except ValueError as error:
        raise LineError(f"{text!r} is not a temperature.") from error


def _number(text: str) -> int:
    if not text.isdigit():
        raise LineError(f"{text!r} is not a number.")
    return int(text)


def _choice(text: str, allowed: str) -> str:
    if len(text) != 1 or text not in allowed:
        raise LineError(f"{text!r} is not one of {', '.join(allowed)}.")
    return text


def parse(line: str | bytes) -> GiraffeLine:
    """Read one data line. Raises LineError if it does not follow Appendix C."""
    if isinstance(line, bytes):
        try:
            line = line.decode("ascii")
        except UnicodeDecodeError as error:
            raise LineError("The data line is ASCII.") from error
    fields = line.strip("\r\n").split(",")
    product, _, revision = fields[0].partition("_")
    if product not in PRODUCTS:
        raise LineError(f"Unknown product code {product!r} (HYB = OmniBed, INC = incubator).")
    with_oxygen = _revision(revision) >= FIRST_REVISION_WITH_OXYGEN
    fixed = 16 + (4 if with_oxygen else 0)
    if len(fields) < fixed + 1 or fields[-1] != "00":
        raise LineError("The line is too short or does not end with 00.")
    alarm_codes = tuple(fields[fixed:-1])
    if any(not code.isdigit() for code in alarm_codes):
        raise LineError("Alarm codes are numbers.")
    return GiraffeLine(
        product=PRODUCTS[product],
        software_revision=revision,
        patient_probe_1=_temperature(fields[1], allow_open=True),
        patient_probe_2=_temperature(fields[2], allow_open=True),
        air_temperature=_temperature(fields[3]),
        desired_environmental_temperature=_temperature(fields[4]),
        patient_control_temperature=_temperature(fields[5]),
        heater_power=_number(fields[6]),
        patient_mode=_choice(fields[7], "PN") == "P",
        open_bed=_choice(fields[8], "ON") == "O",
        closed_bed=_choice(fields[9], "CN") == "C",
        humidity_set_point=_number(fields[10]),
        relative_humidity=_number(fields[11]),
        air_curtain_led=_choice(fields[12], "DAL"),
        fan_speed=_choice(fields[13], "LH"),
        heat_sink_resistance=_number(fields[14]),
        last_weight_grams=_number(fields[15]),
        oxygen_set_point=_number(fields[16]) if with_oxygen else None,
        oxygen=_number(fields[17]) if with_oxygen else None,
        spo2=_number(fields[18]) if with_oxygen else None,
        pulse_rate=_number(fields[19]) if with_oxygen else None,
        alarm_codes=alarm_codes,
    )


def format_line(
    *, revision: str, probe_1: float | None, air: float, det: float, patient_control: float,
    heater: int, patient_mode: bool, closed_bed: bool, humidity_set_point: int, humidity: int,
    fan_speed: str, oxygen_set_point: int, oxygen: int, alarm_codes: tuple[str, ...] = (),
) -> str:
    """One OmniBed data line, as the simulator sends it (CR LF assumed)."""
    fields = [
        f"HYB_{revision}",
        "OPEN" if probe_1 is None else f"{probe_1:.1f}",
        "OPEN",
        f"{air:.1f}", f"{det:.1f}", f"{patient_control:.1f}",
        f"{heater:03d}",
        "P" if patient_mode else "N",
        "N" if closed_bed else "O",
        "C" if closed_bed else "N",
        f"{humidity_set_point:02d}", f"{humidity:03d}",
        "D", fan_speed,
        "02043",  # heat sink sensor resistance, the manual's example value
        "0000",  # no weight taken
        f"{oxygen_set_point:02d}", f"{oxygen:02d}",
        "000", "000",  # SpO2 and pulse rate: patient data, not simulated
        *alarm_codes,
        "00",
    ]
    return ",".join(fields) + "\r\n"
