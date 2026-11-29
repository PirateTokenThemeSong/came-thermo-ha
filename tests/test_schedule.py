"""Tests for the weekly program (schedule) encoding helpers."""
from __future__ import annotations

import pytest

from custom_components.came_thermo import schedule as sched


def test_profile_length_and_round_trip():
    levels = [0] * sched.QUARTERS_PER_DAY
    profile = sched.encode_profile(levels)
    assert len(profile) == 48
    assert profile == "0" * 48
    assert sched.decode_profile(profile) == levels


def test_each_quarter_is_two_bits_msb_first():
    levels = [0] * sched.QUARTERS_PER_DAY
    levels[0] = 3  # first quarter  -> bits 6-7 of the first byte
    levels[1] = 2
    levels[2] = 1
    levels[3] = 0
    assert sched.encode_profile(levels)[:2] == "E4"


def test_full_day_t1_is_all_55():
    levels = [sched.LEVEL_T1] * sched.QUARTERS_PER_DAY
    assert sched.encode_profile(levels) == "55" * 24


def test_full_day_t3_is_all_ff():
    levels = [sched.LEVEL_T3] * sched.QUARTERS_PER_DAY
    assert sched.encode_profile(levels) == "ff".upper() * 24


def test_decode_rejects_bad_input():
    with pytest.raises(sched.ScheduleError):
        sched.decode_profile("00")
    with pytest.raises(sched.ScheduleError):
        sched.decode_profile("zz" * 24)
    with pytest.raises(sched.ScheduleError):
        sched.decode_profile(123)  # type: ignore[arg-type]
    with pytest.raises(sched.ScheduleError):
        sched.encode_profile([0] * 95)
    with pytest.raises(sched.ScheduleError):
        sched.encode_profile([4] * sched.QUARTERS_PER_DAY)


def test_time_helpers():
    assert sched.parse_time("00:00") == 0
    assert sched.parse_time("21:00") == 84
    assert sched.parse_time("23:45") == 95
    assert sched.parse_time("24:00") == 96
    assert sched.parse_time("7") == 28
    assert sched.format_time(84) == "21:00"
    assert sched.format_time(96) == "24:00"
    for bad in ("25:00", "21:60", "21:07", "abc", ""):
        with pytest.raises(sched.ScheduleError):
            sched.parse_time(bad)


def test_bands_round_trip():
    bands = [
        {"start": "06:00", "end": "08:00", "level": 1},
        {"start": "21:00", "end": "23:00", "level": 2},
    ]
    levels = sched.levels_from_bands(bands)
    assert sched.format_time(levels.index(1)) == "06:00"
    assert sched.format_time(len(levels) - 1 - levels[::-1].index(2)) == "22:45"
    assert sched.bands_from_levels(levels) == bands


def test_band_report_includes_off_when_asked():
    levels = sched.levels_from_bands([{"start": "09:00", "end": "10:00", "level": 3}])
    assert [band["level"] for band in sched.bands_from_levels(levels)] == [3]
    assert [band["level"] for band in sched.bands_from_levels(levels, include_off=True)] == [
        0,
        3,
        0,
    ]


def test_overlapping_bands_last_one_wins():
    levels = sched.levels_from_bands(
        [
            {"start": "18:00", "end": "23:00", "level": 2},
            {"start": "19:00", "end": "20:00", "level": 3},
        ]
    )
    assert sched.summary(levels) == "T2 18:00–19:00, T3 19:00–20:00, T2 20:00–23:00"


def test_apply_bands_keeps_the_rest_of_the_day():
    levels = sched.levels_from_bands([{"start": "00:00", "end": "06:00", "level": 1}])
    updated = sched.apply_bands(levels, [{"start": "22:00", "end": "23:00", "level": 3}])
    assert "T1 00:00–06:00" in sched.summary(updated)
    assert "T3 22:00–23:00" in sched.summary(updated)


@pytest.mark.parametrize(
    "band",
    [
        {"start": "23:00", "end": "21:00", "level": 2},
        {"start": "21:00", "end": "21:00", "level": 2},
        {"start": "21:07", "end": "22:00", "level": 2},
        {"start": "21:00", "level": 2},
        {"start": "21:00", "end": "22:00", "level": 9},
        "21:00-22:00",
    ],
)
def test_normalize_band_rejects_bad_bands(band):
    with pytest.raises(sched.ScheduleError):
        sched.normalize_band(band)


def test_level_aliases():
    assert sched.level_from("T2") == 2
    assert sched.level_from("t0") == 0
    assert sched.level_from("off") == 0
    assert sched.level_from(3) == 3
    with pytest.raises(sched.ScheduleError):
        sched.level_from("T5")


def test_day_and_season_normalization():
    assert sched.normalize_day("Monday") == "mon"
    assert sched.normalize_day("lunedì") == "mon"
    assert sched.normalize_day(1) == "mon"
    assert sched.normalize_day("SUN") == "sun"
    with pytest.raises(sched.ScheduleError):
        sched.normalize_day("funday")
    assert sched.normalize_season("Winter") == "winter"
    with pytest.raises(sched.ScheduleError):
        sched.normalize_season("autumn")


def test_summary_of_an_empty_day():
    assert sched.summary([0] * sched.QUARTERS_PER_DAY) == "off all day"


def test_active_level_lookup():
    levels = sched.levels_from_bands([{"start": "21:00", "end": "23:00", "level": 2}])
    assert sched.active_level(levels, sched.parse_time("20:45")) == 0
    assert sched.active_level(levels, sched.parse_time("21:00")) == 2
    assert sched.active_level(levels, sched.parse_time("23:00")) == 0
    assert sched.active_level(levels, 96) == 0
