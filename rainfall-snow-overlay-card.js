const RSO_STORAGE_KEY = 'rainfall_snow_overlay_settings_v1';
const RSO_START_RATE = 0.01;
const RSO_MAX_DPR = 2;
const RSO_MAX_SLANT = 0.32;
const RSO_TIERS = ['light', 'medium', 'heavy', 'severe'];
const RSO_TIER_RATE = { light: 0.04, medium: 0.25, heavy: 0.9, severe: 1.6 };
const RSO_CURVE = [[0.01, 0.08], [0.04, 0.24], [0.1, 0.38], [0.25, 0.56], [0.5, 0.74], [0.9, 0.9], [1.6, 1]];
const RSO_NON_DASH_PREFIXES = ['/config', '/developer-tools', '/profile', '/history', '/logbook', '/media-browser', '/energy', '/map', '/calendar', '/todo', '/hacs', '/hassio', '/auth', '/onboarding', '/my'];

const RSO_DEFAULTS = {
  title: 'Rainfall / Snow Overlay',
  enabled: false,
  dashboard_scope: 'all',
  dashboard_paths: '',
  precipitation_rate_entity: '',
  precipitation_type_entity: '',
  wind_speed_entity: '',
  wind_direction_entity: '',
  temperature_entity: '',
  weather_entity: '',
  display_mode: 'controls',
  precipitation_mode: 'auto',
  wind_affects_direction: true,
  light_intensity: 100,
  medium_intensity: 100,
  heavy_intensity: 100,
  severe_intensity: 100,
  show_test_controls: true,
  z_index: 9998,
};

