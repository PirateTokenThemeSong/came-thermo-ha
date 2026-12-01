/**
 * came-thermo-schedule-card
 *
 * An on/off weekly program dial for CAME chronothermostats, modelled on the
 * FlowerView / FlowerViewQuarter widgets of the official CAME THermo app. The
 * geometry and the palette were measured pixel by pixel from the app:
 *
 *   - a radar grid: 24 hour spokes plus the circles of the numbers ring and of
 *     the on/off ring
 *   - the hour numbers (0…23) upright, one per cell, centred in it, 0 at the
 *     top and clockwise
 *   - two rings of the same thickness: the inner one is grey (off, #8F8F8F) and
 *     the outer one orange (on, T3 #ED742E), so the card is a plain
 *     "on from 21:00 to 23:00" editor
 *   - the day name in the middle with ‹ › navigation and a "copy" action
 *
 * Tap a cell to switch it on, tap it again to switch it off; drag to sweep.
 * Or type a plain band ("from 21:00 to 23:00"). Writes go through the
 * `came_thermo.set_schedule` service with level 3 for every "on" slot.
 *
 * Card config:
 *   type: custom:came-thermo-schedule-card
 *   entity: sensor.bagno_weekly_schedule   # the "Weekly schedule" sensor
 *   title: Weekly schedule                  # optional
 *   season: winter                          # optional, defaults to the active one
 *   quarters: false                         # start in the quarter-hour view
 */

const QUARTERS = 96;
const HOURS = 24;
const DEG = 360 / QUARTERS;
const ON_LEVEL = 3; // the one temperature the card writes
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

// Dial geometry, straight from the screenshot of the app (`R` is the outer
// radius; every other value is a fraction of it).
const R = 104;
const CENTER = 120;
const GRID_INNER = 0.44; // innermost grid circle / where the spokes start
// Circles: the numbers ring, the "off" ring and the "on" ring.
const GRID_CIRCLES = [0.44, 0.58, 0.79, 1.0];
const LABEL_RADIUS = 0.51; // centre of the numbers ring
// Two rings of the same thickness: grey = off, orange = on.
const OFF_BAND = [0.58, 0.79];
const ON_BAND = [0.79, 1.0];
const COLORS = {
  0: "#8F8F8F", // T0 / antifreeze: the "off" fill
  1: "#6EE9B0",
  2: "#FBE74D",
  3: "#ED742E", // the "on" fill
};

