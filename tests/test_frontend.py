"""The schedule card ships with the integration and is served by it."""
from __future__ import annotations

from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

from custom_components.came_thermo import frontend as card_frontend


def test_card_file_ships_with_the_integration() -> None:
    path = (
        Path(card_frontend.__file__).parent
        / "frontend"
        / card_frontend.CARD_FILENAME
    )
    assert path.is_file()
    source = path.read_text(encoding="utf8")
    # The element, the card picker entry and the visual editor the "+" flow uses.
    assert 'customElements.define("came-thermo-schedule-card"' in source
    assert "window.customCards.push" in source
    assert "getConfigElement" in source


async def test_card_is_served_once(hass: HomeAssistant, monkeypatch) -> None:
    assert await async_setup_component(hass, "http", {})
    calls: list[list] = []

    async def fake_register(configs):
        calls.append(list(configs))

    monkeypatch.setattr(hass.http, "async_register_static_paths", fake_register)

    await card_frontend.async_register_card(hass)
    await card_frontend.async_register_card(hass)

    assert len(calls) == 1
    config = calls[0][0]
    assert config.url_path == card_frontend.CARD_URL_PATH
    assert config.path.endswith(card_frontend.CARD_FILENAME)
    assert config.cache_headers is False
