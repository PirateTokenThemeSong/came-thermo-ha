# Internal: the CAME THermo Android app

The weekly program encoding in [`api.md`](api.md) was not guessed: it was read
out of the official app. This page records what the app contains, how it was
unpacked, and where each fact came from, so the next person can re-check it
against a newer release instead of starting over.

## What the package is

`THermo_1.7.16_APKPure.xapk` (`com.came.thermo`, version code 350) is a
**Qt 5 / QML** application, not a Java one:

| Piece | What it holds |
| --- | --- |
| `com.came.thermo.apk` | `classes.dex` is only the Qt loader; `assets/android_rcc_bundle.rcc` is the compiled Qt resource bundle (QML of the Qt frameworks, Qt translations) |
| `config.arm64_v8a.apk` | the native libraries, above all `libTHermo_arm64-v8a.so` (~12 MB): all of the app logic, the compiled QML and a good part of the QML **source** |
| `config.xxhdpi.apk` | density split, nothing interesting |

All the interesting strings are ASCII/UTF-16 inside `libTHermo…so`, so
`strings`, a couple of `zlib` blobs and an aarch64 disassembler are enough — no
Frida, no rooted phone.

## Unpacking

```bash
unzip -o THermo_1.7.16_APKPure.xapk -d xapk
unzip -o xapk/config.arm64_v8a.apk 'lib/arm64-v8a/libTHermo_*' -d libs
strings -n 4 libs/lib/arm64-v8a/libTHermo_arm64-v8a.so > so.strings
```

Three useful tricks:

- **QML source is partly embedded as plain text.** Grep `so.strings` for
  `import QtQuick`: whole wizard pages come out verbatim, comments included
  (`// 1 means "T1"` is what pinned the level mapping).
- **The compiled QV4 units keep their name table as UTF-16.** Decoding the
  `.so` as UTF-16LE and splitting on NULs gives the property names of each QML
  file (`sector1`, `outerRadius`, `sweepAngle`, `profileUpdated`, …) which is
  how the dial anatomy below was reconstructed.
- **Symbols are not stripped.** `thermo::…`, `thCloudComm::…`, `ThDataObject::…`
  are all in `.symtab`, so a `pyelftools` + `capstone` script can disassemble a
  single function by name. The PLT stubs resolve through `.rela.plt`, which
  names the Qt function each call lands in (`QByteArray::toHex`,
  `QJsonObject::insert`, `strtol`, …).

## The dial: `widgets/FlowerView.qml`

The circular schedule card the app shows for a day is `FlowerView`, and its
zoomed-in quarter view is `FlowerViewQuarter` (used together with `BarsView` and
the `Sector` component in `components/`). Recovered structure:

- a `PathView` (`temperatureSectorPathView`) whose model is the day program;
- each delegate draws a `Sector` for **T1, T2 and T3** (`sector1`, `sector2`,
  `sector3`) as concentric rings between `innerRadius` and `outerRadius` with
  `startAngle` / `spanAngle`;
- an outer `Rectangle` ring (`ringOutside`), an inner one (`ringInside`), a
  second `PathView` (`hourPathView`) with the hour labels and `selectSlot(idx)`,
  `quarterSelectSlot()` in the quarter view, `snapMode: SnapToItem`;
- a zoom icon toggles between the hour dial and the quarter dial;
- the host page (`components/HomeThermoProfilesFrame.qml`) adds the day tabs
  (`mon` … `sun`), a `Jolly` tab, a "copy profile to…" dialog and the save flow,
  which calls `cloudComm.thermoSetDayProfile(...)` over Wi-Fi or
  `bleComm.setAllDaysProfileCommand(...)` over Bluetooth.

So the "circle card" is: **24 hour sectors, one per hour, three concentric level
rings, hour labels inside the dial and a quarter-hour detail view.**
`custom_components/came_thermo/frontend/came-thermo-schedule-card.js` re-implements it for Lovelace.

### What it looks like, measured

The geometry and the palette below were measured pixel by pixel on the official
screenshots of the app (Play Store listing of `com.came.thermo`), by fitting a
circle to the dial and sampling colours in polar coordinates. Everything is a
fraction of the outer dial radius.

