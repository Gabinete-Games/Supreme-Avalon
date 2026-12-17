export type Role = 'merlin' | 'percival' | 'servant' | 'morgana' | 'mordred' | 'oberon' | 'minion';
export type Side = 'good' | 'evil';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const QUESTS_TO_WIN = 3;
export const MAX_REJECTIONS = 5;
/** Seconds the role card is shown before the first round starts. */
export const REVEAL_SECONDS = 10;

export const ROLE_INFO: Record<Role, { name: string; side: Side; blurb: string }> = {
  merlin: { name: 'Merlin', side: 'good', blurb: 'You know the forces of evil (except Mordred). Stay hidden: if the Assassin finds you, evil wins.' },
  percival: { name: 'Percival', side: 'good', blurb: 'You see Merlin and Morgana, but not which is which.' },
  servant: { name: 'Loyal Servant of Arthur', side: 'good', blurb: 'You know nothing but your own loyalty. Find the traitors.' },
  morgana: { name: 'Morgana', side: 'evil', blurb: 'You appear as Merlin to Percival. You know your fellow evil (except Oberon).' },
  mordred: { name: 'Mordred', side: 'evil', blurb: 'Merlin cannot see you. You know your fellow evil (except Oberon).' },
  oberon: { name: 'Oberon', side: 'evil', blurb: 'You are evil, but you do not know the other evil players and they do not know you.' },
  minion: { name: 'Minion of Mordred', side: 'evil', blurb: 'You know your fellow evil (except Oberon).' },
};

/** Fixed role sets per player count. */
export const ROLE_SETS: Record<number, Role[]> = {
  5: ['merlin', 'percival', 'servant', 'morgana', 'minion'],
  6: ['merlin', 'percival', 'servant', 'servant', 'morgana', 'mordred'],
  7: ['merlin', 'percival', 'servant', 'servant', 'morgana', 'mordred', 'oberon'],
  8: ['merlin', 'percival', 'servant', 'servant', 'servant', 'morgana', 'mordred', 'minion'],
  9: ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'morgana', 'mordred', 'minion'],
  10: ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'morgana', 'mordred', 'oberon', 'minion'],
};

/** Team size of each of the 5 quests, per player count. */
export const QUEST_SIZES: Record<number, number[]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

/** Number of Fail cards needed for a quest to fail (quest 4 needs 2 with 7+ players). */
export function failsNeeded(playerCount: number, questIndex: number): number {
  return playerCount >= 7 && questIndex === 3 ? 2 : 1;
}

export function sideOf(role: Role): Side {
  return ROLE_INFO[role].side;
}

/** The evil player who makes the final Merlin guess: the Minion if present, else Morgana. */
export function assassinRole(roles: Role[]): Role {
  return roles.includes('minion') ? 'minion' : 'morgana';
}

export type TimedPhase = 'teamBuilding' | 'teamVote' | 'quest' | 'lady';
export type TimerSpeed = 'off' | 'fast' | 'normal' | 'relaxed';

/** Seconds allowed for each timed phase at normal speed. The assassination is never timed. */
export const PHASE_SECONDS: Record<TimedPhase, number> = {
  teamBuilding: 180,
  teamVote: 45,
  quest: 30,
  lady: 60,
};

export const TIMER_SPEEDS: Record<TimerSpeed, { label: string; factor: number | null }> = {
  off: { label: 'Off', factor: null },
  fast: { label: 'Fast', factor: 0.5 },
  normal: { label: 'Normal', factor: 1 },
  relaxed: { label: 'Relaxed', factor: 2 },
};

/** Seconds for a phase at the given speed, or null when it is untimed. */
export function phaseSeconds(phase: string, speed: TimerSpeed): number | null {
  const factor = TIMER_SPEEDS[speed].factor;
  if (factor === null || !(phase in PHASE_SECONDS)) return null;
  return Math.round(PHASE_SECONDS[phase as TimedPhase] * factor);
}
