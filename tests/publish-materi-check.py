"""Uji scripts/publish_materi.py memakai berkas JSON lokal. Tidak menyentuh jaringan atau Supabase.

Jalankan: python tests/publish-materi-check.py
"""
import contextlib
import copy
import importlib.util
import io
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("publish_materi", os.path.join(ROOT, "scripts", "publish_materi.py"))
pm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pm)

failed = []


def check(name, cond):
    print(("ok   " if cond else "GAGAL ") + name)
    if not cond:
        failed.append(name)


def session(sid, overview, topics):
    return {"id": sid, "title": "Sesi " + sid, "speaker": "", "role": "", "category": "Umum",
            "objectives": ["tujuan " + sid], "takeaways": ["poin " + sid], "overview": overview,
            "overviewBlocks": [], "metaLines": [], "related": [], "updatedAt": "2026-01-01T00:00:00",
            "topics": [{"id": "%s-t%d" % (sid, i), "title": "Topik %d" % i, "content": c, "blocks": [], "children": []}
                       for i, c in enumerate(topics, 1)]}


def dataset(version):
    old = version == "old"
    return {"meta": {"supabase": {"url": "https://contoh.invalid"}, "builtAt": "x" if old else "y"},
            "sessions": [session("a1", "ringkas lama" if old else "Ringkasan baru", ["isi a1 lama" if old else "isi a1 baru", "isi a2 lama" if old else "isi a2 baru"]),
                         session("b1", "ringkas b", ["isi b"])],
            "cheatsheets": [{"id": "cs-a1", "sessionId": "a1", "sections": [{"text": "lama" if old else "baru"}]}],
            "paths": [], "glossary": [{"term": "RJPP", "definition": "lama" if old else "baru"}], "sources": []}


def write_remote(path, data, rev="2026-12-01T00:00:00.000001+00:00"):
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"data": data, "updated_at": rev}, f, ensure_ascii=False)


