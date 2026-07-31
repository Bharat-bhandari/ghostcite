"""Terminal renderer for a Report. Keeps all formatting out of the checker."""

from ghostcite.checker import Report

SEVERITY_MARK = {"retraction": "🔴", "concern": "🟠"}
STATUS_LABEL = {
    "post_retraction": "CITED AFTER RETRACTION",
    "predates_retraction": "cited before retraction",
    "unclear_timing": "within 90 days of retraction",
    "unclear": "timing unknown",
}


def print_report(report: Report) -> None:
    s = report.summary
    p = report.paper

    print("\n" + "=" * 70)
    print("GHOSTCITE CONTAMINATION REPORT")
    print("=" * 70)

    flag = "  [THIS PAPER IS ITSELF RETRACTED]" if report.paper_is_retracted else ""
    print(f"\n{p.title} ({p.publication_year}){flag}")
    print(f"{p.openalex_id} — {s.total_references} references analyzed")
    print(f"Contamination score: {s.contamination_score}/100")

    if report.level1:
        print(f"\nLEVEL 1 — directly cites flagged work ({len(report.level1)}):")
        for h in report.level1:
            mark = SEVERITY_MARK.get(h.severity, "•")
            print(f"  {mark} {h.title}")
            print(f"     {h.nature} {h.retraction_date} — {STATUS_LABEL[h.status]}")
    else:
        print("\nLEVEL 1 — clean. No direct reference is flagged.")

    if report.level2:
        print(f"\nLEVEL 2 — references that themselves cite flagged work ({len(report.level2)}):")
        for i in report.level2:
            print(f"\n  via {i.title} ({i.year})")
            for h in i.hits:
                mark = SEVERITY_MARK.get(h.severity, "•")
                print(f"     {mark} {h.title}")
                print(f"        {h.nature} {h.retraction_date} — {STATUS_LABEL[h.status]}")
    else:
        print("\nLEVEL 2 — clean. No indirect dependency on flagged work.")

    print("\n" + "-" * 70)
    print(
        f"retractions: L1 {s.level1_retractions}, L2 {s.level2_retraction_hits}  |  "
        f"concerns: L1 {s.level1_concerns}, L2 {s.level2_concern_hits}"
    )
    print(f"cited after retraction: {s.post_retraction_count}")
    print(f"status breakdown: {s.status_breakdown}")
    print(
        f"excluded — notices: {s.notices_excluded}, duplicates: {s.duplicates_merged}, "
        f"self-citations: {s.self_citations_excluded}"
    )
    print(
        f"cache: {s.cache_hits} hits / {s.cache_misses} misses  |  "
        f"{s.elapsed_ms} ms"
    )
    print("-" * 70 + "\n")