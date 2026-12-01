# m9-playtest5c: ruling f stops only war-scale battles (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest5b.md. Decision D-698. Spec amended: missions.md (section 14).

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,679 of 2,679 (111 s).
- **New tests:** tests/m9/playtest5c.test.ts, 5 tests.
- No test was changed.

## 1. Was it already so?

Partly. Ordinary fights already opened anywhere: combatStarted without ships (pirates, hirelings, gangs, beasts, duels) and dogfights. Three cases did not work as the ruling says:

| Case | Before (D-690) | Now (D-698) |
| --- | --- | --- |
| A pirate fleet (capital ships) off the fronts | Refused | Opens |
| A narrator ground battle against a gang or a local force | Refused | Opens |
| A world event that is not a conflict at a place (the peace offer at Coruscant, 3,654) | Counted as a front | Not a front |

**War scale.** A battle is war-scale when its enemy words name a state's or a war power's forces: the Republic, an Empire or Imperials, the Sith, the Mandalorians, the Separatists, the Jedi, the Yuuzhan Vong, clones or battle droids. This list is invented. Only war-scale battles are held to the year's fronts.

**Conflict events.** A world event makes its places a front for its years when it is one of these:
- an all-hands event;
- an event with a fight among its conditions (the Coruscant riots);
- an event whose title names fighting (a battle, a war, a blockade, the Sacking).

**The Stark Hyperspace War and Yinchorri.** Neither is a world event in the data. The world-event network covers only the years from 3,661 BBY; the two conflicts exist only as rows in the lore timeline. So no front is made for them. Their enemies (the Stark Combine's pirates and mercenaries, the Yinchorri) are not war powers, so their battles open anywhere already. If you want either one as a front, it needs a world-event row with its place and dates.

## 2. Tests

**In 500 BBY, with no front anywhere:**
- A pirate boarding fight, a gang fight and a duel open.
- A Sith fleet battle and a Republic fleet battle are refused.
- A Mandalorian army in the field is refused.

**Pirates in space.** These tests run in 35 BBY, which has no front either. A pirate dogfight and a pirate fleet battle both open.

**World-event conflicts:**
- The Battle of Korriban (3,660) opens war battles at Korriban in 3,660, but not in 3,658.
- The Sacking makes Coruscant a front in 3,653; the peace offer does not make it one in 3,654.

**Found, not changed: a ship catalog gap.** No ship class is on record from 1,000 to 60 BBY; the Aurek and the Hammerhead both end at 1,000 BBY. So no space battle of any kind can open in 500 BBY. The fronts are not the cause. This is why the space tests run in 35 BBY.

## 3. Backlog

A review of the rules prompt's budget is in docs-v2/progress.md as an open item. The prompt is at the 5,000-token cap (4,999 before m9-playtest5b). It was not changed.
