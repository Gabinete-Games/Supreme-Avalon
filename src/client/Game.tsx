import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerAction, PlayerView, Proposal, QuestResult } from '../shared/engine';
import type { RoomState } from '../shared/protocol';
import { MAX_REJECTIONS, ROLE_INFO } from '../shared/rules';
import { call } from './socket';
import { CrownIcon, LadyIcon, QuestCardFace, QuestShield, roleArt, type QuestState } from './art';
import type { Run } from './App';

type Props = { room: RoomState; receivedAt: number; me: string; run: Run };

export function Game({ room, receivedAt, me, run }: Props) {
  const g = room.game!;
  const name = (id: string) => g.seats.find((s) => s.id === id)?.name ?? '?';
  const isHost = room.hostId === me;
  const modal = useResultQueue(g);
  const deadline: Deadline | null = room.deadline
    ? { endsAt: receivedAt + room.deadline.msLeft, totalMs: room.deadline.totalMs }
    : null;

  if (g.phase === 'reveal') {
    return <Reveal g={g} name={name} endsAt={deadline?.endsAt ?? receivedAt} />;
  }

  return (
    <DeadlineContext.Provider value={deadline}>
    <div className="game stack">
      <Board g={g} name={name} room={room} />
      <ActionPanel g={g} me={me} name={name} run={run} isHost={isHost} />
      {g.proposals.length > 0 && <History g={g} name={name} />}
      {g.phase !== 'gameOver' && (
        <HoldToReveal label="Hold to see your role">
          <RoleCardView g={g} name={name} />
        </HoldToReveal>
      )}
      {isHost && g.phase !== 'gameOver' && (
        <button
          className="link danger"
          onClick={() => confirm('End this game for everyone and go back to the lobby?') && run(() => call('backToLobby'))}
        >
          End game
        </button>
      )}
      {modal.current && (
        <div className="modal-backdrop" onClick={modal.dismiss}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            {modal.current.kind === 'vote' && <VoteResult p={modal.current.proposal} name={name} n={g.seats.length} />}
            {modal.current.kind === 'quest' && <QuestResultView q={modal.current.quest} index={modal.current.index} />}
            {modal.current.kind === 'lady' && (
              <div className="center stack">
                <h2>Lady of the Lake</h2>
                <p>
                  {name(modal.current.target)} is{' '}
                  <strong className={`${modal.current.side}-text`}>{modal.current.side === 'good' ? 'Good' : 'Evil'}</strong>
                </p>
                <p className="muted small">Only you can see this.</p>
              </div>
            )}
            <button className="primary" onClick={modal.dismiss}>OK</button>
          </div>
        </div>
      )}
    </div>
    </DeadlineContext.Provider>
  );
}

// ---------------------------------------------------------------------------

interface Deadline { endsAt: number; totalMs: number }
const DeadlineContext = createContext<Deadline | null>(null);

function useNow(intervalMs = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Circular countdown for the current timed phase; red in the last 10 seconds. */
function Countdown({ deadline }: { deadline: Deadline }) {
  const now = useNow();
  const msLeft = Math.max(0, deadline.endsAt - now);
  const secs = Math.ceil(msLeft / 1000);
  const fraction = deadline.totalMs ? msLeft / deadline.totalMs : 0;
  const r = 20;
  const c = 2 * Math.PI * r;
  const label = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : `${secs}`;
  return (
    <div className={`countdown-ring ${secs <= 10 ? 'urgent' : ''}`} role="timer" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 48 48" width="48" height="48">
        <circle cx="24" cy="24" r={r} className="track" />
        <circle cx="24" cy="24" r={r} className="progress" strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} />
      </svg>
      <span>{label}</span>
    </div>
  );
}

type Name = (id: string) => string;

function Reveal({ g, name, endsAt }: { g: PlayerView; name: Name; endsAt: number }) {
  const now = useNow();
  const secs = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <div className="reveal stack">
      <p className="center muted">Keep your screen to yourself</p>
      <RoleCardView g={g} name={name} />
      <p className="center countdown">The round starts in {secs}s</p>
    </div>
  );
}

