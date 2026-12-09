"""Cek kesetiaan materi setelah disunting.

    python tests/materi-check.py                 # bandingkan knowledge.json dengan origin/main
    python tests/materi-check.py lama.json baru.json

Per sesi (di luar topik Modul, yang harus identik): angka, singkatan, istilah glosarium, dan
tanda "perlu konfirmasi" lama tidak boleh hilang; angka dan singkatan baru dilaporkan; id sesi,
topik, dan subtopik tidak boleh berubah. Tanpa dependency, tanpa jaringan.
"""
import io
import json
import re
import subprocess
import sys

# Pengecualian yang disengaja: {id sesi: {token: alasan}}.
HILANG_OK = {}
BARU_OK = {}


def load(path):
    with io.open(path, encoding="utf-8") as f:
        return json.load(f)


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for v in x:
            yield from strings(v)
    elif isinstance(x, dict):
        for k, v in x.items():
            if k not in ("id", "parent", "type", "src", "kind", "children", "content"):
                yield from strings(v)


def notes(session):
    """Teks sesi di luar topik Modul."""
    out = [session.get("title"), session.get("overview")]
    out += session.get("objectives", []) + session.get("takeaways", []) + session.get("metaLines", [])
    for topic in session["topics"]:
        if "-modul" in topic["id"]:
            continue
        for node in [topic] + topic["children"]:
            out.append(node["title"])
            out += list(strings(node["blocks"]))
    return "\n".join(s for s in out if s)


def numbers(text):
    found = set()
    text = re.sub(r"(?m)^\s*\d{1,2}\.\s", "", text)  # penomoran daftar bukan angka materi
    for token in re.findall(r"\d+(?:[.,]\d+)*", text):
        if re.fullmatch(r"\d{1,3}(?:\.\d{3})+", token):  # 1.736 = 1736
            token = token.replace(".", "")
        found.add(token)
    return found


def acronyms(text):
    return {a.upper().rstrip("S") if len(a) > 3 else a for a in re.findall(r"\b[A-Z][A-Z0-9&]+\b", text)}


def has(term, text):
    return re.search(r"(?<![A-Za-z0-9])" + re.escape(term) + r"(?![A-Za-z0-9])", text, re.I) is not None


def tokens(text):
    """Alamat email, URL, dan nama domain harus persis sama."""
    return set(re.findall(r"\S*@\S+|https?://\S+|[\w-]+\.(?:com|id|co|info|net)", text))


def ids(data):
    return [(s["id"], [(t["id"], [c["id"] for c in t["children"]]) for t in s["topics"]]) for s in data["sessions"]]


def main():
    if len(sys.argv) == 3:
        old, new = load(sys.argv[1]), load(sys.argv[2])
    else:
        raw = subprocess.run(["git", "show", "origin/main:knowledge.json"], capture_output=True, check=True).stdout
        old, new = json.loads(raw.decode("utf-8")), load("knowledge.json")
    fails, notes_new = [], []
    if ids(old) != ids(new):
        for a, b in zip(ids(old), ids(new)):
            if a != b:
                fails.append(f"{a[0]}: id/struktur topik berubah: {[x[0] for x in a[1]]} -> {[x[0] for x in b[1]]}")
        if len(old["sessions"]) != len(new["sessions"]):
            fails.append("jumlah sesi berubah")
    terms = [g["term"] for g in old["glossary"]]
    changed = 0
    for a, b in zip(old["sessions"], new["sessions"]):
        sid = a["id"]
        modul = lambda s: [t for t in s["topics"] if "-modul" in t["id"]]
        if modul(a) != modul(b):
            fails.append(f"{sid}: topik Modul berubah")
        before, after = notes(a), notes(b)
        changed += before != after
        ok_lost, ok_new = HILANG_OK.get(sid, {}), BARU_OK.get(sid, {})
        for label, fn in (("angka", numbers), ("singkatan", acronyms)):
            lost = sorted(t for t in fn(before) - fn(after) if t not in ok_lost and not (label == "singkatan" and has(t, after)))
            if lost:
                fails.append(f"{sid}: {label} hilang: {lost}")
            added = sorted(t for t in fn(after) - fn(before) if t not in ok_new and not (label == "singkatan" and has(t, before)))
            if added:
                notes_new.append(f"{sid}: {label} baru: {added}")
        broken = sorted(tokens(before) - tokens(after))
        if broken:
            fails.append(f"{sid}: email/URL berubah atau hilang: {broken}")
        lost = sorted(t for t in terms if has(t, before) and not has(t, after) and t not in ok_lost)
        if lost:
            fails.append(f"{sid}: istilah glosarium hilang: {lost}")
        n = lambda s: s.lower().count("perlu konfirmasi")
        if n(after) < n(before):
            fails.append(f"{sid}: tanda 'perlu konfirmasi' berkurang {n(before)} -> {n(after)}")
    if old["glossary"] != new["glossary"]:
        fails.append("glosarium berubah")
    print(f"{changed} dari {len(old['sessions'])} sesi berubah")
    if notes_new:
        print("Periksa (tidak ada di versi lama):\n- " + "\n- ".join(notes_new))
    if fails:
        print("GAGAL:\n- " + "\n- ".join(fails))
        sys.exit(1)
    print("OK: id tetap; angka, singkatan, istilah, dan tanda konfirmasi lama masih ada.")


main()
