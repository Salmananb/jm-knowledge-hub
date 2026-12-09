"""Apply numbered SQL migrations once, in order, and detect edited migrations.

Usage:
    SUPABASE_DB_URL="postgresql://..." python scripts/apply_migrations.py

Behavior:
- new file                         -> apply and record version + checksum
- applied file, same checksum      -> skip
- applied file, checksum changed   -> log UPDATE, re-apply, replace checksum
- first run on old rows            -> baseline checksum without re-applying

The workflow .github/workflows/migrate.yml runs this automatically when a
migration file changes on main.
"""
import glob
import hashlib
import os
import re
import sys

import psycopg2

URL = os.environ.get("SUPABASE_DB_URL", "").strip()
if not URL:
    print("SUPABASE_DB_URL is not set. Add it as a GitHub Actions secret.")
    sys.exit(1)


def checksum(path):
    # Normalize line endings and a UTF-8 BOM so Windows/Linux produce the same hash.
    data = open(path, "rb").read().lstrip(b"\xef\xbb\xbf")
    data = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    return hashlib.sha256(data).hexdigest()


files = glob.glob(os.path.join("migration", "*.sql"))
files.sort(key=lambda p: [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", os.path.basename(p))])

conn = psycopg2.connect(URL, connect_timeout=20)
conn.autocommit = False
cur = conn.cursor()

cur.execute("""
create table if not exists public.jm_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
)
""")
cur.execute("alter table public.jm_migrations add column if not exists checksum text")
conn.commit()

applied = updated = skipped = 0
for path in files:
    version = os.path.basename(path)
    digest = checksum(path)
    sql = open(path, encoding="utf-8-sig").read()
    cur.execute("select checksum from public.jm_migrations where version = %s", (version,))
    row = cur.fetchone()

    if row:
        old = row[0]
        if old is None:
            cur.execute("update public.jm_migrations set checksum=%s where version=%s", (digest, version))
            conn.commit()
            print(f"baseline {version} ({digest[:8]})")
            skipped += 1
            continue
        if old == digest:
            print(f"skip     {version} ({digest[:8]})")
            skipped += 1
            continue
        print(f"UPDATE   {version}: {old[:8]} -> {digest[:8]}")
        try:
            cur.execute(sql)
            cur.execute("update public.jm_migrations set checksum=%s, applied_at=now() where version=%s", (digest, version))
            conn.commit()
            updated += 1
        except Exception as exc:
            conn.rollback()
            print(f"FAILED   {version}: {exc}")
            sys.exit(1)
        continue

    print(f"apply    {version} ({digest[:8]})")
    try:
        cur.execute(sql)
        cur.execute("insert into public.jm_migrations(version, checksum) values (%s, %s)", (version, digest))
        conn.commit()
        applied += 1
    except Exception as exc:
        conn.rollback()
        print(f"FAILED   {version}: {exc}")
        sys.exit(1)

conn.close()
print(f"done: {applied} applied, {updated} updated, {skipped} skipped, {len(files)} total")
