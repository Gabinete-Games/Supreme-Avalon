import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { RoomState } from '../shared/protocol';
import {
  MAX_PLAYERS, MIN_PLAYERS, QUEST_SIZES, ROLE_INFO, ROLE_SETS, TIMER_SPEEDS, failsNeeded, phaseSeconds,
  type Role, type TimerSpeed,
} from '../shared/rules';
import { call } from './socket';
import type { Run } from './App';

export function Lobby({ room, me, run, onLeave }: { room: RoomState; me: string; run: Run; onLeave: () => void }) {
  const isHost = room.hostId === me;
  const n = room.players.length;
  const joinUrl = `${location.origin}/?room=${room.code}`;
  const [qr, setQr] = useState('');

  useEffect(() => {
    QRCode.toDataURL(joinUrl, { margin: 1, width: 240 }).then(setQr, () => setQr(''));
  }, [joinUrl]);

  const move = (i: number, delta: number) => {
    const order = room.players.map((p) => p.id);
    const j = i + delta;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    run(() => call('setOrder', { order }));
  };

  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: 'Join my Avalon game', url: joinUrl }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(joinUrl);
    }
  };

  const valid = n >= MIN_PLAYERS && n <= MAX_PLAYERS;

  return (
    <div className="lobby stack">
      <div className="card join-box">
        <div>
          <div className="muted small">Room code</div>
          <div className="room-code">{room.code}</div>
          <button className="link" onClick={share}>Share link</button>
        </div>
        {qr && <img className="qr" src={qr} alt={`QR code to join room ${room.code}`} />}
      </div>

      <div className="card">
        <h2>Players ({n}/{MAX_PLAYERS})</h2>
        {isHost && n > 1 && <p className="muted small">Arrange the seats to match the table, going clockwise.</p>}
        <ol className="seat-list">
          {room.players.map((p, i) => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span className="seat-no">{i + 1}</span>
              <span className="grow">
                {p.name}
                {p.id === me && <span className="tag">you</span>}
                {p.id === room.hostId && <span className="tag">host</span>}
              </span>
              {isHost && (
                <span className="seat-actions">
                  <button aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button aria-label="Move down" disabled={i === n - 1} onClick={() => move(i, 1)}>↓</button>
                  {p.id !== me && (
                    <button aria-label={`Remove ${p.name}`} onClick={() => run(() => call('kick', { playerId: p.id }))}>✕</button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="card">
        <label className="toggle">
          <input
            type="checkbox"
            checked={room.lady}
            disabled={!isHost}
            onChange={(e) => run(() => call('setLady', { lady: e.target.checked }))}
          />
          <span>Lady of the Lake</span>
        </label>
        <div className="small"><strong>Time limits</strong></div>
        <div className="segmented" role="radiogroup" aria-label="Time limits">
          {(Object.keys(TIMER_SPEEDS) as TimerSpeed[]).map((speed) => (
            <button
              key={speed}
              role="radio"
              aria-checked={room.timerSpeed === speed}
              className={room.timerSpeed === speed ? 'chosen' : ''}
              disabled={!isHost}
              onClick={() => run(() => call('setTimers', { speed }))}
            >
              {TIMER_SPEEDS[speed].label}
            </button>
          ))}
        </div>
        <p className="muted small" style={{ marginBottom: 12 }}>{timerSummary(room.timerSpeed)}</p>
        {valid ? <Setup n={n} /> : <p className="muted">Waiting for players: you need {MIN_PLAYERS}–{MAX_PLAYERS}.</p>}
      </div>

      {isHost ? (
        <button className="primary big" disabled={!valid} onClick={() => run(() => call('startGame'))}>
          Start game
        </button>
      ) : (
        <p className="center muted">Waiting for the host to start…</p>
      )}
      <button className="link" onClick={onLeave}>Leave room</button>
    </div>
  );
}

function Setup({ n }: { n: number }) {
  const roles = ROLE_SETS[n]!;
  const counts = new Map<Role, number>();
  roles.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
  const list = (side: 'good' | 'evil') =>
    [...counts].filter(([r]) => ROLE_INFO[r].side === side).map(([r, c]) => (c > 1 ? `${c}× ` : '') + ROLE_INFO[r].name).join(', ');
  return (
    <div className="stack small">
      <div><span className="good-text">Good:</span> {list('good')}</div>
      <div><span className="evil-text">Evil:</span> {list('evil')}</div>
      <div className="muted">
        Quests: {QUEST_SIZES[n]!.map((s, i) => `${s}${failsNeeded(n, i) > 1 ? '*' : ''}`).join(' · ')}
        {n >= 7 && ' (* needs 2 fails)'}
      </div>
    </div>
  );
}

function timerSummary(speed: TimerSpeed): string {
  if (speed === 'off') return 'No time limits.';
  const fmt = (phase: string) => {
    const secs = phaseSeconds(phase, speed)!;
    return secs >= 60 ? `${Math.round((secs / 60) * 10) / 10} min` : `${secs} s`;
  };
  return `King's pick ${fmt('teamBuilding')} · vote ${fmt('teamVote')} · quest ${fmt('quest')} · Lady ${fmt('lady')}. ` +
    'When time runs out: votes count as Approve, quest cards as Success, and the team or Lady target is picked at random.';
}
