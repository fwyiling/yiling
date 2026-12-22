# Starblast server protocol — research notes

Reverse-engineered from the game's own page (`index.js`) for building the
client. This is a map of how the game talks to its server, so we know which
features are even possible on the client and which are decided by the server.

Scope note: this documents how the protocol works for our own client. It is
not a guide to attacking starblast.io's servers or to ruining the game for
other players — the two things worth knowing (what's server-authoritative,
what's trusted) are here because they explain what our client can and can't
do, not as an exploit list.

## The connection

- One WebSocket per game, `wss://<ip-with-dashes>.starblast.io:<port>` (the
  game turns `1.2.3.4:3002` into `wss://1-2-3-4.starblast.io:3002`). The
  simulation server is a plain binary+JSON socket; it is not Supabase or
  anything managed (that's only the ECP/account side and our GENESIS
  crossover's own channel).
- Two message kinds on the same socket:
  - **JSON strings** for the handshake, chat, mode messages and errors.
  - **Binary `ArrayBuffer`** for everything per-frame (positions, hits,
    gems, the control input). First byte is the opcode.
- Heartbeat: the client sends `"ping"`, the server replies `"pong"` (plain
  strings).

## Joining (the handshake)

On `socket.onopen` the client builds a join message and, in parallel, waits
for a proof-of-work challenge.

1. Client → server **join** — `{"name":"ojct:4","data":{...}}`. The data:
   `mode`, `mod_id`, `spectate`, `spectate_ship`, `player_name`, `hue`,
   `preferred`, `bonus`, `ecp_key`, `steamid`, `ecp_custom`, `create`,
   `client_ship_id`, `client_tr`.
2. Server → client **`challenge`** `{c, d}` — a proof-of-work: find `n` such
   that sha256(`c` + `n`) has `d` leading zero bits. Done in a Web Worker
   (`ProofOfWork`, the sha256 is inlined). The join is re-sent with
   `pow_solution {c, n}`. If no challenge arrives within 3 s the client joins
   without one.
3. Server → client one of:
   - **`welcome`** `{name, seed, system_hue, ...}` → the match starts
     (`game_info`), then the client sends **`enter`** and **`respawn`**.
   - **`cannot_join`** / **`error`** → rejected.
4. Then the binary stream begins.

What the join tells us about the server's trust model:

- **`client_ship_id`** is a random 64-ish-bit number the client makes once
  and keeps in `localStorage`. It is the browser's identity to the server —
  not tied to an account. Anti-multi-boxing leans on this, so it's weak by
  design.
- **`client_tr`** ("tr", 1–3) is a client-reported **trust/reputation**
  number, nudged over time (`xnQd4h`: new = `.25*x + .75*old`) and clamped
  1–3. The client sending its own trust score is exactly the kind of thing a
  quick rewrite leaves soft; the server presumably only uses it as a hint
  (e.g. matchmaking / which region), not as real security.
- **proof-of-work** is the one real gate: it costs CPU to join, which slows
  mass reconnects. It does nothing against a single well-behaved client.

## Outgoing messages (client → server)

JSON:

| name | meaning |
|---|---|
| `ojct:4` | join (above) |
| `respawn` | respawn (what our Fast Respawn sends) |
| `say` | chat |
| `modemsg` `{data}` | mode message (e.g. `ship_selected`, team pick via `enter`) |
| `enter` `{team}` | enter / pick a team |
| `start_transfer` / `end_transfer` | deposit gems to base (our Deposit hotkey) |
| `afhy!rru` `{type}` | buy a weapon (our Quick-buy) |
| `1gjk3` `{index,type}` | set a weapon slot |
| `remove_weapon` `{index}` | drop a weapon slot |
| `UF10l` `{...}` | upgrade / pick a ship (our Auto Upgrade) |
| `toggle_healing` | heal toggle |
| `buyLife` | buy a life |

Binary (the hot path): the **control/status word** is one packet, sent via
`Gd5L6x(word)`. The word packs the aim angle (`(angle+360)%360`) plus flag
bits: up `+4096`, shoot `+8192`, glide `+16384`, strafe-left `+32768`,
strafe-right `+65536`, release-crystal `+131072`. The server reads only this
for a player's intent each tick — this is why our Aim Assist works: it's just
choosing the angle we send. The server masks it with `20991` for a
status-ping echo (latency measurement).

## Incoming binary stream (server → client)

First byte = opcode. The server is authoritative: it streams positions,
hits, scores and spawns; the client only draws them. Opcodes seen:

| op | meaning |
|---|---|
| 0 | per-player name/welcome record |
| 71 | survival countdown start time |
| 100 | laser fired |
| 101 | ship hit (pos, damage, who) |
| 102 | explosion |
| 103 | area/station hit |
| 110 | ship status at a map cell (score, bonus) |
| 111 | asteroid status |
| 112 | asteroid destroyed |
| 120 / 121 | gem spawn / gem eaten |
| 130 | collectible/weapon drop |
| 141 / 147 / 150 / 155 | effects, upgrades, mines |
| 175 | weapons state |
| 180–190 | collectibles & projectiles (status, pickup, explode) |
| 200 / 201 | **bulk ship status** — every ship's position/health/score each tick (201 = survival). The authoritative world state. |
| 205 / 206 / 207 | stations / wave / radar map |
| 210 | (bulk, map data) |
| 220 / 221 / 222 | aliens (status, hit, transform) |
| 240 | chat line (per-player, text) |
| 250 | player counts (this system / total) |
| 255 | a batch wrapper: several inner packets concatenated, each re-fed to the same handler |

## What this means for the client

- **Everything that matters is server-authoritative**: your position, whether
  a shot hit, your score, which team you're on, gem counts. The client is a
  renderer plus an input sender. So our features split cleanly:
  - **Possible** (read or redraw what the server already sends, or choose the
    input we send): ESP, radar zoom, big radar, tags, low-poly, FOV, Aim
    Assist, Auto-Strafe, Quick-buy, Auto Upgrade, Fast Respawn.
  - **Not possible from the client**: anything the server decides and
    re-checks. **Team lock** is the clear example — we can make the locked
    team's button clickable and send `enter({team: N})`, but the server now
    validates team membership and drops you onto an open team. No client
    change overrides that.
- **Where the server looks soft** (observations, not a to-do list): identity
  is a random `localStorage` id, the trust score is self-reported, and the
  anti-cheat is mostly the join proof-of-work. That's consistent with a fast
  rewrite — the gameplay is validated, the account/identity edges are thin.
  None of that changes what our own single, well-behaved client should do:
  render honestly and send normal inputs.

## How to re-derive this after an update

The names change every release (see `tools/remap-names.js`), but the shape
holds. Find it again from:

- the string router: search `onmessage=t=>{if("string"` → the `switch` on
  `t.name` lists the JSON server messages; the `onopen` just below builds the
  join.
- the binary router: search `getUint8(0);switch(ct){case 0:` → the opcode
  table above.
- the protocol constants object: search `oZ0Lnt:"ojct:4"` → the join and the
  buy/set-weapon/upgrade message names (obfuscated keys, readable values).
- the control word: search `previous_shoot` (how the input word is packed)
  and `&=20991` (the status-ping mask).

## Worked example: opcode 200 / 201 (the ship status stream)

The one to understand first — it's the authoritative "where is everyone"
packet, sent many times a second (200 normally, 201 once survival starts),
and it's what our ESP, big radar and tags all read. It's deliberately coarse:
**radar-resolution** positions for every ship at once, not full-precision
local physics (that comes in the per-ship status sub-frames). Starblast runs
client-side prediction and only streams these corrections.

Layout: a 2-byte header then **N fixed 8-byte records**.

```
byte 0      uint8   opcode (200, or 201 in survival)
byte 1      uint8   N = number of ship records
then N × 8-byte records, first at offset 2:
  +0  uint8   ship id
  +1  int8    x on the radar  (signed −128..127 → x = v * mapHalf/128)
  +2  int8    y on the radar  (signed, same scale)
  +3  uint8   flags:  bit0 = alive ;  bits5..7 = (tier − 1)
  +4  uint32 LE, but split:
        low 24 bits (bytes +4..+6)  = score         (score = u32 & 0xFFFFFF)
        high byte  (byte +7)        = ship model idx (code = 100*tier + 1 + b7)
```

So one record both places the ship on the map and gives its tier, exact ship
type and score. The packing is tight: the score shares its 32-bit word with
the ship model in the top byte, which caps score at 2^24 (~16.7M) — the kind
of just-enough choice a fast rewrite makes.

Reading it (matches `tools`/the client's own `_aegis` decoder):

```js
const n = view.getUint8(1);
for (let i = 0; i < n; i++) {
  const o = 2 + i * 8;
  const id    = view.getUint8(o);
  const sx    = view.getInt8(o + 1), sy = view.getInt8(o + 2);
  const flags = view.getUint8(o + 3);
  const alive = (flags & 1) === 1;
  const tier  = 1 + ((flags >> 5) & 7);
  const word  = view.getUint32(o + 4, true);
  const score = word & 0xFFFFFF;
  const code  = 100 * tier + 1 + (word >>> 24);   // e.g. 701 = tier-7 ship #1
  const x = sx * (mapHalf / 128), y = sy * (mapHalf / 128);
}
```

Two things this shows about the server:

- **Positions here are radar-coarse** (one signed byte per axis across the
  whole map). Precise positions for ships near you arrive separately and are
  predicted locally — which is why far-away ESP eases/snaps a little and ships
  on screen sit exactly right.
- Everyone's tier, exact ship and score are broadcast to every client every
  frame. That's just how the game works (the scoreboard needs it); it's worth
  knowing only because it means those are free for us to read, not that
  anything should be sent back.

Decoded Dec 2026 against the current page; re-derive with the opcode-router
recipe above if the names move again.
