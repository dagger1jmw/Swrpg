// A world where a narrator's battle may open in a year (m9-playtest5 ruling f): the first front on the year's list, else Coruscant
// (a year with no front: no narrator battle opens anywhere unless a world event puts one there).
import { FRONTS } from '../../src/data/missions.config';

export function frontWorld(year: number): string {
  return FRONTS.find((f) => year >= -f.fromBby && year <= -f.toBby)?.world ?? 'Coruscant';
}