const RSO_ENTITY_SCHEMA = [
  { name: 'precipitation_rate_entity', label: 'Precipitation Rate Sensor', domain: 'sensor', selector: { entity: { domain: 'sensor' } } },
  { name: 'precipitation_type_entity', label: 'Precipitation Type Sensor', domain: 'sensor', selector: { entity: { domain: 'sensor' } } },
  { name: 'wind_speed_entity', label: 'Wind Speed Sensor', domain: 'sensor', selector: { entity: { domain: 'sensor' } } },
  { name: 'wind_direction_entity', label: 'Wind Direction Sensor', domain: 'sensor', selector: { entity: { domain: 'sensor' } } },
  { name: 'temperature_entity', label: 'Outdoor Temperature Sensor (Auto Snow)', domain: 'sensor', selector: { entity: { domain: 'sensor', device_class: 'temperature' } } },
  { name: 'weather_entity', label: 'Weather Entity (Optional Fallback)', domain: 'weather', selector: { entity: { domain: 'weather' } } },
];
const RSO_ENTITY_KEYS = RSO_ENTITY_SCHEMA.map((f) => f.name);
const RSO_SCOPE_MODES = [['all', 'All Dashboards'], ['custom', 'Selected Dashboards'], ['off', 'Disabled']];
const RSO_DISPLAY_MODES = [['controls', 'Status & Test Controls'], ['minimal', 'Minimal'], ['hidden', 'Hidden Overlay Only']];
const RSO_PRECIP_MODES = [['auto', 'Auto (Rain / Snow)'], ['rain', 'Rain Only'], ['snow', 'Snow Only']];
const RSO_PREVIEWS = [['live', 'Live'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy'], ['severe', 'Severe'], ['snow', 'Snow'], ['off', 'Off']];

function rsoClamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rsoLerp(a, b, t) { return a + (b - a) * t; }

function rsoNum(v) {
  if (v === null || v === undefined || v === '' || v === 'unavailable' || v === 'unknown' || v === 'none') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return isFinite(n) ? n : null;
}

function rsoEsc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function rsoBool(v, d) {
  if (v === undefined || v === null || v === '') return d;
  if (typeof v === 'string') return !['false', 'off', 'no', '0'].includes(v.toLowerCase());
  return Boolean(v);
}

function rsoPct(v, d) {
  const n = rsoNum(v);
  if (n === null) return d;
  const pct = n > 0 && n <= 3 ? n * 100 : n;
  return Math.round(rsoClamp(pct, 0, 200));
}

function rsoNormalizePathToken(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!s.startsWith('/')) s = '/' + s;
  if (s.length > 1 && s.endsWith('/')) s = s.replace(/\/+$/, '');
  return s;
}

function rsoParsePaths(raw) {
  if (Array.isArray(raw)) {
    return raw.map(rsoNormalizePathToken).filter(Boolean);
  }
  return String(raw || '')
    .split(/[\n,;]+/)
    .map(rsoNormalizePathToken)
    .filter(Boolean);
}

function rsoFormatPaths(raw) {
  const uniq = [];
  rsoParsePaths(raw).forEach((p) => { if (!uniq.includes(p)) uniq.push(p); });
  return uniq.join(', ');
}

function rsoCurrentDashboardPrefix() {
  try {
    const p = String(location.pathname || '/');
    if (!p || p === '/') return '/lovelace';
    const seg = p.split('/').filter(Boolean)[0];
    return seg ? '/' + seg : '/lovelace';
  } catch (e) {
    return '/lovelace';
  }
}

function rsoIsLovelaceRoute() {
  try {
    const p = String(location.pathname || '/');
    if (!p || p === '/') return true;
    for (let i = 0; i < RSO_NON_DASH_PREFIXES.length; i++) {
      const pre = RSO_NON_DASH_PREFIXES[i];
      if (p === pre || p.startsWith(pre + '/')) return false;
    }
    return true;
  } catch (e) {
    return true;
  }
}

function normalizeConfig(config) {
  const c = Object.assign({}, RSO_DEFAULTS, config || {});
  RSO_ENTITY_KEYS.forEach((k) => { c[k] = typeof c[k] === 'string' ? c[k].trim() : ''; });
  c.title = c.title === undefined || c.title === null ? RSO_DEFAULTS.title : String(c.title);
  c.enabled = rsoBool(c.enabled, RSO_DEFAULTS.enabled);
  if (!RSO_SCOPE_MODES.some((m) => m[0] === c.dashboard_scope)) c.dashboard_scope = 'all';
  c.dashboard_paths = rsoFormatPaths(c.dashboard_paths);
  if (!RSO_DISPLAY_MODES.some((m) => m[0] === c.display_mode)) c.display_mode = 'controls';
  if (!RSO_PRECIP_MODES.some((m) => m[0] === c.precipitation_mode)) c.precipitation_mode = 'auto';
  c.wind_affects_direction = rsoBool(c.wind_affects_direction, true);
  c.show_test_controls = rsoBool(c.show_test_controls, true);
  RSO_TIERS.forEach((t) => { c[t + '_intensity'] = rsoPct(c[t + '_intensity'], 100); });
  const z = rsoNum(c.z_index);
  c.z_index = z === null ? RSO_DEFAULTS.z_index : Math.round(z);
  return c;
}

function rsoLoadSavedSettings() {
  try {
    const raw = window.localStorage.getItem(RSO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeConfig(parsed);
  } catch (e) {
    return null;
  }
}

function rsoSaveSettings(settings) {
  const norm = normalizeConfig(settings);
  try {
    window.localStorage.setItem(RSO_STORAGE_KEY, JSON.stringify(norm));
  } catch (e) {}
  return norm;
}

function rsoIntensityFromRate(rate) {
  if (!(rate >= RSO_START_RATE)) return 0;
  const pts = RSO_CURVE;
  if (rate >= pts[pts.length - 1][0]) return 1;
  for (let i = 1; i < pts.length; i++) {
    if (rate <= pts[i][0]) {
      const a = pts[i - 1];
      const b = pts[i];
      return rsoLerp(a[1], b[1], (rate - a[0]) / (b[0] - a[0]));
    }
  }
  return 1;
}

function rsoTierFromRate(rate) {
  if (rate >= 1.2) return 'severe';
  if (rate >= 0.45) return 'heavy';
  if (rate >= 0.12) return 'medium';
  return 'light';
}

function rsoRateToInH(value, unit) {
  const u = String(unit || '').toLowerCase().trim();
  if (u.includes('mm')) return value / 25.4;
  if (u.includes('cm')) return value / 2.54;
  return value;
}

function rsoWindToMph(value, unit) {
  const u = String(unit || '').toLowerCase().trim();
  if (u.includes('km/h') || u.includes('kph')) return value * 0.621371;
  if (u.includes('m/s')) return value * 2.236936;
  if (u.includes('kn') || u.includes('kt')) return value * 1.150779;
  return value;
}

function rsoTempToF(value, unit, hassUnit) {
  const u = String(unit || hassUnit || '').toLowerCase();
  if (u.includes('c') && !u.includes('f')) return value * 9 / 5 + 32;
  return value;
}

function rsoTypeIsSnow(type) {
  const t = String(type || '').toLowerCase();
  return t.includes('snow') || t.includes('sleet') || t.includes('flurr');
}

function rsoTypeIsWet(type) {
  const t = String(type || '').toLowerCase();
  return ['rain', 'hail', 'rain_hail', 'rain_snow', 'snow', 'sleet', 'drizzle', 'shower', 'pouring'].some((k) => t.includes(k));
}

function rsoConditionWet(cond) {
  const c = String(cond || '').toLowerCase();
  return ['rainy', 'pouring', 'lightning-rainy', 'snowy', 'snowy-rainy', 'hail'].includes(c);
}

function rsoConditionRate(cond) {
  const c = String(cond || '').toLowerCase();
  if (c === 'pouring' || c === 'lightning-rainy') return 0.9;
  if (c === 'rainy' || c === 'snowy-rainy' || c === 'hail') return 0.25;
  if (c === 'snowy') return 0.22;
  return 0;
}

function rsoWindSlant(windMph, windDir) {
  const mph = Math.max(0, windMph || 0);
  const mag = rsoClamp(mph / 26, 0, 1) * RSO_MAX_SLANT;
  const dir = rsoNum(windDir);
  let sign = 0.55;
  if (dir !== null) {
    const toward = ((dir + 180) % 360) * Math.PI / 180;
    const east = Math.sin(toward);
    sign = Math.abs(east) < 0.15 ? (east >= 0 ? 0.4 : -0.4) : (east >= 0 ? 1 : -1);
  }
  return rsoClamp(0.045 * sign + sign * mag, -RSO_MAX_SLANT, RSO_MAX_SLANT);
}

function rsoCompass(deg) {
  if (deg === null || deg === undefined || !isFinite(deg)) return '';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function rsoAncestors(el) {
  const out = [];
  let n = el;
  while (n) {
    out.push(n);
    if (n.parentNode) n = n.parentNode;
    else if (n.host) n = n.host;
    else n = null;
    if (n && n.nodeType === 11 && !n.host) n = null;
  }
  return out;
}

function rsoGetHass() {
  try {
    const root = document.querySelector('home-assistant');
    return root && root.hass ? root.hass : null;
  } catch (e) {
    return null;
  }
}

function rsoGetLovelacePanel() {
  try {
    const ha = document.querySelector('home-assistant');
    const main = ha && ha.shadowRoot && ha.shadowRoot.querySelector('home-assistant-main');
    const resolver = main && main.shadowRoot && main.shadowRoot.querySelector('partial-panel-resolver');
    if (!resolver) return null;
    const direct = resolver.querySelector('ha-panel-lovelace');
    if (direct) return direct;
    if (resolver.shadowRoot) {
      const inner = resolver.shadowRoot.querySelector('ha-panel-lovelace');
      if (inner) return inner;
    }
    return null;
  } catch (e) {
    return null;
  }
}

function rsoDetectGlobalEditMode() {
  try {
    const q = new URLSearchParams(location.search || '');
    if (q.get('edit') === '1') return true;
  } catch (e) {}
  try {
    const panel = rsoGetLovelacePanel();
    if (panel) {
      if (panel.lovelace && panel.lovelace.editMode === true) return true;
      const huiRoot = panel.shadowRoot && panel.shadowRoot.querySelector('hui-root');
      if (huiRoot) {
        if (huiRoot.lovelace && huiRoot.lovelace.editMode === true) return true;
        if (huiRoot._editMode === true || huiRoot.editMode === true) return true;
      }
    }
  } catch (e) {}
  return false;
}

function rsoPanelActions() {
  const current = rsoGetLovelacePanel();
  if (!current) return null;
  for (const panel of Array.from(current.parentNode.children).filter((p) => p.localName === 'ha-panel-lovelace')) {
    const root = panel.shadowRoot && panel.shadowRoot.querySelector('hui-root');
    const views = root && root.shadowRoot ? root.shadowRoot.querySelectorAll('hui-view') : [];
    for (const view of Array.from(views)) {
      const panelView = (view.shadowRoot || view).querySelector('hui-panel-view');
      const options = panelView && panelView.shadowRoot && panelView.shadowRoot.querySelector('hui-card-options');
      const actions = options && options.shadowRoot && options.shadowRoot.querySelector('.card-actions');
      if (actions && actions.getBoundingClientRect().height > 0) return actions;
    }
  }
  return null;
}

function rsoAutoDetect(hass) {
  if (!hass || !hass.states) return {};
  const states = Object.values(hass.states);
  const patch = {};
  const sensors = states.filter((s) => s.entity_id.startsWith('sensor.') && s.state !== 'unavailable');
  const dc = (s) => String((s.attributes && s.attributes.device_class) || '').toLowerCase();
  const text = (s) => (s.entity_id + ' ' + String((s.attributes && s.attributes.friendly_name) || '')).toLowerCase();
  const pick = (preds) => {
    for (const fn of preds) {
      const hit = sensors.find(fn);
      if (hit) return hit.entity_id;
    }
    return '';
  };
  const found = {
    precipitation_rate_entity: pick([
      (s) => dc(s) === 'precipitation_intensity' && /intensity|rate/.test(text(s)),
      (s) => dc(s) === 'precipitation_intensity',
      (s) => /(precip|rain).*(rate|intensity)|(rate|intensity).*(precip|rain)/.test(text(s)) && !/probab|chance/.test(text(s)),
    ]),
    precipitation_type_entity: pick([
      (s) => /(precip|rain).*(type)/.test(text(s)),
    ]),
    wind_speed_entity: pick([
      (s) => dc(s) === 'wind_speed' && /wind_speed|wind speed/.test(text(s)) && !/gust|average|avg|max|lull/.test(text(s)),
      (s) => dc(s) === 'wind_speed' && !/gust|average|avg|max|lull/.test(text(s)),
    ]),
    wind_direction_entity: pick([
      (s) => (dc(s) === 'wind_direction' || /wind_direction|wind direction|wind_bearing/.test(text(s))) && !/average|avg|cardinal/.test(text(s)),
    ]),
    temperature_entity: pick([
      (s) => dc(s) === 'temperature' && /weather|outside|outdoor|exterior/.test(text(s)) && !/feel|apparent|dew|indoor|inside/.test(text(s)),
      (s) => dc(s) === 'temperature' && !/feel|apparent|dew|indoor|inside|battery|cpu|disk|water|soil/.test(text(s)),
    ]),
  };
  const weathers = states.filter((s) => s.entity_id.startsWith('weather.'));
  if (weathers.length) {
    const preferred = weathers.find((s) => s.state !== 'unavailable' && s.state !== 'unknown') || weathers[0];
    found.weather_entity = preferred.entity_id;
  }
  Object.entries(found).forEach(([k, v]) => { if (v) patch[k] = v; });
  return patch;
}

function rsoReadLive(hass, cfg, allowDemo) {
  const stateObj = (id) => (id && hass && hass.states ? hass.states[id] || null : null);
  const hassUnit = hass && hass.config && hass.config.unit_system ? hass.config.unit_system.temperature : '';
  const out = { rate: null, rateText: '', type: '', windMph: 0, windText: '', windDir: null, tempF: null, condition: '', demo: false };
  const rateSt = stateObj(cfg.precipitation_rate_entity);
  if (rateSt) {
    const v = rsoNum(rateSt.state);
    const unit = (rateSt.attributes && rateSt.attributes.unit_of_measurement) || '';
    if (v !== null) {
      out.rate = rsoRateToInH(v, unit);
      out.rateText = (Math.round(v * 100) / 100).toFixed(2) + (unit ? ' ' + unit : '');
    }
  }
  const typeSt = stateObj(cfg.precipitation_type_entity);
  if (typeSt && typeSt.state !== 'unavailable' && typeSt.state !== 'unknown') out.type = String(typeSt.state);
  const wSt = stateObj(cfg.wind_speed_entity);
  if (wSt) {
    const v = rsoNum(wSt.state);
    const unit = (wSt.attributes && wSt.attributes.unit_of_measurement) || 'mph';
    if (v !== null) {
      out.windMph = rsoWindToMph(v, unit);
      out.windText = (Math.round(v * 10) / 10).toFixed(1) + ' ' + unit;
    }
  }
  const dSt = stateObj(cfg.wind_direction_entity);
  if (dSt) out.windDir = rsoNum(dSt.state);
  const tSt = stateObj(cfg.temperature_entity);
  if (tSt) {
    const v = rsoNum(tSt.state);
    if (v !== null) out.tempF = rsoTempToF(v, tSt.attributes && tSt.attributes.unit_of_measurement, hassUnit);
  }
  const wx = stateObj(cfg.weather_entity);
  if (wx && wx.state !== 'unavailable' && wx.state !== 'unknown') {
    out.condition = String(wx.state);
    const a = wx.attributes || {};
    if (out.tempF === null) {
      const tv = rsoNum(a.temperature);
      if (tv !== null) out.tempF = rsoTempToF(tv, a.temperature_unit, hassUnit);
    }
    if (!out.windText) {
      const wv = rsoNum(a.wind_speed);
      if (wv !== null) {
        out.windMph = rsoWindToMph(wv, a.wind_speed_unit || 'mph');
        out.windText = (Math.round(wv * 10) / 10).toFixed(1) + ' ' + (a.wind_speed_unit || 'mph');
      }
    }
    if (out.windDir === null) out.windDir = rsoNum(a.wind_bearing);
  }
  if (allowDemo && !rateSt && !typeSt && !wx) {
    out.demo = true;
    out.rate = 0.25;
    out.rateText = '0.25 in/h';
    out.type = 'rain';
    out.windMph = 9;
    out.windText = '9.0 mph';
    out.windDir = 250;
    out.tempF = 48;
  }
  return out;
}

function rsoResolveWeather(hass, cfg, preview, allowDemo) {
  const live = rsoReadLive(hass, cfg, allowDemo);
  const windOn = cfg.wind_affects_direction;
  const mode = cfg.precipitation_mode;
  let rate = live.rate;
  let wet = false;
  if (rate !== null && rate >= RSO_START_RATE) wet = true;
  if (!wet && rsoTypeIsWet(live.type)) { wet = true; if (rate === null || rate < RSO_START_RATE) rate = 0.03; }
  if (!wet && rate === null && rsoConditionWet(live.condition)) { wet = true; rate = rsoConditionRate(live.condition); }
  if (rate === null) rate = 0;
  let snow = false;
  if (mode === 'snow') snow = true;
  else if (mode === 'rain') snow = false;
  else {
    snow = rsoTypeIsSnow(live.type) || ['snowy', 'snowy-rainy'].includes(live.condition.toLowerCase()) ||
      (wet && live.tempF !== null && live.tempF <= 32);
  }
  let tier = wet ? rsoTierFromRate(rate) : '';
  let intensity = 0;
  let previewSnow = null;
  const pv = preview || 'live';
  if (pv === 'off') {
    wet = false;
  } else if (pv === 'snow') {
    wet = true; previewSnow = true; rate = 0.3; tier = 'medium';
  } else if (RSO_TIERS.includes(pv)) {
    wet = true; rate = RSO_TIER_RATE[pv]; tier = pv;
  }
  if (previewSnow !== null) snow = previewSnow;
  else if (RSO_TIERS.includes(pv) && mode !== 'snow') snow = false;
  if (wet) {
    const base = rsoIntensityFromRate(Math.max(rate, RSO_START_RATE));
    const mult = (cfg[tier + '_intensity'] || 0) / 100;
    intensity = mult <= 0 ? 0 : rsoClamp(base * mult, 0.04, 1.8);
    if (intensity <= 0) wet = false;
  }
  const slant = rsoWindSlant(live.windMph, live.windDir);
  return { live, wet, snow, tier, rate, intensity, windOn, mode, slant, preview: pv };
}

function rsoStatusLabel(r) {
  if (r.preview === 'off') return 'Preview Off';
  if (!r.wet) return 'Dry';
  const tier = r.tier ? r.tier.charAt(0).toUpperCase() + r.tier.slice(1) : 'Light';
  return tier + (r.snow ? ' Snow' : ' Rain');
}

function rsoPathInScope(cfg, pathname) {
  if (!cfg || !cfg.enabled) return false;
  if (cfg.dashboard_scope === 'off') return false;
  if (!rsoIsLovelaceRoute()) return false;
  const p = String(pathname || location.pathname || '/');
  if (cfg.dashboard_scope === 'all') {
    return true;
  }
  const list = rsoParsePaths(cfg.dashboard_paths);
  if (!list.length) return false;
  return list.some((pre) => p === pre || p.startsWith(pre + '/'));
}

class RsoEngine {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.bounded = Boolean(opts && opts.bounded);
    this.drops = [];
    this.splashes = [];
    this.ripples = [];
    this.flakes = [];
    this.shimmers = [];
    this.target = { intensity: 0, snow: false, slant: 0, windOn: true };
    this.shown = { intensity: 0, slant: 0 };
    this.running = false;
    this.raf = 0;
    this.lastTs = 0;
    this.time = 0;
    this.cssW = 1;
    this.cssH = 1;
    this.dpr = 1;
    this.scale = 1;
    this.reduceMotion = false;
    try {
      this.reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {}
    this.resize();
  }

  resize() {
    if (!this.canvas) return;
    if (this.bounded) {
      const p = this.canvas.parentElement;
      const r = p ? p.getBoundingClientRect() : { width: 320, height: 180 };
      this.cssW = Math.max(1, Math.round(r.width || 320));
      this.cssH = Math.max(1, Math.round(r.height || 180));
      this.dpr = Math.min(RSO_MAX_DPR, window.devicePixelRatio || 1);
      this.scale = rsoClamp(Math.min(this.cssW / 600, this.cssH / 340), 0.72, 1.15);
    } else {
      this.cssW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
      this.cssH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
      this.dpr = Math.min(RSO_MAX_DPR, window.devicePixelRatio || 1);
      this.scale = rsoClamp(Math.min(this.cssW / 1920, this.cssH / 1080) * 1.15, 0.85, 1.7);
    }
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    if (this.ctx) this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setTarget(t) {
    const switching = Boolean(t.snow) !== Boolean(this.target.snow);
    this.target = {
      intensity: Math.max(0, t.intensity || 0),
      snow: Boolean(t.snow),
      slant: t.slant || 0,
      windOn: Boolean(t.windOn),
    };
    if (switching) {
      this.drops.length = 0;
      this.splashes.length = 0;
      this.ripples.length = 0;
      this.flakes.length = 0;
      this.shimmers.length = 0;
    }
    if (this.target.intensity > 0) this.start();
    else if (!this.running) this.stop(true);
  }

  start() {
    if (!this.canvas) return;
    this.canvas.style.display = 'block';
    this.resize();
    if (this.reduceMotion) {
      this.shown.intensity = this.target.intensity;
      this.shown.slant = this.slantGoal();
      this.drawStatic();
      return;
    }
    if (this.running) return;
    this.running = true;
    this.lastTs = 0;
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
  }

  stop(clear) {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastTs = 0;
    this.drops.length = 0;
    this.splashes.length = 0;
    this.ripples.length = 0;
    this.flakes.length = 0;
    this.shimmers.length = 0;
    this.shown.intensity = 0;
    if (this.canvas) {
      if (this.ctx && clear) this.ctx.clearRect(0, 0, this.cssW, this.cssH);
      this.canvas.style.display = 'none';
    }
  }

  destroy() {
    this.stop(true);
    this.canvas = null;
    this.ctx = null;
  }

  slantGoal() {
    return this.target.windOn ? this.target.slant : 0;
  }

  drawStatic() {
    const k = this.shown.intensity;
    if (this.target.snow) {
      this.syncFlakes(k, true);
      this.drawSnow(k);
    } else {
      this.syncDrops(k, true);
      this.drawRain(k);
    }
  }

  frame(ts) {
    if (!this.running || !this.ctx) return;
    if (!this.lastTs) this.lastTs = ts;
    const dt = rsoClamp((ts - this.lastTs) / 1000, 0, 0.05);
    this.lastTs = ts;
    this.time += dt;
    const goal = this.target.intensity;
    this.shown.intensity = rsoLerp(this.shown.intensity, goal, 1 - Math.pow(0.001, dt));
    this.shown.slant = rsoLerp(this.shown.slant, this.slantGoal(), 1 - Math.pow(0.02, dt));
    if (this.shown.intensity < 0.012 && goal <= 0) {
      this.stop(true);
      return;
    }
    const active = Math.max(this.shown.intensity, goal);
    if (this.target.snow) {
      this.syncFlakes(active, this.flakes.length === 0);
      this.stepSnow(dt, Math.max(this.shown.intensity, 0.08));
      this.drawSnow(this.shown.intensity);
    } else {
      this.syncDrops(active, this.drops.length === 0);
      this.stepRain(dt, Math.max(this.shown.intensity, 0.08));
      this.drawRain(this.shown.intensity);
    }
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }

  areaScale() {
    return (this.cssW * this.cssH) / (this.bounded ? 280 * 180 : 1920 * 1080);
  }

  dropBudget(intensity) {
    const k = rsoClamp(intensity, 0, 1.8);
    let count;
    if (k < 0.34) count = rsoLerp(28, 70, k / 0.34);
    else if (k < 0.68) count = rsoLerp(70, 175, (k - 0.34) / 0.34);
    else if (k <= 1) count = rsoLerp(175, 310, (k - 0.68) / 0.32);
    else count = rsoLerp(310, 520, (k - 1) / 0.8);
    const mult = this.bounded ? 0.32 : 1;
    return Math.round(rsoClamp(count * this.areaScale() * mult, this.bounded ? 12 : 16, this.bounded ? 180 : 620));
  }

  makeDrop(intensity, anywhere) {
    const k = rsoClamp(intensity, 0, 1.5);
    const fg = Math.random() < rsoLerp(0.22, 0.52, rsoClamp(k, 0, 1));
    const depth = fg ? rsoLerp(0.78, 1, Math.random()) : rsoLerp(0.28, 0.62, Math.random());
    const len = rsoLerp(16, 42, depth) * rsoLerp(0.9, 1.32, rsoClamp(k, 0, 1.3)) * this.scale;
    const speed = rsoLerp(520, 1180, depth) * rsoLerp(0.82, 1.26, rsoClamp(k, 0, 1.3)) * this.scale;
    const width = rsoLerp(1.15, 2.35, depth) * rsoLerp(0.95, 1.25, rsoClamp(k, 0, 1.3)) * this.scale;
    let alpha = rsoLerp(0.34, 0.72, depth) * rsoLerp(0.9, 1.1, rsoClamp(k, 0, 1.2));
    if (!fg) alpha *= 0.82;
    return {
      x: Math.random() * (this.cssW + 120) - 60,
      y: anywhere ? Math.random() * this.cssH : -len - Math.random() * this.cssH * 0.2,
      len, speed, width,
      alpha: rsoClamp(alpha, 0.28, 0.82),
      depth, fg,
    };
  }

  syncDrops(intensity, fill) {
    const want = this.dropBudget(intensity);
    while (this.drops.length < want) this.drops.push(this.makeDrop(intensity, Boolean(fill)));
    if (this.drops.length > want) this.drops.length = want;
  }

  spawnSplash(x, intensity, depth) {
    const k = rsoClamp(intensity, 0, 1.3);
    const ground = this.cssH - 2 * this.scale;
    const strength = rsoLerp(0.7, 1.25, rsoClamp(k, 0, 1)) * rsoLerp(0.8, 1.15, depth);
    let n = k < 0.34 ? 2 : 3;
    if (k >= 0.68 && Math.random() < 0.38) n = 2;
    for (let i = 0; i < n; i++) {
      let dir = i % 2 === 0 ? -1 : 1;
      if (i === n - 1 && n > 2) dir = Math.random() < 0.5 ? -1 : 1;
      this.splashes.push({
        x: x + dir * Math.random() * 3 * this.scale,
        y: ground,
        vx: dir * rsoLerp(28, 95, Math.random()) * strength * this.scale,
        vy: -rsoLerp(28, 78, Math.random()) * strength * this.scale,
        life: rsoLerp(0.34, 0.62, Math.random()),
        age: 0,
        r: rsoLerp(1.45, 2.5, depth) * rsoLerp(1, 1.15, rsoClamp(k, 0, 1)) * this.scale,
        alpha: rsoLerp(0.62, 0.84, rsoClamp(k, 0, 1)),
      });
    }
    this.ripples.push({
      x, y: ground, age: 0,
      life: rsoLerp(0.38, 0.7, rsoClamp(k, 0, 1)),
      rx: rsoLerp(5, 11, rsoClamp(k, 0, 1)) * this.scale,
      grow: rsoLerp(22, 58, rsoClamp(k, 0, 1)) * this.scale,
      alpha: rsoLerp(0.48, 0.68, rsoClamp(k, 0, 1)),
    });
    if (this.splashes.length > 520) this.splashes.splice(0, this.splashes.length - 520);
    if (this.ripples.length > 220) this.ripples.splice(0, this.ripples.length - 220);
  }

  stepRain(dt, intensity) {
    const tan = Math.tan(this.shown.slant);
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += d.speed * dt;
      d.x += d.speed * tan * dt;
      if (d.y >= this.cssH - 1) {
        this.spawnSplash(d.x, intensity, d.depth);
        this.drops[i] = this.makeDrop(intensity, false);
        continue;
      }
      if (d.x < -80 || d.x > this.cssW + 80) this.drops[i] = this.makeDrop(intensity, false);
    }
    const ceiling = this.cssH - 34 * this.scale;
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.age += dt;
      if (s.age >= s.life) { this.splashes.splice(i, 1); continue; }
      s.vy += 520 * this.scale * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < ceiling) { s.y = ceiling; s.vy = Math.abs(s.vy) * 0.35; }
      if (s.y > this.cssH - 1) { s.y = this.cssH - 1; s.vy *= -0.15; }
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age >= this.ripples[i].life) this.ripples.splice(i, 1);
    }
  }

  drawRain(intensity) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const k = rsoClamp(intensity, 0, 1.3);
    if (k >= 0.62) {
      const h = rsoLerp(16, 46, rsoClamp((k - 0.62) / 0.38, 0, 1.2)) * this.scale;
      const g = ctx.createLinearGradient(0, this.cssH - h, 0, this.cssH);
      const a = rsoLerp(0.03, 0.09, rsoClamp((k - 0.62) / 0.38, 0, 1.2));
      g.addColorStop(0, 'rgba(190, 216, 236, 0)');
      g.addColorStop(1, 'rgba(206, 226, 242, ' + a.toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, this.cssH - h, this.cssW, h);
    }
    const slant = this.shown.slant;
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        if ((pass === 0 && d.fg) || (pass === 1 && !d.fg)) continue;
        const x2 = d.x - Math.tan(slant) * d.len;
        const y2 = d.y - d.len;
        const grad = ctx.createLinearGradient(d.x, d.y, x2, y2);
        grad.addColorStop(0, 'rgba(226, 240, 252, ' + d.alpha.toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(186, 214, 236, ' + (d.alpha * 0.15).toFixed(3) + ')');
        ctx.beginPath();
        ctx.strokeStyle = grad;
        ctx.lineWidth = d.width;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
    for (let i = 0; i < this.ripples.length; i++) {
      const rp = this.ripples[i];
      const t = rp.age / rp.life;
      const rx = rp.rx + rp.grow * t;
      const ry = Math.max(1.6 * this.scale, rx * 0.28);
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(220, 238, 250, ' + (rp.alpha * (1 - t)).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.2, 1.6 * this.scale);
      ctx.ellipse(rp.x, Math.min(rp.y, this.cssH - ry - 0.5), rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95, false);
      ctx.stroke();
    }
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      const fade = 1 - s.age / s.life;
      ctx.beginPath();
      ctx.fillStyle = 'rgba(232, 244, 255, ' + (s.alpha * fade).toFixed(3) + ')';
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  flakeBudget(intensity) {
    const k = rsoClamp(intensity, 0, 1.8);
    let count;
    if (k < 0.34) count = rsoLerp(24, 62, k / 0.34);
    else if (k < 0.68) count = rsoLerp(62, 145, (k - 0.34) / 0.34);
    else if (k <= 1) count = rsoLerp(145, 245, (k - 0.68) / 0.32);
    else count = rsoLerp(245, 380, (k - 1) / 0.8);
    const mult = this.bounded ? 0.35 : 1;
    return Math.round(rsoClamp(count * this.areaScale() * mult, this.bounded ? 12 : 18, this.bounded ? 140 : 420));
  }

  makeFlake(intensity, anywhere) {
    const k = rsoClamp(intensity, 0, 1.3);
    const fg = Math.random() < rsoLerp(0.24, 0.45, rsoClamp(k, 0, 1));
    const depth = fg ? rsoLerp(0.7, 1, Math.random()) : rsoLerp(0.25, 0.62, Math.random());
    const r = rsoLerp(1.6, 4.4, depth) * rsoLerp(0.9, 1.18, rsoClamp(k, 0, 1.1)) * this.scale;
    const speed = rsoLerp(44, 138, depth) * rsoLerp(0.85, 1.25, rsoClamp(k, 0, 1.2)) * this.scale;
    return {
      x: Math.random() * (this.cssW + 100) - 50,
      y: anywhere ? Math.random() * this.cssH : -r * 2 - Math.random() * this.cssH * 0.2,
      r, speed, depth, fg,
      phase: Math.random() * Math.PI * 2,
      swayAmp: rsoLerp(12, 34, 1 - depth * 0.5) * this.scale,
      swayFreq: rsoLerp(0.9, 2.2, Math.random()),
      alpha: rsoClamp(rsoLerp(0.45, 0.9, depth), 0.35, 0.92),
    };
  }

  syncFlakes(intensity, fill) {
    const want = this.flakeBudget(intensity);
    while (this.flakes.length < want) this.flakes.push(this.makeFlake(intensity, Boolean(fill)));
    if (this.flakes.length > want) this.flakes.length = want;
  }

  stepSnow(dt, intensity) {
    const windVx = Math.tan(this.shown.slant) * 165 * this.scale;
    for (let i = this.flakes.length - 1; i >= 0; i--) {
      const f = this.flakes[i];
      f.y += f.speed * dt;
      const sway = Math.cos(this.time * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (windVx * (0.45 + f.depth * 0.75) + sway) * dt;
      if (f.y >= this.cssH - 1) {
        if (Math.random() < 0.55) {
          this.shimmers.push({
            x: f.x, y: this.cssH - 2 * this.scale,
            r: f.r * 1.15, age: 0, life: rsoLerp(0.55, 1.1, Math.random()),
            alpha: f.alpha * 0.65,
          });
          if (this.shimmers.length > 180) this.shimmers.splice(0, this.shimmers.length - 180);
        }
        this.flakes[i] = this.makeFlake(intensity, false);
        continue;
      }
      if (f.x < -60) f.x = this.cssW + 40;
      else if (f.x > this.cssW + 60) f.x = -40;
    }
    for (let i = this.shimmers.length - 1; i >= 0; i--) {
      this.shimmers[i].age += dt;
      if (this.shimmers[i].age >= this.shimmers[i].life) this.shimmers.splice(i, 1);
    }
  }

  drawSnow(intensity) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const k = rsoClamp(intensity, 0, 1.3);
    const frostH = rsoLerp(10, 30, rsoClamp(k, 0, 1)) * this.scale;
    const fgGrad = ctx.createLinearGradient(0, this.cssH - frostH, 0, this.cssH);
    fgGrad.addColorStop(0, 'rgba(225, 240, 255, 0)');
    fgGrad.addColorStop(1, 'rgba(235, 245, 255, ' + rsoLerp(0.03, 0.1, rsoClamp(k, 0, 1)).toFixed(3) + ')');
    ctx.fillStyle = fgGrad;
    ctx.fillRect(0, this.cssH - frostH, this.cssW, frostH);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        if ((pass === 0 && f.fg) || (pass === 1 && !f.fg)) continue;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        g.addColorStop(0, 'rgba(255, 255, 255, ' + f.alpha.toFixed(3) + ')');
        g.addColorStop(0.55, 'rgba(228, 242, 255, ' + (f.alpha * 0.72).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(210, 232, 255, 0)');
        ctx.beginPath();
        ctx.fillStyle = g;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < this.shimmers.length; i++) {
      const s = this.shimmers[i];
      const fade = 1 - s.age / s.life;
      ctx.beginPath();
      ctx.fillStyle = 'rgba(242, 249, 255, ' + (s.alpha * fade).toFixed(3) + ')';
      ctx.ellipse(s.x, s.y, s.r * 1.4, Math.max(1.2, s.r * 0.55), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

class RsoGlobalController {
  constructor() {
    this.savedSettings = rsoLoadSavedSettings();
    this.seedConfig = null;
    this.draft = null;
    this.preview = 'live';
    this.editMode = false;
    this.modalOpen = false;
    this.savedNotice = false;
    this.listeners = new Set();
    this.canvas = null;
    this.engine = null;
    this.uiHost = null;
    this.uiRoot = null;
    this.lastResolved = null;
    this.pollTimer = 0;
    this._onNav = () => this.poll();
    this._onResize = () => { if (this.engine) this.engine.resize(); this._placeFab(); };
    this._onStorage = (ev) => {
      if (ev && ev.key === RSO_STORAGE_KEY) {
        this.savedSettings = rsoLoadSavedSettings();
        this.poll();
        this._notify();
      }
    };
    this._onKeyDown = (ev) => {
      if (this.modalOpen && ev.key === 'Escape') {
        this.closeModal();
      }
    };
  }

  boot() {
    if (this.pollTimer) return;
    this._ensureCanvas();
    this._ensureUiHost();
    window.addEventListener('resize', this._onResize, { passive: true });
    window.addEventListener('location-changed', this._onNav);
    window.addEventListener('popstate', this._onNav);
    window.addEventListener('storage', this._onStorage);
    window.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('visibilitychange', this._onNav);
    window.addEventListener('scroll', () => this._placeFab(), { passive: true, capture: true });
    try {
      const wrap = (fn) => (...args) => {
        const ret = fn(...args);
        try { this.poll(); } catch (e) {}
        return ret;
      };
      if (history.pushState && !history.pushState.__rsoWrapped) {
        const origPush = history.pushState.bind(history);
        const wrappedPush = wrap(origPush);
        wrappedPush.__rsoWrapped = true;
        history.pushState = wrappedPush;
      }
      if (history.replaceState && !history.replaceState.__rsoWrapped) {
        const origReplace = history.replaceState.bind(history);
        const wrappedReplace = wrap(origReplace);
        wrappedReplace.__rsoWrapped = true;
        history.replaceState = wrappedReplace;
      }
    } catch (e) {}
    this.poll();
    this.pollTimer = window.setInterval(() => this.poll(), 1000);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    this.listeners.forEach((fn) => {
      try { fn(); } catch (e) {}
    });
  }

  getActiveSettings() {
    if (this.modalOpen && this.draft) return this.draft;
    if (this.savedSettings) return this.savedSettings;
    if (this.seedConfig) return this.seedConfig;
    return normalizeConfig({});
  }

  seedFromCard(cardCfg) {
    if (!cardCfg) return;
    const hasEntities = RSO_ENTITY_KEYS.some((k) => cardCfg[k]);
    const seeded = normalizeConfig(Object.assign({}, cardCfg, {
      enabled: cardCfg.enabled !== undefined ? cardCfg.enabled : hasEntities,
    }));
    this.seedConfig = seeded;
    if (!this.savedSettings) {
      this.poll();
      this._notify();
    }
  }

  setPreview(pv) {
    if (!RSO_PREVIEWS.some((p) => p[0] === pv)) return;
    this.preview = pv;
    this.poll();
    this._renderUi();
    this._notify();
  }

  updateLiveSetting(patch) {
    const base = this.getActiveSettings();
    const next = normalizeConfig(Object.assign({}, base, patch));
    this.savedSettings = rsoSaveSettings(next);
    if (this.modalOpen && this.draft) {
      this.draft = normalizeConfig(Object.assign({}, this.draft, patch));
    }
    this.poll();
    this._renderUi();
    this._notify();
  }

  openModal(initialSeed) {
    const base = this.savedSettings || (initialSeed ? normalizeConfig(Object.assign({}, initialSeed, { enabled: true })) : this.seedConfig) || normalizeConfig({ enabled: true, dashboard_scope: 'custom', dashboard_paths: rsoCurrentDashboardPrefix() });
    this.draft = normalizeConfig(base);
    this.modalOpen = true;
    this.savedNotice = false;
    this.poll();
    this._renderUi();
  }

  closeModal() {
    this.modalOpen = false;
    this.draft = null;
    this.savedNotice = false;
    this.preview = 'live';
    this.poll();
    this._renderUi();
    this._notify();
  }

  saveModal() {
    if (!this.draft) return;
    this.savedSettings = rsoSaveSettings(this.draft);
    this.preview = 'live';
    this.savedNotice = true;
    this.poll();
    this._renderUi();
    this._notify();
    window.setTimeout(() => {
      if (this.modalOpen && this.savedNotice) {
        this.savedNotice = false;
        this._renderUi();
      }
    }, 1800);
  }

  resetDefaults() {
    const hass = rsoGetHass();
    const detected = rsoAutoDetect(hass);
    this.draft = normalizeConfig(Object.assign({}, RSO_DEFAULTS, detected, {
      enabled: true,
      dashboard_scope: 'custom',
      dashboard_paths: rsoCurrentDashboardPrefix(),
    }));
    this.preview = 'live';
    this.savedNotice = false;
    this.poll();
    this._renderUi();
  }

  _ensureCanvas() {
    if (this.canvas && this.canvas.isConnected) return;
    const existing = document.getElementById('rso-global-overlay');
    if (existing) existing.remove();
    const c = document.createElement('canvas');
    c.id = 'rso-global-overlay';
    c.setAttribute('aria-hidden', 'true');
    const s = c.style;
    s.position = 'fixed';
    s.inset = '0';
    s.top = '0';
    s.left = '0';
    s.width = '100%';
    s.height = '100%';
    s.maxWidth = '100%';
    s.maxHeight = '100%';
    s.overflow = 'hidden';
    s.pointerEvents = 'none';
    s.display = 'none';
    s.zIndex = String(RSO_DEFAULTS.z_index);
    s.margin = '0';
    s.padding = '0';
    s.border = '0';
    (document.body || document.documentElement).appendChild(c);
    this.canvas = c;
    this.engine = new RsoEngine(c, { bounded: false });
  }

  _ensureUiHost() {
    if (this.uiHost && this.uiHost.isConnected) return;
    const existing = document.getElementById('rso-edit-ui-host');
    if (existing) existing.remove();
    const host = document.createElement('div');
    host.id = 'rso-edit-ui-host';
    host.style.display = 'none';
    const root = host.attachShadow({ mode: 'open' });
    (document.body || document.documentElement).appendChild(host);
    this.uiHost = host;
    this.uiRoot = root;
  }

  poll() {
    this._ensureCanvas();
    this._ensureUiHost();
    const prevEdit = this.editMode;
    this.editMode = rsoIsLovelaceRoute() && rsoDetectGlobalEditMode();
    const cfg = this.getActiveSettings();
    const hass = rsoGetHass();
    const allowPreviewHere = this.modalOpen && this.preview !== 'live' && this.preview !== 'off';
    const inScope = rsoPathInScope(cfg, location.pathname);
    const shouldRender = (inScope || allowPreviewHere) && document.visibilityState !== 'hidden';
    const resolved = rsoResolveWeather(hass, cfg, this.preview, false);
    this.lastResolved = resolved;
    if (this.canvas) {
      this.canvas.style.zIndex = String(rsoClamp(cfg.z_index || RSO_DEFAULTS.z_index, 1, 9998));
    }
    if (shouldRender && resolved.wet && resolved.intensity > 0) {
      this.engine.setTarget({
        intensity: resolved.intensity,
        snow: resolved.snow,
        slant: resolved.slant,
        windOn: resolved.windOn,
      });
    } else if (this.engine) {
      this.engine.setTarget({ intensity: 0, snow: resolved.snow, slant: resolved.slant, windOn: resolved.windOn });
      if (!inScope && !allowPreviewHere) this.engine.stop(true);
    }
    if (this.modalOpen) {
      this._updateModalStatus(resolved);
    } else if (this.editMode) {
      if (prevEdit !== this.editMode || !this.uiRoot || !this.uiRoot.getElementById('open-fab')) {
        this._renderUi();
      }
      this._placeFab();
    } else if (prevEdit !== this.editMode || (this.uiHost && this.uiHost.style.display !== 'none')) {
      this._renderUi();
    }
  }

  _placeFab() {
    const fab = this.uiRoot && this.uiRoot.getElementById('open-fab');
    if (!fab) return;
    const actions = rsoPanelActions();
    let right = 20;
    let bottom = 20;
    if (actions) {
      const bar = actions.parentElement.getBoundingClientRect();
      const more = actions.querySelector('.right');
      const edit = actions.querySelector('ha-button');
      const w = fab.offsetWidth;
      const h = fab.offsetHeight;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight;
      const moreLeft = more ? more.getBoundingClientRect().left : bar.right;
      const editRight = edit ? edit.getBoundingClientRect().right : bar.left;
      const visible = bar.height > 0 && bar.top >= 0 && bar.top + h <= vh;
      if (visible && moreLeft - editRight >= w + 32) {
        right = vw - (moreLeft - 16);
        bottom = Math.max(0, vh - bar.top - (bar.height + h) / 2);
      } else if (visible) {
        bottom = vh - bar.top + 12;
      }
    }
    const r = Math.round(right) + 'px';
    const b = Math.round(bottom) + 'px';
    if (fab.style.right !== r) fab.style.right = r;
    if (fab.style.bottom !== b) fab.style.bottom = b;
  }

  _updateModalStatus(r) {
    if (!this.uiRoot || !this.modalOpen) return;
    const pill = this.uiRoot.querySelector('.status-pill');
    if (pill) {
      pill.textContent = rsoStatusLabel(r);
      pill.className = 'status-pill' + (r.wet ? (r.snow ? ' snow' : ' rain') : '');
    }
  }

  getState() {
    const cfg = this.getActiveSettings();
    const r = this.lastResolved || { wet: false, snow: false, tier: '', intensity: 0 };
    return {
      enabled: cfg.enabled,
      scope: cfg.dashboard_scope,
      paths: cfg.dashboard_paths,
      inScope: rsoPathInScope(cfg, location.pathname),
      editMode: this.editMode,
      modalOpen: this.modalOpen,
      running: Boolean(this.engine && this.engine.running),
      preview: this.preview,
      wet: r.wet,
      snow: r.snow,
      tier: r.tier,
      intensity: r.intensity,
      drops: this.engine ? this.engine.drops.length : 0,
      flakes: this.engine ? this.engine.flakes.length : 0,
      splashes: this.engine ? this.engine.splashes.length : 0,
      ripples: this.engine ? this.engine.ripples.length : 0,
      canvasVisible: Boolean(this.canvas && this.canvas.style.display !== 'none'),
    };
  }

  _entityOptionsHtml(hass, domain, currentVal) {
    const items = [];
    if (hass && hass.states) {
      Object.values(hass.states).forEach((s) => {
        if (!s.entity_id.startsWith(domain + '.')) return;
        const fn = (s.attributes && s.attributes.friendly_name) || s.entity_id;
        items.push({ id: s.entity_id, label: fn === s.entity_id ? s.entity_id : fn + ' (' + s.entity_id + ')' });
      });
    }
    items.sort((a, b) => a.label.localeCompare(b.label));
    const hasCurrent = !currentVal || items.some((it) => it.id === currentVal);
    let html = '<option value="">— None —</option>';
    if (!hasCurrent) {
      html += '<option value="' + rsoEsc(currentVal) + '" selected>' + rsoEsc(currentVal) + '</option>';
    }
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      html += '<option value="' + rsoEsc(it.id) + '"' + (it.id === currentVal ? ' selected' : '') + '>' + rsoEsc(it.label) + '</option>';
    }
    return html;
  }

  _renderUi() {
    if (!this.uiHost || !this.uiRoot) return;
    if (!this.editMode && !this.modalOpen) {
      this.uiHost.style.display = 'none';
      if (this.uiRoot.innerHTML) this.uiRoot.innerHTML = '';
      return;
    }
    this.uiHost.style.display = 'block';
    const r = this.lastResolved || rsoResolveWeather(rsoGetHass(), this.getActiveSettings(), this.preview, false);
    if (!this.modalOpen) {
      this.uiRoot.innerHTML = '<style>' + this._uiCss() + '</style>' +
        '<button type="button" class="fab" id="open-fab" title="Configure Dashboard Rain / Snow Overlay">' +
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M16 13v8"/><path d="M8 13v8"/><path d="M12 15v8"/>' +
        '<path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/>' +
        '</svg>' +
        '<span>Rain / Snow Overlay</span>' +
        '</button>';
      const btn = this.uiRoot.getElementById('open-fab');
      if (btn) btn.addEventListener('click', () => this.openModal());
      this._placeFab();
      return;
    }

    const d = this.draft || this.getActiveSettings();
    const hass = rsoGetHass();
    const curDash = rsoCurrentDashboardPrefix();
    const activeBadge = rsoStatusLabel(r);

    const previewBtns = RSO_PREVIEWS.map(([k, lbl]) =>
      '<button type="button" class="chip' + (this.preview === k ? ' on' : '') + '" data-pv="' + k + '">' + lbl + '</button>'
    ).join('');

    const scopeBtns = RSO_SCOPE_MODES.map(([k, lbl]) =>
      '<button type="button" class="seg-btn' + (d.dashboard_scope === k ? ' on' : '') + '" data-scope="' + k + '">' + lbl + '</button>'
    ).join('');

    const modeBtns = RSO_PRECIP_MODES.map(([k, lbl]) =>
      '<button type="button" class="seg-btn' + (d.precipitation_mode === k ? ' on' : '') + '" data-mode="' + k + '">' + lbl + '</button>'
    ).join('');

    const entityRows = RSO_ENTITY_SCHEMA.map((f) =>
      '<div class="field">' +
      '<label for="sel-' + f.name + '">' + rsoEsc(f.label) + '</label>' +
      '<select id="sel-' + f.name + '" data-ent="' + f.name + '">' +
      this._entityOptionsHtml(hass, f.domain, d[f.name]) +
      '</select></div>'
    ).join('');

    const sliderRows = RSO_TIERS.map((t) => {
      const label = t.charAt(0).toUpperCase() + t.slice(1);
      const val = d[t + '_intensity'];
      return '<div class="slider-row">' +
        '<div class="slider-top"><span>' + label + '</span><span class="slider-val" id="val-' + t + '">' + val + '%</span></div>' +
        '<input type="range" min="0" max="200" step="5" value="' + val + '" data-tier="' + t + '">' +
        '</div>';
    }).join('');

    this.uiRoot.innerHTML = '<style>' + this._uiCss() + '</style>' +
      '<div class="backdrop" id="backdrop">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-label="Rain and Snow Overlay Settings">' +
      '<div class="m-head">' +
      '<div class="m-title-wrap">' +
      '<div class="m-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 13v8"/><path d="M8 13v8"/><path d="M12 15v8"/><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/></svg></div>' +
      '<div><div class="m-title">Rain / Snow Overlay</div><div class="m-sub">Invisible dashboard-wide weather effect</div></div>' +
      '</div>' +
      '<div class="m-head-right">' +
      '<span class="status-pill' + (r.wet ? (r.snow ? ' snow' : ' rain') : '') + '">' + rsoEsc(activeBadge) + '</span>' +
      '<button type="button" class="close-btn" id="close-btn" aria-label="Close">×</button>' +
      '</div></div>' +
      '<div class="m-body">' +
      '<div class="sec">' +
      '<div class="sec-h">Live Full-Screen Preview</div>' +
      '<div class="chips">' + previewBtns + '</div>' +
      '</div>' +
      '<div class="sec">' +
      '<div class="sec-h">Activation &amp; Dashboard Scope</div>' +
      '<label class="toggle-row">' +
      '<span>Enable Dashboard-Wide Overlay</span>' +
      '<input type="checkbox" id="chk-enabled"' + (d.enabled ? ' checked' : '') + '>' +
      '</label>' +
      '<div class="seg-row">' + scopeBtns + '</div>' +
      (d.dashboard_scope === 'custom'
        ? '<div class="field path-field">' +
          '<label for="inp-paths">Dashboard URL Prefixes (comma-separated)</label>' +
          '<div class="path-row">' +
          '<input type="text" id="inp-paths" value="' + rsoEsc(d.dashboard_paths) + '" placeholder="/lovelace, /dashboard-home">' +
          '<button type="button" class="btn-soft" id="btn-cur-dash">Use ' + rsoEsc(curDash) + '</button>' +
          '</div></div>'
        : '') +
      '</div>' +
      '<div class="sec">' +
      '<div class="sec-h-row"><span class="sec-h">Weather Entities</span><button type="button" class="btn-soft" id="btn-autodetect">Auto-Detect Sensors</button></div>' +
      '<div class="ent-grid">' + entityRows + '</div>' +
      '</div>' +
      '<div class="sec">' +
      '<div class="sec-h">Precipitation Mode &amp; Wind</div>' +
      '<div class="seg-row">' + modeBtns + '</div>' +
      '<label class="toggle-row">' +
      '<span>Wind Affects Rain / Snow Direction</span>' +
      '<input type="checkbox" id="chk-wind"' + (d.wind_affects_direction ? ' checked' : '') + '>' +
      '</label>' +
      '</div>' +
      '<div class="sec">' +
      '<div class="sec-h">Intensity Scaling (0% – 200%)</div>' +
      '<div class="sliders">' + sliderRows + '</div>' +
      '</div>' +
      '</div>' +
      '<div class="m-foot">' +
      '<button type="button" class="btn-ghost" id="btn-reset">Reset Defaults</button>' +
      '<div class="m-foot-right">' +
      (this.savedNotice ? '<span class="saved-tag">Saved</span>' : '') +
      '<button type="button" class="btn-ghost" id="btn-cancel">Close</button>' +
      '<button type="button" class="btn-primary" id="btn-save">Save Settings</button>' +
      '</div></div>' +
      '</div></div>';

    this._bindModalEvents();
  }

  _bindModalEvents() {
    const r = this.uiRoot;
    if (!r || !this.draft) return;
    const backdrop = r.getElementById('backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) this.closeModal();
      });
    }
    const closeBtn = r.getElementById('close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => this.closeModal());
    const cancelBtn = r.getElementById('btn-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', () => this.closeModal());
    const saveBtn = r.getElementById('btn-save');
    if (saveBtn) saveBtn.addEventListener('click', () => this.saveModal());
    const resetBtn = r.getElementById('btn-reset');
    if (resetBtn) resetBtn.addEventListener('click', () => this.resetDefaults());

    r.querySelectorAll('[data-pv]').forEach((btn) => {
      btn.addEventListener('click', () => this.setPreview(btn.getAttribute('data-pv')));
    });

    const chkEnabled = r.getElementById('chk-enabled');
    if (chkEnabled) {
      chkEnabled.addEventListener('change', () => {
        this.draft.enabled = chkEnabled.checked;
        this.poll();
      });
    }

    r.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.dashboard_scope = btn.getAttribute('data-scope');
        if (this.draft.dashboard_scope === 'custom' && !this.draft.dashboard_paths) {
          this.draft.dashboard_paths = rsoCurrentDashboardPrefix();
        }
        this.poll();
        this._renderUi();
      });
    });

    const inpPaths = r.getElementById('inp-paths');
    if (inpPaths) {
      inpPaths.addEventListener('input', () => {
        this.draft.dashboard_paths = inpPaths.value;
        this.poll();
      });
      inpPaths.addEventListener('change', () => {
        this.draft.dashboard_paths = rsoFormatPaths(inpPaths.value);
        inpPaths.value = this.draft.dashboard_paths;
        this.poll();
      });
    }

    const btnCurDash = r.getElementById('btn-cur-dash');
    if (btnCurDash) {
      btnCurDash.addEventListener('click', () => {
        const cur = rsoCurrentDashboardPrefix();
        const existing = rsoParsePaths(this.draft.dashboard_paths);
        if (!existing.includes(cur)) existing.push(cur);
        this.draft.dashboard_paths = existing.join(', ');
        this.poll();
        this._renderUi();
      });
    }

    const btnAuto = r.getElementById('btn-autodetect');
    if (btnAuto) {
      btnAuto.addEventListener('click', () => {
        const found = rsoAutoDetect(rsoGetHass());
        Object.assign(this.draft, found);
        this.poll();
        this._renderUi();
      });
    }

    r.querySelectorAll('[data-ent]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const k = sel.getAttribute('data-ent');
        this.draft[k] = sel.value;
        this.poll();
      });
    });

    r.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.precipitation_mode = btn.getAttribute('data-mode');
        this.poll();
        this._renderUi();
      });
    });

    const chkWind = r.getElementById('chk-wind');
    if (chkWind) {
      chkWind.addEventListener('change', () => {
        this.draft.wind_affects_direction = chkWind.checked;
        this.poll();
      });
    }

    r.querySelectorAll('[data-tier]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const t = inp.getAttribute('data-tier');
        const v = rsoPct(inp.value, 100);
        this.draft[t + '_intensity'] = v;
        const valEl = r.getElementById('val-' + t);
        if (valEl) valEl.textContent = v + '%';
        this.poll();
      });
    });
  }

  _uiCss() {
    return `
      :host { all: initial; font-family: var(--primary-font-family, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif); }
      * { box-sizing: border-box; }
      .fab {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 10001;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 11px 16px;
        border-radius: 999px;
        border: 1px solid rgba(125, 195, 255, 0.42);
        background: rgba(15, 23, 38, 0.92);
        color: #eef6ff;
        font-size: 14px;
        font-weight: 600;
        letter-spacing: 0.01em;
        cursor: pointer;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.12);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
      }
      .fab:hover {
        transform: translateY(-1px);
        border-color: rgba(147, 210, 255, 0.72);
        background: rgba(20, 32, 54, 0.96);
      }
      .backdrop {
        position: fixed;
        inset: 0;
        z-index: 10002;
        background: rgba(6, 10, 18, 0.46);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 18px;
      }
      .modal {
        width: min(680px, 100%);
        max-height: min(88vh, 840px);
        display: flex;
        flex-direction: column;
        border-radius: 18px;
        border: 1px solid rgba(148, 197, 245, 0.26);
        background: rgba(14, 21, 34, 0.94);
        color: #f1f5f9;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.08);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        overflow: hidden;
      }
      .m-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 16px 20px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.09);
      }
      .m-title-wrap { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .m-icon {
        width: 40px; height: 40px; border-radius: 12px; flex: 0 0 auto;
        display: flex; align-items: center; justify-content: center;
        background: rgba(56, 189, 248, 0.16); color: #7dd3fc;
        border: 1px solid rgba(125, 211, 252, 0.28);
      }
      .m-title { font-size: 18px; font-weight: 700; color: #f8fafc; line-height: 1.2; }
      .m-sub { font-size: 13px; color: #94a3b8; margin-top: 2px; }
      .m-head-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
      .status-pill {
        padding: 5px 12px; border-radius: 999px; font-size: 13px; font-weight: 600;
        background: rgba(148, 163, 184, 0.16); color: #cbd5e1;
        border: 1px solid rgba(148, 163, 184, 0.25);
      }
      .status-pill.rain { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; border-color: rgba(125, 211, 252, 0.42); }
      .status-pill.snow { background: rgba(226, 232, 240, 0.2); color: #f8fafc; border-color: rgba(241, 245, 249, 0.45); }
      .close-btn {
        width: 34px; height: 34px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.06); color: #e2e8f0; font-size: 22px; line-height: 1;
        cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      }
      .close-btn:hover { background: rgba(255, 255, 255, 0.14); }
      .m-body {
        padding: 16px 20px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .sec {
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 14px;
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }
      .sec-h-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .sec-h { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #93c5fd; }
      .chips { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip {
        padding: 8px 13px; border-radius: 10px; font-size: 14px; font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.05); color: #dbeafe; cursor: pointer;
      }
      .chip:hover { background: rgba(255, 255, 255, 0.12); }
      .chip.on { background: rgba(56, 189, 248, 0.28); border-color: #7dd3fc; color: #ffffff; }
      .seg-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .seg-btn {
        padding: 9px 10px; border-radius: 10px; font-size: 14px; font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.05); color: #cbd5e1; cursor: pointer;
      }
      .seg-btn:hover { background: rgba(255, 255, 255, 0.11); }
      .seg-btn.on { background: rgba(56, 189, 248, 0.26); border-color: #7dd3fc; color: #ffffff; }
      .toggle-row {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        font-size: 15px; font-weight: 500; color: #f1f5f9; cursor: pointer;
      }
      .toggle-row input[type="checkbox"] {
        width: 20px; height: 20px; accent-color: #38bdf8; cursor: pointer;
      }
      .field { display: flex; flex-direction: column; gap: 5px; }
      .field label { font-size: 13px; font-weight: 600; color: #cbd5e1; }
      .field input[type="text"], .field select {
        width: 100%; padding: 9px 11px; border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(9, 14, 24, 0.9); color: #f8fafc; font-size: 14px;
      }
      .field input[type="text"]:focus, .field select:focus {
        outline: none; border-color: #7dd3fc;
      }
      .path-row { display: flex; gap: 8px; align-items: center; }
      .path-row input { flex: 1 1 auto; min-width: 0; }
      .ent-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
      .sliders { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
      .slider-row { display: flex; flex-direction: column; gap: 6px; }
      .slider-top { display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; color: #e2e8f0; }
      .slider-val { color: #7dd3fc; font-variant-numeric: tabular-nums; }
      input[type="range"] { width: 100%; accent-color: #38bdf8; cursor: pointer; }
      .btn-soft {
        padding: 7px 12px; border-radius: 9px; font-size: 13px; font-weight: 600;
        border: 1px solid rgba(125, 211, 252, 0.34);
        background: rgba(56, 189, 248, 0.14); color: #bae6fd; cursor: pointer; white-space: nowrap;
      }
      .btn-soft:hover { background: rgba(56, 189, 248, 0.24); }
      .m-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 14px 20px; border-top: 1px solid rgba(255, 255, 255, 0.09);
        background: rgba(10, 16, 27, 0.65);
      }
      .m-foot-right { display: flex; align-items: center; gap: 10px; }
      .saved-tag { font-size: 14px; font-weight: 600; color: #4ade80; }
      .btn-ghost {
        padding: 9px 15px; border-radius: 10px; font-size: 14px; font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.05); color: #e2e8f0; cursor: pointer;
      }
      .btn-ghost:hover { background: rgba(255, 255, 255, 0.12); }
      .btn-primary {
        padding: 9px 18px; border-radius: 10px; font-size: 14px; font-weight: 700;
        border: 1px solid rgba(125, 211, 252, 0.5);
        background: linear-gradient(135deg, #0284c7, #2563eb); color: #ffffff; cursor: pointer;
      }
      .btn-primary:hover { filter: brightness(1.08); }
      @media (max-width: 600px) {
        .ent-grid, .sliders, .seg-row { grid-template-columns: 1fr; }
        .path-row { flex-direction: column; align-items: stretch; }
      }
    `;
  }
}

