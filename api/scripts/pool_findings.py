"""Pool the committed random samples into data/findings/summary.json.

/api/stats serves summary.json, and bulk_analysis.py rewrites it with
whichever cohort ran last -- including an anchor cohort, which is selected for
citing retracted work and cannot carry a rate. This recombines the unbiased
random samples so the findings page shows the pooled n=600 result instead.

Re-run it after any bulk_analysis.py run, or summary.json reverts to that run.

Usage, from api/:
    python scripts/pool_findings.py
"""

import json
import sys
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))
sys.path.insert(0, str(API_DIR / "scripts"))

from bulk_analysis import aggregate  # noqa: E402

FINDINGS_DIR = ROOT / "data" / "findings"

# Only unbiased samples belong here. An anchor cohort would poison the pool:
# every member was selected for citing a retracted paper.
SOURCES = [
    "random_sample_seed42.json",
    "random_sample_seed7.json",
]


def main() -> None:
    rows: list[dict] = []
    seeds: list[int] = []
    filters: set[str] = set()
    requested = 0
    failed = 0

    for name in SOURCES:
        path = FINDINGS_DIR / name
        if not path.exists():
            raise SystemExit(f"Missing {path.relative_to(ROOT)}")

        run = json.loads(path.read_text())
        cohort = run["cohort"]

        if cohort.get("mode") != "random_sample":
            raise SystemExit(
                f"{name} is mode={cohort.get('mode')!r}; only random samples pool."
            )

        rows.extend(run["papers"])
        if cohort.get("seed") is not None:
            seeds.append(cohort["seed"])
        if cohort.get("filter"):
            filters.add(cohort["filter"])
        requested += cohort.get("requested_limit", 0)
        failed += cohort.get("failed", 0)

    if len(filters) > 1:
        raise SystemExit(
            "Samples were drawn with different filters and do not pool:\n  "
            + "\n  ".join(sorted(filters))
        )

    agg = aggregate(rows, selected_for_citing=False)

    # The registry snapshot is the Retraction Watch CSV this database was
    # ingested from. Read off the file so the findings page never has to
    # hardcode a date that quietly goes stale.
    csv_path = ROOT / "data" / "retraction_watch.csv"
    registry_snapshot = (
        datetime.fromtimestamp(csv_path.stat().st_mtime).date().isoformat()
        if csv_path.exists()
        else None
    )

    summary = {
        "generated": date.today().isoformat(),
        "registry_snapshot": registry_snapshot,
        "anchor": None,
        "cohort": {
            "mode": "random_sample",
            "filter": next(iter(filters), None),
            # Both seeds are recorded: the point of the pool is that two
            # independent draws agree, and that is not visible from one.
            "seeds": seeds,
            "sources": SOURCES,
            "requested_limit": requested,
            "analysed": len(rows),
            "failed": failed,
        },
        "aggregate": agg,
    }

    out = FINDINGS_DIR / "summary.json"
    out.write_text(json.dumps(summary, indent=2) + "\n")

    print(f"Pooled {len(SOURCES)} samples, seeds {seeds}, n={len(rows)}")
    for key in (
        "cite_retracted_directly",
        "cite_retracted_indirectly",
        "cite_after_retraction",
        "clean",
    ):
        print(f"  {key:<28} {agg[key]['count']:>4} ({agg[key]['pct']}%)")
    print(f"  median score {agg['score_median']} / max {agg['score_max']}")
    print(f"Wrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
