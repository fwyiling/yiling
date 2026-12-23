The Invasion Pilot being retuned for 2.7.2, not in the clients yet: `invcore.js` (decisions) and `invwire.js` (page wiring). `python3 embed.py` puts both into `clients/studio-client.user.js`; then rebuild Yiling and run `dev/match.js`.

`dev/sim.js` now plays the real Season 1 waves (`dev/waves.js`, from the Starblast wiki) and needs this core: `CORE=invasion-pilot/wip/invcore.js node invasion-pilot/dev/tune.js 0` with `CHECK='{}'` prints a score per wave. On these waves the pilot of 2.7.1 dies around waves 2-5.
