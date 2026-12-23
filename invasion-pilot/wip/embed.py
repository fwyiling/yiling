# puts invcore.js + invwire.js into the client (replacing what's there)
S='/home/user/yiling/invasion-pilot/wip/'
p='/home/user/yiling/clients/studio-client.user.js'; s=open(p).read()
i=s.index("      /*{INVCORE*/"); j=s.index("      function pilotFight() {")
w=open(S+'invwire.js').read()
w=w.replace("""      IV.frame = function(now) {
        var out = null;""","""      IV.frame = function(now) {
        if (now - IV.lastT < 30 && now >= IV.lastT) return;
        IV.lastT = now;
        var out = null;""").replace("warned: false };\n      try { var ivs","warned: false, lastT: 0, keyed: false, next: null, levels: null };\n      try { var ivs").replace("""if (!W || !ms || !ms.alive) { IV.why = "waiting to respawn"; IV.B = null; ivRespawn(now); return null; }""","""if (!W) { IV.why = "reading the game"; return null; }
        if (!ms || !ms.alive) { IV.why = "waiting to respawn"; IV.B = null; ivRespawn(now); return null; }""")
s=s[:i]+open(S+'invcore.js').read()+w+s[j:]
open(p,'w').write(s)