def read_remote(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def run(tmp, *extra, hook=None):
    argv = ["--knowledge", os.path.join(tmp, "baru.json"), "--baseline", os.path.join(tmp, "baseline.json"),
            "--backup-dir", os.path.join(tmp, "cadangan"), "--remote-file", os.path.join(tmp, "remote.json")] + list(extra)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        if hook:
            orig = pm.FileStore.write
            pm.FileStore.write = lambda self, d, r: (hook(), orig(self, d, r))[1]
        try:
            code = pm.main(argv)
        finally:
            if hook:
                pm.FileStore.write = orig
    return code, buf.getvalue()


def fresh(tmp, remote):
    with open(os.path.join(tmp, "baru.json"), "w", encoding="utf-8") as f:
        json.dump(dataset("new"), f, ensure_ascii=False)
    with open(os.path.join(tmp, "baseline.json"), "w", encoding="utf-8") as f:
        json.dump(pm.make_baseline(dataset("old")), f)
    write_remote(os.path.join(tmp, "remote.json"), remote)


def backups(tmp):
    d = os.path.join(tmp, "cadangan")
    return os.listdir(d) if os.path.isdir(d) else []


with tempfile.TemporaryDirectory() as tmp:
    rp = os.path.join(tmp, "remote.json")

    # 1. dry-run: tidak mengubah apa pun dan tidak membuat cadangan
    fresh(tmp, dataset("old"))
    before = open(rp, "rb").read()
    code, out = run(tmp)
    check("dry-run keluar 0", code == 0)
    check("dry-run tidak mengubah berkas remote", open(rp, "rb").read() == before)
    check("dry-run tidak membuat cadangan", backups(tmp) == [])
    check("dry-run melaporkan unit yang akan diganti", "ganti" in out and "dry-run" in out.lower())

    # 2. --write pada data remote yang masih materi lama
    code, out = run(tmp, "--write")
    row = read_remote(rp)
    check("write keluar 0", code == 0)
    check("sesi, topik, cheatsheet, glosarium diganti ke versi baru",
          row["data"]["sessions"][0]["overview"] == "Ringkasan baru"
          and row["data"]["sessions"][0]["topics"][1]["content"] == "isi a2 baru"
          and row["data"]["cheatsheets"][0]["sections"][0]["text"] == "baru"
          and row["data"]["glossary"][0]["definition"] == "baru")
    check("meta (termasuk konfigurasi Supabase) tidak berubah", row["data"]["meta"] == dataset("old")["meta"])
    check("sesi lain tidak berubah", row["data"]["sessions"][1] == dataset("old")["sessions"][1])
    check("updated_at baris maju", row["updated_at"] != "2026-12-01T00:00:00.000001+00:00")
    b = backups(tmp)
    check("cadangan dibuat dan berisi data sebelum ditulis",
          len(b) == 1 and read_remote(os.path.join(tmp, "cadangan", b[0]))["data"] == dataset("old"))

    # 3. jalankan lagi: idempoten, tidak menulis
    rev = row["updated_at"]
    code, out = run(tmp, "--write")
    check("jalan kedua: tidak ada yang ditulis", code == 0 and read_remote(rp)["updated_at"] == rev and "Tidak ada yang perlu ditulis" in out)

    # 4. sesi dan topik sudah disunting orang lain: tidak boleh ditimpa
    remote = dataset("old")
    remote["sessions"][0]["overview"] = "disunting editor"
    remote["sessions"][0]["topics"][1]["content"] = "topik disunting editor"
    remote["sessions"][0]["topics"].append({"id": "a1-t99", "title": "Topik tambahan editor", "content": "x", "blocks": [], "children": []})
    remote["glossary"][0]["definition"] = "definisi editor"
    fresh(tmp, remote)
    code, out = run(tmp, "--write")
    row = read_remote(rp)["data"]
    s = row["sessions"][0]
    check("ringkasan yang disunting editor dipertahankan", s["overview"] == "disunting editor")
    check("topik yang disunting editor dipertahankan", s["topics"][1]["content"] == "topik disunting editor")
    check("topik yang tidak disunting tetap diganti", s["topics"][0]["content"] == "isi a1 baru")
    check("topik tambahan editor dipertahankan", any(t["id"] == "a1-t99" for t in s["topics"]))
    check("glosarium yang disunting editor dipertahankan", row["glossary"][0]["definition"] == "definisi editor")
    check("cheatsheet yang tidak disunting tetap diganti", row["cheatsheets"][0]["sections"][0]["text"] == "baru")
    check("laporan menyebut unit yang dilewati", "session:a1" in out and "topic:a1:a1-t2" in out and "glossary:RJPP" in out)

    # 5. baris berubah di antara baca dan tulis: berhenti, tidak menulis
    fresh(tmp, dataset("old"))

    def edit_in_between():
        r = read_remote(rp)
        r["updated_at"] = "2026-12-02T00:00:00.000001+00:00"
        r["data"]["sessions"][1]["overview"] = "disunting saat skrip berjalan"
        with open(rp, "w", encoding="utf-8") as f:
            json.dump(r, f, ensure_ascii=False)

    code, out = run(tmp, "--write", hook=edit_in_between)
    row = read_remote(rp)
    check("berhenti dengan kode 2 saat baris berubah", code == 2 and "BERHENTI" in out)
    check("suntingan di tengah jalan tidak hilang", row["data"]["sessions"][1]["overview"] == "disunting saat skrip berjalan")
    check("sesi a1 tetap materi lama (tidak ada penulisan)", row["data"]["sessions"][0]["overview"] == "ringkas lama")

    # 6. data remote bukan knowledge.json
    fresh(tmp, {"foo": 1})
    code, out = run(tmp, "--write")
    check("data remote tidak valid: gagal tanpa menulis", code == 1 and read_remote(rp)["data"] == {"foo": 1})

    # 7. sesi tidak ada di remote dilewati; unit dihapus editor tidak dihidupkan lagi
    remote = dataset("old")
    del remote["sessions"][1]
    del remote["glossary"][0]
    fresh(tmp, remote)
    code, out = run(tmp, "--write")
    row = read_remote(rp)["data"]
    check("sesi yang hilang di remote tidak ditambahkan", [x["id"] for x in row["sessions"]] == ["a1"])
    check("istilah yang dihapus editor tidak dihidupkan lagi", row["glossary"] == [])

    # 8. tanpa SUPABASE_URL/KEY dan tanpa --remote-file: gagal dengan pesan, tanpa jaringan
    env = {k: os.environ.pop(k) for k in ("SUPABASE_URL", "SUPABASE_KEY") if k in os.environ}
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = pm.main([])
    os.environ.update(env)
    check("tanpa kredensial: gagal dengan pesan jelas", code == 1 and "SUPABASE_URL" in buf.getvalue())

    # 9. berkas skrip tidak memuat rahasia atau alamat produksi
    src = open(os.path.join(ROOT, "scripts", "publish_materi.py"), encoding="utf-8").read()
    check("skrip tidak memuat alamat supabase.co tetap atau JWT", "eyJ" not in src and ".supabase.co\"" not in src.replace("<project>.supabase.co", ""))

# 10. jalur REST (yang dipakai pemilik) lawan server tiruan di 127.0.0.1, bukan Supabase
import http.server
import threading
import urllib.parse

ROW = {"data": dataset("old"), "updated_at": "2026-12-01T00:00:00.000001+00:00"}
SEEN = []


class Fake(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        SEEN.append(("GET", self.headers.get("apikey")))
        self._send(200, [ROW])

    def do_PATCH(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        SEEN.append(("PATCH", q.get("updated_at", [""])[0]))
        if q.get("updated_at", [""])[0] != "eq." + ROW["updated_at"]:
            return self._send(200, [])
        ROW.update(body)
        self._send(200, [ROW])


srv = http.server.HTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as tmp:
    fresh(tmp, dataset("old"))
    env = {"SUPABASE_URL": "http://127.0.0.1:%d" % srv.server_port, "SUPABASE_KEY": "kunci-uji"}
    os.environ.update(env)
    argv = ["--knowledge", os.path.join(tmp, "baru.json"), "--baseline", os.path.join(tmp, "baseline.json"),
            "--backup-dir", os.path.join(tmp, "cadangan")]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code_dry = pm.main(argv)
    check("REST dry-run: hanya GET, data tidak berubah", code_dry == 0 and all(m == "GET" for m, _ in SEEN) and ROW["data"] == dataset("old"))
    with contextlib.redirect_stdout(buf):
        code_w = pm.main(argv + ["--write"])
    check("REST write: PATCH bersyarat updated_at, data diganti", code_w == 0 and any(m == "PATCH" for m, _ in SEEN) and ROW["data"]["sessions"][0]["overview"] == "Ringkasan baru")
    check("REST: kunci dikirim sebagai header, tidak dicetak", SEEN[0][1] == "kunci-uji" and "kunci-uji" not in buf.getvalue())
    ROW["updated_at"] = "2026-12-05T00:00:00.000001+00:00"
    ROW["data"] = dataset("old")
    fresh(tmp, dataset("old"))
    orig_read = pm.RestStore.read
    pm.RestStore.read = lambda self: (lambda r: (ROW.update({"updated_at": "2026-12-06T00:00:00.000001+00:00"}), r)[1])(orig_read(self))
    with contextlib.redirect_stdout(buf):
        code_c = pm.main(argv + ["--write"])
    pm.RestStore.read = orig_read
    check("REST: baris berubah setelah dibaca -> berhenti kode 2, data lama utuh", code_c == 2 and ROW["data"]["sessions"][0]["overview"] == "ringkas lama")
    for k in env:
        os.environ.pop(k, None)
srv.shutdown()

if failed:
    print("\n%d pemeriksaan gagal" % len(failed))
    sys.exit(1)
print("\nSemua pemeriksaan lolos.")
