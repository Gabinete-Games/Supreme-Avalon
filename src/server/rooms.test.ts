import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomStore, type Room } from './rooms';
import { kingOf, teamSize } from '../shared/engine';
import { PHASE_SECONDS, REVEAL_SECONDS } from '../shared/rules';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup(speed: 'off' | 'normal' = 'normal') {
  const changes: Room[] = [];
  const store = new RoomStore((r) => changes.push(r));
  const { room, player: host } = store.create('Host');
  for (const n of ['B', 'C', 'D', 'E']) store.join(room.code, n);
  store.setTimers(room, host.id, speed);
  store.start(room, host.id);
  return { store, room, host, changes };
}

describe('phase timers', () => {
  it('starts the round after the reveal, then times the King', () => {
    const { store, room } = setup();
    expect(room.game!.phase).toBe('reveal');
    vi.advanceTimersByTime(REVEAL_SECONDS * 1000);
    expect(room.game!.phase).toBe('teamBuilding');
    expect(store.stateFor(room, room.hostId).deadline!.totalMs).toBe(PHASE_SECONDS.teamBuilding * 1000);
    vi.advanceTimersByTime(PHASE_SECONDS.teamBuilding * 1000);
    expect(room.game!.phase).toBe('teamVote');
  });

  it('keeps one deadline while players vote, and reports the time left', () => {
    const { store, room } = setup();
    vi.advanceTimersByTime(REVEAL_SECONDS * 1000);
    const g = room.game!;
    store.act(room, kingOf(g), { type: 'proposeTeam', team: g.seats.slice(0, teamSize(g)).map((s) => s.id) });
    vi.advanceTimersByTime(20_000);
    store.act(room, room.players[0]!.id, { type: 'vote', approve: false });
    expect(store.stateFor(room, room.hostId).deadline!.msLeft).toBe((PHASE_SECONDS.teamVote - 20) * 1000);
    vi.advanceTimersByTime((PHASE_SECONDS.teamVote - 20) * 1000);
    expect(room.game!.proposals[0]!.timedOut).toHaveLength(4);
  });

  it('cancels the timer when the phase ends early', () => {
    const { store, room, changes } = setup();
    vi.advanceTimersByTime(REVEAL_SECONDS * 1000);
    // The King proposes 10 s before their deadline...
    vi.advanceTimersByTime((PHASE_SECONDS.teamBuilding - 10) * 1000);
    const g = room.game!;
    store.act(room, kingOf(g), { type: 'proposeTeam', team: g.seats.slice(0, teamSize(g)).map((s) => s.id) });
    const before = changes.length;
    // ...so when that deadline passes, nothing must happen to the vote.
    vi.advanceTimersByTime(15_000);
    expect(room.game!.phase).toBe('teamVote');
    expect(room.game!.proposals).toHaveLength(0);
    expect(changes.length).toBe(before);
  });

  it('has no deadline when timers are off', () => {
    const { store, room } = setup('off');
    vi.advanceTimersByTime(REVEAL_SECONDS * 1000);
    expect(store.stateFor(room, room.hostId).deadline).toBeNull();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(room.game!.phase).toBe('teamBuilding');
  });

  it('rejects timeout actions from players', () => {
    const { store, room } = setup();
    expect(() => store.act(room, room.hostId, { type: 'timeout' } as never)).toThrow(/Invalid/);
  });
});
