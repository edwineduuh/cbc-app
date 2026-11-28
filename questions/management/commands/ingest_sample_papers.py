"""
Learn how real Kenyan papers are set, from the sample papers folder.
Rules and free local tools only - no AI, no paid API.

    python manage.py ingest_sample_papers                    # every new file
    python manage.py ingest_sample_papers --dry-run          # full analysis, nothing saved
    python manage.py ingest_sample_papers --limit 3
    python manage.py ingest_sample_papers --force            # re-read files already learned
    python manage.py ingest_sample_papers --path "D:\\papers\\Grade 9"
    python manage.py ingest_sample_papers --no-ocr           # never run Tesseract
    python manage.py ingest_sample_papers --bank-publishers  # review queue for publisher papers too

Folder layout: <path>\\<Grade N>\\<Learning area>\\<file>.pdf|.docx|.jpg
Files are tracked by content hash, so a re-run reads only new or changed
files (and retries "needs typed copy" scans once Tesseract is installed).
See questions/paper_style.py for what is stored.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

DEFAULT_PATH = os.environ.get("SAMPLE_PAPERS_DIR", r"C:\Users\edwin\cbc-rescue\sample-papers")


class Command(BaseCommand):
    help = "Profile sample papers (setting, item types, diagrams, schemes) for the paper generator. No AI."

    def add_arguments(self, parser):
        parser.add_argument("--path", default=DEFAULT_PATH)
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--limit", type=int, default=0)
        parser.add_argument("--force", action="store_true")
        parser.add_argument("--no-ocr", action="store_true")
        parser.add_argument("--bank-publishers", action="store_true",
                            help="Also put publisher papers' questions in the admin review queue")
        parser.add_argument("--json", action="store_true", help="Print the report as JSON")

    def handle(self, *args, **o):
        from questions import paper_style

        root = Path(o["path"])
        if not root.exists():
            raise CommandError(f"No such path: {root}")
        files = paper_style.find_files(root)
        if root.is_file():
            root = root.parents[2] if len(root.parents) > 2 else root.parent
        self.stdout.write(f"OCR (Tesseract): {'available' if paper_style.tesseract_available() else 'not installed - scans are skipped'}")
        rows, done = [], 0
        for f in files:
            if o["limit"] and done >= o["limit"]:
                break
            try:
                row = paper_style.ingest_file(f, root, force=o["force"], dry_run=o["dry_run"],
                                              bank_publishers=o["bank_publishers"], ocr=not o["no_ocr"])
            except Exception as e:          # one bad file never stops the batch
                row = {"file": str(f), "status": f"failed: {type(e).__name__}: {e}"[:200]}
            if row.get("status") != "unchanged":
                done += 1
            rows.append(row)
            if not o["json"]:
                self._print(row, root)
        if o["json"]:
            self.stdout.write(json.dumps(rows, indent=1, default=str))
        n = {}
        for r in rows:
            k = str(r.get("status", "")).split(":")[0]
            n[k] = n.get(k, 0) + 1
        self.stdout.write(self.style.SUCCESS(
            "Done: " + ", ".join(f"{k} {v}" for k, v in n.items())
            + (" (dry run, nothing saved)" if o["dry_run"] else "")))

    def _print(self, r, root):
        try:
            name = str(Path(r["file"]).relative_to(root))
        except ValueError:
            name = r["file"]
        self.stdout.write(f"\n{name}  [{r.get('status')}]")
        self.stdout.write(f"  grade {r.get('grade')} | subject {r.get('subject') or 'UNMAPPED (' + str(r.get('area')) + ')'}"
                          f" | source {r.get('source_kind', '?')}"
                          + (f" | publisher {r['publisher']}" if r.get("publisher") else "")
                          + (f" | pages {r['pages']} (scanned {r.get('scanned_pages')})" if r.get("pages") else ""))
        if r.get("error"):
            self.stdout.write(f"  note: {r['error']}")
        if r.get("items"):
            self.stdout.write(f"  {r['items']} items | total marks {r.get('total_marks') or '?'}"
                              f" | time {r.get('time') or '?'}")
        if r.get("sections"):
            self.stdout.write("  sections: " + ", ".join(r["sections"]))
        if r.get("item_types"):
            self.stdout.write("  item types: " + ", ".join(f"{k} {v}" for k, v in r["item_types"].items()))
        d = r.get("diagrams") or {}
        if d.get("embedded") or d.get("items"):
            self.stdout.write(f"  diagrams: {d.get('items', 0)} items, {d.get('embedded', 0)} printed pictures"
                              + (f"; refs: {', '.join(d.get('referencing') or [])}" if d.get("referencing") else ""))
        if r.get("candidates") is not None and r.get("source_kind") == "own" and r.get("learn_status") == "learned":
            if r.get("publisher") and not r["candidates"]:
                self.stdout.write("  review queue: publisher paper, questions not queued (--bank-publishers to queue)")
            else:
                self.stdout.write(f"  review queue: {r['candidates']} candidate questions"
                                  f" ({r.get('matched', 0)} matched to a sub-strand)")
