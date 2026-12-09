"""Build the public Knowledge Hub shell.

The learning content is no longer part of this repository or the generated
HTML. It lives in Supabase `public.hub_state` and is only readable by an
approved, authenticated user through RLS.

Required environment variables (set as GitHub Actions repository variables):
    SUPABASE_URL
    SUPABASE_ANON_KEY   # publishable key only; never the service_role key

The build fails closed when the Supabase config is missing, so content can
never accidentally be embedded in a public HTML file.
"""
import base64
import datetime
import json
import os
import sys

BASE = os.path.dirname(os.path.abspath(__file__))


def build():
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    if not url or not key:
        sys.exit(
            "SUPABASE_URL dan SUPABASE_ANON_KEY wajib diisi. Build dibatalkan "
            "agar konten tidak tertanam di HTML publik."
        )

    meta = {
        "title": "Jasa Marga Knowledge Hub",
        "subtitle": "Corporate Learning Knowledge Platform",
        "version": "2.0.0",
        "builtAt": datetime.datetime.now().isoformat(),
        "description": "Knowledge hub internal. Konten dimuat dari Supabase setelah login.",
        "sourceCount": 0,
        "supabase": {"url": url, "key": key},
    }
    shell = {
        "meta": meta,
        "categories": [],
        "sessions": [],
        "paths": [],
        "glossary": [],
        "cheatsheets": [],
        "sources": [],
    }

    logo_path = os.path.join(BASE, "assets", "logo.png")
    logo64 = base64.b64encode(open(logo_path, "rb").read()).decode()

    template = open(os.path.join(BASE, "template.html"), encoding="utf-8").read()
    css = open(os.path.join(BASE, "app.css"), encoding="utf-8").read()
    js = open(os.path.join(BASE, "app.js"), encoding="utf-8").read()

    html = (
        template.replace("__CSS__", css)
        .replace("__JS__", js)
        .replace("__LOGO__", "data:image/png;base64," + logo64)
        .replace("__DATA__", json.dumps(shell, ensure_ascii=False))
    )
    with open(os.path.join(BASE, "index.html"), "w", encoding="utf-8") as handle:
        handle.write(html)

    print("Built index.html (public shell only).")
    print("Supabase:", url)
    print("Content is fetched after login; no sessions are embedded.")


if __name__ == "__main__":
    build()
