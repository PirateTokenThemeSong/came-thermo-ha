"""Services of the CAME thermostat integration.

Only the weekly program needs a service: everything else is an entity. The
services are thin wrappers that resolve the thermostat, validate the bands with
:mod:`schedule` and push the payload through the coordinator.
"""
from __future__ import annotations

import logging
from typing import Any

import voluptuous as vol

from homeassistant.const import ATTR_DEVICE_ID, ATTR_ENTITY_ID
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er

from . import schedule as sched
from .const import DOMAIN, SEASON_SUMMER, SEASON_WINTER
from .coordinator import CameThermoCoordinator

_LOGGER = logging.getLogger(__name__)

SERVICE_SET_SCHEDULE = "set_schedule"
SERVICE_SET_DAY_PROFILE = "set_day_profile"

ATTR_KEYCODE = "keycode"
ATTR_SEASON = "season"
ATTR_DAYS = "days"
ATTR_BANDS = "bands"
ATTR_MODE = "mode"
ATTR_DAY = "day"
ATTR_PROFILE = "profile"

MODE_REPLACE = "replace"
MODE_OVERLAY = "overlay"

BAND_SCHEMA = vol.Schema(
    {
        vol.Required("start"): vol.Any(str, int),
        vol.Required("end"): vol.Any(str, int),
        vol.Required("level"): vol.Any(str, int),
    }
)

SET_SCHEDULE_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_ENTITY_ID): vol.Any(str, [str]),
        vol.Optional(ATTR_DEVICE_ID): vol.Any(str, [str]),
        vol.Optional(ATTR_KEYCODE): str,
        vol.Optional(ATTR_SEASON): vol.In([SEASON_WINTER, SEASON_SUMMER]),
        vol.Optional(ATTR_DAYS): vol.Any(str, [str]),
        vol.Required(ATTR_BANDS): vol.All(list, [BAND_SCHEMA]),
        vol.Optional(ATTR_MODE, default=MODE_REPLACE): vol.In(
            [MODE_REPLACE, MODE_OVERLAY]
        ),
    }
)