| Element | Value |
| --- | --- |
| Background | `#113145` |
| Grid lines | `#4C5F6A` |
| Hour numbers | `#899CA6`, upright, at `0.505 R`, `0` at the top, clockwise |
| Grid circles | `0.44, 0.505, 0.573, 0.637, 0.71, 0.772, 0.843, 0.905, 0.978` R |
| Hour spokes | 24, from `0.44 R` to `0.978 R` |
| T1 arc | radius `0.58–0.71 R`, `#6EE9B0` |
| T2 arc | radius `0.76–0.885 R`, `#FBE74D` |
| T3 arc | radius `0.885–1.005 R`, `#ED742E` |
| T0 (antifreeze) | not drawn on the dial; legend only, `#8F8F8F` |
| Centre | day name (uppercase, white), `‹ ›` chevrons at `±0.36 R`, "copy" below |

So the level is encoded by the **radius** of the filled cell, not by stacking: an
hour at T2 only fills the middle band, an hour at T0 fills nothing and the grid
shows through. The fill is butt-ended on the hour spokes and the **grid is drawn
on top**, so a run of hours in the same level reads as a row of cells cut by the
spokes. The quarter view uses the same three bands with one short cell per 15
minutes.

The card snaps the measured band edges onto its own grid circles
(`0.58/0.72/0.86/1.0` on `0.44…1.0` step `0.07`) instead of using the raw
measured values, so a filled slot covers exactly one cell.

## The wire format, and where it comes from

| Fact | Evidence in `libTHermo…so` |
| --- | --- |
| Day program = 48 hex chars, 24 bytes | `ThDataObject::convertProfileToString(char*, char*, u8, u8)`: reads 24 bytes at `+8`, emits two uppercase hex digits each, NUL-terminates at 48 |
| 2 bits per slot, 96 slots, MSB first | `ThDataObject::convertStringToProfile`: `strtol(…, 16)` per 2 characters, then splits the byte with `(b>>6)&3, (b>>4)&3, (b>>2)&3, b&3` into a 96 entry quarter array; `ThDataObject::FindMaxQuarterOfHour(u8)` does the same split |
| 15 minute granularity | `thermo::dayProfileGenerationFromTimeTable(QList<QVariant>)` divides band minutes by 15 (magic `0x88888889`, `asr #3`) to get the quarter index |
| Band input `[startH, startM, endH, endM, level]` | the same function pops `QVariantList`s of 5 ints and compares `startH <= endH`, clamping the level with `&3` |
| Level 1 = T1, 2 = T2, 3 = T3 | QML source of the chrono wizard, e.g. `timeTable.push([hMin, mMin, hLimit, mLimit, 1]); // 1 means "T1"` |
| Level 0 = T0 (off / frost) | `components/HomeThermoImpostazioni.qml` exposes `levelT0 … levelT3`; the state carries `winter.T0` alongside `T1..T3` |
| Keys `winter.day1 … day7`, `jolly` | field names in `.rodata` (`winter.T0`, `winter.day1`, …) and `createDayProfileMetric`: key = `"jolly"` when the day index is 7, otherwise `"day" + QString::number(index + 1)` |
| Payload goes to `/control/` | `thCloudComm::thermoSetControlMetric` builds the URL from the literal `/control/`; `thermoSetDayProfile` wraps `{"<season>": {"<dayN>": "<hex>"}}` and sends it with the request name `ThermoSetDayProfile` |
| Auxiliary timer uses the same encoding | `set_timer`, `timer.day1 … day7`, `thermoSetAuxRelayProfile`, `widgets/AuxTimerView.qml` |
| Hosts and OAuth paths | `api.cameconnect.net:443`, `thermo.cameconnect.net:8443`, `/api/oauth/token`, `/api/oauth/auth-code`, `/api/users/username/` |

Not settled yet: **which weekday is `day1`**. The app maps its Monday-first
list through `dayNumberFromEnToIt()`, whose body is compiled only. The
integration therefore assumes `day1 = Monday` and says so in
[`api.md`](api.md); a live device with a different program on two days settles
it in one read.

## Re-checking a newer release

```bash
strings -n 4 libTHermo_arm64-v8a.so | grep -E "day[1-7]|set_timer|/control/"
python tools/came_probe.py schedule <keycode>   # decode what the device stores
```

If a release changes the encoding, `tests/test_schedule.py` and
`tools/check_card.mjs` are the two places that hard-code the format.
