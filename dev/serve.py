# Dev server for QB Sim: serves the game on your Wi-Fi so your phone always gets the latest code.
# Run from anywhere: python3 dev/serve.py
#  - every response says "don't cache"
#  - the page is served with <base href="/v/<stamp>/">, where <stamp> changes whenever any game file changes,
#    so every script, model and image gets a brand-new address and a phone can never reuse an old copy.
#    (Saves live in the phone's storage for this address, so they are kept.)
import http.server, functools, os, re, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WATCH = ['index.html', 'src', 'assets', 'vendor']
_cache = {'t': 0, 'stamp': '0'}

def stamp():
    if time.time() - _cache['t'] < 1: return _cache['stamp']
    latest = 0
    for w in WATCH:
        p = os.path.join(ROOT, w)
        if os.path.isfile(p): latest = max(latest, os.path.getmtime(p)); continue
        for d, _, files in os.walk(p):
            for f in files: latest = max(latest, os.path.getmtime(os.path.join(d, f)))
    _cache.update(t=time.time(), stamp=str(int(latest)))
    return _cache['stamp']

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()
    def do_GET(self):
        path = self.path.split('?')[0]
        if path in ('/', '/index.html', '/play', '/play/'):
            html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
            html = re.sub(r'<base href="[^"]*">', f'<base href="/v/{stamp()}/">', html, count=1)
            body = html.encode('utf-8')
            self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        m = re.match(r'^/v/[^/]+(/.*)$', self.path)
        if m: self.path = m.group(1)
        return super().do_GET()
    def log_message(self, *a): pass

http.server.ThreadingHTTPServer(('0.0.0.0', 8080), functools.partial(Handler, directory=ROOT)).serve_forever()