function rsoGetController() {
  if (!window.__rsoGlobalController) {
    window.__rsoGlobalController = new RsoGlobalController();
  }
  return window.__rsoGlobalController;
}

class RainfallSnowOverlayCard extends HTMLElement {
  static getStubConfig(hass) {
    return Object.assign({}, RSO_DEFAULTS, {
      enabled: true,
      dashboard_scope: 'custom',
      dashboard_paths: rsoCurrentDashboardPrefix(),
    }, rsoAutoDetect(hass));
  }

  static getConfigElement() {
    return document.createElement('rainfall-snow-overlay-card-editor');
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = normalizeConfig({});
    this._hass = null;
    this._rendered = false;
    this._shellKey = '';
    this._previewFlag = false;
    this._boundCanvas = null;
    this._boundEngine = null;
    this._unsub = null;
    this._onClick = (ev) => this._handleClick(ev);
    this._onResize = () => { if (this._boundEngine) this._boundEngine.resize(); };
  }

  set preview(val) {
    this._previewFlag = Boolean(val);
    this._update();
  }

  get preview() { return this._previewFlag; }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  setConfig(config) {
    this._config = normalizeConfig(config);
    if (!this._inPicker()) {
      rsoGetController().seedFromCard(this._config);
    }
    this._update();
  }

