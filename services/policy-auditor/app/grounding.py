"""Grounding guard: every finding must point at policy text that was actually retrieved."""

from .schemas import Citation, Finding, RawAudit

MAX_QUOTE = 400


def ground_findings(raw: RawAudit, excerpts: dict[int, dict]) -> tuple[list[Finding], str, int]:
    findings: list[Finding] = []
    for f in raw.findings:
        valid_ids = [i for i in dict.fromkeys(f.policy_chunk_ids) if i in excerpts]
        citations = [
            Citation(chunk_id=i, section=excerpts[i]["section"], text=excerpts[i]["text"][:MAX_QUOTE])
            for i in valid_ids
        ]
        severity = f.severity
        explanation = f.explanation
        # A "violation" that cannot be traced to the policy is not trusted as a violation.
        if severity == "violation" and not citations:
            severity = "warning"
            explanation += " (No supporting policy excerpt was cited, so this was downgraded to a warning.)"
        findings.append(Finding(rule=f.rule, severity=severity, explanation=explanation, citations=citations))

    # Keep verdict and score consistent with the findings that survived grounding.
    verdict = raw.verdict
    has_violation = any(f.severity == "violation" for f in findings)
    has_warning = any(f.severity == "warning" for f in findings)
    if has_violation:
        verdict = "violation"
    elif verdict == "violation":
        verdict = "needs_review"
    if verdict == "compliant" and has_warning:
        verdict = "needs_review"

    score = max(0, min(100, raw.risk_score))
    if verdict == "violation":
        score = max(score, 61)
    elif verdict == "needs_review":
        score = min(max(score, 21), 60)
    else:
        score = min(score, 20)
    return findings, verdict, score