SET_DAY_PROFILE_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_ENTITY_ID): vol.Any(str, [str]),
        vol.Optional(ATTR_DEVICE_ID): vol.Any(str, [str]),
        vol.Optional(ATTR_KEYCODE): str,
        vol.Optional(ATTR_SEASON): vol.In([SEASON_WINTER, SEASON_SUMMER]),
        vol.Required(ATTR_DAY): vol.Any(str, int),
        vol.Required(ATTR_PROFILE): str,
    }
)


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register the integration services once per Home Assistant instance."""
    if hass.services.has_service(DOMAIN, SERVICE_SET_SCHEDULE):
        return

    async def _async_set_schedule(call: ServiceCall) -> None:
        coordinator, keycode = _resolve(hass, call)
        season = call.data.get(ATTR_SEASON) or coordinator.active_season(keycode)
        days = _days(call.data.get(ATTR_DAYS))
        mode = call.data.get(ATTR_MODE, MODE_REPLACE)

        try:
            bands = list(call.data[ATTR_BANDS])
        except (TypeError, KeyError) as err:  # pragma: no cover - schema guarded
            raise HomeAssistantError(f"invalid bands: {err}") from err

        programs: dict[str, str] = {}
        current = coordinator.schedule_for(keycode).get(season, {})
        for day in days:
            levels: list[int] | None = None
            if mode == MODE_OVERLAY:
                stored = current.get(sched.DEVICE_SLOTS.get(day, ""))
                if isinstance(stored, str):
                    levels = sched.decode_profile(stored)
            try:
                if levels is None:
                    levels = sched.levels_from_bands(bands)
                else:
                    levels = sched.apply_bands(levels, bands)
                programs[day] = sched.encode_profile(levels)
            except sched.ScheduleError as err:
                raise HomeAssistantError(f"{day}: {err}") from err

        await _async_write(coordinator, keycode, season, programs)

    async def _async_set_day_profile(call: ServiceCall) -> None:
        coordinator, keycode = _resolve(hass, call)
        season = call.data.get(ATTR_SEASON) or coordinator.active_season(keycode)
        day = sched.normalize_day(call.data[ATTR_DAY])
        try:
            levels = sched.decode_profile(call.data[ATTR_PROFILE])
        except sched.ScheduleError as err:
            raise HomeAssistantError(str(err)) from err
        await _async_write(
            coordinator, keycode, season, {day: sched.encode_profile(levels)}
        )

    hass.services.async_register(
        DOMAIN, SERVICE_SET_SCHEDULE, _async_set_schedule, schema=SET_SCHEDULE_SCHEMA
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_DAY_PROFILE,
        _async_set_day_profile,
        schema=SET_DAY_PROFILE_SCHEMA,
    )


async def _async_write(
    coordinator: CameThermoCoordinator,
    keycode: str,
    season: str,
    programs: dict[str, str],
) -> None:
    """Push the programs and log what was written."""
    _LOGGER.debug(
        "Writing %s program for %s: %s", season, keycode, sorted(programs)
    )
    await coordinator.async_set_day_programs(keycode, season, programs)


def _days(value: Any) -> list[str]:
    """Normalise the ``days`` argument, ``all`` meaning the seven weekdays."""
    if value is None:
        return list(sched.DAYS)
    raw = value if isinstance(value, (list, tuple)) else [value]
    days: list[str] = []
    for item in raw:
        text = str(item).strip().lower()
        if text in ("all", "week", "everyday", "ogni"):
            days.extend(sched.DAYS)
            continue
        if text in ("weekend",):
            days.extend(["sat", "sun"])
            continue
        if text in ("workday", "weekdays", "feriali"):
            days.extend(sched.DAYS[:5])
            continue
        try:
            days.append(sched.normalize_day(item))
        except sched.ScheduleError as err:
            raise HomeAssistantError(str(err)) from err
    # De-duplicate while keeping the order.
    return list(dict.fromkeys(days))


def _resolve(
    hass: HomeAssistant, call: ServiceCall
) -> tuple[CameThermoCoordinator, str]:
    """Find the coordinator and keycode the service call targets."""
    coordinators: dict[str, CameThermoCoordinator] = hass.data.get(DOMAIN, {})
    if not coordinators:
        raise HomeAssistantError("no CAME thermostat is configured")

    keycode = call.data.get(ATTR_KEYCODE)
    if keycode:
        for coordinator in coordinators.values():
            if keycode in coordinator.data:
                return coordinator, keycode
        raise HomeAssistantError(f"unknown thermostat: {keycode}")

    device_ids = call.data.get(ATTR_DEVICE_ID)
    if device_ids:
        first = device_ids[0] if isinstance(device_ids, list) else device_ids
        device = dr.async_get(hass).async_get(first)
        if device is not None:
            for identifier in device.identifiers:
                if identifier[0] == DOMAIN:
                    for coordinator in coordinators.values():
                        if identifier[1] in coordinator.data:
                            return coordinator, identifier[1]
        raise HomeAssistantError(f"device {first} is not a CAME thermostat")

    entity_ids = call.data.get(ATTR_ENTITY_ID)
    if entity_ids:
        first = entity_ids[0] if isinstance(entity_ids, list) else entity_ids
        entry = er.async_get(hass).async_get(first)
        if entry is not None:
            if entry.device_id:
                device = dr.async_get(hass).async_get(entry.device_id)
                for identifier in (device.identifiers if device else ()):
                    if identifier[0] == DOMAIN:
                        for coordinator in coordinators.values():
                            if identifier[1] in coordinator.data:
                                return coordinator, identifier[1]
            for coordinator in coordinators.values():
                for candidate in coordinator.data:
                    if entry.unique_id.split("_")[2:3] == [candidate]:
                        return coordinator, candidate
        raise HomeAssistantError(f"entity {first} is not a CAME thermostat")

    if len(coordinators) == 1:
        coordinator = next(iter(coordinators.values()))
        if len(coordinator.data) == 1:
            return coordinator, next(iter(coordinator.data))

    raise HomeAssistantError(
        "target the thermostat with entity_id, device_id or keycode"
    )