function RoleCardView({ g, name }: { g: PlayerView; name: Name }) {
  const c = g.card;
  return (
    <div className={`role-card ${c.side}`}>
      <div className="role-art">
        <img src={roleArt(c.role, g.me)} alt="" draggable={false} />
        <div className="role-title">
          <div className="side-label">{c.side === 'good' ? 'Loyal to Arthur' : 'Servant of Mordred'}</div>
          <div className="role-name">{c.name}</div>
        </div>
      </div>
      <p className="blurb">{c.blurb}</p>
      {c.sees && (
        <div className="sees">
          <div className="small">{c.sees.label}:</div>
          <div className="sees-names">{c.sees.ids.length ? c.sees.ids.map(name).join(', ') : 'nobody'}</div>
        </div>
      )}
      {c.isAssassin && <p className="small">You are also the <strong>Assassin</strong>: if good wins three quests, you guess who Merlin is.</p>}
    </div>
  );
}

function HoldToReveal({ label, children }: { label: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  const hide = () => setShown(false);
  return (
    <div className="hold">
      {shown && <div className="hold-overlay">{children}</div>}
      <button
        className="hold-button"
        onPointerDown={(e) => { e.preventDefault(); setShown(true); }}
        onPointerUp={hide}
        onPointerLeave={hide}
        onPointerCancel={hide}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setShown(true); }}
        onKeyUp={hide}
        onBlur={hide}
      >
        {label}
      </button>
    </div>
  );
}

