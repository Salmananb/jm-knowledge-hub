"""Publish the built knowledge.json into Supabase public.hub_state.

Usage:
    SUPABASE_DB_URL="postgresql://..." python scripts/publish_state.py

The app reads this row after the passphrase is accepted. This script keeps the
Supabase URL/publishable key already stored in the row when the local build did
not have SUPABASE_URL / SUPABASE_ANON_KEY set.
"""
import json
import os
import sys

import psycopg2

URL = os.environ.get("SUPABASE_DB_URL", "").strip()
if not URL:
    print("SUPABASE_DB_URL is not set.")
    sys.exit(1)

with open("knowledge.json", encoding="utf-8") as f:
    data = json.load(f)

conn = psycopg2.connect(URL, connect_timeout=20)
conn.autocommit = False
cur = conn.cursor()
cur.execute("select data from public.hub_state where id = 'main'")
row = cur.fetchone()
if row:
    old = row[0] or {}
    old_meta = old.get("meta") or {}
    new_meta = data.setdefault("meta", {})
    if not new_meta.get("supabase"):
        data["meta"]["supabase"] = old_meta.get("supabase") or {}
    if not data["meta"]["supabase"].get("url") and old_meta.get("supabase"):
        data["meta"]["supabase"] = old_meta["supabase"]

payload = json.dumps(data, ensure_ascii=False)
cur.execute(
    "insert into public.hub_state(id, data, updated_at) values ('main', %s::jsonb, now()) "
    "on conflict (id) do update set data = excluded.data, updated_at = now()",
    (payload,),
)
conn.commit()
cur.execute("select length(data::text), updated_at from public.hub_state where id='main'")
print("hub_state updated:", cur.fetchone())
conn.close()
