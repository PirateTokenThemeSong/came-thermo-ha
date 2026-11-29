# The schedule card

`came-thermo-schedule-card` is a Lovelace card that draws the weekly program of
the thermostat as a 24 hour ring — the same idea as the circular "flower" dial
in the CAME app — and lets you edit it:

- one sector per **quarter hour**, three concentric rings (**T1** inner, **T2**
  middle, **T3** outer), hour labels around the middle;
- tap a day tab, then **drag on the dial** to paint the selected level;
- or type a band: `21:00 → 23:00`, level `T2`, **Add band**;
- **Clear day**, **Copy to all days**, **Reset** and **Save**.

Everything is written with the `came_thermo.set_schedule` service, so the same
thing is available to automations and scripts (see
[Entities and usage](entities.md#weekly-program)).

## Install

The card is a single file, `www/came-thermo-schedule-card.js`, shipped in this
repository. It has no build step and no dependency.

```powershell
# copy the file next to your Home Assistant configuration
New-Item -ItemType Directory -Force config\www | Out-Null
Copy-Item www\came-thermo-schedule-card.js config\www\
```

Then register it as a dashboard resource (Settings → Dashboards → ⋮ →
Resources → Add resource):

```yaml
url: /local/came-thermo-schedule-card.js
type: module
```

With HACS the file lands in `config/www/` as well; the resource has to be added
once by hand because it is not part of the integration.

## Configure

```yaml
type: custom:came-thermo-schedule-card
entity: sensor.casa_weekly_schedule
title: Programma settimanale   # optional
season: winter                 # optional, default: the season in force
```

`entity` is the **Weekly schedule** sensor of the thermostat
(`sensor.<device>_weekly_schedule`). It carries the raw programs and the decoded
bands, so the card works without touching the cloud itself.

## Colours

The rings use theme variables, overridable in the card or in your theme:

```yaml
--ctr-color-t1: #4a9edb   # T1
--ctr-color-t2: #f0a13c   # T2
--ctr-color-t3: #e2564d   # T3
--ctr-color-idle: rgba(255, 255, 255, 0.12)
```

Level `T0` is "off / frost protection" and is drawn as an idle ring.

## Good to know

- The thermostat stores the program **per season**; the chips at the top switch
  between `Winter` and `Summer`. The device only follows the program of the
  season in force, and only while its mode is `auto`.
- Times are on 15 minute boundaries — that is the granularity of the device.
- Saving one day sends one service call; days that share the same bands are
  grouped, so "copy to all days" is a single write.
- Writes are re-read by the integration: if the card snaps back to what it was,
  the device rejected the program. See
  [Troubleshooting](troubleshooting.md#the-weekly-program-does-not-stick).
- Which weekday is the thermostat's `day1` is assumed to be Monday. If the
  program lands on the wrong day, that is the reason — see
  [the API notes](internal/api.md#weekly-program-schedule-profiles).
