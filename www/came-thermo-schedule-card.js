/**
 * came-thermo-schedule-card
 *
 * A 24 hour "flower" dial for CAME chronothermostats, modelled on the
 * FlowerView / FlowerViewQuarter widgets of the official CAME THermo app: one
 * sector per quarter hour and three concentric rings (T1 inner, T2 middle, T3
 * outer), with the hour labels around the middle.
 *
 * Tap or drag on the dial to paint the selected level, or type a plain time band
 * ("from 21:00 to 23:00, T2") and save. Writes go through the
 * `came_thermo.set_schedule` service.
 *
 * Card config:
 *   type: custom:came-thermo-schedule-card
 *   entity: sensor.bagno_weekly_schedule   # the "Weekly schedule" sensor
 *   title: Weekly schedule                  # optional
 *   season: winter                          # optional, defaults to the active one
 */

const QUARTERS = 96;
const QUARTER_DEG = 360 / QUARTERS;
const LEVELS = [0, 1, 2, 3];
const DAYS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
];
const SLOTS = DAYS.reduce((acc, [day], index) => {
  acc[day] = `day${index + 1}`;
  return acc;
}, {});

// Ring geometry in the 0…200 user space of the SVG.
const CENTER = 100;
const RINGS = [
  { level: 1, inner: 56, outer: 68 },
  { level: 2, inner: 71, outer: 83 },
  { level: 3, inner: 86, outer: 96 },
];

const STYLES = `
  :host {
    display: block;
    --ctr-level-1: var(--ctr-color-t1, #4a9edb);
    --ctr-level-2: var(--ctr-color-t2, #f0a13c);
    --ctr-level-3: var(--ctr-color-t3, #e2564d);
    --ctr-idle: var(--ctr-color-idle, rgba(255, 255, 255, 0.12));
    --ctr-text: var(--primary-text-color, #e1e1e1);
    --ctr-muted: var(--secondary-text-color, #9b9b9b);
    --ctr-accent: var(--primary-color, #03a9f4);
  }
  ha-card { padding: 12px 14px 14px; }
  .head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
  .title { font-size: 1.05rem; font-weight: 500; color: var(--ctr-text); flex: 1 1 auto; }
  .chip {
    border: 1px solid var(--divider-color, #3a3a3a); background: none;
    color: var(--ctr-muted); border-radius: 999px; padding: 2px 10px;
    font-size: 0.78rem; cursor: pointer; line-height: 1.6; font-family: inherit;
  }
  .chip[aria-pressed="true"] { color: var(--ctr-text); border-color: var(--ctr-accent); }
  .days { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; }
  .day {
    flex: 1 1 0; min-width: 40px; text-align: center; padding: 5px 0;
    border-radius: 8px; border: 1px solid transparent; cursor: pointer;
    background: rgba(255, 255, 255, 0.06); color: var(--ctr-muted);
    font-size: 0.82rem; font-family: inherit;
  }
  .day[aria-pressed="true"] { background: var(--ctr-accent); color: #fff; }
  .day.today { border-color: var(--ctr-accent); }
  .body { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .dial { flex: 1 1 250px; min-width: 210px; touch-action: none; user-select: none; }
  svg { width: 100%; height: auto; display: block; }
  .sector { cursor: pointer; }
  .hour { fill: var(--ctr-muted); font-size: 7px; text-anchor: middle; font-family: inherit; }
  .center-time { fill: var(--ctr-text); font-size: 16px; text-anchor: middle; font-weight: 500; }
  .center-level { fill: var(--ctr-muted); font-size: 8px; text-anchor: middle; }
  .side { flex: 0 1 230px; display: flex; flex-direction: column; gap: 8px; }
  .palette { display: flex; gap: 6px; }
  .level {
    flex: 1 1 0; border: 1px solid var(--divider-color, #3a3a3a); background: none;
    border-radius: 8px; padding: 6px 4px; cursor: pointer; color: var(--ctr-muted);
    font-size: 0.72rem; display: flex; flex-direction: column; align-items: center;
    gap: 3px; font-family: inherit;
  }
  .level[aria-pressed="true"] { border-color: var(--ctr-text); color: var(--ctr-text); }
  .swatch { width: 100%; height: 5px; border-radius: 3px; }
  .row { display: flex; gap: 6px; align-items: center; }
  input[type="time"] {
    background: rgba(255, 255, 255, 0.06); border: 1px solid var(--divider-color, #3a3a3a);
    border-radius: 7px; color: var(--ctr-text); padding: 4px 6px; font-size: 0.8rem;
    width: 80px; font-family: inherit;
  }
  select, .btn {
    background: rgba(255, 255, 255, 0.06); border: 1px solid var(--divider-color, #3a3a3a);
    border-radius: 7px; color: var(--ctr-text); padding: 5px 8px; font-size: 0.8rem;
    font-family: inherit; cursor: pointer;
  }
  .btn.primary { background: var(--ctr-accent); border-color: var(--ctr-accent); color: #fff; }
  .btn:disabled { opacity: 0.45; cursor: default; }
  .bands { font-size: 0.76rem; color: var(--ctr-muted); line-height: 1.5; min-height: 1.2em; }
  .bands b { color: var(--ctr-text); font-weight: 500; }
  .error { color: var(--error-color, #db4437); font-size: 0.76rem; }
  .footer { display: flex; gap: 6px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
  .grow { flex: 1 1 auto; }
  .muted { color: var(--ctr-muted); font-size: 0.75rem; }
`;

