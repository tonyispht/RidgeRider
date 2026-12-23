"""Packs src/ and three.js into one self-contained ../index.html (python3 build.py).
Add --bump to raise the version first: do that once for every push."""
import re, pathlib, base64, json, sys, datetime, zoneinfo
here = pathlib.Path(__file__).parent
read = lambda n: (here / n).read_text()
version = (here / 'version.txt').read_text().strip()
if '--bump' in sys.argv:
    major, minor = version.split('.'); version = f'{major}.{int(minor) + 1}'; (here / 'version.txt').write_text(version + '\n')
now = datetime.datetime.now(zoneinfo.ZoneInfo('America/New_York')); date = now.strftime('%b %-d, %-I:%M %p')
three = read('three.module.min.js')
m = re.search(r'export\s*\{([^}]*)\};?\s*$', three)
names = ','.join((lambda p: f'{p[-1]}:{p[0]}')(x.split(' as ')) for x in m.group(1).split(','))
three = three[:m.start()] + 'return{' + names + '}'
code = ('<script id="world">\n' + read('world.js') + '</script>\n<script>\n' + read('shaders.js') + '</script>\n'
        + '<script>/* three.js r160, MIT licence, copyright three.js authors */const T=(()=>{' + three + '})();</script>\n'
        + '<script>const VERSION=' + json.dumps(version) + ',AUDIO=' + json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((here / 'audio').glob('*.mp3'))}) + '</script>\n'
        + '<script type="module">\n' + read('bike.js') + '\n' + read('main.js').replace('/*CITY*/', read('city.js')) + '</script>')
assert code.lower().count('</script>') == 5
(here.parent / 'index.html').write_text(read('index.html').replace('{{VERSION}}', version).replace('{{DATE}}', date).replace('<!--CODE-->', code))
(here.parent / 'version.txt').write_text(version + '\n')
print('Built version', version)
