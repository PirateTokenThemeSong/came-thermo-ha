/* Offline checks for the card shipped inside the integration.
 *
 * The card is a browser module with no build step, so instead of pulling in a
 * test framework this script stubs the two globals it needs at import time and
 * exercises the pure helpers it publishes on ``window``.
 */
import { strict as assert } from "node:assert";

globalThis.HTMLElement = class {};
globalThis.customElements = {
  _defined: new Set(),
  define(name, cls) {
    this._defined.add(name);
    globalThis[name] = cls;
  },
  get(name) {
    return this._defined.has(name) ? globalThis[name] : undefined;
  },
};
globalThis.window = globalThis;

const url = new URL(
  "../custom_components/came_thermo/frontend/came-thermo-schedule-card.js",
  import.meta.url
);
await import(url.href);

const {
  decodeProfile,
  encodeProfile,
  bandsFromLevels,
  programsFromProfiles,
  copyProgram,
  bandsFromLevels: bands,
  sectorPath,
  ON_LEVEL,
  OFF_BAND,
  ON_BAND,
  COLORS,
  GRID_CIRCLES,
  R,
} = window.cameThermoSchedule;

// ---------------------------------------------------------------- the format
const empty = "0".repeat(48);
assert.deepEqual(decodeProfile(empty), new Array(96).fill(0));
assert.equal(encodeProfile(new Array(96).fill(0)), empty);
assert.equal(decodeProfile(empty).length, 96);

// Two bits per quarter hour, MSB first: 0x55 is one hour of T1, 0xaa T2, 0xff T3.
const on = new Array(96).fill(0);
on.fill(ON_LEVEL, 84, 92); // 21:00 – 23:00
assert.equal(encodeProfile(on).slice(42, 46), "FFFF");
assert.deepEqual(bandsFromLevels(on), [
  { start: "21:00", end: "23:00", level: 3 },
]);
assert.deepEqual(decodeProfile(encodeProfile(on)), on);

// A day with older levels still decodes; the card treats any of them as "on".
const mixed = new Array(96).fill(0);
mixed.fill(1, 24, 32); // 06:00 – 08:00 T1
mixed.fill(2, 72, 96); // 18:00 – 24:00 T2
assert.deepEqual(decodeProfile(encodeProfile(mixed)), mixed);
assert.deepEqual(bands(mixed), [
  { start: "06:00", end: "08:00", level: 1 },
  { start: "18:00", end: "24:00", level: 2 },
]);

// Malformed profiles degrade to "off" instead of throwing.
assert.deepEqual(decodeProfile("nope"), new Array(96).fill(0));
assert.deepEqual(decodeProfile(undefined), new Array(96).fill(0));

// ------------------------------------------- the profiles attribute contract
// The integration's sensor exposes day names; the device slots are accepted too.
const program = "0" * 36 + "FF" * 5 + "00"; // 18:00 – 23:00 on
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
const source = decodeProfile(program);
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

// ------------------------------------------------------------ the on/off dial
assert.equal(ON_LEVEL, 3, "the card writes T3 for every on slot");
assert.equal(COLORS[ON_LEVEL], "#ED742E");
// Two rings of the same thickness: off inside, on outside.
assert.deepEqual(OFF_BAND, [0.58, 0.79]);
assert.deepEqual(ON_BAND, [0.79, 1.0]);
assert.ok(
  Math.abs(OFF_BAND[1] - OFF_BAND[0] - (ON_BAND[1] - ON_BAND[0])) < 1e-9,
  "the off and on rings have to be the same size"
);
assert.equal(ON_BAND[0], OFF_BAND[1], "no gap between the rings");
for (const edge of [...OFF_BAND, ...ON_BAND]) {
  assert.ok(
    GRID_CIRCLES.some((circle) => Math.abs(circle - edge) < 1e-9),
    `band edge ${edge} is not on a grid circle`
  );
}
assert.equal(GRID_CIRCLES.length, 4, "numbers ring + on/off ring");
assert.deepEqual([...GRID_CIRCLES].sort((a, b) => a - b), GRID_CIRCLES);

// Every cell of both rings is a finite, closed path.
for (const band of [OFF_BAND, ON_BAND]) {
  for (let quarter = 0; quarter < 96; quarter++) {
    const a0 = quarter * 3.75;
    const cell = sectorPath(R * band[0], R * band[1], a0, a0 + 3.75);
    assert.ok(cell.startsWith("M") && cell.endsWith("Z"), `bad cell at ${quarter}`);
    assert.ok(!/NaN|Infinity/.test(cell), `non-finite cell at ${quarter}`);
  }
}

// 0h is at the top and the dial runs clockwise.
const start = sectorPath(R * ON_BAND[0], R * ON_BAND[1], 0, 3.75)
  .match(/M([\d.-]+),([\d.-]+)/)
  .slice(1)
  .map(Number);
assert.ok(Math.abs(start[0] - 120) < 0.01 && start[1] < 120, "0h starts at the top");

console.log("card ok");