const rad = (deg) => (deg * Math.PI) / 180;

const point = (radius, angle) => [
  CENTER + radius * Math.cos(rad(angle)),
  CENTER + radius * Math.sin(rad(angle)),
];

function ringPath(inner, outer, startAngle, endAngle) {
  const gap = Math.min(0.6, (endAngle - startAngle) / 6);
  const a0 = startAngle + gap / 2;
  const a1 = endAngle - gap / 2;
  const large = a1 - a0 > 180 ? 1 : 0;
  const [ox0, oy0] = point(outer, a0);
  const [ox1, oy1] = point(outer, a1);
  const [ix1, iy1] = point(inner, a1);
  const [ix0, iy0] = point(inner, a0);
  return [
    `M${ox0.toFixed(2)},${oy0.toFixed(2)}`,
    `A${outer},${outer} 0 ${large} 1 ${ox1.toFixed(2)},${oy1.toFixed(2)}`,
    `L${ix1.toFixed(2)},${iy1.toFixed(2)}`,
    `A${inner},${inner} 0 ${large} 0 ${ix0.toFixed(2)},${iy0.toFixed(2)}`,
    "Z",
  ].join(" ");
}

const fmtQuarter = (quarter) => {
  const hour = Math.floor(quarter / 4);
  const minute = (quarter % 4) * 15;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
};

const parseTime = (value) => {
  const [hour, minute] = String(value || "").split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return hour * 4 + Math.floor(minute / 15);
};

const emptyDay = () => new Array(QUARTERS).fill(0);

function decodeProfile(profile) {
  const levels = emptyDay();
  if (typeof profile !== "string" || profile.length !== 48) return levels;
  for (let byte = 0; byte < 24; byte++) {
    const value = parseInt(profile.slice(byte * 2, byte * 2 + 2), 16);
    if (Number.isNaN(value)) return emptyDay();
    levels[byte * 4] = (value >> 6) & 3;
    levels[byte * 4 + 1] = (value >> 4) & 3;
    levels[byte * 4 + 2] = (value >> 2) & 3;
    levels[byte * 4 + 3] = value & 3;
  }
  return levels;
}

function encodeProfile(levels) {
  let out = "";
  for (let byte = 0; byte < 24; byte++) {
    const value =
      (levels[byte * 4] << 6) |
      (levels[byte * 4 + 1] << 4) |
      (levels[byte * 4 + 2] << 2) |
      levels[byte * 4 + 3];
    out += value.toString(16).padStart(2, "0");
  }
  return out.toUpperCase();
}

function bandsFromLevels(levels) {
  const bands = [];
  let start = 0;
  for (let index = 1; index <= QUARTERS; index++) {
    if (index === QUARTERS || levels[index] !== levels[start]) {
      if (levels[start]) {
        bands.push({
          start: fmtQuarter(start),
          end: fmtQuarter(index),
          level: levels[start],
        });
      }
      start = index;
    }
  }
  return bands;
}

class CameThermoScheduleCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._season = null;
    this._day = null;
    this._level = 2;
    this._work = null;
    this._dirty = false;
    this._error = "";
    this._paint = null;
    this._dragging = false;
    this._start = "21:00";
    this._end = "23:00";
    this._rendered = false;
    this._signature = "";
  }

  static getStubConfig(hass) {
    const entity = Object.keys(hass.states).find((id) =>
      id.endsWith("_weekly_schedule")
    );
    return { entity: entity || "" };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("came-thermo-schedule-card: 'entity' is required");
    }
    this._config = { ...config };
    this._work = null;
    this._dirty = false;
    this._rendered = false;
    if (config.season) this._season = config.season;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const state = this._stateObj();
    if (!state) {
      this._render();
      return;
    }
    const season = this._season || state.attributes.season || "winter";
    if (!this._work) {
      this._loadFromState(state, season);
      this._day = state.attributes.today || "mon";
    } else if (!this._dirty) {
      // Nothing is being edited: follow the thermostat.
      this._loadFromState(state, this._loadedSeason || season);
    }
    const signature = this._stateSignature();
    if (this._rendered && signature === this._signature && !this._dirty) return;
    this._render();
  }

  getCardSize() {
    return 7;
  }

  // --------------------------------------------------------------- data model
  _stateObj() {
    if (!this._hass || !this._config.entity) return null;
    return this._hass.states[this._config.entity] || null;
  }

  _stateSignature() {
    const state = this._stateObj();
    if (!state) return "";
    const { profiles, levels, season, today } = state.attributes;
    return JSON.stringify([profiles, levels, season, today, this._config.entity]);
  }

  _loadFromState(state, season) {
    const profiles = state.attributes.profiles || {};
    const source = profiles[season] || {};
    const work = {};
    for (const [day] of DAYS) {
      work[day] = decodeProfile(source[SLOTS[day]] || "0".repeat(48));
    }
    this._work = work;
    this._loadedSeason = season;
    this._season = season;
    this._dirty = false;
    this._error = "";
  }

  _levels() {
    const state = this._stateObj();
    return (state && state.attributes.levels) || {};
  }

  // ------------------------------------------------------------------- render
  _render() {
    if (!this.shadowRoot) return;
    const state = this._stateObj();
    const title = this._config.title || "Weekly schedule";
    if (!state) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div
        class="muted">Entity ${this._config.entity} not found.</div></ha-card>`;
      this._rendered = false;
      return;
    }
    if (!this._work) this._loadFromState(state, this._season || "winter");

    const levels = this._levels();
    const today = state.attributes.today;
    const day = this._day || today || "mon";
    const program = this._work[day] || emptyDay();
    const season = this._season;

    const sectors = [];
    for (const ring of RINGS) {
      for (let quarter = 0; quarter < QUARTERS; quarter++) {
        const level = program[quarter];
        const active = level >= ring.level;
        const angle = quarter * QUARTER_DEG - 90;
        sectors.push(
          `<path class="sector" d="${ringPath(ring.inner, ring.outer, angle, angle + QUARTER_DEG)}"
             data-quarter="${quarter}" fill="${
               active ? `var(--ctr-level-${ring.level})` : "var(--ctr-idle)"
             }" fill-opacity="${active ? 1 : 0.6}"><title>${fmtQuarter(quarter)} · T${level}</title></path>`
        );
      }
    }

    const hours = [];
    for (let hour = 0; hour < 24; hour++) {
      const [x, y] = point(47, hour * 15 - 90);
      hours.push(
        `<text class="hour" x="${x.toFixed(1)}" y="${(y + 2.4).toFixed(1)}">${
          hour % 3 === 0 ? String(hour).padStart(2, "0") : ""
        }</text>`
      );
    }

    const preview = this._paint;
    const centerTime = preview !== null ? fmtQuarter(preview) : "00:00 – 24:00";
    const centerLevel = preview !== null ? `T${program[preview]}` : "drag to paint";

    const palette = LEVELS.map((value) => {
      const temperature = levels[`T${value}`];
      const label =
        value === 0
          ? "off"
          : temperature != null
            ? `${temperature}°`
            : "–";
      return `<button class="level" data-level="${value}" aria-pressed="${
        this._level === value
      }"><span class="swatch" style="background:${
        value === 0 ? "var(--ctr-idle)" : `var(--ctr-level-${value})`
      }"></span>T${value} · ${label}</button>`;
    }).join("");

    const bands = bandsFromLevels(program);
    const summary = bands.length
      ? bands
          .map((band) => `<b>T${band.level}</b> ${band.start}–${band.end}`)
          .join(" · ")
      : "off all day";

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="head">
          <div class="title">${title}</div>
          <button class="chip" data-season="winter" aria-pressed="${season === "winter"}">Winter</button>
          <button class="chip" data-season="summer" aria-pressed="${season === "summer"}">Summer</button>
        </div>
        <div class="days">
          ${DAYS.map(
            ([key, label]) =>
              `<button class="day${key === today ? " today" : ""}" data-day="${key}"
                 aria-pressed="${key === day}">${label}</button>`
          ).join("")}
        </div>
        <div class="body">
          <div class="dial">
            <svg viewBox="0 0 200 200" role="img" aria-label="Weekly program dial">
              <circle cx="${CENTER}" cy="${CENTER}" r="52" fill="none"
                      stroke="var(--divider-color, #333)" stroke-width="0.6"
                      stroke-dasharray="2 3"></circle>
              ${sectors.join("")}
              ${hours.join("")}
              <text class="center-time" x="${CENTER}" y="${CENTER - 4}">${centerTime}</text>
              <text class="center-level" x="${CENTER}" y="${CENTER + 8}">${centerLevel}</text>
            </svg>
          </div>
          <div class="side">
            <div class="palette">${palette}</div>
            <div class="row">
              <input type="time" value="${this._start}" step="900" data-input="start">
              <span class="muted">→</span>
              <input type="time" value="${this._end}" step="900" data-input="end">
            </div>
            <div class="row">
              <select data-input="band-level">
                ${LEVELS.map(
                  (value) =>
                    `<option value="${value}"${
                      value === this._level ? " selected" : ""
                    }>T${value}</option>`
                ).join("")}
              </select>
              <button class="btn grow" data-action="add-band">Add band</button>
            </div>
            <div class="bands">${summary}</div>
            ${this._error ? `<div class="error">${this._error}</div>` : ""}
          </div>
        </div>
        <div class="footer">
          <button class="btn" data-action="clear">Clear day</button>
          <button class="btn" data-action="copy">Copy to all days</button>
          <span class="grow"></span>
          <button class="btn" data-action="reset" ${this._dirty ? "" : "disabled"}>Reset</button>
          <button class="btn primary" data-action="save" ${this._dirty ? "" : "disabled"}>Save</button>
        </div>
      </ha-card>`;
    this._signature = this._stateSignature();
    this._rendered = true;
    this._bind();
  }

  _bind() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-day]").forEach((element) =>
      element.addEventListener("click", () => {
        this._day = element.dataset.day;
        this._paint = null;
        this._render();
      })
    );
    root.querySelectorAll("[data-season]").forEach((element) =>
      element.addEventListener("click", () => {
        const season = element.dataset.season;
        if (season === this._season) return;
        if (this._dirty && !window.confirm("Discard the unsaved changes?")) return;
        const state = this._stateObj();
        this._work = null;
        this._paint = null;
        if (state) this._loadFromState(state, season);
        this._render();
      })
    );
    root.querySelectorAll("[data-level]").forEach((element) =>
      element.addEventListener("click", () => {
        this._level = Number(element.dataset.level);
        this._render();
      })
    );
    root
      .querySelectorAll("[data-action]")
      .forEach((element) =>
        element.addEventListener("click", () => this._action(element.dataset.action))
      );
    root.querySelectorAll("[data-input]").forEach((element) =>
      element.addEventListener("change", () => {
        if (element.dataset.input === "start") this._start = element.value;
        if (element.dataset.input === "end") this._end = element.value;
        if (element.dataset.input === "band-level") {
          this._level = Number(element.value);
        }
      })
    );

    const svg = root.querySelector("svg");
    if (svg) {
      svg.addEventListener("pointerdown", (event) => this._pointerDown(event));
      svg.addEventListener("pointermove", (event) => this._pointerMove(event));
      svg.addEventListener("pointerup", () => {
        this._dragging = false;
      });
      svg.addEventListener("pointerleave", () => {
        this._dragging = false;
      });
    }
  }

  // -------------------------------------------------------------- interaction
  _quarterFromEvent(event) {
    const svg = this.shadowRoot.querySelector("svg");
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return null;
    const x = ((event.clientX - rect.left) / rect.width) * 200;
    const y = ((event.clientY - rect.top) / rect.height) * 200;
    const distance = Math.hypot(x - CENTER, y - CENTER);
    if (distance < 50 || distance > 100) return null;
    const angle = (Math.atan2(y - CENTER, x - CENTER) * 180) / Math.PI + 90;
    return Math.floor((((angle % 360) + 360) % 360) / QUARTER_DEG) % QUARTERS;
  }

  _pointerDown(event) {
    const quarter = this._quarterFromEvent(event);
    if (quarter === null) return;
    event.preventDefault();
    this._dragging = true;
    this._paintTo(quarter, quarter);
    this._paint = quarter;
  }

  _pointerMove(event) {
    const quarter = this._quarterFromEvent(event);
    if (quarter === null || quarter === this._paint) return;
    if (!this._dragging) {
      this._paint = quarter;
      this._render();
      return;
    }
    const previous = this._paint ?? quarter;
    this._paintTo(previous, quarter);
    this._paint = quarter;
  }

  _paintTo(from, to) {
    const program = this._work[this._day];
    // A jump longer than a couple of hours is a pointer that crossed the 00:00
    // seam, not a sweep: paint the target quarter only.
    if (Math.abs(to - from) > 8) {
      program[to] = this._level;
    } else {
      const step = from <= to ? 1 : -1;
      for (let index = from; index !== to + step; index += step) {
        program[(index + QUARTERS) % QUARTERS] = this._level;
      }
    }
    this._dirty = true;
    this._render();
  }

  _action(action) {
    const program = this._work[this._day];
    if (action === "clear") {
      this._work[this._day] = emptyDay();
      this._dirty = true;
      this._render();
      return;
    }
    if (action === "copy") {
      for (const [day] of DAYS) this._work[day] = [...program];
      this._dirty = true;
      this._render();
      return;
    }
    if (action === "reset") {
      const state = this._stateObj();
      if (state) this._loadFromState(state, this._season);
      this._paint = null;
      this._render();
      return;
    }
    if (action === "add-band") {
      this._addBand();
      return;
    }
    if (action === "save") {
      this._save();
    }
  }

  _addBand() {
    const root = this.shadowRoot;
    const start = parseTime(root.querySelector('[data-input="start"]').value);
    const rawEnd = parseTime(root.querySelector('[data-input="end"]').value);
    const level = Number(root.querySelector('[data-input="band-level"]').value);
    // 00:00 as the end time means midnight, i.e. the end of the day.
    const end = rawEnd === 0 ? QUARTERS : rawEnd;
    if (start === null || end === null) {
      this._error = "Pick a start and an end time.";
      this._render();
      return;
    }
    if (end <= start) {
      this._error = "The band has to end after it starts.";
      this._render();
      return;
    }
    const program = this._work[this._day];
    for (let quarter = start; quarter < end; quarter++) program[quarter] = level;
    this._error = "";
    this._dirty = true;
    this._render();
  }

  _save() {
    // Days with the same bands go out in a single service call.
    const groups = new Map();
    for (const [day] of DAYS) {
      const bands = bandsFromLevels(this._work[day]);
      const key = JSON.stringify(bands);
      if (!groups.has(key)) groups.set(key, { bands, days: [] });
      groups.get(key).days.push(day);
    }
    this._error = "";
    const calls = [];
    for (const { bands, days } of groups.values()) {
      calls.push(
        this._hass.callService("came_thermo", "set_schedule", {
          entity_id: this._config.entity,
          season: this._season,
          days,
          mode: "replace",
          bands,
        })
      );
    }
    Promise.all(calls)
      .then(() => {
        this._dirty = false;
        this._render();
      })
      .catch((err) => {
        this._error = `${err.message || err}`;
        this._render();
      });
  }
}

customElements.define("came-thermo-schedule-card", CameThermoScheduleCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "came-thermo-schedule-card",
  name: "CAME Thermostat schedule",
  description:
    "24 hour flower dial for the weekly program of a CAME chronothermostat.",
  preview: false,
  documentationURL:
    "https://github.com/PirateTokenThemeSong/came-thermo-ha/blob/master/docs/schedule-card.md",
});

// Small API for automations, browser templates and the offline geometry checks.
window.cameThermoSchedule = {
  decodeProfile,
  encodeProfile,
  bandsFromLevels,
  ringPath,
  RINGS,
  QUARTERS,
};
