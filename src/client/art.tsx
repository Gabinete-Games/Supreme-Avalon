/** Role illustrations (see CREDITS.md) and original SVG icons for the board. */
import type { Role } from '../shared/rules';

const SERVANT_ART = 4;

/** Picture for a role. Loyal Servants get one of several knights, chosen from the player id so it never hints at seats. */
export function roleArt(role: Role, playerId: string): string {
  if (role !== 'servant') return `/art/${role}.webp`;
  let h = 0;
  for (const ch of playerId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `/art/servant${(h % SERVANT_ART) + 1}.webp`;
}

export function CrownIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M3 18 L4.5 7.5 L9 12 L12 5 L15 12 L19.5 7.5 L21 18 Z" fill="#e0b55a" stroke="#7a5a17" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="3" y="18" width="18" height="2.6" rx="0.8" fill="#c99a3c" stroke="#7a5a17" strokeWidth="1" />
      <circle cx="12" cy="5" r="1.4" fill="#e0504f" />
      <circle cx="4.5" cy="7.5" r="1.1" fill="#4f8fe8" />
      <circle cx="19.5" cy="7.5" r="1.1" fill="#4f8fe8" />
    </svg>
  );
}

/** The Lady of the Lake: a hand rising from water, holding a sword. */
export function LadyIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 1.5 L13.2 4 L13.2 13 L10.8 13 L10.8 4 Z" fill="#dfe7f2" stroke="#6d7f99" strokeWidth="0.8" />
      <rect x="8.5" y="12.6" width="7" height="1.6" rx="0.6" fill="#e0b55a" />
      <path d="M10.4 14.2 h3.2 v3.4 h-3.2 z" fill="#f1d9c0" />
      <path d="M2 19 q2.5 -2 5 0 t5 0 t5 0 t5 0" fill="none" stroke="#8fd3f0" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M2 22.2 q2.5 -2 5 0 t5 0 t5 0 t5 0" fill="none" stroke="#4fa3c8" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export type QuestState = 'pending' | 'current' | 'success' | 'fail';

/** A heraldic shield for one quest: team size on it, then a seal once the quest is decided. */
export function QuestShield({ size, state, twoFails, index }: { size: number; state: QuestState; twoFails: boolean; index: number }) {
  const fill = { pending: '#2a2540', current: '#3a3150', success: '#2f5fa8', fail: '#a8333a' }[state];
  const stroke = state === 'current' ? '#e0b55a' : state === 'pending' ? '#5a5378' : '#e9dcc0';
  return (
    <svg viewBox="0 0 60 76" className={`quest-shield ${state}`} role="img"
      aria-label={`Quest ${index + 1}: ${size} players${twoFails ? ', needs two fails' : ''}${state === 'success' ? ', succeeded' : state === 'fail' ? ', failed' : ''}`}>
      <path d="M5 6 H55 V34 C55 52 42 63 30 70 C18 63 5 52 5 34 Z" fill={fill} stroke={stroke} strokeWidth={state === 'current' ? 3 : 2} />
      <path d="M10 11 H50 V34 C50 49 40 58 30 64 C20 58 10 49 10 34 Z" fill="none" stroke={stroke} strokeOpacity="0.35" strokeWidth="1" />
      {state === 'success' && <path d="M30 22 L33.5 31 L43 31.5 L35.5 37.5 L38 47 L30 41.5 L22 47 L24.5 37.5 L17 31.5 L26.5 31 Z" fill="#f3e6c4" />}
      {state === 'fail' && (
        <g stroke="#f3e6c4" strokeWidth="3.2" strokeLinecap="round">
          <path d="M20 24 L40 48" />
          <path d="M40 24 L20 48" />
        </g>
      )}
      <text x="30" y={state === 'pending' || state === 'current' ? 42 : 60} textAnchor="middle"
        fontSize={state === 'pending' || state === 'current' ? 24 : 11} fontWeight="700"
        fill={state === 'pending' ? '#cfc8e6' : '#fff8e6'} fontFamily="Georgia, serif">
        {size}
      </text>
    </svg>
  );
}

/** A face-up quest card for the result popup. */
export function QuestCardFace({ success }: { success: boolean }) {
  return (
    <svg viewBox="0 0 70 100" className="quest-card-face" role="img" aria-label={success ? 'Success' : 'Fail'}>
      <rect x="2" y="2" width="66" height="96" rx="7" fill={success ? '#2f5fa8' : '#a8333a'} stroke="#e9dcc0" strokeWidth="2" />
      <rect x="7" y="7" width="56" height="86" rx="4" fill="none" stroke="#e9dcc0" strokeOpacity="0.45" />
      {success ? (
        // A chalice.
        <g fill="#f3e6c4">
          <path d="M22 24 H48 C48 38 42 46 35 47 C28 46 22 38 22 24 Z" />
          <rect x="33" y="47" width="4" height="12" />
          <path d="M26 64 C26 60 44 60 44 64 Z" />
        </g>
      ) : (
        // A dagger.
        <g fill="#f3e6c4">
          <path d="M35 18 L39 26 L39 50 L31 50 L31 26 Z" />
          <rect x="25" y="50" width="20" height="4" rx="1.5" />
          <rect x="32.5" y="54" width="5" height="10" />
          <circle cx="35" cy="66.5" r="3" />
        </g>
      )}
      <text x="35" y="86" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff8e6" fontFamily="Georgia, serif">
        {success ? 'SUCCESS' : 'FAIL'}
      </text>
    </svg>
  );
}
