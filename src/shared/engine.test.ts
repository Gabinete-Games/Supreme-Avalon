import { describe, expect, it } from 'vitest';
import { RuleError, applyAction, createGame, kingOf, teamSize, viewFor, type GameState } from './engine';
import { ROLE_SETS, sideOf } from './rules';

const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

/** Deterministic RNG for repeatable tests. */
function rng(seed = 1) {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
}

function start(n: number, lady = true, seed = 1): GameState {
  return applyAction(createGame(seats(n), { lady }, rng(seed)), null, { type: 'beginRound' });
}

function propose(s: GameState, team?: string[]) {
  return applyAction(s, kingOf(s), { type: 'proposeTeam', team: team ?? s.seats.slice(0, teamSize(s)).map((p) => p.id) });
}

function voteAll(s: GameState, approve: boolean) {
  for (const p of s.seats) s = applyAction(s, p.id, { type: 'vote', approve });
  return s;
}

function playQuest(s: GameState, fail: boolean) {
  for (const id of s.proposedTeam!) {
    const evil = sideOf(s.roles[id]!) === 'evil';
    s = applyAction(s, id, { type: 'questCard', success: !(fail && evil) });
  }
  return s;
}

/** A team of only good players, or one containing evil, of the current size. */
function teamOf(s: GameState, withEvil: boolean) {
  const good = s.seats.filter((p) => sideOf(s.roles[p.id]!) === 'good').map((p) => p.id);
  const evil = s.seats.filter((p) => sideOf(s.roles[p.id]!) === 'evil').map((p) => p.id);
  const size = teamSize(s);
  return withEvil ? [...evil.slice(0, 2), ...good].slice(0, size) : good.slice(0, size);
}

describe('setup', () => {
  it.each([5, 6, 7, 8, 9, 10])('deals the fixed role set for %i players', (n) => {
    const s = createGame(seats(n), { lady: true }, rng(n));
    expect(Object.values(s.roles).sort()).toEqual([...ROLE_SETS[n]!].sort());
    expect(s.phase).toBe('reveal');
  });

  it('gives the Lady to the seat before the King, wrapping around', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = createGame(seats(7), { lady: true }, rng(seed));
      expect(s.ladyHolder).toBe(s.seats[(s.kingSeat + 6) % 7]!.id);
    }
  });

  it('has no Lady when disabled', () => {
    expect(createGame(seats(5), { lady: false }).ladyHolder).toBeNull();
  });

  it('rejects bad player counts', () => {
    expect(() => createGame(seats(4), { lady: false })).toThrow(RuleError);
    expect(() => createGame(seats(11), { lady: false })).toThrow(RuleError);
  });
});

describe('night information', () => {
  const s = createGame(seats(10), { lady: false }, rng(3));
  const who = (role: string) => s.seats.find((p) => s.roles[p.id] === role)!.id;

  it('Merlin sees evil except Mordred', () => {
    const sees = viewFor(s, who('merlin')).card.sees!.ids;
    expect(sees.sort()).toEqual([who('morgana'), who('oberon'), who('minion')].sort());
  });

  it('Percival sees Merlin and Morgana', () => {
    expect(viewFor(s, who('percival')).card.sees!.ids.sort()).toEqual([who('merlin'), who('morgana')].sort());
  });

  it('evil sees evil except Oberon; Oberon sees nothing', () => {
    expect(viewFor(s, who('mordred')).card.sees!.ids.sort()).toEqual([who('morgana'), who('minion')].sort());
    expect(viewFor(s, who('oberon')).card.sees).toBeNull();
  });

  it('a view never leaks other roles before the end', () => {
    const v = viewFor(s, who('servant'));
    expect(v.allRoles).toBeNull();
    expect(JSON.stringify(v)).not.toContain('merlin');
  });
});

describe('rounds', () => {
  it('only the King may propose, with the exact team size', () => {
    const s = start(5);
    const other = s.seats.find((p) => p.id !== kingOf(s))!.id;
    expect(() => applyAction(s, other, { type: 'proposeTeam', team: ['p0', 'p1'] })).toThrow(/King/);
    expect(() => applyAction(s, kingOf(s), { type: 'proposeTeam', team: ['p0'] })).toThrow(/exactly 2/);
  });

  it('a rejected team passes the crown and counts a rejection', () => {
    let s = start(5);
    const king = s.kingSeat;
    s = voteAll(propose(s), false);
    expect(s.phase).toBe('teamBuilding');
    expect(s.rejections).toBe(1);
    expect(s.kingSeat).toBe((king + 1) % 5);
    expect(s.proposals).toHaveLength(1);
  });

  it('a tie is a rejection', () => {
    let s = propose(start(6));
    s.seats.forEach((p, i) => { s = applyAction(s, p.id, { type: 'vote', approve: i < 3 }); });
    expect(s.phase).toBe('teamBuilding');
  });

  it('five rejections in a row hand evil the win', () => {
    let s = start(5);
    for (let i = 0; i < 5; i++) s = voteAll(propose(s), false);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe('evil');
  });

  it('good players cannot play Fail', () => {
    let s = start(5);
    s = voteAll(propose(s, teamOf(s, false)), true);
    expect(() => applyAction(s, s.proposedTeam![0]!, { type: 'questCard', success: false })).toThrow(/Success/);
  });

  it('quest 4 with 7+ players needs two fails', () => {
    let s = start(7, false);
    for (let i = 0; i < 3; i++) s = playQuest(voteAll(propose(s, teamOf(s, i === 0)), true), i === 0);
    expect(s.questResults.map((q) => q.success)).toEqual([false, true, true]);
    // Quest 4: exactly one evil player fails.
    const good = teamOf(s, false);
    const oneEvil = s.seats.find((p) => sideOf(s.roles[p.id]!) === 'evil')!.id;
    s = voteAll(propose(s, [oneEvil, ...good].slice(0, teamSize(s))), true);
    s = playQuest(s, true);
    expect(s.questResults[3]).toMatchObject({ fails: 1, failsNeeded: 2, success: true });
  });
});

