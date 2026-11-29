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

const { decodeProfile, encodeProfile, bandsFromLevels } = window.cameThermoSchedule;

const empty = "0".repeat(48);
assert.equal(decodeProfile(empty).length, 96);
assert.deepEqual(decodeProfile(empty), new Array(96).fill(0));
assert.equal(encodeProfile(new Array(96).fill(0)), empty);

// One hour of T1 is 0x55, one hour of T2 is 0xaa, one hour of T3 is 0xff.
const t1Hour = new Array(96).fill(0);
t1Hour[0] = 1;
assert.equal(encodeProfile(t1Hour).slice(0, 2), "40");
t1Hour[0] = 0;
t1Hour.fill(1, 0, 4);
assert.equal(encodeProfile(t1Hour).slice(0, 2), "55");

const band = new Array(96).fill(0);
band.fill(2, 84, 92); // 21:00 – 23:00
assert.equal(encodeProfile(band).slice(42, 46), "AAAA");
assert.deepEqual(bandsFromLevels(band), [
  { start: "21:00", end: "23:00", level: 2 },
]);
assert.equal(decodeProfile(encodeProfile(band)).join(""), band.join(""));

// Round trip of a mixed day.
const mixed = new Array(96).fill(0);
mixed.fill(1, 24, 32); // 06:00 – 08:00 T1
mixed.fill(3, 72, 96); // 18:00 – 24:00 T3
const encoded = encodeProfile(mixed);
assert.equal(encoded.length, 48);
assert.deepEqual(decodeProfile(encoded), mixed);
assert.deepEqual(bandsFromLevels(mixed), [
  { start: "06:00", end: "08:00", level: 1 },
  { start: "18:00", end: "24:00", level: 3 },
]);

// Malformed profiles degrade to "off" instead of throwing.
assert.deepEqual(decodeProfile("nope"), new Array(96).fill(0));
assert.deepEqual(decodeProfile(undefined), new Array(96).fill(0));

console.log("card ok");

// Geometric smoke test: every sector of every ring is a finite path.
const { ringPath: rp, RINGS: rings, QUARTERS: quarters } = window.cameThermoSchedule;
let sectors = 0;
for (const ring of rings) {
  for (let quarter = 0; quarter < quarters; quarter++) {
    const angle = (quarter * 360) / quarters - 90;
    const path = rp(ring.inner, ring.outer, angle, angle + 360 / quarters);
    assert.ok(path.startsWith("M"), `bad path at quarter ${quarter}: ${path}`);
    assert.ok(!/NaN|Infinity/.test(path), `non-finite path at ${quarter}: ${path}`);
    sectors += 1;
  }
}
assert.equal(sectors, rings.length * quarters);
assert.equal(rings.length, 3, "T1, T2 and T3 rings");

console.log("card geometry ok");
