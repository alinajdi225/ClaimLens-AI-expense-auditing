// Translate between the Python services' snake_case payloads and our camelCase documents.

export function mapExtraction(r = {}) {
  return {
    isReceipt: r.is_receipt ?? true,
    merchantName: r.merchant_name ?? null,
    merchantAddress: r.merchant_address ?? null,
    transactionDate: r.transaction_date ?? null,
    currency: r.currency ?? null,
    subtotal: r.subtotal ?? null,
    tax: r.tax ?? null,
    tip: r.tip ?? null,
    total: r.total ?? null,
    paymentMethod: r.payment_method ?? null,
    category: r.category ?? null,
    lineItems: (r.line_items ?? []).map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.unit_price,
      amount: li.amount,
    })),
    confidence: r.confidence ?? null,
    warnings: r.warnings ?? [],
  };
}

export function mapAudit(a = {}) {
  return {
    verdict: a.verdict,
    riskScore: a.risk_score,
    summary: a.summary,
    findings: (a.findings ?? []).map((f) => ({
      rule: f.rule,
      severity: f.severity,
      explanation: f.explanation,
      citations: (f.citations ?? []).map((c) => ({ section: c.section, text: c.text })),
      source: 'ai',
    })),
  };
}

// Payload the auditor receives: what the employee claimed plus what the receipt says.
export function claimForAudit(claim, submitter) {
  const x = claim.extraction ?? {};
  return {
    title: claim.title,
    business_purpose: claim.businessPurpose,
    attendees: claim.attendees,
    employee_role: submitter?.role,
    employee_department: submitter?.department,
    claimed_amount: claim.amount,
    currency: claim.currency,
    category: claim.category,
    expense_date: claim.expenseDate,
    submitted_at: claim.createdAt?.toISOString?.() ?? new Date().toISOString(),
    receipt: {
      merchant_name: x.merchantName,
      transaction_date: x.transactionDate,
      subtotal: x.subtotal,
      tax: x.tax,
      tip: x.tip,
      total: x.total,
      payment_method: x.paymentMethod,
      line_items: (x.lineItems ?? []).map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unit_price: li.unitPrice,
        amount: li.amount,
      })),
      extraction_warnings: x.warnings ?? [],
    },
  };
}