describe('Lady of the Lake and the endgame', () => {
  it('is used after quest 2, cannot target past holders, and passes on', () => {
    let s = start(5, true, 7);
    s = playQuest(voteAll(propose(s, teamOf(s, false)), true), false);
    expect(s.phase).toBe('teamBuilding');
    s = playQuest(voteAll(propose(s, teamOf(s, false)), true), false);
    expect(s.phase).toBe('lady');
    const holder = s.ladyHolder!;
    const target = s.seats.find((p) => p.id !== holder)!.id;
    s = applyAction(s, holder, { type: 'ladyTarget', target });
    expect(s.ladyHolder).toBe(target);
    expect(viewFor(s, holder).ladyChecks[0]!.side).toBe(sideOf(s.roles[target]!));
    expect(viewFor(s, target).ladyChecks[0]!.side).toBeNull();
  });

  it('three successes lead to the assassination; finding Merlin wins for evil', () => {
    let s = start(5, false, 9);
    for (let i = 0; i < 3; i++) s = playQuest(voteAll(propose(s, teamOf(s, false)), true), false);
    expect(s.phase).toBe('assassination');
    const merlin = s.seats.find((p) => s.roles[p.id] === 'merlin')!.id;
    const done = applyAction(s, s.assassin, { type: 'assassinate', target: merlin });
    expect(done.winner).toBe('evil');
    expect(viewFor(done, merlin).allRoles).not.toBeNull();
  });

  it('three failed quests win for evil', () => {
    let s = start(5, false, 11);
    for (let i = 0; i < 3; i++) s = playQuest(voteAll(propose(s, teamOf(s, true)), true), true);
    expect(s.winner).toBe('evil');
  });
});

describe('timeouts', () => {
  const timeout = (s: GameState, seed = 5) => applyAction(s, null, { type: 'timeout' }, rng(seed));

  it('players cannot send a timeout', () => {
    const s = start(5);
    expect(() => applyAction(s, kingOf(s), { type: 'timeout' })).toThrow(RuleError);
  });

  it('ends the reveal', () => {
    expect(timeout(createGame(seats(5), { lady: false }, rng(2))).phase).toBe('teamBuilding');
  });

  it('picks a random team of the right size for a slow King', () => {
    const s = timeout(start(8));
    expect(s.phase).toBe('teamVote');
    expect(new Set(s.proposedTeam).size).toBe(teamSize(start(8)));
  });

  it('counts missing votes as Approve and records who timed out', () => {
    let s = propose(start(5));
    s = applyAction(s, 'p0', { type: 'vote', approve: false });
    s = applyAction(s, 'p1', { type: 'vote', approve: false });
    s = timeout(s);
    const last = s.proposals.at(-1)!;
    expect(last.timedOut.sort()).toEqual(['p2', 'p3', 'p4']);
    expect(last.votes.p2).toBe(true);
    expect(last.approved).toBe(true);
    expect(s.phase).toBe('quest');
  });

  it('counts missing quest cards as Success', () => {
    let s = start(5, false);
    s = voteAll(propose(s, teamOf(s, true)), true);
    const evil = s.proposedTeam!.find((id) => sideOf(s.roles[id]!) === 'evil')!;
    s = applyAction(s, evil, { type: 'questCard', success: false });
    s = timeout(s);
    expect(s.questResults[0]).toMatchObject({ fails: 1, success: false });
  });

  it('sends a slow Lady to a random eligible player', () => {
    let s = start(5, true, 7);
    for (let i = 0; i < 2; i++) s = playQuest(voteAll(propose(s, teamOf(s, false)), true), false);
    expect(s.phase).toBe('lady');
    const holder = s.ladyHolder!;
    for (let seed = 1; seed < 10; seed++) {
      const t = timeout(s, seed);
      expect(t.phase).toBe('teamBuilding');
      expect(s.ladyPrevious).not.toContain(t.ladyHolder);
      expect(t.ladyChecks.at(-1)!.holder).toBe(holder);
    }
  });

  it('leaves the assassination untouched', () => {
    let s = start(5, false, 9);
    for (let i = 0; i < 3; i++) s = playQuest(voteAll(propose(s, teamOf(s, false)), true), false);
    expect(timeout(s)).toBe(s);
  });
});
