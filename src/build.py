"""Packs src/ and three.js into one self-contained ../index.html (python3 build.py)."""
import re, pathlib, base64, json
here = pathlib.Path(__file__).parent
read = lambda n: (here / n).read_text()
three = read('three.module.min.js')
m = re.search(r'export\s*\{([^}]*)\};?\s*$', three)
names = ','.join((lambda p: f'{p[-1]}:{p[0]}')(x.split(' as ')) for x in m.group(1).split(','))
three = three[:m.start()] + 'return{' + names + '}'
code = ('<script id="world">\n' + read('world.js') + '</script>\n<script>\n' + read('shaders.js') + '</script>\n'
        + '<script>/* three.js r160, MIT licence, copyright three.js authors */const T=(()=>{' + three + '})();</script>\n'
        + '<script>const AUDIO=' + json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((here / 'audio').glob('*.mp3'))}) + '</script>\n'
        + '<script type="module">\n' + read('bike.js') + '\n' + read('main.js') + '</script>')
assert code.lower().count('</script>') == 5
(here.parent / 'index.html').write_text(read('index.html').replace('<!--CODE-->', code))
