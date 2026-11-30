// Temple field basics (m9-padawan-tune2, Jared 30 Nov 2026, D-615; invented, to tune). A basic starting line most Jedi need for their
// field work: every Temple-trained Jedi has at least this level in these skills, rising with the training age through the Initiate
// years. An add-on floor, not curriculum hours and not calibrated: a skill already above it is unaffected, training and play raise the
// trained level as before, and the pace and calibration measures read the trained level (progression selectLevelExact).

/** The skills with a floor. Tactics keeps its own rule (the initiate years' basic tactics); not Blaster, Gunnery or Profession. */
export const TEMPLE_BASICS_SKILLS = ['repair', 'piloting', 'medicine', 'investigation', 'tracking', 'stealth', 'melee'] as const;

/**
 * The floor by training age (D-603): 0 at the start of training, `trials.level` by the Initiate Trials' age, `selection.level` by the
 * Padawan selection age 13, flat after. Interpolated between the points (smooth enough at this size; invented).
 */
export const TEMPLE_BASICS = {
  trials: { age: 10, level: 15 },
  selection: { age: 13, level: 20 },
} as const;
