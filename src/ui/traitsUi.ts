// Starting traits and the formative quiz on screen (M8 checklist item 16; spec/traits.md section 10). Rendering only: the
// lists come from the gates (eligibleTraits), the scenes from quizPlan, the suggestions from suggestTraits; the code decides
// every effect when the campaign is created or the quiz event is applied.
import { FORMATIVE_EVENT_BY_ID } from '../data/formativeEvents';
import { TRAIT_BY_ID, type TraitDef, type TraitKind } from '../data/traits';
import { CONFLICTS, eligibleTraits, mentorFieldLabel, scoreQuiz, suggestTraits, traitGreyReason, type QuizAnswer, type QuizPlan, type TraitChoice, type TraitContext } from '../features/traits/selectors';
import { BACKSTORY_MAX, MENTOR_FIELDS, mentorFieldsFor, TRAITS } from '../data/traits';
import type { BackstorySuggestResult } from '../turn/backstorySuggest';
import { el, input } from './dom';

const option = (value: string, text: string): HTMLOptionElement => el('option', { text, attrs: { value } });
const describe = (t: TraitDef): string => `${t.name}: ${t.good}. But: ${t.bad}.`;

export interface TraitsStep {
  fields: HTMLElement[];
  /** The choice as it stands (undefined until an origin, a temperament and a scar or tie are picked). */
  read(): TraitChoice | undefined;
  /** Refill the lists for the current dates, path and species. */
  refresh(): void;
  /** Put the quiz's suggestions in the temperament and scar-or-tie slots. */
  apply(s: { temperament?: string | null; scarOrTie?: string | null }): void;
  /** The Backstory as written (trimmed; '' when blank). */
  backstory(): string;
}

/** Reads the Backstory into trait suggestions (D-586): the model call, wired by the app. */
export type SuggestFromBackstory = (backstory: string, ctx: TraitContext | null) => Promise<BackstorySuggestResult>;

/**
 * The creation step: the Backstory (D-586), then an origin, a temperament, a scar or tie and an optional flaw-heavy fourth,
 * filtered by the gates.
 */
/** The origin that fits each path (m9-overnight 3.3): the Temple for a Jedi, the Academy for a Sith; a career or outsider starts on a frontier world. */
const PATH_ORIGIN: Readonly<Record<string, string>> = { jedi: 'templeRaised', sith: 'academyRaised', career: 'frontierWorld', outsider: 'frontierWorld' };

/**
 * The origin after the lists are refilled (m9-overnight 3.3; tested, m9-overnight-followup 6): on a path change, or on the first fill with
 * nothing picked, the path's own origin when it is open, else the first open one; otherwise null (keep the pick as it stands). Pure.
 */
export function originAfterRefresh(lastPath: string | null, path: string, current: string, open: readonly string[]): string | null {
  if (!((lastPath !== null && lastPath !== path) || (lastPath === null && !current))) return null;
  const own = PATH_ORIGIN[path];
  return own !== undefined && open.includes(own) ? own : (open[0] ?? '');
}

