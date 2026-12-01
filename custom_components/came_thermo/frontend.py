"""Serve and register the Lovelace card that ships with the integration.

The card is a plain ES module inside this folder. It is exposed two ways:

* ``hass.http.async_register_static_paths`` serves it from
  ``/<domain>/came-thermo-schedule-card.js``;
* ``frontend.add_extra_js_url`` asks the frontend to load that module on every
  page, so there is no manual "add resource" step.

The module registers itself in ``window.customCards``, which is what puts it in
the card picker ("Add card" → CAME Thermostat schedule).
"""
from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.core import HomeAssistant

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

CARD_FILENAME = "came-thermo-schedule-card.js"
CARD_URL_PATH = f"/{DOMAIN}/{CARD_FILENAME}"
_DATA_STATIC = f"{DOMAIN}_card_static"
_DATA_MODULE = f"{DOMAIN}_card_module"
_DATA_PENDING = f"{DOMAIN}_card_pending"


async def async_register_card(hass: HomeAssistant) -> None:
    """Serve the card and make the frontend load it (idempotent)."""
    path = Path(__file__).parent / "frontend" / CARD_FILENAME
    if not path.is_file():  # pragma: no cover - broken installation
        _LOGGER.warning("Schedule card missing at %s", path)
        return

    if not hass.data.get(_DATA_STATIC):
        from homeassistant.components.http import StaticPathConfig

        await hass.http.async_register_static_paths(
            [StaticPathConfig(CARD_URL_PATH, str(path), cache_headers=False)]
        )
        hass.data[_DATA_STATIC] = True

    if hass.data.get(_DATA_MODULE):
        return
    if "frontend" in hass.config.components:
        await _async_add_module(hass)
        return

    # `default_config` loads the frontend early, but the integration can also be
    # added before that: inject the module as soon as Home Assistant starts.
    if hass.data.get(_DATA_PENDING):
        return
    from homeassistant.helpers.start import async_at_started

    hass.data[_DATA_PENDING] = True
    async_at_started(hass, _async_add_module)


async def _async_add_module(hass: HomeAssistant) -> None:
    """Ask the frontend to load the card module."""
    if "frontend" not in hass.config.components:  # pragma: no cover - headless
        return
    from homeassistant.components.frontend import add_extra_js_url
    from homeassistant.loader import async_get_integration

    if hass.data.get(_DATA_MODULE):
        return
    integration = await async_get_integration(hass, DOMAIN)
    add_extra_js_url(hass, f"{CARD_URL_PATH}?v={integration.version}")
    hass.data[_DATA_MODULE] = True
    _LOGGER.debug("Schedule card injected from %s", CARD_URL_PATH)
