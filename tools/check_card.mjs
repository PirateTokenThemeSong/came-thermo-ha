/* Offline checks for www/came-thermo-schedule-card.js.
 *
 * The card is a browser module with no build step, so instead of pulling in a
 * test framework this script stubs the two globals it needs at import time and
 * exercises the pure helpers it publishes on ``window``.
 */
import { strict as assert } from "node:assert";

globalThis.HTMLElement = class {};
globalThis.customElements = { define() {} };
globalThis.window = globalThis;

const url = new URL("../www/came-thermo-schedule-card.js", import.meta.url);
await import(url.href);

const {
  decodeProfile,
  encodeProfile,
  bandsFromLevels,
  arcPath,
  programsFromProfiles,
  copyProgram,
  bandFromRadius,
  clickMode,
  sectorPath,
} = window.cameThermoSchedule;

// ---------------------------------------------------------------- the format
const empty = "0".repeat(48);
assert.deepEqual(decodeProfile(empty), new Array(96).fill(0));
assert.equal(encodeProfile(new Array(96).fill(0)), empty);
assert.equal(decodeProfile(empty).length, 96);

// Two bits per quarter hour, MSB first: 0x55 is one hour of T1, 0xaa T2, 0xff T3.
const hour = new Array(96).fill(0);
hour.fill(2, 84, 92); // 21:00 – 23:00
assert.equal(encodeProfile(hour).slice(42, 46), "AAAA");
assert.deepEqual(bandsFromLevels(hour), [
  { start: "21:00", end: "23:00", level: 2 },
]);
assert.deepEqual(decodeProfile(encodeProfile(hour)), hour);

// Mixed day round trip.
const mixed = new Array(96).fill(0);
mixed.fill(1, 24, 32); // 06:00 – 08:00 T1
mixed.fill(3, 72, 96); // 18:00 – 24:00 T3
assert.deepEqual(decodeProfile(encodeProfile(mixed)), mixed);
assert.deepEqual(bandsFromLevels(mixed), [
  { start: "06:00", end: "08:00", level: 1 },
  { start: "18:00", end: "24:00", level: 3 },
]);

// Malformed profiles degrade to "off" instead of throwing.
assert.deepEqual(decodeProfile("nope"), new Array(96).fill(0));
assert.deepEqual(decodeProfile(undefined), new Array(96).fill(0));

// ------------------------------------------- the profiles attribute contract
// The integration's sensor exposes day names; the device slots are accepted too.
const program = "0" * 36 + "AA" * 5 + "00"; // 18:00 – 23:00 T2
const byDay = programsFromProfiles({ winter: { fri: program } }, "winter");
assert.deepEqual(byDay.fri, decodeProfile(program), "day-name keys");
assert.equal(byDay.mon.filter(Boolean).length, 0, "missing days stay off");
const bySlot = programsFromProfiles({ winter: { day5: program } }, "winter");
assert.deepEqual(bySlot.fri, decodeProfile(program), "device-slot keys");
assert.deepEqual(
  programsFromProfiles({}, "summer").mon,
  new Array(96).fill(0),
  "a missing season is all off"
);

// ------------------------------------------------------------- copy a day
const source = decodeProfile("0" * 36 + "AA" * 5 + "00"); // 18:00 – 23:00 T2
const work = {
  mon: [...source],
  tue: new Array(96).fill(0),
  wed: new Array(96).fill(1),
  thu: new Array(96).fill(0),
  fri: new Array(96).fill(0),
  sat: new Array(96).fill(0),
  sun: new Array(96).fill(0),
};
copyProgram(work, "mon", ["tue", "fri"]);
assert.deepEqual(work.tue, source, "copied onto tue");
assert.deepEqual(work.fri, source, "copied onto fri");
assert.notEqual(work.tue, work.mon, "the copy is a separate array");
assert.deepEqual(work.mon, source, "the source is untouched");
assert.deepEqual(work.wed, new Array(96).fill(1), "other days are untouched");
// Copying onto the source itself is a no-op, not a wipe.
copyProgram(work, "mon", ["mon"]);
assert.deepEqual(work.mon, source);

// ------------------------------------------------------- clicking the dial
// The ring under the pointer picks the level; the label ring returns 0.
assert.equal(bandFromRadius(0.65), 1, "inner ring is T1");
assert.equal(bandFromRadius(0.79), 2, "middle ring is T2");
assert.equal(bandFromRadius(0.93), 3, "outer ring is T3");
assert.equal(bandFromRadius(0.5), 0, "the label ring is not a band");
assert.equal(bandFromRadius(1.03), 0, "outside the dial is not a band");
// Clicking a slot that already has that level clears it.
assert.equal(clickMode(0, 2), "paint", "empty slot gets painted");
assert.equal(clickMode(1, 2), "paint", "another level is repainted");
assert.equal(clickMode(2, 2), "erase", "same level clears the slot");

// -------------------------------------------------------------- the geometry
// Values measured on the official app's dial screenshot.
const { BANDS, COLORS, GRID_CIRCLES, R } = window.cameThermoSchedule;
assert.deepEqual(Object.keys(BANDS), ["1", "2", "3"], "T1, T2 and T3 bands");
assert.equal(BANDS[1][1], BANDS[2][0], "T1 and T2 share a grid circle");
assert.equal(BANDS[2][1], BANDS[3][0], "T2 and T3 share a grid circle");
assert.equal(BANDS[3][1], 1, "T3 is flush with the outer circle");
assert.equal(GRID_CIRCLES.length, 9);
// The bands are grid cells: every band edge has to be a grid circle.
for (const level of [1, 2, 3]) {
  for (const edge of BANDS[level]) {
    assert.ok(
      GRID_CIRCLES.some((circle) => Math.abs(circle - edge) < 1e-9),
      `band ${level} edge ${edge} is not on a grid circle`
    );
  }
}
assert.deepEqual([...GRID_CIRCLES].sort((a, b) => a - b), GRID_CIRCLES);
assert.equal(COLORS[1], "#6EE9B0");
assert.equal(COLORS[2], "#FBE74D");
assert.equal(COLORS[3], "#ED742E");
assert.equal(COLORS[0], "#8F8F8F");

// Every arc of a full dial is a finite path.
let arcs = 0;
for (let hour = 0; hour < 24; hour++) {
  for (const level of [1, 2, 3]) {
    const [lo, hi] = BANDS[level];
    const path = arcPath(R * ((lo + hi) / 2), hour * 15 + 1, hour * 15 + 14);
    assert.ok(path.startsWith("M"), `bad arc at hour ${hour}: ${path}`);
    assert.ok(!/NaN|Infinity/.test(path), `non-finite arc at hour ${hour}: ${path}`);
    arcs += 1;
  }
}
assert.equal(arcs, 72);

// The hover highlight is a filled annulus sector covering one slot column.
const sector = sectorPath(46, 104.5, 84 * 3.75 + 0.4, 85 * 3.75 - 0.4);
assert.ok(sector.startsWith("M") && sector.endsWith("Z"));
assert.ok(!/NaN|Infinity/.test(sector));

// 0h is at the top and the dial runs clockwise.
const start = arcPath(100, 0, 15).match(/M([\d.-]+),([\d.-]+)/).slice(1).map(Number);
assert.ok(Math.abs(start[0] - 120) < 0.01 && start[1] < 21, "0h starts at the top");

console.log("card ok");
