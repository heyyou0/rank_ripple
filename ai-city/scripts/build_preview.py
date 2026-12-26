"""Generate a single HTML file that can run without a web server."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
web=ROOT/"web"
html=(web/"index.html").read_text(encoding="utf-8")
css=(web/"styles.css").read_text(encoding="utf-8")
sim=(web/"sim.mjs").read_text(encoding="utf-8")
presentation=(web/"presentation.mjs").read_text(encoding="utf-8")
app=(web/"app.mjs").read_text(encoding="utf-8")
data=json.dumps(json.loads((web/"data/regions.json").read_text()),ensure_ascii=False).replace("<", "\\u003c")
locations=json.dumps(json.loads((web/"data/locations.json").read_text()),ensure_ascii=False).replace("<","\\u003c")
# The single module imports nothing; the exact same engine and UI code is embedded.
app="\n".join(line for line in app.splitlines() if not line.startswith("import "))
old="const response=await fetch('./data/regions.json');if(!response.ok)throw new Error('데이터 파일 응답 오류');\n const data=await response.json();"
assert old in app
app=app.replace(old,"const data="+data+";")
location_fetch="const locationResponse=await fetch('./data/locations.json');\n if(!locationResponse.ok)throw new Error('위치 데이터 파일 응답 오류');\n const locationCatalog=await locationResponse.json();"
assert location_fetch in app
app=app.replace(location_fetch,"const locationCatalog="+locations+";")
assert all('</script' not in source.lower() for source in (sim,presentation,app))
html=html.replace('<link rel="stylesheet" href="./styles.css">','<style>'+css+'</style>').replace('<script type="module" src="./app.mjs"></script>','<script type="module">\n'+sim+'\n'+presentation+'\n'+app+'\n</script>')
html=html.replace('<a href="./" class="brand">','<a href="#" class="brand">')
(ROOT/"preview.html").write_text(html,encoding="utf-8")
