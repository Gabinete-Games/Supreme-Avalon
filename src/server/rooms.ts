import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { RuleError, applyAction, createGame, viewFor, type Action, type GameState } from '../shared/engine';
import { MAX_PLAYERS, MIN_PLAYERS, REVEAL_SECONDS } from '../shared/rules';
import type { RoomState, Session } from '../shared/protocol';

export interface Player { id: string; name: string; token: string; sockets: Set<string> }

export interface Room {
  code: string;
  hostId: string;
  players: Player[];
  lady: boolean;
  game: GameState | null;
  revealEndsAt: number | null;
  revealTimer: NodeJS.Timeout | null;
  lastActivity: number;
}

export class UserError extends Error {}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_ROOMS = 1000;
const ROOM_TTL_MS = 3 * 60 * 60 * 1000;
const MAX_NAME = 20;

/** Holds all rooms in memory. `onChange` is called whenever a room's players must be re-sent their state. */
export class RoomStore {
  rooms = new Map<string, Room>();
  constructor(private onChange: (room: Room) => void) {}

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private cleanName(name: unknown): string {
    if (typeof name !== 'string') throw new UserError('Enter a name');
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (!clean) throw new UserError('Enter a name');
    return clean;
  }

  private newPlayer(name: string): Player {
    return { id: randomBytes(6).toString('hex'), name, token: randomUUID(), sockets: new Set() };
  }

  get(code: unknown): Room {
    const room = typeof code === 'string' ? this.rooms.get(code.trim().toUpperCase()) : undefined;
    if (!room) throw new UserError('Room not found. Check the code.');
    return room;
  }

  touch(room: Room) {
    room.lastActivity = Date.now();
  }

  create(name: unknown): { room: Room; player: Player } {
    if (this.rooms.size >= MAX_ROOMS) throw new UserError('The server is full, try again later');
    const player = this.newPlayer(this.cleanName(name));
    const room: Room = {
      code: this.newCode(), hostId: player.id, players: [player], lady: true,
      game: null, revealEndsAt: null, revealTimer: null, lastActivity: Date.now(),
    };
    this.rooms.set(room.code, room);
    return { room, player };
  }

  join(code: unknown, name: unknown): { room: Room; player: Player } {
    const room = this.get(code);
    const clean = this.cleanName(name);
    if (room.game) throw new UserError('This game has already started');
    if (room.players.length >= MAX_PLAYERS) throw new UserError(`This room is full (${MAX_PLAYERS} players)`);
    if (room.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
      throw new UserError('Someone in this room already has that name');
    }
    const player = this.newPlayer(clean);
    room.players.push(player);
    this.touch(room);
    return { room, player };
  }

  resume(code: unknown, token: unknown): { room: Room; player: Player } {
    const room = this.get(code);
    const player = room.players.find((p) => p.token === token);
    if (!player) throw new UserError('Your seat in this room is gone');
    return { room, player };
  }

  /** Removes a player from the lobby. Returns false when the room was deleted. */
  remove(room: Room, playerId: string): boolean {
    if (room.game) throw new UserError('You cannot leave during a game');
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.players.length === 0) {
      this.delete(room);
      return false;
    }
    if (room.hostId === playerId) room.hostId = room.players[0]!.id;
    this.touch(room);
    return true;
  }

  requireHost(room: Room, playerId: string) {
    if (room.hostId !== playerId) throw new UserError('Only the host can do that');
  }

  setOrder(room: Room, playerId: string, order: unknown) {
    this.requireHost(room, playerId);
    if (room.game) throw new UserError('The game has started');
    const ids = room.players.map((p) => p.id);
    if (!Array.isArray(order) || order.length !== ids.length || !ids.every((id) => order.includes(id))) {
      throw new UserError('Invalid seat order');
    }
    room.players = (order as string[]).map((id) => room.players.find((p) => p.id === id)!);
    this.touch(room);
  }

  setLady(room: Room, playerId: string, lady: unknown) {
    this.requireHost(room, playerId);
    if (room.game) throw new UserError('The game has started');
    room.lady = Boolean(lady);
    this.touch(room);
  }

  start(room: Room, playerId: string) {
    this.requireHost(room, playerId);
    if (room.game) throw new UserError('The game has already started');
    const n = room.players.length;
    if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new UserError(`You need ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
    room.game = createGame(room.players.map((p) => ({ id: p.id, name: p.name })), { lady: room.lady });
    room.revealEndsAt = Date.now() + REVEAL_SECONDS * 1000;
    room.revealTimer = setTimeout(() => {
      room.revealTimer = null;
      room.revealEndsAt = null;
      if (room.game?.phase === 'reveal') {
        room.game = applyAction(room.game, null, { type: 'beginRound' });
        this.onChange(room);
      }
    }, REVEAL_SECONDS * 1000);
    this.touch(room);
  }

  endGame(room: Room, playerId: string) {
    this.requireHost(room, playerId);
    this.clearTimer(room);
    room.game = null;
    this.touch(room);
  }

  act(room: Room, playerId: string, action: Action) {
    if (!room.game) throw new UserError('No game in progress');
    if (!action || typeof action !== 'object' || action.type === 'beginRound') throw new UserError('Invalid action');
    try {
      room.game = applyAction(room.game, playerId, action);
    } catch (e) {
      if (e instanceof RuleError) throw new UserError(e.message);
      throw new UserError('Invalid action');
    }
    this.touch(room);
  }

  private clearTimer(room: Room) {
    if (room.revealTimer) clearTimeout(room.revealTimer);
    room.revealTimer = null;
    room.revealEndsAt = null;
  }

  delete(room: Room) {
    this.clearTimer(room);
    this.rooms.delete(room.code);
  }

  sweep(now = Date.now()) {
    for (const room of this.rooms.values()) {
      if (now - room.lastActivity > ROOM_TTL_MS) this.delete(room);
    }
  }

  session(room: Room, player: Player): Session {
    return { code: room.code, token: player.token, playerId: player.id };
  }

  stateFor(room: Room, playerId: string): RoomState {
    return {
      code: room.code,
      hostId: room.hostId,
      players: room.players.map((p) => ({ id: p.id, name: p.name, connected: p.sockets.size > 0 })),
      lady: room.lady,
      revealMsLeft: room.revealEndsAt ? Math.max(0, room.revealEndsAt - Date.now()) : null,
      game: room.game ? viewFor(room.game, playerId) : null,
    };
  }
}
