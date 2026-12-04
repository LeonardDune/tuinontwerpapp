// Kleuren vergelijken zoals het oog ze ziet: CIELAB (D65) en het kleurverschil ΔE2000.
// HSL (wat de app eerst gebruikte) is ongelijkmatig: 20° tint is bij geel een wereld van verschil, bij blauw bijna niets,
// en een lichte en een donkere kleur met dezelfde tint "lijken" gelijk. In Lab/LCh klopt de afstand beter met wat je ziet.

const cache = new Map();

/** Hex (#rrggbb) → [L, a, b] (L 0–100). */
export function hexToLab(hex) {
  const key = String(hex).toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(key);
  if (!m) return [50, 0, 0];
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const r = lin(parseInt(m[1], 16)), g = lin(parseInt(m[2], 16)), b = lin(parseInt(m[3], 16));
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.0721750;
  const z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  const lab = [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  cache.set(key, lab);
  return lab;
}

/** Hex → [L, C, h] (chroma = verzadiging zoals je die ziet, h in graden). */
export function hexToLch(hex) {
  const [L, a, b] = hexToLab(hex);
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return [L, Math.hypot(a, b), (h + 360) % 360];
}

/** Kleurverschil CIEDE2000: < 2 nauwelijks te zien, 2–10 duidelijk maar verwant, > 25 echt andere kleuren. */
export function deltaE(hex1, hex2) {
  return deltaELab(hexToLab(hex1), hexToLab(hex2));
}

/** ΔE2000 tussen twee Lab-kleuren. */
export function deltaELab([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2;
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (b, ap) => (b === 0 && ap === 0 ? 0 : ((Math.atan2(b, ap) / rad) + 360) % 360);
  const hp1 = hp(b1, ap1), hp2 = hp(b2, ap2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0;
  if (Cp1 * Cp2 !== 0) { dh = hp2 - hp1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cpm = (Cp1 + Cp2) / 2;
  let hm = hp1 + hp2;
  if (Cp1 * Cp2 !== 0) { if (Math.abs(hp1 - hp2) > 180) hm += hm < 360 ? 360 : -360; hm /= 2; }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

/** Neutraal (wit, crème, grijs, zilver): past bij alles. */
export function isNeutral(hex) {
  const [L, C] = hexToLch(hex);
  return C < 12 || (L > 88 && C < 22);
}

/** Verschil in tint (graden, 0–180) in LCh. */
export function hueDiff(hex1, hex2) {
  const d = Math.abs(hexToLch(hex1)[2] - hexToLch(hex2)[2]) % 360;
  return d > 180 ? 360 - d : d;
}

/** Ondertoon van een rode, roze of oranje kleur: 'koel' (roze met blauw, magenta), 'warm' (zalm, scharlaken, oranje) of null. */
export function undertone(hex) {
  const [, C, h] = hexToLch(hex);
  if (C < 30) return null;
  if (h >= 320 || h < 16) return 'koel';
  if (h >= 28 && h < 80) return 'warm';
  return null;
}

/**
 * Botsen twee bloemkleuren? Klassiek: koel roze of magenta naast zalm, scharlaken of oranje (bijna buren op het
 * kleurenwiel, maar met een andere ondertoon). Geeft een korte reden of null.
 */
export function clash(hex1, hex2) {
  if (!hex1 || !hex2 || isNeutral(hex1) || isNeutral(hex2)) return null;
  const u1 = undertone(hex1), u2 = undertone(hex2);
  if (u1 && u2 && u1 !== u2 && hueDiff(hex1, hex2) < 75) return 'koel roze naast warm oranje of zalm';
  return null;
}

/** Zo goed als dezelfde kleur (weinig contrast tussen buren). */
export function nearSame(hex1, hex2) {
  return !!hex1 && !!hex2 && !isNeutral(hex1) && !isNeutral(hex2) && deltaE(hex1, hex2) < 7;
}

/** Korte naam van de tint, voor teksten. */
export function toneName(hex) {
  if (isNeutral(hex)) return 'wit of grijs';
  const u = undertone(hex);
  const [L, , h] = hexToLch(hex);
  if (u === 'koel') return hexToLch(hex)[1] > 80 || L < 45 ? 'magenta' : 'koel roze';
  if (u === 'warm') return h < 45 ? (L > 65 ? 'zalmroze' : 'scharlaken') : 'oranje';
  if (h < 100) return 'geel';
  if (h < 200) return 'groen';
  if (h < 290) return 'blauw';
  return 'paars';
}
