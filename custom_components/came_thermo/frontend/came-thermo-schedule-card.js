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
 */

const QUARTERS = 96;
const QUARTERS_PER_HOUR = 4;
const HOURS = 24;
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
  .dial { width: 100%; max-width: 330px; margin: 0 auto; touch-action: none; user-select: none; }
  svg { width: 100%; height: auto; display: block; }
  .grid { fill: none; stroke: var(--ctr-grid); stroke-width: 0.55; }
  .hour-label { fill: var(--ctr-label); font-size: 6.4px; text-anchor: middle; font-family: inherit; }
  .cell { cursor: pointer; }
  .day-name { fill: var(--ctr-text); font-size: 15px; font-weight: 600; text-anchor: middle; letter-spacing: 0.5px; }
  .day-sub { fill: var(--ctr-accent); font-size: 7px; text-anchor: middle; cursor: pointer; font-family: inherit; }
  .nav { fill: var(--ctr-text); font-size: 12px; text-anchor: middle; cursor: pointer; }
  .now { stroke: var(--ctr-text); stroke-width: 1.2; stroke-linecap: round; opacity: 0.55; }
  .backdrop {
    position: fixed; inset: 0; z-index: 10;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.55); padding: 16px;
  }
  .sheet {
    width: min(330px, 100%); max-height: 90vh; overflow: auto;
    background: var(--ctr-bg); color: var(--ctr-text);
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: var(--ha-card-border-radius, 12px); padding: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }
  .sheet-title { font-size: 0.95rem; font-weight: 500; margin-bottom: 10px; }
  .sheet-days { display: flex; flex-direction: column; gap: 2px; }
  .day-row {
    display: flex; align-items: center; gap: 10px; width: 100%;
    background: none; border: 1px solid transparent; border-radius: 8px;
    padding: 7px 8px; color: var(--ctr-text); font-family: inherit;
    font-size: 0.88rem; cursor: pointer; text-align: left;
  }
  .day-row:hover { background: rgba(255, 255, 255, 0.06); }
  .day-row[aria-pressed="true"] { border-color: var(--ctr-accent); }
  .day-row[disabled] { opacity: 0.45; cursor: default; }
  .day-row .check {
    width: 14px; flex: 0 0 auto; color: var(--ctr-accent); font-size: 0.8rem;
  }
  .day-row .label { flex: 1 1 auto; }
  .day-row .hint { color: var(--ctr-label); font-size: 0.72rem; }
  .sheet-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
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
  .btn:disabled { opacity: 0.3; cursor: default; }
  .btn.primary:not(:disabled) { box-shadow: 0 0 0 1px var(--ctr-accent); }
  .footer { display: flex; gap: 6px; align-items: center; margin-top: 8px; justify-content: flex-end; }
  .muted { color: var(--ctr-label); font-size: 0.74rem; }
  .error { color: var(--error-color, #ff8a80); font-size: 0.74rem; }
`;

const rad = (deg) => (deg * Math.PI) / 180;

const point = (radius, angle) => [
  CENTER + radius * Math.cos(rad(angle - 90)),
  CENTER + radius * Math.sin(rad(angle - 90)),
];

const fmt = (value) => Number(value.toFixed(2));

// The handful of words the card needs, in the languages it is likely to meet.
const STRINGS = {
  en: { copy: "Copy", copyTo: "Copy {day} to", cancel: "Cancel", reset: "Reset", save: "Save", current: "current", action: "copy", editorTitle: "Title (optional)", editorEntity: "Weekly schedule sensor" },
  it: { copy: "Copia", copyTo: "Copia {day} in", cancel: "Annulla", reset: "Reimposta", save: "Salva", current: "attuale", action: "copia", editorTitle: "Titolo (facoltativo)", editorEntity: "Sensore programma settimanale" },
  es: { copy: "Copiar", copyTo: "Copiar {day} en", cancel: "Cancelar", reset: "Restablecer", save: "Guardar", current: "actual", action: "copiar", editorTitle: "Título (opcional)", editorEntity: "Sensor de programa semanal" },
  fr: { copy: "Copier", copyTo: "Copier {day} vers", cancel: "Annuler", reset: "Réinitialiser", save: "Enregistrer", current: "actuel", action: "copier", editorTitle: "Titre (facultatif)", editorEntity: "Capteur de programme hebdomadaire" },
  de: { copy: "Kopieren", copyTo: "{day} kopieren nach", cancel: "Abbrechen", reset: "Zurücksetzen", save: "Speichern", current: "aktuell", action: "kopieren", editorTitle: "Titel (optional)", editorEntity: "Wochenprogramm-Sensor" },
};

function stringsFor(language) {
  const code = String(language || "en").slice(0, 2).toLowerCase();
  return { ...STRINGS.en, ...(STRINGS[code] || {}) };
}

/**
 * Short weekday name in the user's language, e.g. ``Mon`` / ``Lun``.
 * ``Intl`` with a fixed date per weekday keeps the card free of translations.
 */
function dayLabel(index, language) {
  const [year, month, day] = [2024, 0, 1 + index];
  try {
    const text = new Intl.DateTimeFormat(language || "en", {
      weekday: "short",
    }).format(new Date(Date.UTC(year, month, day)));
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch (err) {
    return DAYS[index][1];
  }
}

const fmtQuarter = (quarter) => {
  const hour = Math.floor(quarter / 4);
  const minute = (quarter % 4) * 15;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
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
    this._work = null;
    this._dirty = false;
    this._error = "";
    this._paint = null;
    this._dragging = false;
    this._swipe = null;
    this._copyOpen = false;
    this._copySelected = new Set();
    this._language = "en";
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
    const previous = this._config || {};
    this._config = { ...(config || {}) };
    // Home Assistant re-runs setConfig whenever it rebuilds the dashboard: keep
    // the work in progress unless the card now points at another entity.
    if (this._config.entity !== previous.entity) {
      this._work = null;
      this._dirty = false;
      this._day = null;
    }
    if (this._config.season) this._season = this._config.season;
    this._rendered = false;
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

  // ------------------------------------------------------------------- render
  _render() {
    if (!this.shadowRoot) return;
    const state = this._stateObj();
    const title = this._config.title || "Weekly program";
    if (!state) {
      const message = this._config.entity
        ? `Entity ${this._config.entity} not found.`
        : "Pick the weekly-schedule sensor of your thermostat.";
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div
        class="muted">${message}</div></ha-card>`;
      this._rendered = false;
      return;
    }
    if (!this._work) this._loadFromState(state, this._season || "winter");

    const today = state.attributes.today;
    const day = this._day || today || "mon";
    const program = this._work[day] || emptyDay();
    this._language = (this._hass && this._hass.language) || "en";
    const t = stringsFor(this._language);

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="head"><div class="title">${title}</div></div>
        <div class="dial">${this._dialSvg(program, day, today)}</div>
        ${this._error ? `<div class="error">${this._error}</div>` : ""}
        <div class="footer">
          <button class="btn" data-action="reset" ${this._dirty ? "" : "disabled"}>${t.reset}</button>
          <button class="btn primary" data-action="save" ${this._dirty ? "" : "disabled"}>${t.save}</button>
        </div>
      </ha-card>
      ${this._copyOpen ? this._copyPopupHtml(day) : ""}`;
    this._signature = this._stateSignature();
    this._rendered = true;
    this._bind();
  }

  _dialSvg(program, day, today) {
    const parts = [];
    const t = stringsFor(this._language);

    // 1. One cell per hour: an hour is on as soon as one of its quarters is on.
    //    The cell fills its whole grid cell with a butt-ended sector, so the
    //    fill lines up with the grid instead of floating over it.
    for (let hour = 0; hour < HOURS; hour++) {
      const on = program
        .slice(hour * QUARTERS_PER_HOUR, (hour + 1) * QUARTERS_PER_HOUR)
        .some((level) => level > 0);
      const band = on ? ON_BAND : OFF_BAND;
      parts.push(
        `<path class="cell${on ? " on" : " off"}" d="${sectorPath(
          R * band[0],
          R * band[1],
          hour * 15,
          (hour + 1) * 15
        )}" fill="${
          on
            ? `var(--ctr-color-on, ${COLORS[ON_LEVEL]})`
            : `var(--ctr-color-off, ${COLORS[0]})`
        }">
           <title>${on ? "on" : "off"} ${String(hour).padStart(2, "0")}:00–${String(
             (hour + 1) % 24
           ).padStart(2, "0")}:00</title></path>`
      );
    }

    // 2. Grid on top, so every coloured cell keeps its edges.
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

    // 3. Hour numbers: upright, 0 at the top, clockwise, one per cell and
    //    centred in it (not on the spoke).
    for (let hour = 0; hour < HOURS; hour++) {
      const [x, y] = point(R * LABEL_RADIUS, hour * 15 + 7.5);
      parts.push(
        `<text class="hour-label" x="${fmt(x)}" y="${fmt(y + 2.2)}">${hour}</text>`
      );
    }

    // 4. "Now" marker on today's dial.
    if (day === today) {
      const now = new Date();
      const angle = now.getHours() * 15 + Math.floor(now.getMinutes() / 15) * 3.75;
      const [x0, y0] = point(R, angle);
      const [x1, y1] = point(R * 1.05, angle);
      parts.push(
        `<line class="now" x1="${fmt(x0)}" y1="${fmt(y0)}" x2="${fmt(x1)}" y2="${fmt(y1)}"></line>`
      );
    }

    // 5. Centre: day name with ‹ › navigation, like the app.
    const index = DAYS.findIndex(([key]) => key === day);
    const previous = DAYS[(index + DAYS.length - 1) % DAYS.length][0];
    const next = DAYS[(index + 1) % DAYS.length][0];
    const label = dayLabel(index, this._language).toUpperCase();
    parts.push(
      `<text class="nav" data-day="${previous}" x="${fmt(CENTER - R * 0.36)}" y="${CENTER + 4}">‹</text>`,
      `<text class="day-name" x="${CENTER}" y="${CENTER + 1}">${label}</text>`,
      `<text class="day-sub" data-action="copy" x="${CENTER}" y="${CENTER + 13}">⧉ ${t.action}</text>`,
      `<text class="nav" data-day="${next}" x="${fmt(CENTER + R * 0.36)}" y="${CENTER + 4}">›</text>`
    );

    return `<svg viewBox="0 0 ${CENTER * 2} ${CENTER * 2}" role="img"
      aria-label="Weekly program dial">${parts.join("")}</svg>`;
  }

  /** Legend of the two rings: on (T3) and off. */
  _bind() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-day]").forEach((element) =>
      element.addEventListener("click", () => this._goToDay(element.dataset.day))
    );
    root.querySelectorAll("[data-action]").forEach((element) =>
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        this._action(element.dataset.action);
      })
    );
    root.querySelectorAll("[data-copy-day]").forEach((element) =>
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        const day = element.dataset.copyDay;
        if (this._copySelected.has(day)) this._copySelected.delete(day);
        else this._copySelected.add(day);
        this._render();
      })
    );
    const sheet = root.querySelector(".sheet");
    if (sheet) {
      // Clicks inside the dialog must not reach the backdrop (which closes it).
      sheet.addEventListener("click", (event) => event.stopPropagation());
    }

    const svg = root.querySelector("svg");
    if (svg) {
      svg.addEventListener("pointerdown", (event) => this._pointerDown(event));
      svg.addEventListener("pointermove", (event) => this._pointerMove(event));
      svg.addEventListener("pointerup", (event) => this._pointerUp(event));
      svg.addEventListener("click", (event) => this._clickFallback(event));
      svg.addEventListener("pointerleave", () => this._endGesture());
      svg.addEventListener("pointercancel", () => this._endGesture());
    }
  }

  /** Step to another day (used by the ‹ › arrows and by swiping the hub). */
  _goToDay(day) {
    if (!DAYS.some(([key]) => key === day) || day === this._day) return;
    this._day = day;
    this._paint = null;
    this._render();
  }

  _stepDay(offset) {
    const keys = DAYS.map(([key]) => key);
    const index = Math.max(0, keys.indexOf(this._day));
    this._goToDay(keys[(index + offset + keys.length) % keys.length]);
  }

  // -------------------------------------------------------------- interaction
  /** Hour (0…23) under the pointer. */
  _hourFromEvent(event) {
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
    return Math.floor(angle / 15) % HOURS;
  }

  /** True when the pointer is inside the hub (no hour cell there). */
  _insideHub(event) {
    const svg = this.shadowRoot.querySelector("svg");
    if (!svg) return false;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return false;
    const size = CENTER * 2;
    const x = ((event.clientX - rect.left) / rect.width) * size;
    const y = ((event.clientY - rect.top) / rect.height) * size;
    return Math.hypot(x - CENTER, y - CENTER) / R < GRID_INNER;
  }

  _pointerUp(event) {
    this._endGesture();
  }

  /** Toggle on a plain click when the pointer events did not handle it. */
  _clickFallback(event) {
    if (Date.now() - (this._lastPaint || 0) < 800) return;
    const hour = this._hourFromEvent(event);
    if (hour === null) return;
    this._dragOn = !this._hourIsOn(hour);
    this._applyTo(this._dragOn, hour, hour);
  }

  _endGesture() {
    this._dragging = false;
    this._swipe = null;
  }

  _hourIsOn(hour) {
    const program = this._work[this._day];
    const start = hour * QUARTERS_PER_HOUR;
    for (let index = start; index < start + QUARTERS_PER_HOUR; index++) {
      if (program[index] > 0) return true;
    }
    return false;
  }

  _pointerDown(event) {
    const hour = this._hourFromEvent(event);
    if (hour === null) {
      // The hub (inside the numbers) is not a cell: use it to swipe days.
      if (this._insideHub(event)) {
        this._swipe = { x: event.clientX, y: event.clientY, done: false };
      }
      return;
    }
    event.preventDefault();
    this._dragging = true;
    // Clicking an off hour switches it on, clicking an on hour clears it; the
    // whole sweep keeps the direction chosen on the first hour.
    this._dragOn = !this._hourIsOn(hour);
    this._paint = hour;
    this._applyTo(this._dragOn, hour, hour);
  }

  _pointerMove(event) {
    if (this._swipe) {
      const dx = event.clientX - this._swipe.x;
      const dy = event.clientY - this._swipe.y;
      if (!this._swipe.done && Math.abs(dx) > 40 && Math.abs(dy) < 45) {
        this._swipe.done = true;
        this._stepDay(dx < 0 ? 1 : -1);
      }
      return;
    }
    if (!this._dragging) return;
    const hour = this._hourFromEvent(event);
    if (hour === null || hour === this._paint) return;
    this._applyTo(this._dragOn, this._paint, hour);
    this._paint = hour;
  }

  /** Switch the hours between `from` and `to` (inclusive) on or off. */
  _applyTo(on, from, to) {
    const program = this._work[this._day];
    const value = on ? ON_LEVEL : 0;
    // A jump longer than a couple of hours is a pointer that crossed the 00:00
    // seam, not a sweep: touch the target hour only.
    const step = Math.abs(to - from) > 3 ? 0 : to >= from ? 1 : -1;
    if (step === 0) {
      this._setHour(program, to, value);
    } else {
      for (let hour = from; hour !== to + step; hour += step) {
        this._setHour(program, (hour + HOURS) % HOURS, value);
      }
    }
    this._lastPaint = Date.now();
    this._dirty = true;
    this._render();
  }

  _setHour(program, hour, value) {
    const start = hour * QUARTERS_PER_HOUR;
    for (let index = start; index < start + QUARTERS_PER_HOUR; index++) {
      program[index] = value;
    }
  }

  _action(action) {
    if (action === "copy") {
      this._copyOpen = true;
      this._copySelected = new Set([this._nextDay()]);
      this._render();
      return;
    }
    if (action === "copy-cancel") {
      this._copyOpen = false;
      this._render();
      return;
    }
    if (action === "copy-do") {
      copyProgram(this._work, this._day, [...this._copySelected]);
      this._copyOpen = false;
      this._copySelected = new Set();
      this._error = "";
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
    if (action === "save") this._save();
  }

  _nextDay() {
    const keys = DAYS.map(([key]) => key);
    const index = Math.max(0, keys.indexOf(this._day));
    return keys[(index + 1) % keys.length];
  }

  /** Modal with one row per weekday: copy this day onto the selected ones. */
  _copyPopupHtml(source) {
    const t = stringsFor(this._language);
    const index = DAYS.findIndex(([key]) => key === source);
    const rows = DAYS.map(([key], position) => {
      const selected = this._copySelected.has(key);
      const current = key === source;
      return `<button class="day-row" data-copy-day="${key}"
        aria-pressed="${selected}" ${current ? "disabled" : ""}>
        <span class="check">${selected ? "✓" : ""}</span>
        <span class="label">${dayLabel(position, this._language)}</span>
        ${current ? `<span class="hint">${t.current}</span>` : ""}
      </button>`;
    }).join("");
    return `<div class="backdrop" data-action="copy-cancel">
      <div class="sheet">
        <div class="sheet-title">${t.copyTo.replace(
          "{day}",
          dayLabel(index, this._language)
        )}</div>
        <div class="sheet-days">${rows}</div>
        <div class="sheet-actions">
          <button class="btn" data-action="copy-cancel">${t.cancel}</button>
          <button class="btn primary" data-action="copy-do"
            ${this._copySelected.size ? "" : "disabled"}>${t.copy}</button>
        </div>
      </div>
    </div>`;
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

/** Row-based editor shown by "Add card" → CAME Thermostat schedule. */
class CameThermoScheduleCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _emit(patch) {
    this._config = { ...this._config, ...patch };
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: this._config },
        bubbles: true,
        composed: true,
      })
    );
  }

  _render() {
    if (!this.shadowRoot) return;
    const t = stringsFor(this._language || (this._hass && this._hass.language));
    this.shadowRoot.innerHTML = `
      <style>
        .row { display: flex; flex-direction: column; gap: 6px; padding: 8px 0; }
        label { font-size: 0.8rem; color: var(--secondary-text-color); }
        input {
          padding: 9px; border-radius: 6px; font: inherit;
          border: 1px solid var(--divider-color, #444);
          background: var(--card-background-color, #111);
          color: var(--primary-text-color, #eee);
        }
      </style>
      <div class="row">
        <label>${t.editorTitle}</label>
        <input id="title" type="text" value="${this._config.title || ""}">
      </div>
      <div class="row">
        <label>${t.editorEntity}</label>
        <ha-entity-picker id="entity" allow-custom-entity></ha-entity-picker>
      </div>`;

    const picker = this.shadowRoot.querySelector("#entity");
    if (picker) {
      picker.hass = this._hass;
      picker.value = this._config.entity || "";
      picker.includeDomains = ["sensor"];
      picker.addEventListener("value-changed", (event) =>
        this._emit({ entity: event.detail.value })
      );
    }
    const title = this.shadowRoot.querySelector("#title");
    if (title) {
      title.addEventListener("change", () =>
        this._emit({ title: title.value })
      );
    }
  }
}

CameThermoScheduleCard.getConfigElement = () =>
  document.createElement("came-thermo-schedule-card-editor");

// The integration injects this module on every page; guard the registration so a
// leftover copy in `www/` cannot blow up with "already defined".
if (!customElements.get("came-thermo-schedule-card-editor")) {
  customElements.define(
    "came-thermo-schedule-card-editor",
    CameThermoScheduleCardEditor
  );
}
if (!customElements.get("came-thermo-schedule-card")) {
  customElements.define("came-thermo-schedule-card", CameThermoScheduleCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === "came-thermo-schedule-card")) {
  window.customCards.push({
    type: "came-thermo-schedule-card",
    name: "CAME Thermostat schedule",
    description:
      "On/off weekly program of a CAME chronothermostat, as a 24 hour dial.",
    preview: false,
    documentationURL:
      "https://github.com/PirateTokenThemeSong/came-thermo-ha/blob/master/docs/schedule-card.md",
  });
}

// Small API for automations, browser templates and the offline geometry checks.
window.cameThermoSchedule = {
  decodeProfile,
  encodeProfile,
  programsFromProfiles,
  copyProgram,
  sectorPath,
  bandsFromLevels,
  ON_LEVEL,
  OFF_BAND,
  ON_BAND,
  COLORS,
  GRID_CIRCLES,
  R,
};
