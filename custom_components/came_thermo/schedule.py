"""Weekly program (schedule) encoding of the CAME chronothermostats.

The thermostat stores one weekly program per season, addressed by
``winter.day1 … winter.day7`` (plus ``winter.jolly`` and ``timer.day1 … day7``
for the auxiliary timer). Each day is a **48 character uppercase hex string**
that packs the 24 hours in **96 quarter-hour slots, 2 bits each**:

    byte index  = quarter // 4
    bit shift   = 6 - 2 * (quarter % 4)

A slot value is a temperature level:

===  ==========================================
0    T0 — the "off"/frost-protection level
1    T1
2    T2
3    T3
===  ==========================================

so ``"55"`` (0b01010101) is one hour of T1 and ``"ff"`` one hour of T3.

The layout was reverse engineered from the CAME THermo Android app
(``libTHermo_arm64-v8a.so``): ``thermo::dayProfileGenerationFromTimeTable``
builds the day string from ``[startHour, startMinute, endHour, endMinute, level]``
bands, ``ThDataObject::convertStringToProfile`` splits it back into 96 quarters
and ``convertProfileToString`` writes it out again. See
``docs/internal/api.md`` and ``docs/internal/app-apk.md``.
"""
from __future__ import annotations

from typing import Any, Iterable, Sequence

HOURS_PER_DAY = 24
QUARTERS_PER_HOUR = 4
MINUTES_PER_QUARTER = 15
QUARTERS_PER_DAY = HOURS_PER_DAY * QUARTERS_PER_HOUR  # 96
PROFILE_LENGTH = QUARTERS_PER_DAY // 2  # 48 hex characters

LEVEL_OFF = 0
LEVEL_T1 = 1
LEVEL_T2 = 2
LEVEL_T3 = 3
LEVELS = (LEVEL_OFF, LEVEL_T1, LEVEL_T2, LEVEL_T3)

# Device day keys, ``day1`` being the first one. Which weekday is ``day1`` is not
# documented by CAME; the app maps its Monday-first list through
# ``dayNumberFromEnToIt()``, so this module keeps the same Monday-first order and
# the caller pays attention to the device's own numbering.
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
DAY_ALIASES = {
    "mon": "mon", "monday": "mon", "lun": "mon", "lunedi": "mon", "lunedì": "mon",
    "tue": "tue", "tuesday": "tue", "mar": "tue", "martedi": "tue", "martedì": "tue",
    "wed": "wed", "wednesday": "wed", "mer": "wed", "mercoledi": "wed",
    "mercoledì": "wed",
    "thu": "thu", "thursday": "thu", "gio": "thu", "giovedi": "thu", "giovedì": "thu",
    "fri": "fri", "friday": "fri", "ven": "fri", "venerdi": "fri", "venerdì": "fri",
    "sat": "sat", "saturday": "sat", "sab": "sat", "sabato": "sat",
    "sun": "sun", "sunday": "sun", "dom": "sun", "domenica": "sun",
}
DAY_NUMBERS = {str(index + 1): day for index, day in enumerate(DAYS)}

# Profiles are stored per season; ``winter`` is heating, ``summer`` is cooling.
SEASONS = ("winter", "summer")

# Profile slot keys understood by the cloud API, per season.
PROFILE_KEYS = (*DAYS, "jolly")

# ``mon`` → ``day1`` … ``sun`` → ``day7``, plus the extra ``jolly`` program.
DEVICE_SLOTS = {day: f"day{index + 1}" for index, day in enumerate(DAYS)}
DEVICE_SLOTS["jolly"] = "jolly"


class ScheduleError(ValueError):
    """Raised when a program, band or slot cannot be decoded."""


def normalize_day(day: Any) -> str:
    """Return the short day key (``mon`` … ``sun``) for ``day``."""
    text = str(day).strip().lower()
    if text in DAY_ALIASES:
        return DAY_ALIASES[text]
    if text in DAY_NUMBERS:
        return DAY_NUMBERS[text]
    raise ScheduleError(f"unknown day: {day!r} (use mon…sun or a name)")