const STYLES = `
  :host {
    display: block;
    --ctr-bg: var(--ctr-color-background, #113145);
    --ctr-grid: var(--ctr-color-grid, #4C5F6A);
    --ctr-label: var(--ctr-color-label, #899CA6);
    --ctr-text: var(--ctr-color-text, #FFFFFF);
    --ctr-t0: var(--ctr-color-t0, #8F8F8F);
    --ctr-t1: var(--ctr-color-t1, #6EE9B0);
    --ctr-t2: var(--ctr-color-t2, #FBE74D);
    --ctr-t3: var(--ctr-color-t3, #ED742E);
    --ctr-on: var(--ctr-color-on, #ED742E);
    --ctr-off: var(--ctr-color-off, #8F8F8F);
    --ctr-accent: var(--primary-color, #4FC3F7);
  }
  * { box-sizing: border-box; }
  ha-card {
    display: block; padding: 10px 14px 12px;
    background: var(--ctr-bg);
    border-radius: var(--ha-card-border-radius, 12px);
    color: var(--ctr-text);
  }
  .head { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; flex-wrap: wrap; }
  .title { font-size: 1rem; font-weight: 500; color: var(--ctr-text); flex: 1 1 auto; }
  .chip {
    border: 1px solid rgba(255, 255, 255, 0.22); background: none; color: var(--ctr-label);
    border-radius: 999px; padding: 1px 9px; font-size: 0.72rem; cursor: pointer;
    font-family: inherit; line-height: 1.7;
  }
  .chip[aria-pressed="true"] { color: var(--ctr-text); border-color: var(--ctr-accent); }
  .dial { width: 100%; max-width: 330px; margin: 0 auto; touch-action: none; user-select: none; }
  svg { width: 100%; height: auto; display: block; }
  .grid { fill: none; stroke: var(--ctr-grid); stroke-width: 0.55; }
  .hour-label { fill: var(--ctr-label); font-size: 6.4px; text-anchor: middle; font-family: inherit; }
  .cell { cursor: pointer; }
  .day-name { fill: var(--ctr-text); font-size: 15px; font-weight: 600; text-anchor: middle; letter-spacing: 0.5px; }
  .day-sub { fill: var(--ctr-accent); font-size: 7px; text-anchor: middle; cursor: pointer; font-family: inherit; }
  .center-time { fill: var(--ctr-text); font-size: 9px; text-anchor: middle; font-weight: 500; }
  .center-level { fill: var(--ctr-label); font-size: 6.6px; text-anchor: middle; }
  .nav { fill: var(--ctr-text); font-size: 12px; text-anchor: middle; cursor: pointer; }
  .now { stroke: var(--ctr-text); stroke-width: 1.2; stroke-linecap: round; opacity: 0.55; }
  .hover { fill: var(--ctr-text); fill-opacity: 0.10; pointer-events: none; }
  .dot { width: 9px; height: 9px; border-radius: 50%; flex: 0 0 auto; }
  .legend { display: flex; align-items: center; gap: 18px; margin: 6px 0 2px; font-size: 0.82rem; }
  .legend .item { display: flex; align-items: center; gap: 6px; }
  .legend .temp { font-variant-numeric: tabular-nums; }
  .form { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
  .copyrow {
    display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap;
    padding: 6px; border: 1px dashed rgba(255, 255, 255, 0.22); border-radius: 8px;
  }
  input[type="time"] {
    background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 8px; color: var(--ctr-text); padding: 4px 6px; font-size: 0.78rem;
    width: 76px; font-family: inherit;
  }
  select, .btn {
    background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 8px; color: var(--ctr-text); padding: 4px 8px; font-size: 0.78rem;
    font-family: inherit; cursor: pointer;
  }
  .btn.primary { background: var(--ctr-accent); border-color: var(--ctr-accent); color: #0b2233; font-weight: 500; }
  .btn:disabled { opacity: 0.4; cursor: default; }
  .footer { display: flex; gap: 6px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
  .grow { flex: 1 1 auto; }
  .muted { color: var(--ctr-label); font-size: 0.74rem; }
  .error { color: var(--error-color, #ff8a80); font-size: 0.74rem; }
`;

const rad = (deg) => (deg * Math.PI) / 180;

const point = (radius, angle) => [
  CENTER + radius * Math.cos(rad(angle - 90)),
  CENTER + radius * Math.sin(rad(angle - 90)),
];

const fmt = (value) => Number(value.toFixed(2));

