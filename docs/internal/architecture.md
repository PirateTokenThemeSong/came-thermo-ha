# Internal: architecture

## Shape

```
came-thermo-ha/
  custom_components/came_thermo/
    __init__.py        config entry setup/unload, platform forwarding
    api.py             async cloud client: OAuth + thermostat REST + WS URL
    coordinator.py     polling, WebSocket listeners, push merging
    config_flow.py     user + device steps, options flow
    const.py           domain, platforms, modes, seasons, temperature limits
    schedule.py        weekly program encoding: 96 quarters <-> 48 hex chars, bands
    services.py        set_schedule / set_day_profile, target resolution
    frontend.py        serves the card and injects it in the frontend
    services.yaml      service descriptions for the UI
    helpers.py         as_float(), level normalization
    climate.py         the climate entity
    select.py          operating mode, season
    sensor.py          readable state + active-season levels
    number.py          setpoints, calibration, hysteresis, season levels
    binary_sensor.py   relay demand, cloud connectivity
    strings.json       source strings for the UI
    translations/      generated JSON translations
    manifest.json      domain, version, codeowners
  tests/               pytest + pytest-homeassistant-custom-component
  tools/               reverse-engineering and live-check scripts
    frontend/          the Lovelace card (plain ES module, no build)
  assets/              integration icon
  docs/                user docs; docs/internal/ for this
```

One config entry per thermostat. Everything hangs off the entry id in
`hass.data[DOMAIN][entry.entry_id]`.

## Runtime flow

1. `async_setup_entry` builds a `CameThermoCoordinator` from the entry
   credentials and the options' poll interval.
2. `async_config_entry_first_refresh()` logs in, lists the devices and reads the
   state of every thermostat on the account.
3. The platforms are forwarded (`binary_sensor`, `climate`, `number`, `select`,
   `sensor`). Each platform adds one entity set per keycode in
   `coordinator.data`.
4. `coordinator.async_start_streams()` opens one WebSocket listener per online
   thermostat.
5. Every entity subscribes to `device_signal(keycode)` and re-writes its state
   when a push arrives.
6. Unloading cancels the listeners, unloads the platforms and drops the
   coordinator.

Options changes trigger `async_reload` through the entry update listener.

## Coordinator

`CameThermoCoordinator` is a `DataUpdateCoordinator[dict[str, dict]]` keyed by
keycode.

- **Poll** (`_async_update_data`): `GET /v2/devices`, then `GET /devices/{k}`
  for each device, all inside a 30 s timeout. A device that fails to read is
  skipped, not fatal. After a successful poll the listeners are reconciled, so a
  thermostat that came back online gets a stream and one that went offline loses
  it.
- **Command** (`async_send_command`): `POST /control/…`, wait 2 s, then re-read
  that one device and publish it. The cloud acknowledges patches before they are
  applied, so the read-back is the actual source of truth.
- **WebSocket** (`_async_ws_loop`): one background task per keycode, guarded by
  `_ws_tasks`. Reconnects with exponential backoff (5 s → 300 s, reset to 5 s on
  success), 30 s heartbeat. Cancellation is cooperative through `_closing` and
  `task.cancel()`.
- **Weekly program** (`async_set_day_programs`): `{"winter": {"day1": "…"}}`
  through the same command path, so the write is read back like any other.
  `schedule_for()` and `active_season()` are the read side used by the sensor.
- **Push merge** (`_async_apply_push`): dotted keys (`winter.T2`) are merged into
  the matching sub-dict, flat keys replace the top-level value. A changed push
  stamps `updatedAt`, calls `async_set_updated_data` and fires the dispatcher
  signal. Unchanged frames are dropped.

State is mutated in place inside the cached dict and the dispatcher is the
notification path — entities never await the WebSocket.

## API client

