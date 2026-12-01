# The schedule card

`came-thermo-schedule-card` is a Lovelace card that draws the weekly program of
the thermostat as the **same circular dial as the official CAME app** — the
`FlowerView` / `FlowerViewQuarter` widgets, measured pixel by pixel from the app:

- a radar grid: 24 hour spokes and nine concentric circles;
- the hour numbers `0…23` upright inside the dial, `0` at the top, clockwise;
- one arc per level, each on its own radius: **T1 inner, T2 middle, T3 outer**,
  in the app's colours (mint `#6EE9B0`, yellow `#FBE74D`, orange `#ED742E`);
- the day name in the middle with `‹ ›` navigation and a **copy** action;
- idle hours draw nothing, so the grid shows through — exactly like the app;
- a **15 min** toggle that zooms the arcs to quarter hours, like the app's
  quarter view (`FlowerViewQuarter`).

Editing: tap a level in the list (T3 / T2 / T1 / Antifreeze) to pick the paint,
then tap or drag on the dial. Or type a plain band — `21:00 → 23:00`, `T2`,
**Add** — which is the quickest way to say "on from 21:00 to 23:00, then off".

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

The default palette is the one measured on the app. Every colour can be
overridden per card or in a theme:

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
      --ctr-color-t0: "#8F8F8F";          /* antifreeze */
      --ctr-color-t1: "#6EE9B0";
      --ctr-color-t2: "#FBE74D";
      --ctr-color-t3: "#ED742E";
    }
```

The band radii (as a fraction of the dial radius) are `T1 0.58–0.71`,
`T2 0.76–0.885`, `T3 0.885–1.005`; the grid circles are at
`0.44, 0.505, 0.573, 0.637, 0.71, 0.772, 0.843, 0.905, 0.978`. They are the
values measured on the app, so the dial lines up with what you see on the phone.

## Good to know

- The thermostat stores the program **per season**; the chips at the top switch
  between `Winter` and `Summer`. The device only follows the program of the
  season in force, and only while its mode is `auto`.
- Times are on 15 minute boundaries — that is the granularity of the device.
  The hour view shows the highest quarter of each hour, like the firmware does.
- Saving sends one service call per group of days sharing the same bands, so
  "copy to all days" is a single write.
- Writes are re-read by the integration: if the card snaps back to what it was,
  the device rejected the program. See
  [Troubleshooting](troubleshooting.md#the-weekly-program-does-not-stick).
- Which weekday is the thermostat's `day1` is assumed to be Monday. If the
  program lands on the wrong day, that is the reason — see
  [the API notes](internal/api.md#weekly-program-schedule-profiles).