export function traitsStep(ctxOf: () => TraitContext | null, suggestFn: SuggestFromBackstory): TraitsStep {
  const backstory = el('textarea', { attrs: { rows: '5', maxlength: String(BACKSTORY_MAX), placeholder: "Optional: the character's past (family, where they grew up, who trained them, what marked them). The narrator treats it as true; \"Suggest from my backstory\" reads it.", 'aria-label': 'Backstory' } });
  const origin = el('select', { attrs: { 'aria-label': 'Origin' } });
  const temperament = el('select', { attrs: { 'aria-label': 'Temperament' } });
  const scarOrTie = el('select', { attrs: { 'aria-label': 'Scar or tie' } });
  const fourth = el('select', { attrs: { 'aria-label': 'Optional fourth trait (flaw-heavy)' } });
  const homeworld = input({ type: 'text', maxlength: '60', placeholder: 'Optional (e.g. Coruscant)', 'aria-label': 'Homeworld' });
  const mentorField = el('select', { attrs: { 'aria-label': "Mentor's field" } }, MENTOR_FIELDS.map((k) => option(k, mentorFieldLabel(k, null))));
  const mentorBox = el('div', { class: 'field' }, [el('label', { text: "Mentor's field" }), mentorField]);
  const notes = el('p', { class: 'hint' });
  const ctxNow = (): TraitContext | null => {
    const c = ctxOf();
    return c ? { ...c, origin: origin.value || undefined, ...(homeworld.value.trim() ? { homeworld: homeworld.value.trim() } : {}) } as TraitContext : null;
  };
  // Open traits, then (greyed, not chosen) the ones a number on the form closes, with the short reason (m8-fixes D1). A trait that
  // closes is un-ticked: the selection moves to the first open one.
  const fill = (sel: HTMLSelectElement, list: TraitDef[], blank?: string, greyed: readonly { def: TraitDef; why: string }[] = []): void => {
    const keep = sel.value;
    const grey = greyed.map((g) => {
      const o = option(g.def.id, `${g.def.name} (${g.why})`);
      o.disabled = true;
      return o;
    });
    sel.replaceChildren(...(blank ? [option('', blank)] : []), ...list.map((t) => option(t.id, t.name)), ...grey);
    sel.value = list.some((t) => t.id === keep) ? keep : blank ? '' : (list[0]?.id ?? '');
  };
  const describeAll = (): void => {
    const ids = [origin.value, temperament.value, scarOrTie.value, fourth.value].filter(Boolean);
    const clash = CONFLICTS.find(([a, b]) => ids.includes(a) && ids.includes(b));
    notes.textContent = [...ids.map((id) => describe(TRAIT_BY_ID.get(id)!)), ...(clash ? [`${TRAIT_BY_ID.get(clash[0])!.name} and ${TRAIT_BY_ID.get(clash[1])!.name} contradict each other.`] : [])].join(' ');
    mentorBox.hidden = !ids.includes('outsideMentor');
  };
  // The origin follows the path (m9-overnight 3.3; playtest 9d: a Sith acolyte kept "Coruscant underlevels" from the smuggler made before):
  // a path change resets it to the path's own origin when it is open, else the first open one.
  let lastPath: string | null = null;
  const refresh = (): void => {
    const c = ctxOf();
    if (!c) return;
    // On a path change, and on the first fill with nothing picked (the first open origin was the list's first, the underlevels for a Sith).
    const prevPath = lastPath;
    const before = origin.value;
    lastPath = c.path;
    const full = { ...c, origin: origin.value || undefined, ...(homeworld.value.trim() ? { homeworld: homeworld.value.trim() } : {}) } as TraitContext;
    const of = (k: TraitKind[]): TraitDef[] => k.flatMap((x) => eligibleTraits(full, x));
    const greyed = (k: TraitKind[]): { def: TraitDef; why: string }[] => TRAITS.filter((t) => k.includes(t.kind)).map((def) => ({ def, why: traitGreyReason(def.id, full) ?? '' })).filter((g) => g.why);
    fill(origin, of(['origin']), undefined, greyed(['origin']));
    // The path's own origin when it is open; closed, the first open one.
    const want = originAfterRefresh(prevPath, c.path, before, of(['origin']).map((t) => t.id));
    if (want !== null) origin.value = want;
    fill(temperament, of(['temperament']), undefined, greyed(['temperament']));
    fill(scarOrTie, of(['scar', 'tie']), undefined, greyed(['scar', 'tie']));
    fill(fourth, of(['temperament', 'scar', 'tie']).filter((t) => t.flawHeavy), 'None', greyed(['temperament', 'scar', 'tie']).filter((g) => g.def.flawHeavy));
    // The mentor's fields for the path (D-587): the Force fields only for a Force user; the dueling field names the main form.
    const keepField = mentorField.value;
    const fields = mentorFieldsFor(c.path);
    mentorField.replaceChildren(...fields.map((k) => option(k, mentorFieldLabel(k, c.mainFormId))));
    mentorField.value = fields.includes(keepField) ? keepField : (fields[0] ?? '');
    describeAll();
  };
  for (const s of [origin, temperament, scarOrTie, fourth, mentorField]) s.addEventListener('change', () => (s === origin ? refresh() : describeAll()));
  homeworld.addEventListener('input', refresh);
  const apply = (s: { temperament?: string | null; scarOrTie?: string | null }): void => {
    if (s.temperament && [...temperament.options].some((o) => o.value === s.temperament && !o.disabled)) temperament.value = s.temperament;
    if (s.scarOrTie && [...scarOrTie.options].some((o) => o.value === s.scarOrTie && !o.disabled)) scarOrTie.value = s.scarOrTie;
    describeAll();
  };
  // "Suggest from my backstory" (D-586): reads the Backstory with one model call and always answers: "Suggesting..." while it
  // works, then the reason it could not, or the picks (trait slots only; the player can still change them) with a line on each.
  const suggestNote = el('div', { class: 'hint', attrs: { role: 'status', 'aria-live': 'polite' } });
  const setOption = (sel: HTMLSelectElement, id: string | undefined): boolean => {
    if (id === undefined) return false;
    if (![...sel.options].some((o) => o.value === id && !o.disabled)) return false;
    sel.value = id;
    return true;
  };
  const suggest: HTMLButtonElement = el('button', {
    class: 'secondary',
    text: 'Suggest from my backstory',
    attrs: { type: 'button' },
    on: {
      click: () => {
        void (async () => {
          suggest.disabled = true;
          suggest.textContent = 'Suggesting...';
          suggestNote.className = 'hint';
          suggestNote.replaceChildren();
          let r: BackstorySuggestResult;
          try {
            r = await suggestFn(backstory.value, ctxNow());
          } catch (e) {
            r = { ok: false, message: `Could not suggest traits: ${e instanceof Error ? e.message : String(e)}` };
          }
          suggest.disabled = false;
          suggest.textContent = 'Suggest from my backstory';
          if (!r.ok) {
            suggestNote.className = 'error';
            suggestNote.textContent = r.message;
            return;
          }
          // The origin first: it opens or closes other traits, so the lists are refilled before the other slots are set.
          const missed: string[] = [];
          if (r.picks.origin !== undefined && !setOption(origin, r.picks.origin)) missed.push('origin');
          refresh();
          if (r.picks.temperament !== undefined && !setOption(temperament, r.picks.temperament)) missed.push('temperament');
          if (r.picks.scarOrTie !== undefined && !setOption(scarOrTie, r.picks.scarOrTie)) missed.push('scar or tie');
          if (r.picks.fourth !== undefined && !setOption(fourth, r.picks.fourth)) missed.push('fourth');
          describeAll();
          if (r.picks.mentorField !== undefined && !mentorBox.hidden) setOption(mentorField, r.picks.mentorField);
          suggestNote.replaceChildren(
            el('p', { text: 'Suggested from your backstory (change any of them):' }),
            el('ul', {}, r.reasons.map((x) => el('li', { text: x }))),
            ...(r.skipped.length || missed.length ? [el('p', { text: `Kept as it was: ${[...r.skipped, ...missed.map((m) => `${m} (not open on the form)`)].join(' ')}` })] : []),
          );
        })();
      },
    },
  });
  return {
    fields: [
      el('div', { class: 'field' }, [el('label', { text: 'Backstory' }), backstory]),
      el('div', { class: 'field-label', text: 'Traits: one origin, one temperament, one scar or tie (an optional flaw-heavy fourth)' }),
      el('div', { class: 'field' }, [el('label', { text: 'Homeworld' }), homeworld]),
      el('div', { class: 'field' }, [el('label', { text: 'Origin' }), origin]),
      el('div', { class: 'field' }, [el('label', { text: 'Temperament' }), temperament]),
      el('div', { class: 'field' }, [el('label', { text: 'Scar or tie' }), scarOrTie]),
      el('div', { class: 'field' }, [el('label', { text: 'Fourth (optional)' }), fourth]),
      mentorBox,
      el('div', { class: 'row' }, [suggest]),
      suggestNote,
      notes,
      el('p', { class: 'hint', text: 'A youngling start plays its first days and takes the formative quiz at the first long skip; an older start takes it before the story begins.' }),
    ],
    read: () =>
      origin.value && temperament.value && scarOrTie.value
        ? { origin: origin.value, temperament: temperament.value, scarOrTie: scarOrTie.value, ...(fourth.value ? { fourth: fourth.value } : {}), ...(homeworld.value.trim() ? { homeworld: homeworld.value.trim() } : {}), ...(!mentorBox.hidden ? { mentorField: mentorField.value } : {}) }
        : undefined,
    refresh,
    apply,
    backstory: () => backstory.value.trim(),
  };
}