function Board({ g, name, room }: { g: PlayerView; name: Name; room: RoomState }) {
  const connected = new Map(room.players.map((p) => [p.id, p.connected]));
  const team = g.proposedTeam ?? [];
  return (
    <div className="card stack board">
      <div className="quests">
        {g.questSizes.map((size, i) => {
          const r = g.questResults[i];
          const state: QuestState = r
            ? (r.success ? 'success' : 'fail')
            : i === g.questIndex && g.phase !== 'gameOver' ? 'current' : 'pending';
          const twoFails = g.questFailsNeeded[i]! > 1;
          return (
            <div key={i} className="quest">
              <QuestShield size={size} state={state} twoFails={twoFails} index={i} />
              <div className="quest-label">{twoFails ? '2 fails' : `Quest ${i + 1}`}</div>
            </div>
          );
        })}
      </div>
      <div className="rejections" aria-label={`${g.rejections} of ${MAX_REJECTIONS} teams rejected`}>
        <span className="muted small">Rejected teams</span>
        {Array.from({ length: MAX_REJECTIONS }, (_, i) => (
          <span key={i} className={`token ${i < g.rejections ? 'on' : ''} ${i === MAX_REJECTIONS - 1 ? 'last' : ''}`}>{i + 1}</span>
        ))}
      </div>
      <ul className="players">
        {g.seats.map((s) => {
          const marks: string[] = [];
          if (g.phase === 'teamVote' && g.votedIds.includes(s.id)) marks.push('voted');
          if (g.phase === 'quest' && team.includes(s.id) && g.questPlayedIds.includes(s.id)) marks.push('played');
          return (
            <li key={s.id} className={`${team.includes(s.id) ? 'on-team' : ''} ${connected.get(s.id) ? '' : 'offline'}`}>
              {g.allRoles && <img className="avatar" src={roleArt(g.allRoles[s.id]!, s.id)} alt="" />}
              <span className="grow">
                {name(s.id)}
                {s.id === g.me && <span className="tag">you</span>}
                {g.king === s.id && g.phase !== 'gameOver' && (
                  <span className="tag king"><CrownIcon size={14} /> King</span>
                )}
                {g.ladyHolder === s.id && <span className="tag lady"><LadyIcon size={14} /> Lady</span>}
                {g.allRoles && (
                  <span className={`tag ${ROLE_INFO[g.allRoles[s.id]!].side}`}>{ROLE_INFO[g.allRoles[s.id]!].name}</span>
                )}
              </span>
              {team.includes(s.id) && <span className="tag team">On team</span>}
              {marks.length > 0 && <span className="check">✓</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ActionPanel({ g, me, name, run, isHost }: { g: PlayerView; me: string; name: Name; run: Run; isHost: boolean }) {
  const act = (action: PlayerAction) => run(() => call('action', { action }));
  const questNo = g.questIndex + 1;

  switch (g.phase) {
    case 'teamBuilding':
      return g.king === me ? (
        <TeamPicker g={g} name={name} onConfirm={(team) => act({ type: 'proposeTeam', team })} />
      ) : (
        <Panel title={`Quest ${questNo}`}>
          <p>{name(g.king)} is choosing a team of {g.teamSize}.</p>
        </Panel>
      );

    case 'teamVote': {
      const waiting = g.seats.filter((s) => !g.votedIds.includes(s.id)).map((s) => s.name);
      return (
        <Panel title={`Vote on ${name(g.king)}'s team`}>
          <p><strong>{g.proposedTeam!.map(name).join(', ')}</strong></p>
          {g.myVote === null ? (
            <div className="row">
              <button className="approve big" onClick={() => act({ type: 'vote', approve: true })}>Approve</button>
              <button className="reject big" onClick={() => act({ type: 'vote', approve: false })}>Reject</button>
            </div>
          ) : (
            <p className="muted">You voted {g.myVote ? 'Approve' : 'Reject'}. Waiting for {waiting.join(', ')}.</p>
          )}
        </Panel>
      );
    }

    case 'quest': {
      const onTeam = g.proposedTeam!.includes(me);
      const waiting = g.proposedTeam!.filter((id) => !g.questPlayedIds.includes(id)).map(name);
      return (
        <Panel title={`Quest ${questNo} is under way`}>
          {onTeam && g.myQuestCard === null ? (
            <>
              <p>Choose your quest card. Nobody will see who played what.</p>
              <div className="row">
                <button className="approve big" onClick={() => act({ type: 'questCard', success: true })}>Success</button>
                {g.canPlayFail && (
                  <button className="reject big" onClick={() => act({ type: 'questCard', success: false })}>Fail</button>
                )}
              </div>
            </>
          ) : (
            <p className="muted">Waiting for {waiting.join(', ')} to play a card.</p>
          )}
        </Panel>
      );
    }

    case 'lady':
      return g.ladyHolder === me ? (
        <PickPlayer
          title="Lady of the Lake"
          prompt="Choose a player to learn their loyalty. They take the Lady of the Lake next."
          options={g.seats.filter((s) => s.id !== me && !g.ladyPrevious.includes(s.id)).map((s) => s.id)}
          name={name}
          confirmLabel="Look"
          onConfirm={(target) => act({ type: 'ladyTarget', target })}
        />
      ) : (
        <Panel title="Lady of the Lake">
          <p>{name(g.ladyHolder!)} is choosing someone to examine.</p>
        </Panel>
      );

    case 'assassination':
      return g.assassin === me ? (
        <PickPlayer
          title="Good has won three quests"
          prompt="You are the Assassin. Talk with your fellow evil, then name Merlin. Get it right and evil wins."
          options={g.seats.filter((s) => s.id !== me).map((s) => s.id)}
          name={name}
          confirmLabel="Assassinate"
          onConfirm={(target) => act({ type: 'assassinate', target })}
        />
      ) : (
        <Panel title="Good has won three quests">
          <p>{name(g.assassin!)} is the Assassin and will now try to name Merlin. Evil players may talk it over.</p>
        </Panel>
      );

    case 'gameOver':
      return (
        <Panel title={g.winner === 'good' ? 'Good wins!' : 'Evil wins!'} className={g.winner ?? ''}>
          <p>{g.winReason}.</p>
          {g.assassinTarget && <p>The Assassin chose {name(g.assassinTarget)}.</p>}
          {isHost ? (
            <button className="primary" onClick={() => run(() => call('backToLobby'))}>Back to lobby</button>
          ) : (
            <p className="muted small">The host can take everyone back to the lobby for another game.</p>
          )}
        </Panel>
      );

    default:
      return null;
  }
}

function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  const deadline = useContext(DeadlineContext);
  return (
    <div className={`card stack panel ${className}`}>
      <div className="panel-head">
        <h2>{title}</h2>
        {deadline && <Countdown deadline={deadline} />}
      </div>
      {children}
    </div>
  );
}

function TeamPicker({ g, name, onConfirm }: { g: PlayerView; name: Name; onConfirm: (team: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < g.teamSize ? [...p, id] : p));
  return (
    <Panel title={`You are the King: pick ${g.teamSize} for quest ${g.questIndex + 1}`}>
      <div className="choices">
        {g.seats.map((s) => (
          <button key={s.id} className={picked.includes(s.id) ? 'chosen' : ''} onClick={() => toggle(s.id)}>
            {name(s.id)}
          </button>
        ))}
      </div>
      <button className="primary" disabled={picked.length !== g.teamSize} onClick={() => onConfirm(picked)}>
        Propose team ({picked.length}/{g.teamSize})
      </button>
    </Panel>
  );
}

function PickPlayer(props: {
  title: string; prompt: string; options: string[]; name: Name; confirmLabel: string; onConfirm: (id: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Panel title={props.title}>
      <p>{props.prompt}</p>
      <div className="choices">
        {props.options.map((id) => (
          <button key={id} className={picked === id ? 'chosen' : ''} onClick={() => setPicked(id)}>{props.name(id)}</button>
        ))}
      </div>
      <button className="primary" disabled={!picked} onClick={() => picked && props.onConfirm(picked)}>
        {props.confirmLabel}
      </button>
    </Panel>
  );
}

function VoteResult({ p, name, n }: { p: Proposal; name: Name; n: number }) {
  const yes = Object.values(p.votes).filter(Boolean).length;
  return (
    <div className="stack">
      <h2 className={p.approved ? 'good-text' : 'evil-text'}>Team {p.approved ? 'approved' : 'rejected'} ({yes}–{n - yes})</h2>
      <p className="small muted">{name(p.king)}'s team: {p.team.map(name).join(', ')}</p>
      <ul className="votes">
        {Object.keys(p.votes).map((id) => (
          <li key={id}>
            <span className="grow">
              {name(id)}
              {p.timedOut.includes(id) && <span className="tag">timed out</span>}
            </span>
            <span className={p.votes[id] ? 'good-text' : 'evil-text'}>{p.votes[id] ? 'Approve' : 'Reject'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestResultView({ q, index }: { q: QuestResult; index: number }) {
  const cards = [...Array(q.team.length - q.fails).fill(true), ...Array(q.fails).fill(false)] as boolean[];
  return (
    <div className="stack center">
      <h2 className={q.success ? 'good-text' : 'evil-text'}>Quest {index + 1} {q.success ? 'succeeded' : 'failed'}</h2>
      <div className="cards">
        {cards.map((ok, i) => <QuestCardFace key={i} success={ok} />)}
      </div>
      {q.failsNeeded > 1 && <p className="small muted">This quest needed {q.failsNeeded} fails.</p>}
    </div>
  );
}

function History({ g, name }: { g: PlayerView; name: Name }) {
  return (
    <details className="card history">
      <summary>Vote history</summary>
      {[...g.proposals].reverse().map((p, i) => {
        const yes = Object.values(p.votes).filter(Boolean).length;
        return (
          <div key={i} className="history-item small">
            <div>
              <strong>Quest {p.questIndex + 1}</strong> · {name(p.king)}: {p.team.map(name).join(', ')} ·{' '}
              <span className={p.approved ? 'good-text' : 'evil-text'}>{p.approved ? 'approved' : 'rejected'} {yes}–{g.seats.length - yes}</span>
            </div>
            <div className="muted">
              Approve: {g.seats.filter((s) => p.votes[s.id]).map((s) => s.name).join(', ') || 'none'}
            </div>
          </div>
        );
      })}
    </details>
  );
}

// ---------------------------------------------------------------------------

type Result =
  | { kind: 'vote'; proposal: Proposal }
  | { kind: 'quest'; quest: QuestResult; index: number }
  | { kind: 'lady'; target: string; side: 'good' | 'evil' };

/** Queues a popup for each new vote / quest / Lady result that arrives while this screen is open. */
function useResultQueue(g: PlayerView) {
  const seen = useRef({ proposals: g.proposals.length, quests: g.questResults.length, lady: g.ladyChecks.length });
  const [queue, setQueue] = useState<Result[]>([]);

  useEffect(() => {
    const add: Result[] = [];
    g.proposals.slice(seen.current.proposals).forEach((proposal) => add.push({ kind: 'vote', proposal }));
    g.questResults.slice(seen.current.quests).forEach((quest, i) =>
      add.push({ kind: 'quest', quest, index: seen.current.quests + i }),
    );
    g.ladyChecks.slice(seen.current.lady).forEach((c) => {
      if (c.side && c.holder === g.me) add.push({ kind: 'lady', target: c.target, side: c.side });
    });
    seen.current = { proposals: g.proposals.length, quests: g.questResults.length, lady: g.ladyChecks.length };
    if (add.length) setQueue((q) => [...q, ...add]);
  }, [g]);

  return { current: queue[0], dismiss: () => setQueue((q) => q.slice(1)) };
}
