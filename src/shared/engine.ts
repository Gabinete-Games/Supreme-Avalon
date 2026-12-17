/**
 * Pure Avalon rules engine. No I/O, no timers: the server feeds it actions and
 * sends each player only `viewFor(state, playerId)`, so secrets never leave the server.
 */
import {
  MAX_PLAYERS, MAX_REJECTIONS, MIN_PLAYERS, QUESTS_TO_WIN, QUEST_SIZES, ROLE_INFO, ROLE_SETS,
  assassinRole, failsNeeded, sideOf, type Role, type Side,
} from './rules';

export type Phase = 'reveal' | 'teamBuilding' | 'teamVote' | 'quest' | 'lady' | 'assassination' | 'gameOver';

export interface Seat { id: string; name: string }

export interface Proposal {
  questIndex: number;
  king: string;
  team: string[];
  votes: Record<string, boolean>;
  approved: boolean;
  /** Players whose vote was filled in (as Approve) because time ran out. */
  timedOut: string[];
}

export interface QuestResult {
  team: string[];
  fails: number;
  failsNeeded: number;
  success: boolean;
}

export interface LadyCheck { holder: string; target: string; side: Side }

export interface GameState {
  seats: Seat[];
  roles: Record<string, Role>;
  ladyEnabled: boolean;
  phase: Phase;
  questIndex: number;
  questResults: QuestResult[];
  kingSeat: number;
  rejections: number;
  proposedTeam: string[] | null;
  votes: Record<string, boolean>;
  questCards: Record<string, boolean>;
  proposals: Proposal[];
  ladyHolder: string | null;
  ladyPrevious: string[];
  ladyChecks: LadyCheck[];
  assassin: string;
  assassinTarget: string | null;
  winner: Side | null;
  winReason: string | null;
}

export type Action =
  | { type: 'beginRound' }
  /** Sent by the server when a phase's time runs out: fills in the default for everyone who has not acted. */
  | { type: 'timeout' }
  | { type: 'proposeTeam'; team: string[] }
  | { type: 'vote'; approve: boolean }
  | { type: 'questCard'; success: boolean }
  | { type: 'ladyTarget'; target: string }
  | { type: 'assassinate'; target: string };

/** Actions a player may send; the others come from the server only. */
export type PlayerAction = Exclude<Action, { type: 'beginRound' } | { type: 'timeout' }>;

export class RuleError extends Error {}

