// "Suggest from my backstory" (m9-fix-backstory, D-586): one out-of-character model call that reads the player's Backstory into
// trait suggestions. Every outcome is a message for the form: an empty Backstory, an unfinished form, no API key, a network
// failure, a bad reply, or the picks with a line on why each was chosen. Nothing here touches game state; the form applies the
// picks to the trait dropdowns only, and the player can still change them.
import type { ModelRouter } from '../ai/fallback';
import { CALL_SETTINGS, THINKING_HEADROOM_TOKENS } from '../ai/models.config';
import { AiError, type ModelProvider, type Usage } from '../ai/provider';
import { backstoryReplySchema, buildBackstoryPrompt, resolveBackstoryReply, type BackstorySuggestion, type TraitContext } from '../features/traits/selectors';

export interface BackstorySuggestDeps {
  provider: ModelProvider;
  router: Pick<ModelRouter, 'choose'>;
  /** Counts the call on the usage meter, like a story call. */
  recordCall?(model: string, usage: Usage | null): void;
}

export type BackstorySuggestResult = ({ ok: true } & BackstorySuggestion) | { ok: false; message: string };

export const EMPTY_BACKSTORY_MESSAGE = 'Write a backstory first.';
export const NO_CONTEXT_MESSAGE = 'Finish the character above first (valid birth and start dates, a path and an archetype).';

/** The short reason shown when the call fails. */
export function suggestErrorMessage(e: unknown): string {
  if (!(e instanceof AiError)) return `Could not suggest traits: ${e instanceof Error ? e.message : String(e)}`;
  switch (e.kind) {
    case 'noKey':
      return 'Could not suggest traits: no Gemini API key is set (add one in Settings).';
    case 'network':
    case 'timeout':
      return `Could not suggest traits: network problem (${e.message}).`;
    case 'rateLimit':
      return `Could not suggest traits: Gemini's usage limit was reached (${e.message}).`;
    case 'invalidJson':
    case 'schema':
    case 'empty':
    case 'truncated':
      return `Could not suggest traits: Gemini's reply could not be read (${e.message}).`;
    case 'blocked':
      return 'Could not suggest traits: Gemini refused to read the backstory (safety filter).';
    default:
      return `Could not suggest traits: ${e.message}`;
  }
}

/** Reads the Backstory into trait suggestions (checked against the open traits); never throws. */
export async function suggestTraitsFromBackstory(deps: BackstorySuggestDeps, backstory: string, ctx: TraitContext | null): Promise<BackstorySuggestResult> {
  if (!backstory.trim()) return { ok: false, message: EMPTY_BACKSTORY_MESSAGE };
  if (!ctx) return { ok: false, message: NO_CONTEXT_MESSAGE };
  const { system, user } = buildBackstoryPrompt(backstory, ctx);
  const s = CALL_SETTINGS.ooc;
  let model = '';
  try {
    model = deps.router.choose('ooc').model;
    const r = await deps.provider.generateStructured(backstoryReplySchema, [{ role: 'user', text: user }], {
      callType: 'ooc',
      model,
      system,
      maxOutputTokens: s.maxOutputTokens + THINKING_HEADROOM_TOKENS,
      temperature: s.temperature,
      ...(s.thinking ? { thinking: s.thinking } : {}),
    });
    deps.recordCall?.(r.model, r.usage);
    const out = resolveBackstoryReply(r.data, ctx);
    if (!out.reasons.length) return { ok: false, message: `Could not suggest traits: Gemini's reply named no trait open to this character (${out.skipped.join(' ')})` };
    return { ok: true, ...out };
  } catch (e) {
    if (e instanceof AiError && e.usage && model) deps.recordCall?.(model, e.usage);
    return { ok: false, message: suggestErrorMessage(e) };
  }
}
