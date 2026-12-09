"""Terbitkan materi hasil rapikan ke Supabase `public.hub_state` tanpa menimpa suntingan orang lain.

Skrip ini dijalankan PEMILIK Supabase setelah PR materi di-merge. CI dan proses
merge tidak menjalankannya. Hanya memakai pustaka standar Python.

Cara kerja
  1. Baca baris `hub_state` (id = main) dari Supabase beserta `updated_at`.
  2. Bandingkan tiap unit (ringkasan sesi, topik, cheatsheet, jalur belajar,
     glosarium, daftar sumber) dengan sidik jari materi LAMA di
     `scripts/materi-baseline.json`:
       - sama dengan materi lama   -> diganti dengan versi baru
       - sudah sama dengan baru    -> dibiarkan
       - berbeda dari keduanya     -> DILEWATI (ada orang yang menyunting) dan dilaporkan
  3. Bawaan: dry-run. Tidak ada yang ditulis. Skrip hanya mencetak laporan.
  4. Dengan --write: simpan cadangan JSON baris yang dibaca, lalu tulis dengan syarat
     `updated_at` baris belum berubah sejak dibaca. Jika sudah berubah, skrip berhenti
     dan tidak menulis apa pun.

Langkah pemilik
  export SUPABASE_URL="https://<project>.supabase.co"
  export SUPABASE_KEY="<key yang boleh memperbarui hub_state>"   # jangan disimpan di repo
  python scripts/publish_materi.py                 # 1) dry-run, baca laporannya
  python scripts/publish_materi.py --write         # 2) tulis setelah laporan dipahami

Uji tanpa Supabase: `--remote-file baris.json` memakai berkas JSON lokal
({"data": {...}, "updated_at": "..."}, bentuk yang sama dengan cadangan).
`--make-baseline lama.json` membuat ulang berkas baseline dari knowledge.json lama.
"""
import argparse
import copy
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SESSION_FIELDS = ("title", "speaker", "role", "category", "objectives", "takeaways",
                  "overview", "overviewBlocks", "metaLines", "related")
# daftar di level atas: nama -> kolom kunci
LISTS = {"cheatsheets": "id", "paths": "id", "glossary": "term", "sources": "file"}


class Abort(Exception):
    pass


def digest(value):
    raw = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def units(data):
    """Pecah data menjadi unit yang bisa dibandingkan satu per satu: {kunci: isi}."""
    out = {}
    for s in data.get("sessions", []):
        out["session:" + s["id"]] = {f: s.get(f) for f in SESSION_FIELDS}
        for t in s.get("topics", []):
            out["topic:%s:%s" % (s["id"], t["id"])] = t
    for name, key in LISTS.items():
        for item in data.get(name, []):
            out["%s:%s" % (name, item[key])] = item
    return out


def make_baseline(data):
    return {k: digest(v) for k, v in units(data).items()}


def plan(baseline, new_data, remote_data):
    """Kembalikan daftar (kunci, aksi, alasan). Aksi: ganti | tambah | sama | lewati."""
    new_u, remote_u = units(new_data), units(remote_data)
    remote_sessions = {s["id"] for s in remote_data.get("sessions", [])}
    rows = []
    for key, value in new_u.items():
        kind, _, rest = key.partition(":")
        new_h = digest(value)
        if kind in ("session", "topic") and rest.split(":")[0] not in remote_sessions:
            rows.append((key, "lewati", "sesi tidak ada di data bersama"))
        elif key not in remote_u:
            if key in baseline:
                rows.append((key, "lewati", "dihapus di data bersama"))
            else:
                rows.append((key, "tambah", "unit baru"))
        elif digest(remote_u[key]) == new_h:
            rows.append((key, "sama", "sudah sama"))
        elif key in baseline and digest(remote_u[key]) == baseline[key]:
            rows.append((key, "ganti", "masih sama dengan materi lama"))
        else:
            rows.append((key, "lewati", "sudah disunting di data bersama"))
    return rows


def _upsert(items, key, ident, value):
    for i, it in enumerate(items):
        if it.get(key) == ident:
            items[i] = copy.deepcopy(value)
            return
    items.append(copy.deepcopy(value))


def apply_plan(rows, new_data, remote_data):
    """Salin remote_data lalu terapkan hanya baris ganti/tambah."""
    out = copy.deepcopy(remote_data)
    new_u = units(new_data)
    new_sessions = {s["id"]: s for s in new_data.get("sessions", [])}
    sessions = {s["id"]: s for s in out.get("sessions", [])}
    for key, action, _ in rows:
        if action not in ("ganti", "tambah"):
            continue
        kind, _, rest = key.partition(":")
        value = new_u[key]
        if kind == "session":
            sid = rest
            for f in SESSION_FIELDS:
                if f in value:
                    sessions[sid][f] = copy.deepcopy(value[f])
            if new_sessions[sid].get("updatedAt"):
                sessions[sid]["updatedAt"] = new_sessions[sid]["updatedAt"]
        elif kind == "topic":
            sid, tid = rest.split(":", 1)
            _upsert(sessions[sid].setdefault("topics", []), "id", tid, value)
        else:
            _upsert(out.setdefault(kind, []), LISTS[kind], rest, value)
    return out


# ---------- penyimpanan ----------

