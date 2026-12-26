"""Generate a single HTML file that can run without a web server."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
web=ROOT/"web"
html=(web/"index.html").read_text(encoding="utf-8")
css=(web/"styles.css").read_text(encoding="utf-8")
sim=(web/"sim.mjs").read_text(encoding="utf-8")
presentation=(web/"presentation.mjs").read_text(encoding="utf-8")
mapcode=(web/"map.mjs").read_text(encoding="utf-8")
mapcode="\n".join(line for line in mapcode.splitlines() if not line.startswith("import "))
app=(web/"app.mjs").read_text(encoding="utf-8")
embedded=json.dumps({name:json.loads((web/"data"/name).read_text(encoding="utf-8")) for name in ("regions.json","locations.json","comparisons.json")},ensure_ascii=False).replace("<","\\u003c")
app="\n".join(line for line in app.splitlines() if not line.startswith("import "))
assert "const EMBEDDED_DATA = null;" in app
app=app.replace("const EMBEDDED_DATA = null;","const EMBEDDED_DATA = "+embedded+";")
assert '</script' not in sim.lower() and '</script' not in app.lower() and '</script' not in mapcode.lower() and '</script' not in presentation.lower()
html=html.replace('<link rel="stylesheet" href="./styles.css">','<style>'+css+'</style>').replace('<script type="module" src="./app.mjs"></script>','<script type="module">\n'+sim+'\n'+presentation+'\n'+mapcode+'\n'+app+'\n</script>')
html=html.replace('<a href="./" class="brand">','<a href="#" class="brand">')
(ROOT/"preview.html").write_text(html,encoding="utf-8")