export type Rng = () => number;

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function createGame(seats: Seat[], options: { lady: boolean }, rng: Rng = Math.random): GameState {
  const n = seats.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new RuleError(`Avalon needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  const dealt = shuffle(ROLE_SETS[n]!, rng);
  const roles: Record<string, Role> = {};
  seats.forEach((s, i) => { roles[s.id] = dealt[i]!; });
  const kingSeat = Math.floor(rng() * n);
  const ladyHolder = options.lady ? seats[(kingSeat - 1 + n) % n]!.id : null;
  const assassinR = assassinRole(dealt);
  return {
    seats: [...seats],
    roles,
    ladyEnabled: options.lady,
    phase: 'reveal',
    questIndex: 0,
    questResults: [],
    kingSeat,
    rejections: 0,
    proposedTeam: null,
    votes: {},
    questCards: {},
    proposals: [],
    ladyHolder,
    ladyPrevious: ladyHolder ? [ladyHolder] : [],
    ladyChecks: [],
    assassin: seats.find((s) => roles[s.id] === assassinR)!.id,
    assassinTarget: null,
    winner: null,
    winReason: null,
  };
}

export const kingOf = (s: GameState) => s.seats[s.kingSeat]!.id;
export const teamSize = (s: GameState) => QUEST_SIZES[s.seats.length]![s.questIndex]!;
const isPlayer = (s: GameState, id: string) => s.seats.some((p) => p.id === id);

function endGame(s: GameState, winner: Side, reason: string): GameState {
  return { ...s, phase: 'gameOver', winner, winReason: reason };
}

/** Applies an action from `actor` (null = the server itself). Returns a new state or throws RuleError. */
export function applyAction(s: GameState, actor: string | null, action: Action, rng: Rng = Math.random): GameState {
  switch (action.type) {
    case 'timeout': {
      if (actor !== null) throw new RuleError('Only the server can time out a phase');
      return timeout(s, rng);
    }

    case 'beginRound': {
      if (actor !== null) throw new RuleError('Only the server can start the round');
      if (s.phase !== 'reveal') throw new RuleError('The round has already started');
      return { ...s, phase: 'teamBuilding' };
    }

    case 'proposeTeam': {
      if (s.phase !== 'teamBuilding') throw new RuleError('Not choosing a team right now');
      if (actor !== kingOf(s)) throw new RuleError('Only the King picks the team');
      const team = [...new Set(action.team)];
      if (team.length !== teamSize(s)) throw new RuleError(`Pick exactly ${teamSize(s)} players`);
      if (!team.every((id) => isPlayer(s, id))) throw new RuleError('Unknown player in team');
      const ordered = s.seats.map((p) => p.id).filter((id) => team.includes(id));
      return { ...s, phase: 'teamVote', proposedTeam: ordered, votes: {} };
    }

    case 'vote': {
      if (s.phase !== 'teamVote') throw new RuleError('No vote in progress');
      if (!actor || !isPlayer(s, actor)) throw new RuleError('Not in this game');
      if (actor in s.votes) throw new RuleError('You already voted');
      const votes = { ...s.votes, [actor]: action.approve };
      if (Object.keys(votes).length < s.seats.length) return { ...s, votes };

      const approvals = Object.values(votes).filter(Boolean).length;
      const approved = approvals > s.seats.length / 2;
      const proposal: Proposal = { questIndex: s.questIndex, king: kingOf(s), team: s.proposedTeam!, votes, approved, timedOut: [] };
      const next: GameState = {
        ...s,
        votes: {},
        proposals: [...s.proposals, proposal],
        kingSeat: (s.kingSeat + 1) % s.seats.length,
      };
      if (approved) return { ...next, phase: 'quest', questCards: {} };
      const rejections = s.rejections + 1;
      if (rejections >= MAX_REJECTIONS) {
        return endGame({ ...next, rejections, proposedTeam: null }, 'evil', `${MAX_REJECTIONS} teams in a row were rejected`);
      }
      return { ...next, phase: 'teamBuilding', rejections, proposedTeam: null };
    }

    case 'questCard': {
      if (s.phase !== 'quest') throw new RuleError('No quest in progress');
      if (!actor || !s.proposedTeam!.includes(actor)) throw new RuleError('You are not on this quest');
      if (actor in s.questCards) throw new RuleError('You already played a card');
      if (!action.success && sideOf(s.roles[actor]!) === 'good') throw new RuleError('Loyal servants can only play Success');
      const questCards = { ...s.questCards, [actor]: action.success };
      if (Object.keys(questCards).length < s.proposedTeam!.length) return { ...s, questCards };

      const fails = Object.values(questCards).filter((ok) => !ok).length;
      const needed = failsNeeded(s.seats.length, s.questIndex);
      const result: QuestResult = { team: s.proposedTeam!, fails, failsNeeded: needed, success: fails < needed };
      const questResults = [...s.questResults, result];
      const next: GameState = {
        ...s, questResults, questCards: {}, proposedTeam: null, rejections: 0, questIndex: s.questIndex + 1,
      };
      const successes = questResults.filter((q) => q.success).length;
      const failures = questResults.length - successes;
      if (failures >= QUESTS_TO_WIN) return endGame(next, 'evil', 'Three quests failed');
      if (successes >= QUESTS_TO_WIN) return { ...next, phase: 'assassination' };
      // Lady of the Lake is used after quests 2, 3 and 4.
      if (s.ladyEnabled && questResults.length >= 2 && questResults.length <= 4) return { ...next, phase: 'lady' };
      return { ...next, phase: 'teamBuilding' };
    }

    case 'ladyTarget': {
      if (s.phase !== 'lady') throw new RuleError('Lady of the Lake is not in play now');
      if (!actor || actor !== s.ladyHolder) throw new RuleError('Only the Lady of the Lake holder chooses');
      if (!isPlayer(s, action.target) || action.target === actor) throw new RuleError('Choose another player');
      if (s.ladyPrevious.includes(action.target)) throw new RuleError('That player already held the Lady of the Lake');
      const check: LadyCheck = { holder: actor, target: action.target, side: sideOf(s.roles[action.target]!) };
      return {
        ...s,
        phase: 'teamBuilding',
        ladyChecks: [...s.ladyChecks, check],
        ladyHolder: action.target,
        ladyPrevious: [...s.ladyPrevious, action.target],
      };
    }

    case 'assassinate': {
      if (s.phase !== 'assassination') throw new RuleError('Not time for the assassination');
      if (!actor || actor !== s.assassin) throw new RuleError('Only the Assassin chooses');
      if (!isPlayer(s, action.target) || action.target === actor) throw new RuleError('Choose another player');
      const hit = s.roles[action.target] === 'merlin';
      const done = { ...s, assassinTarget: action.target };
      return hit
        ? endGame(done, 'evil', 'The Assassin found Merlin')
        : endGame(done, 'good', 'Three quests succeeded and Merlin stayed hidden');
    }
  }
}

/** Timeout defaults: missing votes = Approve, missing quest cards = Success, random team / Lady target. */
function timeout(s: GameState, rng: Rng): GameState {
  switch (s.phase) {
    case 'reveal':
      return { ...s, phase: 'teamBuilding' };
    case 'teamBuilding': {
      const team = shuffle(s.seats.map((p) => p.id), rng).slice(0, teamSize(s));
      return applyAction(s, kingOf(s), { type: 'proposeTeam', team });
    }
    case 'teamVote': {
      const missing = s.seats.map((p) => p.id).filter((id) => !(id in s.votes));
      let next = s;
      for (const id of missing) next = applyAction(next, id, { type: 'vote', approve: true });
      const last = next.proposals[next.proposals.length - 1]!;
      const proposals = [...next.proposals.slice(0, -1), { ...last, timedOut: missing }];
      return { ...next, proposals };
    }
    case 'quest': {
      let next = s;
      for (const id of s.proposedTeam!.filter((id) => !(id in s.questCards))) {
        next = applyAction(next, id, { type: 'questCard', success: true });
      }
      return next;
    }
    case 'lady': {
      const options = s.seats.map((p) => p.id).filter((id) => id !== s.ladyHolder && !s.ladyPrevious.includes(id));
      const target = options[Math.floor(rng() * options.length)]!;
      return applyAction(s, s.ladyHolder, { type: 'ladyTarget', target });
    }
    default:
      return s;
  }
}

/**
 * Identifies the current timed step. It changes whenever a new timer should start
 * (new phase, new proposal, new quest...), and stays the same while players act within a step.
 */
export function stepKey(s: GameState): string {
  return [s.phase, s.questIndex, s.proposals.length, s.ladyChecks.length].join(':');
}

// ---------------------------------------------------------------------------
// Per-player view: everything a single phone is allowed to know.
// ---------------------------------------------------------------------------

export interface RoleCard {
  role: Role;
  name: string;
  side: Side;
  blurb: string;
  /** Night information: a label and the players it applies to. */
  sees: { label: string; ids: string[] } | null;
  isAssassin: boolean;
}

export interface PlayerView {
  phase: Phase;
  seats: Seat[];
  me: string;
  card: RoleCard;
  questSizes: number[];
  questFailsNeeded: number[];
  questIndex: number;
  questResults: QuestResult[];
  king: string;
  teamSize: number;
  rejections: number;
  proposedTeam: string[] | null;
  /** Who has voted on the current proposal (not how). */
  votedIds: string[];
  myVote: boolean | null;
  /** Completed proposals, with every player's vote public. */
  proposals: Proposal[];
  /** Who has played a quest card (not which). */
  questPlayedIds: string[];
  myQuestCard: boolean | null;
  canPlayFail: boolean;
  ladyEnabled: boolean;
  ladyHolder: string | null;
  ladyPrevious: string[];
  /** Public: who examined whom. `side` is only filled in for the player who looked. */
  ladyChecks: { holder: string; target: string; side: Side | null }[];
  assassin: string | null;
  assassinTarget: string | null;
  winner: Side | null;
  winReason: string | null;
  /** All roles, only once the game is over. */
  allRoles: Record<string, Role> | null;
}

function roleCard(s: GameState, me: string): RoleCard {
  const role = s.roles[me]!;
  const info = ROLE_INFO[role];
  const others = s.seats.map((p) => p.id).filter((id) => id !== me);
  const withRole = (pred: (r: Role) => boolean) => others.filter((id) => pred(s.roles[id]!));
  let sees: RoleCard['sees'] = null;
  if (role === 'merlin') {
    sees = { label: 'Evil', ids: withRole((r) => sideOf(r) === 'evil' && r !== 'mordred') };
  } else if (role === 'percival') {
    sees = { label: 'Merlin or Morgana', ids: withRole((r) => r === 'merlin' || r === 'morgana') };
  } else if (info.side === 'evil' && role !== 'oberon') {
    sees = { label: 'Your fellow evil', ids: withRole((r) => sideOf(r) === 'evil' && r !== 'oberon') };
  }
  return { role, name: info.name, side: info.side, blurb: info.blurb, sees, isAssassin: s.assassin === me };
}

export function viewFor(s: GameState, me: string): PlayerView {
  const n = s.seats.length;
  const over = s.phase === 'gameOver';
  return {
    phase: s.phase,
    seats: s.seats,
    me,
    card: roleCard(s, me),
    questSizes: QUEST_SIZES[n]!,
    questFailsNeeded: [0, 1, 2, 3, 4].map((i) => failsNeeded(n, i)),
    questIndex: s.questIndex,
    questResults: s.questResults,
    king: kingOf(s),
    teamSize: s.questIndex < 5 ? teamSize(s) : 0,
    rejections: s.rejections,
    proposedTeam: s.proposedTeam,
    votedIds: Object.keys(s.votes),
    myVote: me in s.votes ? s.votes[me]! : null,
    proposals: s.proposals,
    questPlayedIds: Object.keys(s.questCards),
    myQuestCard: me in s.questCards ? s.questCards[me]! : null,
    canPlayFail: sideOf(s.roles[me]!) === 'evil',
    ladyEnabled: s.ladyEnabled,
    ladyHolder: s.ladyHolder,
    ladyPrevious: s.ladyPrevious,
    ladyChecks: s.ladyChecks.map((c) => ({ holder: c.holder, target: c.target, side: c.holder === me || over ? c.side : null })),
    assassin: s.phase === 'assassination' || over ? s.assassin : null,
    assassinTarget: s.assassinTarget,
    winner: s.winner,
    winReason: s.winReason,
    allRoles: over ? s.roles : null,
  };
}
