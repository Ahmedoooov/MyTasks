"""Rebuilds setup.html with the current apps-script/Code.gs embedded for the Copy button."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
code = (root / 'apps-script' / 'Code.gs').read_text()
tpl = (root / 'tools' / 'setup.template.html').read_text()
js = json.dumps(code).replace('</', '<\\/')
(root / 'setup.html').write_text(tpl.replace('__CODE__', js))
print('setup.html updated')
