"""Build the bundled ECDICT subset from the pinned upstream CSV (see data/README.md)."""
import csv
import gzip
import json
import re
import sys
from pathlib import Path

source = Path(sys.argv[1])
folder = Path(__file__).parent / "data"
folder.mkdir(exist_ok=True)
entries = {}
forms = {}
with source.open(encoding="utf-8-sig", newline="") as handle:
    for row in csv.DictReader(handle):
        word = row["word"].strip().lower()
        if not re.fullmatch(r"[a-z]+(?:[ '-][a-z]+)*", word):
            continue
        ranks = [int(row[key] or 0) for key in ["bnc", "frq"]]
        tags = set(row["tag"].split())
        if not (any(0 < rank <= 12000 for rank in ranks) or tags & {"zk", "gk", "cet4"}):
            continue
        definition = row["translation"].replace(r"\n", "\n").strip()
        if not definition or word in entries:
            continue
        entries[word] = definition
        for change in row["exchange"].split("/"):
            kind, _, form = change.partition(":")
            if kind in {"p", "d", "i", "3", "s", "r", "t"} and re.fullmatch("[a-z]+", form):
                forms.setdefault(form, set()).add(word)
aliases = {form: next(iter(roots)) for form, roots in forms.items() if len(roots) == 1 and form not in entries}
payload = json.dumps({"entries": entries, "aliases": aliases}, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
(folder / "dictionary.json.gz").write_bytes(gzip.compress(payload.encode(), mtime=0))
print(f"{len(entries)} headwords, {len(aliases)} additional forms")