export interface QuizDone {
  answers: QuizAnswer[];
  /** The traits accepted from the suggestions (absent: kept as chosen). */
  traits?: { temperament?: string; scarOrTie?: string };
}

/**
 * The quiz screens: one scene at a time (3 or 4 fixed choices and an optional line of the player's own), then the
 * suggestions to accept or keep. Self-contained: it redraws its own box.
 */
export function quizScreens(plan: QuizPlan, opts: { seed: string; ctx: TraitContext; origin: string; current?: { temperament: string; scarOrTie: string }; window?: { from: number; to: number }; onDone(d: QuizDone): void; onDecline(): void }): HTMLElement {
  const box = el('div', { class: 'card quiz' });
  const answers: QuizAnswer[] = [];
  const draw = (): void => {
    const i = answers.length;
    if (i < plan.events.length) {
      const e = FORMATIVE_EVENT_BY_ID.get(plan.events[i]!)!;
      const note = input({ type: 'text', maxlength: '120', placeholder: 'Optional: a line of your own (colour for the narrator)', 'aria-label': 'Your note' });
      box.replaceChildren(
        el('p', { class: 'hint', text: `Formative years: scene ${i + 1} of ${plan.events.length}` }),
        // A12 (D-600): the scenes are memories of the years already behind the character, never something happening now.
        ...(opts.window ? [el('p', { class: 'hint', text: `These scenes are from the years you skipped (age ${Math.floor(opts.window.from)} to ${Math.floor(opts.window.to)}): memories, not what happens next.` })] : []),
        el('strong', { text: e.title }),
        el('p', { text: e.text }),
        ...e.choices.map((c) => el('button', { class: 'choice', text: c.label, on: { click: () => (answers.push({ eventId: e.id, choiceId: c.id, ...(note.value.trim() ? { note: note.value.trim() } : {}) }), draw()) } })),
        note,
        el('div', { class: 'row' }, [el('button', { class: 'secondary', text: 'Skip the quiz', on: { click: () => opts.onDecline() } })]),
      );
      return;
    }
    const r = scoreQuiz(answers, opts.seed);
    const s = suggestTraits(r.leans, opts.ctx, opts.origin);
    const name = (id: string | null | undefined): string => (id ? (TRAIT_BY_ID.get(id)?.name ?? id) : 'none');
    const changed = (s.temperament && s.temperament !== opts.current?.temperament) || (s.scarOrTie && s.scarOrTie !== opts.current?.scarOrTie);
    box.replaceChildren(
      el('strong', { text: 'What those years made of you' }),
      ...r.facts.map((f) => el('p', { class: 'hint', text: f })),
      el('p', { text: `Suggested: ${name(s.temperament)} as a temperament; ${name(s.scarOrTie)} as a scar or tie.${r.givenScars.length ? ` Given by what you lived through: ${r.givenScars.map(name).join(', ')}.` : ''}` }),
      el('div', { class: 'row actions' }, [
        ...(changed ? [el('button', { text: 'Accept the suggestions', on: { click: () => opts.onDone({ answers, traits: { ...(s.temperament ? { temperament: s.temperament } : {}), ...(s.scarOrTie ? { scarOrTie: s.scarOrTie } : {}) } }) } })] : []),
        el('button', { class: changed ? 'secondary' : '', text: 'Keep my traits', on: { click: () => opts.onDone({ answers }) } }),
      ]),
    );
  };
  draw();
  return box;
}
