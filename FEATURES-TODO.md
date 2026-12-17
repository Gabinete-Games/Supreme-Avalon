# Missing features

## Modes
- **Mode 1, single device (pass-and-play)**: pick the player count, enter names in seating order, shuffle roles, then
  pass the phone: "Pass to <name>" → Ready → hold to reveal the card → Confirm → screen blanks → next player.
  Then a random King, the Lady of the Lake on the seat before the King, the quest board and team selection on the
  shared device. The rules engine in `src/shared/engine.ts` can be reused as-is; only a local UI is needed.

## Roles and setup
- Custom role sets: let the host choose which roles are in play instead of the fixed set per player count.
- More roles (e.g. Assassin as its own card, Lancelot variants).
- Let the host choose the Assassin, or let evil players pick one together.
- Option to change the reveal countdown length (now 10 s, `REVEAL_SECONDS` in `src/shared/rules.ts`).
- Per-phase custom time limits (now one speed setting scaling `PHASE_SECONDS`).
- Original commissioned art for the role cards (now public-domain illustrations, see `CREDITS.md`).

## Online play (Mode 2)
- Rooms survive a server restart or redeploy (they are in memory only, so a restart ends every game).
- Spectator / table view (e.g. a tablet in the middle showing the board).
- Replacing a player who cannot reconnect mid-game.
- Host transfer during a game.
- Sound or vibration when it is your turn to act.
