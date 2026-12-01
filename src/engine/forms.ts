// Lightsaber-form rules shared by play, creation and the closed form (D-119, D-121). Pure.
import { FORM_TRANSFER_HOURS, FORM_TRANSFER_SHARE, K, NIMAN_TRANSFER_FORMS } from '../data/progression.config';
import { FORM_IDS } from '../data/skills';
import { levelExact, xpForLevel } from './curve';

/**
 * The XP a form's fundamentals transfer is measured against (before the 0.75 share): the highest
 * form's XP, except Niman (Form VI), which uses the AVERAGE of the Form I, III, IV and V levels
 * (Form V = the higher of Shien and Djem So; an untrained form counts as 0), D-121.
 */
export function transferBaseXp(form: string, xpOf: (form: string) => number, k = K): number {
  if (form === 'niman') {
    const levels = NIMAN_TRANSFER_FORMS.map((group) => Math.max(...group.map((f) => levelExact(xpOf(f), k))));
    return xpForLevel(levels.reduce((a, b) => a + b, 0) / levels.length, k);
  }
  return Math.max(0, ...FORM_IDS.map(xpOf));
}

/** The transfer XP a form gets on its first session (never negative). */
export function transferXp(form: string, xpOf: (form: string) => number, share = FORM_TRANSFER_SHARE, k = K): number {
  return Math.max(0, share * transferBaseXp(form, xpOf, k) - xpOf(form));
}

/**
 * A new form's fundamentals ramp (m9-playtest2 item 3, D-636): the transfer's fixed target (the D-119 transfer worked out at the
 * form's first session), the hours trained in the form so far toward FORM_TRANSFER_HOURS, and the XP given so far.
 */
export interface FormRamp {
  target: number;
  hours: number;
  given: number;
}

/** What a ramp-aware caller needs of the progression slice. */
export interface RampSlice {
  formsStarted: readonly string[];
  formRamp?: Readonly<Record<string, FormRamp>> | undefined;
}

/** The ramp still running on a form, or null (a form started before the ramp, or done). */
export function rampOf(p: RampSlice, form: string): FormRamp | null {
  const r = p.formRamp?.[form];
  return r && r.hours < FORM_TRANSFER_HOURS - 1e-9 ? r : null;
}

/** The transfer XP not yet given on a form's running ramp (0 when none). */
export const rampPending = (p: RampSlice, form: string): number => {
  const r = rampOf(p, form);
  return r ? Math.max(0, r.target - r.given) : 0;
};

/**
 * One session's step on a form's ramp: `hours` trained in the form. A form not started opens its ramp at `target()` (none when the
 * target is 0); a running ramp moves target / FORM_TRANSFER_HOURS per hour, the last hour giving exactly the rest. Null: no ramp.
 */
export function rampStep(p: RampSlice, form: string, hours: number, target: () => number): { xp: number; ramp: FormRamp } | null {
  let r: FormRamp | null;
  if (!p.formsStarted.includes(form)) {
    const t = target();
    if (t <= 0) return null;
    r = { target: t, hours: 0, given: 0 };
  } else r = rampOf(p, form);
  if (!r || hours <= 0) return null;
  const step = Math.min(hours, FORM_TRANSFER_HOURS - r.hours);
  const done = r.hours + step >= FORM_TRANSFER_HOURS - 1e-9;
  const xp = done ? Math.max(0, r.target - r.given) : (r.target * step) / FORM_TRANSFER_HOURS;
  return { xp, ramp: { target: r.target, hours: done ? FORM_TRANSFER_HOURS : r.hours + step, given: r.given + xp } };
}

/** "12" or "12.5" (hours on a ramp, for lines). */
export const fmtRampHours = (h: number): string => String(Math.round(h * 10) / 10);
