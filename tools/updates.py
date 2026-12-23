#!/usr/bin/env python3
"""Read and write docs/updates.json, the locked file the app picks up by itself.

  UPDATES_KEY=... python3 tools/updates.py read  > plain.json
  UPDATES_KEY=... python3 tools/updates.py write < plain.json

Contents are AES-256-GCM encrypted. The key is never stored in this repository.
Nothing private may go in file names, commit messages or this script.
"""
import base64, json, os, re, sys, zlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'updates.json')
KEY = base64.urlsafe_b64decode(os.environ['UPDATES_KEY'].strip() + '=')
assert len(KEY) == 32, 'bad key'
TYPES = {'task', 'event', 'shift', 'assess', 'consult', 'ib', 'project', 'class'}
DATE = re.compile(r'^\d{4}-\d\d-\d\d$')

def read():
    j = json.load(open(P))
    return json.loads(zlib.decompress(AESGCM(KEY).decrypt(base64.b64decode(j['iv']), base64.b64decode(j['data']), None)))

def check(o):
    seen = set()
    for x in o['items']:
        assert re.fullmatch(r'[\w-]{3,80}', x['id']) and x['id'] not in seen, ('id', x['id']); seen.add(x['id'])
        assert x['title'] and x['why'] and re.fullmatch(r'[A-Z]\w{1,20}', x['group']), x['id']
        assert re.match(r'https://', x.get('url', 'https://')), ('url', x['id'])
        for k, e in (x.get('add') or {}).items():
            assert re.fullmatch(r'[\w-]{3,120}', k) and e['type'] in TYPES and e.get('title'), (x['id'], k)
            assert all(not e.get(f) or DATE.match(e[f]) for f in ('date', 'end' if e['type'] == 'event' else 'date', 'open', 'close', 'nextDate')), (x['id'], 'date')
        for k, e in (x.get('change') or {}).items():
            assert isinstance(e, dict) and e and 'type' not in e, (x['id'], k)

def write(o):
    check(o)
    iv = os.urandom(12)
    b = lambda v: base64.b64encode(v).decode()
    raw = json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode()
    json.dump({'v': 1, 'iv': b(iv), 'data': b(AESGCM(KEY).encrypt(iv, zlib.compress(raw, 9), None))}, open(P, 'w'))

if __name__ == '__main__':
    if sys.argv[1] == 'read': json.dump(read(), sys.stdout, ensure_ascii=False, indent=1)
    else: write(json.load(sys.stdin)); print('written and locked')