  getCardSize() {
    if (this._config.display_mode === 'hidden') return 0;
    return this._config.display_mode === 'minimal' ? 2 : 4;
  }

  getGridOptions() {
    if (this._config.display_mode === 'hidden') {
      return { columns: 12, min_columns: 6, rows: 1, min_rows: 1 };
    }
    if (this._config.display_mode === 'minimal') {
      return { columns: 12, min_columns: 6, rows: 2, min_rows: 1 };
    }
    return { columns: 12, min_columns: 6, rows: 4, min_rows: 3 };
  }

  connectedCallback() {
    window.addEventListener('resize', this._onResize, { passive: true });
    this._unsub = rsoGetController().subscribe(() => this._update());
    if (!this._inPicker()) {
      rsoGetController().seedFromCard(this._config);
    }
    this._update();
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this._onResize);
    if (this._unsub) { this._unsub(); this._unsub = null; }
    const ctrl = rsoGetController();
    if (ctrl && ctrl.preview !== 'live') {
      if (ctrl.modalOpen) ctrl.closeModal();
      else ctrl.setPreview('live');
    }
    this._teardownBounded();
    this._restoreParentSlot();
  }

  _teardownBounded() {
    if (this._boundEngine) { this._boundEngine.destroy(); this._boundEngine = null; }
    this._boundCanvas = null;
  }

  _inPicker() {
    return rsoAncestors(this).some((n) => n.tagName === 'HUI-CARD-PICKER' || n.tagName === 'HUI-CARD-PREVIEW');
  }

  _inEditMode() {
    if (this._previewFlag) return true;
    if (rsoDetectGlobalEditMode()) return true;
    const chain = rsoAncestors(this);
    for (const n of chain) {
      const tag = n.tagName || '';
      if (tag === 'HUI-CARD-EDIT-MODE' || tag === 'HUI-DIALOG-EDIT-CARD' || tag === 'HUI-CARD-PREVIEW' || tag === 'HUI-CARD-PICKER') return true;
      if (n.lovelace && n.lovelace.editMode) return true;
      if (n.editMode === true) return true;
    }
    return false;
  }

  _parentHuiCard() {
    const chain = rsoAncestors(this).slice(1);
    return chain.find((n) => n && n.tagName === 'HUI-CARD') || null;
  }

  _restoreParentSlot() {
    const hc = this._parentHuiCard();
    if (hc && hc.dataset && hc.dataset.rsoHidden === '1') {
      hc.style.display = '';
      delete hc.dataset.rsoHidden;
    }
  }

  _effectiveSettings() {
    if (this._inPicker()) return this._config;
    return rsoGetController().getActiveSettings();
  }

  _renderShell() {
    const root = this.shadowRoot;
    root.innerHTML = '<style>' + this._css() + '</style><div class="host-wrap" id="wrap"></div>';
    root.getElementById('wrap').addEventListener('click', this._onClick);
    this._rendered = true;
    this._shellKey = '';
  }

  _handleClick(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    const val = btn.getAttribute('data-val');
    const ctrl = rsoGetController();
    if (act === 'preview') {
      ctrl.setPreview(val);
    } else if (act === 'mode') {
      ctrl.updateLiveSetting({ precipitation_mode: val });
    } else if (act === 'wind') {
      const cur = this._effectiveSettings();
      ctrl.updateLiveSetting({ wind_affects_direction: !cur.wind_affects_direction });
    } else if (act === 'open-settings') {
      ctrl.openModal(this._config);
    }
  }

  _update() {
    if (!this.isConnected) return;
    if (!this._rendered) this._renderShell();
    const inPicker = this._inPicker();
    const edit = this._inEditMode();
    const hideSelf = this._config.display_mode === 'hidden' && !edit && !inPicker;
    this.style.display = hideSelf ? 'none' : 'block';
    const hc = this._parentHuiCard();
    if (hideSelf && hc) {
      hc.style.display = 'none';
      hc.dataset.rsoHidden = '1';
    } else {
      this._restoreParentSlot();
    }

    const ctrl = rsoGetController();
    const cfg = this._effectiveSettings();
    const r = rsoResolveWeather(this._hass || rsoGetHass(), cfg, ctrl.preview, inPicker);

    if (!hideSelf) {
      const view = this._config.display_mode === 'hidden' ? 'hidden-edit'
        : this._config.display_mode === 'minimal' ? 'minimal' : 'controls';
      const key = view + ':' + (this._config.show_test_controls ? '1' : '0') + ':' + (inPicker ? '1' : '0');
      const wrap = this.shadowRoot.getElementById('wrap');
      if (this._shellKey !== key) {
        this._teardownBounded();
        wrap.innerHTML = this._viewHtml(view, inPicker);
        this._shellKey = key;
        if (inPicker) {
          this._boundCanvas = this.shadowRoot.getElementById('bound-canvas');
          if (this._boundCanvas) this._boundEngine = new RsoEngine(this._boundCanvas, { bounded: true });
        }
      }
      this._paintState(view, cfg, r);
    }

    if (inPicker && this._boundEngine) {
      this._boundEngine.setTarget({
        intensity: r.wet ? r.intensity : 0,
        snow: r.snow,
        slant: r.slant,
        windOn: r.windOn,
      });
    }
  }

  _viewHtml(view, inPicker) {
    const bound = inPicker ? '<canvas class="bound-canvas" id="bound-canvas" aria-hidden="true"></canvas>' : '';
    if (view === 'hidden-edit') {
      return '<ha-card class="card hidden-badge">' + bound +
        '<div class="hd-row"><div class="title-wrap"><span class="dot" id="dot"></span><span class="title" id="title"></span></div>' +
        '<div class="hd-actions"><span class="pill" id="status"></span><button type="button" class="gear-btn" data-act="open-settings">Settings</button></div></div>' +
        '<div class="sub">Hidden outside Edit Dashboard mode · Global dashboard overlay runs automatically</div></ha-card>';
    }
    if (view === 'minimal') {
      return '<ha-card class="card minimal">' + bound +
        '<div class="hd-row"><div class="title-wrap"><span class="dot" id="dot"></span><span class="title" id="title"></span></div>' +
        '<div class="hd-actions"><span class="pill" id="status"></span><button type="button" class="gear-btn" data-act="open-settings">Settings</button></div></div>' +
        '<div class="meta" id="meta"></div></ha-card>';
    }
    const pvBtns = RSO_PREVIEWS.map(([k, lbl]) =>
      '<button type="button" class="pv-btn" data-act="preview" data-val="' + k + '">' + lbl + '</button>'
    ).join('');
    const modeBtns = [['auto', 'Auto'], ['rain', 'Rain'], ['snow', 'Snow']].map(([k, lbl]) =>
      '<button type="button" class="mini-btn" data-act="mode" data-val="' + k + '">' + lbl + '</button>'
    ).join('');
    return '<ha-card class="card controls">' + bound +
      '<div class="hd-row">' +
      '<div class="title-wrap"><span class="dot" id="dot"></span><div><div class="title" id="title"></div><div class="sub" id="scope-sub"></div></div></div>' +
      '<div class="hd-actions"><span class="pill" id="status"></span><button type="button" class="gear-btn" data-act="open-settings">Overlay Settings</button></div>' +
      '</div>' +
      '<div class="meta" id="meta"></div>' +
      (this._config.show_test_controls
        ? '<div class="bar-label">Live Full-Screen Preview</div><div class="pv-row">' + pvBtns + '</div>'
        : '') +
      '<div class="foot-row">' +
      '<div class="seg">' + modeBtns + '</div>' +
      '<button type="button" class="mini-btn" id="wind-btn" data-act="wind">Wind Slant</button>' +
      '</div>' +
      '<div class="hint">Tip: You do not need this card on your views. Click <strong>Edit Dashboard</strong> on any view to open the floating <strong>Rain / Snow Overlay</strong> settings button.</div>' +
      '</ha-card>';
  }

  _paintState(view, cfg, r) {
    const root = this.shadowRoot;
    const titleEl = root.getElementById('title');
    if (titleEl) titleEl.textContent = this._config.title || RSO_DEFAULTS.title;
    const statusEl = root.getElementById('status');
    if (statusEl) {
      statusEl.textContent = rsoStatusLabel(r);
      statusEl.className = 'pill' + (r.wet ? (r.snow ? ' snow' : ' rain') : '');
    }
    const dotEl = root.getElementById('dot');
    if (dotEl) dotEl.className = 'dot' + (r.wet ? (r.snow ? ' snow' : ' rain') : '');
    const scopeEl = root.getElementById('scope-sub');
    if (scopeEl) {
      if (!cfg.enabled || cfg.dashboard_scope === 'off') scopeEl.textContent = 'Global overlay disabled';
      else if (cfg.dashboard_scope === 'all') scopeEl.textContent = 'Active invisibly across all dashboards';
      else scopeEl.textContent = 'Active invisibly on: ' + (cfg.dashboard_paths || 'no dashboard selected');
    }
    const metaEl = root.getElementById('meta');
    if (metaEl) {
      const parts = [];
      parts.push('Rate: ' + (r.live.rateText || (r.rate.toFixed(2) + ' in/h')));
      if (r.live.windText) {
        const dir = rsoCompass(r.live.windDir);
        parts.push('Wind: ' + r.live.windText + (dir ? ' ' + dir : ''));
      }
      if (r.live.tempF !== null) parts.push('Temp: ' + Math.round(r.live.tempF) + '°F');
      parts.push('Intensity: ' + Math.round(r.intensity * 100) + '%');
      metaEl.textContent = parts.join('  ·  ');
    }
    if (view === 'controls') {
      root.querySelectorAll('[data-act="preview"]').forEach((b) => {
        b.classList.toggle('on', b.getAttribute('data-val') === r.preview);
      });
      root.querySelectorAll('[data-act="mode"]').forEach((b) => {
        b.classList.toggle('on', b.getAttribute('data-val') === r.mode);
      });
      const wBtn = root.getElementById('wind-btn');
      if (wBtn) {
        wBtn.classList.toggle('on', r.windOn);
        wBtn.textContent = r.windOn ? 'Wind Direction: On' : 'Wind Direction: Off';
      }
    }
  }

  _css() {
    return `
      :host { display: block; }
      .card {
        position: relative;
        overflow: hidden;
        padding: 18px 20px;
        border-radius: var(--ha-card-border-radius, 16px);
        background: rgba(15, 23, 38, 0.94);
        --ha-card-background: rgba(15, 23, 38, 0.94);
        border: 1px solid rgba(148, 197, 245, 0.24);
        color: #f1f5f9;
        display: flex;
        flex-direction: column;
        gap: 13px;
      }
      .bound-canvas {
        position: absolute; inset: 0; width: 100%; height: 100%;
        pointer-events: none; z-index: 1;
      }
      .hd-row, .meta, .bar-label, .pv-row, .foot-row, .hint, .sub { position: relative; z-index: 2; }
      .hd-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .title-wrap { display: flex; align-items: center; gap: 11px; min-width: 0; }
      .dot { width: 11px; height: 11px; border-radius: 50%; background: #94a3b8; flex: 0 0 auto; }
      .dot.rain { background: #38bdf8; box-shadow: 0 0 10px rgba(56, 189, 248, 0.7); }
      .dot.snow { background: #f8fafc; box-shadow: 0 0 10px rgba(248, 250, 252, 0.7); }
      .title { font-size: 18px; font-weight: 700; line-height: 1.25; color: #f1f5f9; }
      .sub { font-size: 14px; color: #cbd5e1; margin-top: 3px; }
      .hd-actions { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
      .pill {
        padding: 5px 12px; border-radius: 999px; font-size: 14px; font-weight: 600;
        background: rgba(148, 163, 184, 0.2); color: #e2e8f0;
        border: 1px solid rgba(148, 163, 184, 0.34);
      }
      .pill.rain { background: rgba(56, 189, 248, 0.22); color: #7dd3fc; border-color: rgba(125, 211, 252, 0.48); }
      .pill.snow { background: rgba(226, 232, 240, 0.22); color: #f8fafc; border-color: rgba(241, 245, 249, 0.5); }
      .gear-btn {
        padding: 7px 14px; border-radius: 9px; font-size: 14px; font-weight: 600;
        border: 1px solid rgba(125, 211, 252, 0.42);
        background: rgba(56, 189, 248, 0.16); color: #e0f2fe; cursor: pointer;
      }
      .gear-btn:hover { background: rgba(56, 189, 248, 0.28); }
      .meta { font-size: 15px; font-weight: 500; color: #cbd5e1; font-variant-numeric: tabular-nums; }
      .bar-label { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #93c5fd; }
      .pv-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .pv-btn {
        padding: 9px 14px; border-radius: 10px; font-size: 15px; font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.07); color: #f1f5f9; cursor: pointer;
      }
      .pv-btn:hover { background: rgba(255, 255, 255, 0.15); }
      .pv-btn.on { background: rgba(56, 189, 248, 0.3); border-color: #7dd3fc; color: #ffffff; }
      .foot-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .seg { display: inline-flex; gap: 7px; }
      .mini-btn {
        padding: 8px 13px; border-radius: 9px; font-size: 14px; font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.07); color: #e2e8f0; cursor: pointer;
      }
      .mini-btn:hover { background: rgba(255, 255, 255, 0.14); }
      .mini-btn.on { background: rgba(56, 189, 248, 0.28); border-color: #7dd3fc; color: #ffffff; }
      .hint {
        font-size: 14px; line-height: 1.45; color: #94a3b8;
        padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.1);
      }
      .hint strong { color: #e2e8f0; }
    `;
  }
}

class RainfallSnowOverlayCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = normalizeConfig({});
    this._hass = null;
    this._rendered = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (this._rendered) this._syncValues();
  }

  setConfig(config) {
    this._config = normalizeConfig(config);
    if (!this._rendered) this._render();
    this._syncValues();
  }

  _emit(patch) {
    this._config = normalizeConfig(Object.assign({}, this._config, patch));
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
    this._syncValues();
  }

  _render() {
    const r = this.shadowRoot;
    const scopeOpts = RSO_SCOPE_MODES.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('');
    const dispOpts = RSO_DISPLAY_MODES.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('');
    const modeOpts = RSO_PRECIP_MODES.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('');
    const sliderHtml = RSO_TIERS.map((t) => {
      const lbl = t.charAt(0).toUpperCase() + t.slice(1) + ' Intensity';
      return '<div class="field"><div class="sl-top"><label>' + lbl + '</label><span id="ed-val-' + t + '">100%</span></div>' +
        '<input type="range" min="0" max="200" step="5" id="ed-sl-' + t + '" data-tier="' + t + '"></div>';
    }).join('');
    const entHtml = RSO_ENTITY_SCHEMA.map((f) =>
      '<div class="field"><label>' + rsoEsc(f.label) + '</label><input type="text" id="ed-ent-' + f.name + '" data-ent="' + f.name + '" placeholder="' + f.domain + '.*"></div>'
    ).join('');

    r.innerHTML = '<style>' + this._css() + '</style>' +
      '<div class="ed">' +
      '<div class="top-actions">' +
      '<button type="button" class="btn-soft" id="ed-open-global">Open Global Overlay Settings</button>' +
      '<button type="button" class="btn-soft" id="ed-auto">Auto-Detect Sensors</button>' +
      '</div>' +
      '<div class="field"><label>Card Title</label><input type="text" id="ed-title"></div>' +
      '<div class="grid2">' +
      '<div class="field"><label>Dashboard Scope</label><select id="ed-scope">' + scopeOpts + '</select></div>' +
      '<div class="field"><label>Card Display Mode</label><select id="ed-disp">' + dispOpts + '</select></div>' +
      '</div>' +
      '<div class="field"><label>Dashboard URL Prefixes (for Selected Dashboards)</label><input type="text" id="ed-paths" placeholder="/lovelace, /dashboard-home"></div>' +
      '<div class="grid2">' +
      '<div class="field"><label>Precipitation Mode</label><select id="ed-mode">' + modeOpts + '</select></div>' +
      '<div class="field"><label>Overlay Z-Index</label><input type="number" id="ed-z" min="1" max="9998"></div>' +
      '</div>' +
      '<label class="chk"><input type="checkbox" id="ed-enabled"><span>Enable Global Overlay</span></label>' +
      '<label class="chk"><input type="checkbox" id="ed-wind"><span>Wind Affects Direction</span></label>' +
      '<label class="chk"><input type="checkbox" id="ed-tests"><span>Show Live Preview Buttons</span></label>' +
      '<div class="grid2">' + entHtml + '</div>' +
      '<div class="grid2">' + sliderHtml + '</div>' +
      '</div>';

    r.getElementById('ed-open-global').addEventListener('click', () => rsoGetController().openModal(this._config));
    r.getElementById('ed-auto').addEventListener('click', () => {
      const found = rsoAutoDetect(this._hass || rsoGetHass());
      this._emit(found);
    });
    r.getElementById('ed-title').addEventListener('input', (e) => this._emit({ title: e.target.value }));
    r.getElementById('ed-scope').addEventListener('change', (e) => this._emit({ dashboard_scope: e.target.value }));
    r.getElementById('ed-disp').addEventListener('change', (e) => this._emit({ display_mode: e.target.value }));
    r.getElementById('ed-paths').addEventListener('change', (e) => this._emit({ dashboard_paths: rsoFormatPaths(e.target.value) }));
    r.getElementById('ed-mode').addEventListener('change', (e) => this._emit({ precipitation_mode: e.target.value }));
    r.getElementById('ed-z').addEventListener('change', (e) => this._emit({ z_index: e.target.value }));
    r.getElementById('ed-enabled').addEventListener('change', (e) => this._emit({ enabled: e.target.checked }));
    r.getElementById('ed-wind').addEventListener('change', (e) => this._emit({ wind_affects_direction: e.target.checked }));
    r.getElementById('ed-tests').addEventListener('change', (e) => this._emit({ show_test_controls: e.target.checked }));
    r.querySelectorAll('[data-ent]').forEach((inp) => {
      inp.addEventListener('change', () => this._emit({ [inp.getAttribute('data-ent')]: inp.value }));
    });
    r.querySelectorAll('[data-tier]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const t = inp.getAttribute('data-tier');
        this._emit({ [t + '_intensity']: rsoPct(inp.value, 100) });
      });
    });
    this._rendered = true;
  }

  _syncValues() {
    const r = this.shadowRoot;
    const c = this._config;
    const setVal = (id, v) => { const el = r.getElementById(id); if (el && el.value !== String(v)) el.value = String(v); };
    const setChk = (id, v) => { const el = r.getElementById(id); if (el) el.checked = Boolean(v); };
    setVal('ed-title', c.title);
    setVal('ed-scope', c.dashboard_scope);
    setVal('ed-disp', c.display_mode);
    setVal('ed-paths', c.dashboard_paths);
    setVal('ed-mode', c.precipitation_mode);
    setVal('ed-z', c.z_index);
    setChk('ed-enabled', c.enabled);
    setChk('ed-wind', c.wind_affects_direction);
    setChk('ed-tests', c.show_test_controls);
    RSO_ENTITY_KEYS.forEach((k) => setVal('ed-ent-' + k, c[k]));
    RSO_TIERS.forEach((t) => {
      setVal('ed-sl-' + t, c[t + '_intensity']);
      const vEl = r.getElementById('ed-val-' + t);
      if (vEl) vEl.textContent = c[t + '_intensity'] + '%';
    });
  }

  _css() {
    return `
      .ed { display: flex; flex-direction: column; gap: 12px; padding: 6px 0; font-size: 14px; }
      .top-actions { display: flex; gap: 8px; flex-wrap: wrap; }
      .btn-soft {
        padding: 8px 12px; border-radius: 9px; font-size: 13px; font-weight: 600;
        border: 1px solid rgba(56, 189, 248, 0.4); background: rgba(56, 189, 248, 0.14);
        color: var(--primary-text-color, #e2e8f0); cursor: pointer;
      }
      .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
      .field { display: flex; flex-direction: column; gap: 4px; }
      .field label { font-size: 13px; font-weight: 600; color: var(--secondary-text-color, #94a3b8); }
      .field input[type="text"], .field input[type="number"], .field select {
        padding: 8px 10px; border-radius: 8px; border: 1px solid var(--divider-color, rgba(255,255,255,0.16));
        background: var(--card-background-color, #111827); color: var(--primary-text-color, #f8fafc); font-size: 14px;
      }
      .sl-top { display: flex; justify-content: space-between; font-size: 13px; }
      .chk { display: flex; align-items: center; gap: 8px; font-size: 14px; cursor: pointer; }
      .chk input { width: 18px; height: 18px; accent-color: #38bdf8; }
      @media (max-width: 520px) { .grid2 { grid-template-columns: 1fr; } }
    `;
  }
}

if (!customElements.get('rainfall-snow-overlay-card')) {
  customElements.define('rainfall-snow-overlay-card', RainfallSnowOverlayCard);
}
if (!customElements.get('rainfall-snow-overlay-card-editor')) {
  customElements.define('rainfall-snow-overlay-card-editor', RainfallSnowOverlayCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rainfall-snow-overlay-card')) {
  window.customCards.push({
    type: 'rainfall-snow-overlay-card',
    name: 'Rainfall / Snow Overlay',
    description: 'Invisible dashboard-wide rain and snow overlay with Edit-mode settings and live preview controls.',
    preview: true,
    documentationURL: 'https://github.com/iBgeek/rainfall-snow-overlay-card',
  });
}

(function bootRsoGlobal() {
  const start = () => rsoGetController().boot();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