class FileStore:
    """Baris hub_state di berkas JSON lokal. Dipakai untuk uji, tanpa jaringan."""

    def __init__(self, path):
        self.path = path
        self.label = "berkas " + os.path.basename(path)

    def read(self):
        with open(self.path, encoding="utf-8") as f:
            row = json.load(f)
        return row["data"], row["updated_at"]

    def write(self, data, rev):
        _, current = self.read()
        if current != rev:
            return False
        new_rev = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + ".%06d+00:00" % (time.time_ns() // 1000 % 1000000)
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump({"data": data, "updated_at": new_rev}, f, ensure_ascii=False)
        return True


class RestStore:
    """Baris hub_state lewat REST Supabase, sama seperti yang dipakai aplikasi."""

    def __init__(self, base, key):
        self.base = base.rstrip("/")
        self.key = key
        self.label = "Supabase " + urllib.parse.urlparse(self.base).netloc

    def _call(self, method, query, body=None, extra=None):
        headers = {"apikey": self.key, "Authorization": "Bearer " + self.key, "Content-Type": "application/json"}
        headers.update(extra or {})
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(self.base + "/rest/v1/hub_state?" + query, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8") or "[]")
        except urllib.error.HTTPError as e:
            raise Abort("Supabase menolak permintaan (kode %s)." % e.code)
        except urllib.error.URLError as e:
            raise Abort("Tidak bisa menghubungi Supabase: %s" % e.reason)

    def read(self):
        rows = self._call("GET", "id=eq.main&select=data,updated_at")
        if not rows:
            raise Abort("Baris hub_state 'main' tidak ditemukan.")
        return rows[0]["data"], rows[0]["updated_at"]

    def write(self, data, rev):
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        query = "id=eq.main&updated_at=eq." + urllib.parse.quote(rev, safe="")
        rows = self._call("PATCH", query, {"data": data, "updated_at": stamp}, {"Prefer": "return=representation"})
        return bool(rows)


# ---------- alur utama ----------

def report(rows, write):
    counts = {}
    for _, action, _ in rows:
        counts[action] = counts.get(action, 0) + 1
    print("Laporan (%s)" % ("TULIS" if write else "dry-run"))
    for action in ("ganti", "tambah", "sama", "lewati"):
        print("  %-7s %d unit" % (action, counts.get(action, 0)))
    skipped = [(k, why) for k, a, why in rows if a == "lewati"]
    if skipped:
        print("Dilewati (tidak ditimpa, periksa manual):")
        for k, why in skipped:
            print("  - %s: %s" % (k, why))
    return counts


def run(args, store, out=print):
    with open(args.knowledge, encoding="utf-8") as f:
        new_data = json.load(f)
    with open(args.baseline, encoding="utf-8") as f:
        baseline = json.load(f)
    remote, rev = store.read()
    if not isinstance(remote, dict) or not isinstance(remote.get("sessions"), list):
        raise Abort("Data bersama tidak berbentuk knowledge.json. Tidak diubah.")
    print("Sumber: %s, %d sesi" % (store.label, len(remote["sessions"])))
    rows = plan(baseline, new_data, remote)
    counts = report(rows, args.write)
    todo = counts.get("ganti", 0) + counts.get("tambah", 0)
    if not todo:
        print("Tidak ada yang perlu ditulis.")
        return 0
    if not args.write:
        print("Dry-run: tidak ada yang ditulis. Jalankan ulang dengan --write setelah laporan dipahami.")
        return 0
    merged = apply_plan(rows, new_data, remote)
    os.makedirs(args.backup_dir, exist_ok=True)
    backup = os.path.join(args.backup_dir, "hub_state-%s.json" % time.strftime("%Y%m%d-%H%M%S"))
    with open(backup, "w", encoding="utf-8") as f:
        json.dump({"data": remote, "updated_at": rev}, f, ensure_ascii=False)
    print("Cadangan: " + backup)
    if not store.write(merged, rev):
        print("BERHENTI: data bersama berubah sejak dibaca. Tidak ada yang ditulis. Jalankan ulang dari dry-run.")
        return 2
    after, _ = store.read()
    bad = [k for k, a, _ in rows if a in ("ganti", "tambah") and digest(units(after).get(k)) != digest(units(new_data)[k])]
    if bad:
        print("PERINGATAN: %d unit tidak sama setelah ditulis, mis. %s" % (len(bad), bad[0]))
        return 1
    print("Selesai: %d unit ditulis dan diverifikasi." % todo)
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--write", action="store_true", help="tulis ke data bersama (bawaan: dry-run)")
    p.add_argument("--knowledge", default=os.path.join(ROOT, "knowledge.json"))
    p.add_argument("--baseline", default=os.path.join(HERE, "materi-baseline.json"))
    p.add_argument("--backup-dir", default=os.path.join(ROOT, "backup-hub-state"))
    p.add_argument("--remote-file", help="pakai berkas JSON lokal sebagai pengganti Supabase (untuk uji)")
    p.add_argument("--make-baseline", metavar="LAMA.json", help="buat baseline dari knowledge.json lama, lalu keluar")
    args = p.parse_args(argv)
    try:
        if args.make_baseline:
            with open(args.make_baseline, encoding="utf-8") as f:
                base = make_baseline(json.load(f))
            with open(args.baseline, "w", encoding="utf-8") as f:
                json.dump(base, f, indent=0, sort_keys=True)
            print("Baseline: %d unit -> %s" % (len(base), args.baseline))
            return 0
        if args.remote_file:
            store = FileStore(args.remote_file)
        else:
            url, key = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_KEY", "").strip()
            if not url or not key:
                raise Abort("Isi SUPABASE_URL dan SUPABASE_KEY di environment (jangan ditulis di repo).")
            store = RestStore(url, key)
        return run(args, store)
    except Abort as e:
        print("Gagal: %s" % e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