`CameThermoAuth` owns the OAuth dance and the token cache (see
[the API notes](api.md#authentication)). `CameThermoApi._request` resolves a
token, sends the request, and retries once with a forced re-login on `401`.
Errors are split in two types: `CameAuthError` (bad credentials → config flow
shows `invalid_auth`) and `CameApiError` (everything else → `cannot_connect` /
`UpdateFailed`).

The OAuth client ID and secret come from the entry data first, then options.
They are never defaulted in code.

## Entity patterns

Every platform uses the same base shape:

- `_attr_has_entity_name = True`, so the entity ID is `<device>_<entity>` and
  the device is the thermostat.
- `unique_id = f"{DOMAIN}_{keycode}[_suffix]"`.
- `device_info` = `{(DOMAIN, keycode), MANUFACTURER, model, name, sw_version,
  hw_version}`; model/name come from the `_metadata` injected by discovery.
- `available` is `coordinator.last_update_success and bool(state)`.
- Writes go through `coordinator.async_send_command` and then write the HA state.

Only the climate entity interprets the device; the companion entities expose raw
fields. That keeps mapping quirks (`set_point_temp` masking, seasonal levels,
mode → HVAC) in one file.

### Climate mapping

- Season `off` / `antifreeze` → `HVACMode.OFF`, regardless of `mode`.
- `mode == off` → `HVACMode.OFF`; `mode == auto` → `HVACMode.AUTO`.
- Any other active mode → `HEAT`, or `COOL` when `current_season == summer`.
- `COOL` is only advertised when a `summer` config object exists.
- `hvac_action` is derived from `relay_status`.
- Setting a temperature in a schedule/programme mode also sends
  `set_mode: manual`; setting the auto band writes T1/T3 of the active season.
- Target temperature prefers `manual_temp` in manual modes, otherwise
  `set_point_temp` when it is above the minimum temperature.

## Weekly program

The thermostat stores one program per season; a day is a 48 character hex string
picking one of four levels (T0…T3) for each of the 96 quarter hours. All of that
knowledge lives in `schedule.py` (`decode_profile`, `encode_profile`,
`levels_from_bands`, `bands_from_levels`, `device_slot`) and the wire shape in
`api.day_programs_payload`; see [`api.md`](api.md#weekly-program-schedule-profiles)
and [`app-apk.md`](app-apk.md).

- `sensor.CameScheduleSensor` exposes the raw strings (`profiles` attributes)
  plus the decoded `bands` of the season in force, so a card needs no knowledge
  of the format.
- `services.py` resolves the target (entity → device → keycode), validates the
  bands (`ScheduleError` → `HomeAssistantError`) and writes one payload per
  group of days that share the same bands.
- `frontend/came-thermo-schedule-card.js` is the dial: it decodes `profiles` with the
  same bit layout, paints quarters locally and calls `came_thermo.set_schedule`
  on save. Its geometry and palette are the ones measured on the official app
  (see [`app-apk.md`](app-apk.md#what-it-looks-like-measured)), so it is a
  reproduction of CAME's own `FlowerView`, not a look-alike.
  `tools/check_card.mjs` asserts the JS helpers against the Python vectors and
  the measured constants.

## Services

`async_register_services` is called once from `async_setup_entry` and is
idempotent (`hass.services.has_service`). `async_register_card` does the same for
the frontend: it registers the static path `/<domain>/came-thermo-schedule-card.js`
(`cache_headers=False`) and hands the URL, versioned with the integration
version, to `frontend.add_extra_js_url`. That is what makes the card show up in
the "Add card" picker without any resource entry. Targets are resolved in this order:
`keycode`, `device_id`, `entity_id` (registry device, then the
`unique_id = came_thermo_<keycode>…` convention), and, when the account has a
single thermostat, nothing at all.

## Config flow

- `async_step_user`: username, password, client ID, client secret. A real login
  and device listing is required before continuing, so errors surface in the
  form (`invalid_auth`, `cannot_connect`, `missing_client`, `no_devices`).
- `async_step_device`: shown only when the account has more than one thermostat.
- Unique ID is the keycode, so the same device cannot be added twice.
- `CameThermoOptionsFlow`: poll interval and credential changes. New credentials
  are validated against the cloud before anything is written to the entry; the
  password field is optional and keeps the stored value when empty.
- UI text lives in `strings.json` and `translations/en.json`. The config flow
  description points users at `docs/getting-started.md` for the OAuth values.

## Conventions

- Standard library + Home Assistant helpers only; no extra `requirements` in
  `manifest.json`.
- Celsius everywhere; values round to one decimal (`as_float`) and levels are
  validated by `normalize_levels`.
- `iot_class: cloud_polling` in the manifest even though live updates come over
  a WebSocket.
- Debug logs are meant to be usable: login, poll, WS lifecycle and outgoing
  payloads are all logged at debug level.