/** Stroked arc path from a0 to a1 degrees (0 = top, clockwise). */
function arcPath(radius, a0, a1) {
  const [x0, y0] = point(radius, a0);
  const [x1, y1] = point(radius, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${fmt(x0)},${fmt(y0)} A${radius},${radius} 0 ${large} 1 ${fmt(x1)},${fmt(y1)}`;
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

/**
 * Turn the sensor's ``profiles`` attribute into 96-quarter arrays per day.
 * Keys are day names (``mon`` … ``sun``); the device slot names (``day1`` …)
 * are accepted too, so a hand-written sensor works as well.
 */
function programsFromProfiles(profiles, season) {
  const source = (profiles || {})[season] || {};
  const work = {};
  for (const [day] of DAYS) {
    const stored = source[day] ?? source[SLOTS[day]] ?? "0".repeat(48);
    work[day] = decodeProfile(stored);
  }
  return work;
}

/** Filled annulus sector, used for the hover highlight. */
function sectorPath(inner, outer, a0, a1) {
  const [ox0, oy0] = point(outer, a0);
  const [ox1, oy1] = point(outer, a1);
  const [ix1, iy1] = point(inner, a1);
  const [ix0, iy0] = point(inner, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return [
    `M${fmt(ox0)},${fmt(oy0)}`,
    `A${fmt(outer)},${fmt(outer)} 0 ${large} 1 ${fmt(ox1)},${fmt(oy1)}`,
    `L${fmt(ix1)},${fmt(iy1)}`,
    `A${fmt(inner)},${fmt(inner)} 0 ${large} 0 ${fmt(ix0)},${fmt(iy0)}`,
    "Z",
  ].join(" ");
}

/** Copy `work[from]` onto the given days (the source is left alone). */
function copyProgram(work, from, targets) {
  const copy = [...work[from]];
  for (const day of targets) {
    if (day !== from) work[day] = [...copy];
  }
  return work;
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
    this._quarters = false;
    this._work = null;
    this._dirty = false;
    this._error = "";
    this._paint = null;
    this._dragging = false;
    this._start = "21:00";
    this._end = "23:00";
    this._copyOpen = false;
    this._copyTarget = null;
    this._hover = null;
    this._dragOn = true;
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
    this._quarters = Boolean(config.quarters);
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
      this._loadFromState(state, this._loadedSeason || season);
    }
    const signature = this._stateSignature();
    if (this._rendered && signature === this._signature && !this._dirty) return;
    this._render();
  }

  getCardSize() {
    return 9;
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
    this._work = programsFromProfiles(state.attributes.profiles, season);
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
    const title = this._config.title || "Weekly program";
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

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="head">
          <div class="title">${title}</div>
          <button class="chip" data-season="winter" aria-pressed="${season === "winter"}">Winter</button>
          <button class="chip" data-season="summer" aria-pressed="${season === "summer"}">Summer</button>
        </div>
        <div class="dial">${this._dialSvg(program, day, today)}</div>
        ${this._legendHtml(levels)}
        <div class="form">
          <input type="time" value="${this._start}" step="900" data-input="start">
          <span class="muted">→</span>
          <input type="time" value="${this._end}" step="900" data-input="end">
          <button class="btn" data-action="add-band">Add</button>
        </div>
        ${this._copyOpen ? this._copyRowHtml(day) : ""}
        ${this._error ? `<div class="error">${this._error}</div>` : ""}
        <div class="footer">
          <button class="btn" data-action="quarters" aria-pressed="${this._quarters}">
            ${this._quarters ? "Hours" : "15 min"}
          </button>
          <button class="btn" data-action="clear">Clear</button>
          <span class="grow"></span>
          <button class="btn" data-action="reset" ${this._dirty ? "" : "disabled"}>Reset</button>
          <button class="btn primary" data-action="save" ${this._dirty ? "" : "disabled"}>Save</button>
        </div>
      </ha-card>`;
    this._signature = this._stateSignature();
    this._rendered = true;
    this._bind();
  }

  _dialSvg(program, day, today) {
    const parts = [];

    // 1. Coloured cells. Every slot fills its whole grid cell with a butt-ended
    //    sector, so the fill lines up with the grid instead of floating over it.
    const slots = this._quarters ? QUARTERS : HOURS;
    const perSlot = QUARTERS / slots;
    const span = 360 / slots;
    // The quarter view keeps a hairline gap between slots so they read as tiles.
    const gap = this._quarters ? 0.45 : 0;
    for (let slot = 0; slot < slots; slot++) {
      const chunk = program.slice(slot * perSlot, slot * perSlot + perSlot);
      // The hour dial is on as soon as one of its quarters is on.
      const on = this._quarters ? chunk[0] > 0 : chunk.some((level) => level > 0);
      const band = on ? ON_BAND : OFF_BAND;
      const a0 = slot * span + gap;
      const a1 = (slot + 1) * span - gap;
      parts.push(
        `<path class="cell${on ? " on" : " off"}" d="${sectorPath(
          R * band[0],
          R * band[1],
          a0,
          Math.max(a0, a1)
        )}" fill="${
          on ? `var(--ctr-color-on, ${COLORS[ON_LEVEL]})` : `var(--ctr-color-off, ${COLORS[0]})`
        }" data-quarter="${slot * perSlot}">
           <title>${on ? "on" : "off"} ${fmtQuarter(slot * perSlot)}–${fmtQuarter(
             (slot + 1) * perSlot
           )}</title></path>`
      );
    }

    // 2. Hover highlight of the slot under the pointer.
    parts.push(
      `<path class="hover" id="hover" d="${
        this._hover
          ? sectorPath(
              R * GRID_INNER,
              R,
              this._hover.quarter * DEG + 0.4,
              (this._hover.quarter + 1) * DEG - 0.4
            )
          : ""
      }"></path>`
    );

    // 3. Grid on top, so every coloured cell keeps its edges.
    for (const radius of GRID_CIRCLES) {
      parts.push(
        `<circle class="grid" cx="${CENTER}" cy="${CENTER}" r="${fmt(R * radius)}"></circle>`
      );
    }
    for (let hour = 0; hour < HOURS; hour++) {
      const angle = hour * 15;
      const [x0, y0] = point(R * GRID_INNER, angle);
      const [x1, y1] = point(R, angle);
      parts.push(
        `<line class="grid" x1="${fmt(x0)}" y1="${fmt(y0)}" x2="${fmt(x1)}" y2="${fmt(y1)}"></line>`
      );
    }

    // 4. Hour numbers: upright, 0 at the top, clockwise, one per cell and
    //    centred in it (not on the spoke).
    for (let hour = 0; hour < HOURS; hour++) {
      const [x, y] = point(R * LABEL_RADIUS, hour * 15 + 7.5);
      parts.push(
        `<text class="hour-label" x="${fmt(x)}" y="${fmt(y + 2.2)}">${hour}</text>`
      );
    }

    // 5. "Now" marker on today's dial.
    if (day === today) {
      const now = new Date();
      const angle = (now.getHours() * 4 + Math.floor(now.getMinutes() / 15)) * DEG;
      const [x0, y0] = point(R, angle);
      const [x1, y1] = point(R * 1.05, angle);
      parts.push(
        `<line class="now" x1="${fmt(x0)}" y1="${fmt(y0)}" x2="${fmt(x1)}" y2="${fmt(y1)}"></line>`
      );
    }

    // 6. Centre: day name with ‹ › navigation, like the app.
    const index = DAYS.findIndex(([key]) => key === day);
    const previous = DAYS[(index + DAYS.length - 1) % DAYS.length][0];
    const next = DAYS[(index + 1) % DAYS.length][0];
    const label = (DAYS[index] || DAYS[0])[1].toUpperCase();
    parts.push(
      `<text class="nav" data-day="${previous}" x="${fmt(CENTER - R * 0.36)}" y="${CENTER + 4}">‹</text>`,
      `<text class="day-name" x="${CENTER}" y="${CENTER + 1}">${label}</text>`,
      `<text class="day-sub" data-action="copy" x="${CENTER}" y="${CENTER + 13}">${
        this._copyOpen ? "× close" : "⧉ copy"
      }</text>`,
      `<text class="nav" data-day="${next}" x="${fmt(CENTER + R * 0.36)}" y="${CENTER + 4}">›</text>`,
      `<text class="center-time" id="center-time" x="${CENTER}" y="${CENTER + 27}">${
        this._hover ? fmtQuarter(this._hover.quarter) : "00:00 – 24:00"
      }</text>`,
      `<text class="center-level" id="center-level" x="${CENTER}" y="${CENTER + 37}">${
        this._hover ? this._hoverLabel(program) : "tap a cell to paint"
      }</text>`
    );

    return `<svg viewBox="0 0 ${CENTER * 2} ${CENTER * 2}" role="img"
      aria-label="Weekly program dial">${parts.join("")}</svg>`;
  }

  /** Legend of the two rings: on (T3) and off. */
  _legendHtml(levels) {
    const state = this._stateObj();
    const active = !state || state.attributes.season === this._season;
    const temperature = active ? levels[`T${ON_LEVEL}`] : null;
    const amount = temperature != null ? `${temperature}°` : "–";
    return `<div class="legend">
        <span class="item" style="color:${COLORS[ON_LEVEL]}">
          <span class="dot" style="background:${COLORS[ON_LEVEL]}"></span>
          <span class="name">T${ON_LEVEL}</span>
          <span class="temp">${amount}</span>
        </span>
        <span class="item" style="color:${COLORS[0]}">
          <span class="dot" style="background:${COLORS[0]}"></span>
          <span class="name">off</span>
        </span>
      </div>`;
  }

  _bind() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-day]").forEach((element) =>
      element.addEventListener("click", () => {
        this._day = element.dataset.day;
        this._paint = null;
        this._hover = null;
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
        this._hover = null;
        if (state) this._loadFromState(state, season);
        this._render();
      })
    );
    root.querySelectorAll("[data-action]").forEach((element) =>
      element.addEventListener("click", () => this._action(element.dataset.action))
    );
    root.querySelectorAll("[data-input]").forEach((element) =>
      element.addEventListener("change", () => {
        if (element.dataset.input === "start") this._start = element.value;
        if (element.dataset.input === "end") this._end = element.value;
        if (element.dataset.input === "copy-target") {
          this._copyTarget = element.value;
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
  /** Slot (quarter of an hour) under the pointer. */
  _hitFromEvent(event) {
    const svg = this.shadowRoot.querySelector("svg");
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return null;
    const size = CENTER * 2;
    const x = ((event.clientX - rect.left) / rect.width) * size;
    const y = ((event.clientY - rect.top) / rect.height) * size;
    const dx = x - CENTER;
    const dy = y - CENTER;
    const distance = Math.hypot(dx, dy) / R;
    if (distance < GRID_INNER || distance > 1.05) return null;
    const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    return { quarter: Math.floor(angle / DEG) % QUARTERS };
  }

  _hoverLabel(program) {
    const quarter = this._hover ? this._hover.quarter : null;
    if (quarter === null) return "";
    return program[quarter] > 0 ? "on → off" : "off → on";
  }

  /** Update the hover highlight and the centre read-out without a re-render. */
  _updateHover(hit) {
    this._hover = hit;
    const root = this.shadowRoot;
    const hover = root.querySelector("#hover");
    if (hover) {
      hover.setAttribute(
        "d",
        hit
          ? sectorPath(
              R * GRID_INNER,
              R * 1.005,
              hit.quarter * DEG + 0.4,
              (hit.quarter + 1) * DEG - 0.4
            )
          : ""
      );
    }
    const program = this._work[this._day];
    const time = root.querySelector("#center-time");
    const level = root.querySelector("#center-level");
    if (time) time.textContent = hit ? fmtQuarter(hit.quarter) : "00:00 – 24:00";
    if (level) {
      level.textContent = hit ? this._hoverLabel(program) : "tap a cell to paint";
    }
  }

  _pointerDown(event) {
    const hit = this._hitFromEvent(event);
    if (!hit) return;
    event.preventDefault();
    const program = this._work[this._day];
    this._dragging = true;
    // Clicking an empty slot switches it on, clicking a filled one clears it;
    // the whole sweep keeps the direction chosen on the first slot.
    this._dragOn = program[hit.quarter] === 0;
    this._paint = hit.quarter;
    this._hover = hit;
    this._applyTo(this._dragOn, hit.quarter, hit.quarter);
  }

  _pointerMove(event) {
    const hit = this._hitFromEvent(event);
    if (!hit) {
      if (this._hover) this._updateHover(null);
      return;
    }
    if (!this._dragging) {
      if (!this._hover || this._hover.quarter !== hit.quarter) {
        this._updateHover(hit);
      }
      this._paint = hit.quarter;
      return;
    }
    if (hit.quarter === this._paint) return;
    this._applyTo(this._dragOn, this._paint, hit.quarter);
    this._paint = hit.quarter;
  }

  /** Switch the slots between `from` and `to` (inclusive) on or off. */
  _applyTo(on, from, to) {
    const program = this._work[this._day];
    const value = on ? ON_LEVEL : 0;
    // A jump longer than a couple of hours is a pointer that crossed the 00:00
    // seam, not a sweep: touch the target slot only.
    if (Math.abs(to - from) > 8) {
      program[to] = value;
    } else {
      const step = from <= to ? 1 : -1;
      for (let index = from; index !== to + step; index += step) {
        program[(index + QUARTERS) % QUARTERS] = value;
      }
    }
    this._dirty = true;
    this._render();
  }

  _copyRowHtml(day) {
    const index = DAYS.findIndex(([key]) => key === day);
    const others = DAYS.filter(([key]) => key !== day);
    const target = this._copyTarget && this._copyTarget !== day
      ? this._copyTarget
      : DAYS[(index + 1) % DAYS.length][0];
    const option = (value, label) =>
      `<option value="${value}"${value === target ? " selected" : ""}>${label}</option>`;
    return `<div class="copyrow">
      <span class="muted">Copy ${(DAYS[index] || DAYS[0])[1]} to</span>
      <select data-input="copy-target">
        ${others.map(([key, label]) => option(key, label)).join("")}
        ${option("weekdays", "Mon – Fri")}
        ${option("weekend", "Sat + Sun")}
        ${option("all", "all days")}
      </select>
      <button class="btn primary" data-action="copy-do">Copy</button>
      <button class="btn" data-action="copy-cancel">×</button>
    </div>`;
  }

  _copyTargets(value) {
    if (value === "weekdays") return DAYS.slice(0, 5).map(([key]) => key);
    if (value === "weekend") return ["sat", "sun"];
    if (value === "all") return DAYS.map(([key]) => key);
    return [value];
  }

  _action(action) {
    const program = this._work[this._day];
    if (action === "quarters") {
      this._quarters = !this._quarters;
      this._render();
      return;
    }
    if (action === "copy") {
      this._copyOpen = !this._copyOpen;
      this._render();
      return;
    }
    if (action === "copy-cancel") {
      this._copyOpen = false;
      this._render();
      return;
    }
    if (action === "copy-do") {
      const select = this.shadowRoot.querySelector('[data-input="copy-target"]');
      const target = (select && select.value) || this._copyTarget || "all";
      copyProgram(this._work, this._day, this._copyTargets(target));
      this._copyTarget = target;
      this._copyOpen = false;
      this._error = "";
      this._dirty = true;
      this._render();
      return;
    }
    if (action === "clear") {
      this._work[this._day] = emptyDay();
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
    if (action === "save") this._save();
  }

  _addBand() {
    const root = this.shadowRoot;
    const start = parseTime(root.querySelector('[data-input="start"]').value);
    const rawEnd = parseTime(root.querySelector('[data-input="end"]').value);
    const end = rawEnd === 0 ? QUARTERS : rawEnd; // 00:00 as end = midnight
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
    for (let quarter = start; quarter < end; quarter++) program[quarter] = ON_LEVEL;
    this._error = "";
    this._dirty = true;
    this._render();
  }

  _save() {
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
    "The CAME weekly-programme flower dial: 24 hour spokes, T1/T2/T3 arcs, quarter-hour detail.",
  preview: false,
  documentationURL:
    "https://github.com/PirateTokenThemeSong/came-thermo-ha/blob/master/docs/schedule-card.md",
});

// Small API for automations, browser templates and the offline geometry checks.
window.cameThermoSchedule = {
  decodeProfile,
  encodeProfile,
  programsFromProfiles,
  copyProgram,
  sectorPath,
  bandsFromLevels,
  arcPath,
  ON_LEVEL,
  OFF_BAND,
  ON_BAND,
  COLORS,
  GRID_CIRCLES,
  R,
};
