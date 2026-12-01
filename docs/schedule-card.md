# The schedule card

`came-thermo-schedule-card` draws the weekly program of the thermostat as a
circular dial modelled on the official CAME app — the `FlowerView` /
`FlowerViewQuarter` widgets, measured pixel by pixel from the app — and keeps it
deliberately simple: **one temperature, on or off**.

- a radar grid: 24 hour spokes, the numbers ring and the two state rings;
- the hour numbers `0…23` upright, **one per cell and centred in it**, `0` at the
  top, clockwise;
- **two rings of the same thickness**: the inner one is grey (**off**, `#8F8F8F`)
  and the outer one orange (**on**, T3 `#ED742E`), so every hour always shows its
  state. Every slot fills its whole grid cell and the grid is drawn on top, so
  the colour lines up with the spokes and circles instead of floating over them;
- the day name in the middle with `‹ ›` navigation and a **copy** action;
- a **15 min** toggle that zooms the cells to quarter hours, like the app's
  quarter view (`FlowerViewQuarter`).

The card writes **T3** for every "on" slot and **T0** (off) everywhere else, so
the program it saves is a plain on/off plan. If the thermostat already holds T1
or T2 slots — set with the phone app — those hours show as *on* and become T3
the next time you save.

Every cell of the radial is clickable:

- **tap an empty cell** → it switches **on** (T3);
- **tap a filled cell** → it switches **off** again;
- **drag** across cells → switches the whole sweep the way you started: from an
  empty cell it fills everything, from a filled cell it clears everything;
- hovering a cell shows its time and what a tap will do (`on → off`) in the
  middle of the dial.

Typing a plain band — `21:00 → 23:00`, **Add** — is still the quickest way to say
"on from 21:00 to 23:00, then off"; it writes T3 for that range.

**Copy a day:** tap `⧉ copy` in the middle of the dial and the card asks
`Copy Tue to …` with a picker — another weekday, `Mon – Fri`, `Sat + Sun` or
`all days` — plus a **Copy** button. The copy is local (the dial switches
immediately, **Save** enables): nothing reaches the thermostat until you save.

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
quarters: false                # optional, start in the 15 minute view
```

`entity` is the **Weekly schedule** sensor of the thermostat
(`sensor.<device>_weekly_schedule`). It carries the raw programs and the decoded
bands, so the card works without touching the cloud itself.

## Colours

The default palette is the one measured on the app. The card uses two of them —
the "on" colour (T3) and the grey for "off":

```yaml
type: custom:came-thermo-schedule-card
entity: sensor.casa_weekly_schedule
card_mod:
  style: |
    :host {
      --ctr-color-background: "#113145";  /* dial background (app navy) */
      --ctr-color-grid: "#4C5F6A";
      --ctr-color-label: "#899CA6";       /* the 0…23 numbers */
      --ctr-color-text: "#FFFFFF";
      --ctr-color-on: "#ED742E";          /* on ring */
      --ctr-color-off: "#8F8F8F";         /* off ring */
    }
```

The rings are the cells `0.58–0.79` (off) and `0.79–1.0` (on) of the dial
radius, on the grid circles `0.44, 0.58, 0.79, 1.0`; the numbers sit at `0.51`.
They are snapped onto the grid from the values measured on the app, so a filled
slot always covers exactly one cell and the two rings are the same size.

## Good to know

- The thermostat stores the program **per season**; the chips at the top switch
  between `Winter` and `Summer`. The device only follows the program of the
  season in force, and only while its mode is `auto`.
- Times are on 15 minute boundaries — that is the granularity of the device. The
  hour view shows an hour as on as soon as one of its quarters is on.
- Saving sends one service call per group of days sharing the same bands, so
  "copy to all days" is a single write.
- Writes are re-read by the integration: if the card snaps back to what it was,
  the device rejected the program. See
  [Troubleshooting](troubleshooting.md#the-weekly-program-does-not-stick).
- Which weekday is the thermostat's `day1` is assumed to be Monday. If the
  program lands on the wrong day, that is the reason — see
  [the API notes](internal/api.md#weekly-program-schedule-profiles).
