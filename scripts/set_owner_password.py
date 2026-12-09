"""One-off admin helper: set the owner password through the database connection.

This is a server-side script. It reads SUPABASE_DB_URL and OWNER_PASSWORD from
the environment; neither is ever shipped to the browser or written to disk.

Usage:
    SUPABASE_DB_URL="postgresql://..." OWNER_PASSWORD="..." python scripts/set_owner_password.py
"""
import os
import sys

import psycopg2

URL = os.environ.get("SUPABASE_DB_URL", "").strip()
PASSWORD = os.environ.get("OWNER_PASSWORD", "")

if not URL or not PASSWORD:
    print("SUPABASE_DB_URL and OWNER_PASSWORD are required.")
    sys.exit(1)

conn = psycopg2.connect(URL, connect_timeout=20)
try:
    cur = conn.cursor()
    cur.execute(
        """
        update auth.users
           set encrypted_password = extensions.crypt(%s, extensions.gen_salt('bf', 10)),
               email_confirmed_at = coalesce(email_confirmed_at, now()),
               updated_at = now()
         where lower(email) = 'pepsimanps4@gmail.com'
        """,
        (PASSWORD,),
    )
    print("owner rows updated:", cur.rowcount)
    conn.commit()
finally:
    conn.close()