def normalize_season(season: Any) -> str:
    """Return ``winter`` or ``summer``."""
    text = str(season).strip().lower()
    if text in SEASONS:
        return text
    raise ScheduleError(f"unknown season: {season!r} (use winter or summer)")


def device_slot(day: Any) -> str:
    """Return the cloud slot name (``day1`` … ``day7`` or ``jolly``) for ``day``."""
    text = str(day).strip().lower()
    if text == "jolly":
        return "jolly"
    return DEVICE_SLOTS[normalize_day(text)]


# --------------------------------------------------------------------- encoding
def decode_profile(profile: str) -> list[int]:
    """Decode a 48 character hex day program into 96 quarter levels."""
    if not isinstance(profile, str):
        raise ScheduleError(f"day program must be a string, got {type(profile).__name__}")
    text = profile.strip().upper()
    if len(text) != PROFILE_LENGTH:
        raise ScheduleError(
            f"day program must be {PROFILE_LENGTH} hex characters, got {len(text)}"
        )
    try:
        data = bytes.fromhex(text)
    except ValueError as err:
        raise ScheduleError(f"day program is not valid hex: {profile!r}") from err
    levels: list[int] = []
    for byte in data:
        for shift in (6, 4, 2, 0):
            levels.append((byte >> shift) & 0b11)
    return levels


def encode_profile(levels: Sequence[int]) -> str:
    """Encode 96 quarter levels into the 48 character hex day program."""
    values = list(levels)
    if len(values) != QUARTERS_PER_DAY:
        raise ScheduleError(
            f"a day program needs {QUARTERS_PER_DAY} quarters, got {len(values)}"
        )
    out = bytearray()
    for index in range(0, QUARTERS_PER_DAY, QUARTERS_PER_HOUR):
        byte = 0
        for level in values[index : index + QUARTERS_PER_HOUR]:
            byte = (byte << 2) | _check_level(level)
        out.append(byte)
    return out.hex().upper()


def _check_level(level: Any) -> int:
    try:
        value = int(level)
    except (TypeError, ValueError) as err:
        raise ScheduleError(f"invalid level: {level!r}") from err
    if value not in LEVELS:
        raise ScheduleError(f"level must be 0…3 (T0…T3), got {level!r}")
    return value


def _check_quarter(quarter: int) -> int:
    if not 0 <= quarter <= QUARTERS_PER_DAY:
        raise ScheduleError(f"quarter must be 0…{QUARTERS_PER_DAY}, got {quarter}")
    return quarter


# ------------------------------------------------------------------------ times
def parse_time(value: Any) -> int:
    """Return the quarter index of ``"21:00"`` (``"24:00"`` is the day end)."""
    text = str(value).strip()
    if not text:
        raise ScheduleError("time is empty")
    if ":" not in text:
        text = f"{text}:00"
    hours, _, minutes = text.partition(":")
    try:
        hour, minute = int(hours), int(minutes.lstrip("0") or 0)
    except ValueError as err:
        raise ScheduleError(f"invalid time: {value!r} (use HH:MM)") from err
    if hour == HOURS_PER_DAY and minute == 0:
        return QUARTERS_PER_DAY
    if not (0 <= hour < HOURS_PER_DAY):
        raise ScheduleError(f"hour out of range in {value!r} (0…23, or 24:00)")
    if not (0 <= minute < 60):
        raise ScheduleError(f"minute out of range in {value!r}")
    if minute % MINUTES_PER_QUARTER:
        raise ScheduleError(
            f"time {value!r} is not on a {MINUTES_PER_QUARTER} minute boundary"
        )
    return hour * QUARTERS_PER_HOUR + minute // MINUTES_PER_QUARTER


