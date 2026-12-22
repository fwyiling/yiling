# Starblast server protocol — research notes

Reverse-engineered from the game's own page (`index.js`) for building the
client. This is a map of how the game talks to its server, so we know which
features are even possible on the client and which are decided by the server.

Scope note: this documents how the protocol works for our own client. It is
not a guide to attacking starblast.io's servers or to ruining the game for
other players — it is here to explain what our client can and can't do,
not as an exploit list.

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
   that sha256(`c` + ":" + `n`) starts with `d` zero bits (up to 64 are checked). Done in a Web Worker
   (`ProofOfWork`, the sha256 is inlined). The join is re-sent with
   `pow_solution {c, n}`. If no challenge arrives within 3 s the client joins
   without one.
3. Server → client one of:
   - **`welcome`** `{name, seed, system_hue, ...}` → the match starts
     (`game_info`), then the client sends **`enter`** and **`respawn`**.
   - **`cannot_join`** / **`error`** → rejected.
4. Then the binary stream begins.

What the join carries:

- **`client_ship_id`** is a random 64-ish-bit number the client makes once
  and keeps in `localStorage`. It is the browser's identity to the server —
  not tied to an account. What the server uses it for isn't visible.
- **`client_tr`** ("tr", 1–3) is a self-reported **team win/loss rating**: at
  the end of a team match the client folds in 3 if your team won and 1 if it
  lost (`xnQd4h`: new = `.25*x + .75*old`), kept in `localStorage`. (An
  earlier version of these notes called it a trust score; that was wrong.)
  What the server does with it isn't visible from the client.
- **proof-of-work** costs CPU to join, which slows mass reconnects.

## Outgoing messages (client → server)

JSON:

| name | meaning |
|---|---|
| `ojct:4` | join (above) |
| `respawn` | respawn (what our Fast Respawn sends) |
| `say` | chat |
| `modemsg` `{data}` | mode message (e.g. `ship_selected`) |
| `enter` `{team}` | enter / pick a team |
| `start_transfer` / `end_transfer` | deposit gems to base (our Deposit hotkey) |
| `afhy!rru` `{type}` | buy a weapon (our Quick-buy) |
| `1gjk3` `{index,type}` | set a weapon slot |
| `remove_weapon` `{index}` | drop a weapon slot |
| `UF10l` `{...}` | upgrade / pick a ship (our Auto Upgrade) |
| `toggle_healing` | heal toggle |
| `buy_life` | buy a life |

Binary (the hot path): the **control/status word** is one packet, sent via
`Gd5L6x(word)`. The word packs the aim angle (`(angle+360)%360`) plus flag
bits: up `+4096`, shoot `+8192`, glide `+16384`, strafe-left `+32768`,
strafe-right `+65536`, release-crystal `+131072`. Aim Assist works by
choosing the angle in it. The client keeps the word masked with `20991` and
times how long the next ship status takes to show it back: that's the ping.

## Incoming binary stream (server → client)

First byte = opcode. The server streams positions, hits, scores and spawns;
the client draws them. Meanings are read off the client's handler, not off
live traffic:

| op | meaning |
|---|---|
| 0 | **ship status**, one ship at full precision (56 bytes; below) |
| 71 | survival countdown start time |
| 100 | laser fired |
| 101 | ship hit (pos, damage, who) |
| 102 | explosion |
| 103 | shot hits the scenery (an asteroid, when there's one at that map cell) |
| 110 | asteroid at a map cell destroyed (when it respawns, who got it, points, their new score) |
| 111 | asteroid status |
| 112 | asteroid destroyed |
| 120 / 121 | gem spawn / gem eaten |
| 130 | shot hits a station module |
| 141 / 147 | gems banked at a place / a player's gems given to the team |
| 150 | a ship is killed (who, by whom) |
| 155 | a station module is destroyed |
| 175 | weapons state |
| 181 / 182 / 186 | a shot hits something (182: one of a ship's pods, which is lost) |
| 183 / 184 | collectible picked up / spawned |
| 185 / 187 | projectile status / explosion |
| 180 / 190 | 180: a ship's pods (how many mine, attack, defend, and their target); 190: explosion of a given size |
| 200 / 201 | **bulk ship status** — every ship's radar place, ship, tier and score (201 = survival). Decoded below; no health in it. |
| 205 / 206 / 207 | stations / wave / radar map |
| 210 | asteroid respawn times by map cell |
| 220 / 221 / 222 | aliens (status, hit, killed) |
| 240 | chat line (per-player, text) |
| 250 | player counts (this system / total) |
| 255 | a batch wrapper: several inner packets concatenated, each re-fed to the same handler |

## The server's speed (is it 120?)

"120" in Starblast's Christmas notes is the **screen**: the card reads
"Smoother on 120 Hz+ screens". From the client code:

- **Match clock: 60 ticks a second.** The client's tick is
  `round((now - start) / 1000 * 60)`, and each ship status carries the
  server's tick, which `NFaW7D` compares with it directly (a status from a
  later tick is held until the client's count gets there). A server ticking at
  120 would run away from that count.
- **Drawing: the screen's rate.** `Fluidite` (on by default; off with
  `?fluidite=0` or `localStorage.fluidite = "0"`) places ships between ticks by
  `alpha` and scales its easing to the frame time.
- **Your controls: at most 60 a second** (one per tick), and about 10 while they
  keep changing (the gap grows to 6 ticks). Faster controls holds the gap at 2
  or 1 ticks: 30 or 60 a second at any screen rate. Our limiter never lets more
  than 90 out in a second: the client's own notes say over ~120 gets an IP ban.
- **Not known from code:** how often the server sends ship states, and whether
  it acts on every control message. The panel's "Server:" line measures the
  first in a live match.

### Opcode 0, ship status (56 bytes)

`+1` ship id, `+2` flags (1 alive, 2 thrust, bits 2–4 lives, 32/64 strafe),
`+3` hue, **`+4` uint32 server clock in ms, `+8` uint32 server tick**, `+12`
uint16 angle sent, `+14` uint16 ship code (low 10 bits) and flags, `+16`/`+20`
x/y, `+24`/`+28` velocity, `+32` rotation, `+36` spin (float32s), `+40` stun,
`+41` rank, `+42` shield, `+44` energy, `+46` gems (uint16s), `+48` score, `+52`
upgrade levels (uint32s). Ticks per second = change in `+8` over change in `+4`.

## What this means for the client

All of this is read from the client's code. What the server checks can't be
seen from here, only guessed.

- Our features read or redraw what the server already sends (ESP, radar, tags,
  FOV) or choose the input we send (Aim Assist, Auto-Strafe, Quick-buy, Auto
  Upgrade, Fast Respawn).
- **Team lock:** we make the locked team's button clickable and the client sends
  `enter({team: N})`. Reported from live matches (Dec 2026): the server puts you
  on an open team instead, so it looks decided on the server.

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
packet (200 normally, 201 once survival starts),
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
the ship model in the top byte, which caps score at 2^24 (~16.7M).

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
