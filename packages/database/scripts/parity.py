"""Compare complete SQLite catalog entries, including triggers and CHECK text."""
from pathlib import Path
import sqlite3
from hashlib import sha256

root = Path(__file__).resolve().parent.parent
reference = (root/'../../docs/database/reference-schema.sql').read_text()
expected = reference.replace(
    'auth_user_id TEXT UNIQUE,\n  username TEXT NOT NULL COLLATE NOCASE,',
    'auth_user_id TEXT UNIQUE REFERENCES user(id),\n  invitation_id TEXT UNIQUE REFERENCES invitation(id),'
).replace('UNIQUE (username)', "CHECK (status<>'ACTIVE' OR auth_user_id IS NOT NULL)")

def catalog(sql):
    db = sqlite3.connect(':memory:')
    db.executescript('PRAGMA foreign_keys=ON;\n' + sql)
    assert db.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
    assert not db.execute('PRAGMA foreign_key_check').fetchall()
    return {(kind, name): ddl for kind, name, ddl in db.execute(
        "SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL")}

auth = (root/'migrations/0000_complete_lifeguard.sql').read_bytes()
assert sha256(auth).hexdigest() == 'c252c11189d7b29accf18eb9f76e5206db9302a12ad218f46abe0e0a47722123'
actual = catalog('\n'.join(p.read_text() for p in sorted((root/'migrations').glob('*.sql'))))
for key, ddl in catalog(expected).items():
    assert actual.get(key) == ddl, key
for kind in ('table', 'index', 'trigger'):
    print(kind, 'reference / migrated', *[sum(k == kind for k, _ in db)
          for db in (catalog(reference), actual)])