def format_time(quarter: int) -> str:
    """Return ``"21:15"`` for a quarter index."""
    _check_quarter(quarter)
    hour, rest = divmod(quarter, QUARTERS_PER_HOUR)
    return f"{hour:02d}:{rest * MINUTES_PER_QUARTER:02d}"


# ------------------------------------------------------------------------ bands
def level_from(value: Any) -> int:
    """Accept ``2``, ``"2"`` or ``"t2"`` and return the slot value."""
    text = str(value).strip().lower()
    if text.startswith("t") and text[1:].isdigit():
        text = text[1:]
    if text in ("off", "antifreeze", "t0"):
        return LEVEL_OFF
    try:
        return _check_level(int(text))
    except ScheduleError:
        raise
    except (TypeError, ValueError) as err:
        raise ScheduleError(f"invalid level: {value!r}") from err


def normalize_band(band: dict[str, Any]) -> tuple[int, int, int]:
    """Return ``(start_quarter, end_quarter, level)`` for one band."""
    if not isinstance(band, dict):
        raise ScheduleError(f"a band must be an object, got {type(band).__name__}")
    try:
        start = parse_time(band["start"])
        end = parse_time(band["end"])
        level = level_from(band["level"])
    except KeyError as err:
        raise ScheduleError(f"band is missing {err.args[0]!r}") from err
    if end <= start:
        raise ScheduleError(
            f"band {format_time(start)}–{format_time(end)} ends before it starts"
        )
    return start, end, level


def levels_from_bands(
    bands: Iterable[dict[str, Any]], *, default_level: int = LEVEL_OFF
) -> list[int]:
    """Build a full day program from a list of bands.

    Quarters not covered by any band get ``default_level``; overlapping bands win
    in the order they are given, so a later band can carve a hole in an earlier
    one.
    """
    levels = [_check_level(default_level)] * QUARTERS_PER_DAY
    for band in bands:
        start, end, level = normalize_band(band)
        levels[start:end] = [level] * (end - start)
    return levels


def apply_bands(
    levels: Sequence[int], bands: Iterable[dict[str, Any]]
) -> list[int]:
    """Overlay ``bands`` onto an existing day program."""
    values = _check_levels(levels)
    for band in bands:
        start, end, level = normalize_band(band)
        values[start:end] = [level] * (end - start)
    return values


def bands_from_levels(
    levels: Sequence[int], *, include_off: bool = False
) -> list[dict[str, Any]]:
    """Collapse a day program into ``{start, end, level}`` bands.

    Level 0 runs are dropped unless ``include_off`` is set, so the result reads
    like "T2 from 21:00 to 23:00" instead of listing every idle stretch.
    """
    values = _check_levels(levels)
    bands: list[dict[str, Any]] = []
    start = 0
    for index in range(1, QUARTERS_PER_DAY + 1):
        if index == QUARTERS_PER_DAY or values[index] != values[start]:
            level = values[start]
            if level or include_off:
                bands.append(
                    {
                        "start": format_time(start),
                        "end": format_time(index),
                        "level": level,
                    }
                )
            start = index
    return bands


def _check_levels(levels: Sequence[int]) -> list[int]:
    values = list(levels)
    if len(values) != QUARTERS_PER_DAY:
        raise ScheduleError(
            f"a day program needs {QUARTERS_PER_DAY} quarters, got {len(values)}"
        )
    return [_check_level(level) for level in values]


def summary(levels: Sequence[int]) -> str:
    """Human readable one-liner, used for the sensor state."""
    bands = bands_from_levels(levels)
    if not bands:
        return "off all day"
    return ", ".join(
        f"T{band['level']} {band['start']}–{band['end']}" for band in bands
    )


def active_level(levels: Sequence[int], quarter: int) -> int:
    """Level in force at ``quarter`` of the day."""
    _check_quarter(quarter)
    if quarter == QUARTERS_PER_DAY:
        return levels[-1]
    return _check_level(levels[quarter])
