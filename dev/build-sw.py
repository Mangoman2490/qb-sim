#!/usr/bin/env python3
"""Writes sw.js: the offline cache list for the home-screen app. Run before every deploy (dev/deploy.sh does)."""
import hashlib, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'dev', 'mixamo-upload', 'node_modules'}
SKIP_FILES = {'sw.js', '.DS_Store', '.gitignore'}
files, h = [], hashlib.sha1()
for d, dirs, names in os.walk(ROOT):
    dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
    for n in sorted(names):
        if n in SKIP_FILES or n.endswith('.md'): continue
        p = os.path.join(d, n); rel = os.path.relpath(p, ROOT)
        files.append('./' + rel.replace(os.sep, '/'))
        h.update(rel.encode()); h.update(open(p, 'rb').read())
version = 'qbsim-' + h.hexdigest()[:10]
tpl = open(os.path.join(ROOT, 'dev', 'sw-template.js')).read()
out = tpl.replace('__VERSION__', version).replace('__FILES__', json.dumps(['./'] + files, indent=0))
open(os.path.join(ROOT, 'sw.js'), 'w').write(out)
print(version, len(files), 'files')
