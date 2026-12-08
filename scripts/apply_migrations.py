"""Apply numbered SQL migrations once, in order.

Usage:
    SUPABASE_DB_URL="postgresql://..." python scripts/apply_migrations.py

The workflow .github/workflows/migrate.yml runs this automatically when a
migration file changes on main. Applied versions are recorded in
public.jm_migrations so each file only runs once.
"""
import glob
import os
import re
import sys

import psycopg2

URL = os.environ.get("SUPABASE_DB_URL", "").strip()
if not URL:
    print("SUPABASE_DB_URL is not set. Add it as a GitHub Actions secret.")
    sys.exit(1)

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
conn.commit()

applied = 0
for path in files:
    version = os.path.basename(path)
    cur.execute("select 1 from public.jm_migrations where version = %s", (version,))
    if cur.fetchone():
        print(f"skip  {version}")
        continue
    print(f"apply {version}")
    try:
        cur.execute(open(path, encoding="utf-8").read())
        cur.execute("insert into public.jm_migrations(version) values (%s)", (version,))
        conn.commit()
        applied += 1
    except Exception as exc:
        conn.rollback()
        print(f"FAILED {version}: {exc}")
        sys.exit(1)

conn.close()
print(f"done: {applied} applied, {len(files) - applied} skipped")
