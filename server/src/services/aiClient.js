import { env } from '../config/env.js';
import { AiUsage } from '../models/index.js';

export class AiServiceError extends Error {
  constructor(service, message, status) {
    super(`${service}: ${message}`);
    this.service = service;
    this.status = status;
  }
}

const RETRYABLE = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// FastAPI errors are either a string or a list of validation issues.
function describeError(data, status) {
  const { detail } = data ?? {};
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return `invalid request: ${detail.map((d) => `${(d.loc ?? []).slice(1).join('.')} ${d.msg}`).join('; ')}`;
  }
  return `HTTP ${status}`;
}

const SERVICES = {
  'receipt-extractor': () => env.extractorUrl,
  'policy-auditor': () => env.auditorUrl,
};

async function request(service, method, path, body) {
  const url = `${SERVICES[service]()}${path}`;
  let lastError;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Service-Key': env.serviceApiKey },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(env.aiTimeoutMs),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;

      lastError = new AiServiceError(service, describeError(data, res.status), res.status);
      if (!RETRYABLE.has(res.status)) break;
    } catch (err) {
      lastError = new AiServiceError(
        service,
        err.name === 'TimeoutError' ? 'request timed out' : `unreachable (${err.message})`,
        503,
      );
    }
    await sleep(800);
  }
  throw lastError;
}

// Calls an AI service and records tokens, cost and latency for the AI usage dashboard.
async function tracked({ service, operation, method = 'POST', path, body, orgId, claimId, policyId }) {
  const started = Date.now();
  try {
    const data = await request(service, method, path, body);
    const usage = data.usage ?? {};
    await AiUsage.create({
      organization: orgId,
      claim: claimId,
      policy: policyId,
      service,
      operation,
      success: true,
      model: usage.model,
      inputTokens: usage.input_tokens ?? 0,
      outputTokens: usage.output_tokens ?? 0,
      costUsd: usage.cost_usd ?? 0,
      latencyMs: usage.latency_ms ?? Date.now() - started,
    });
    return data;
  } catch (err) {
    await AiUsage.create({
      organization: orgId,
      claim: claimId,
      policy: policyId,
      service,
      operation,
      success: false,
      latencyMs: Date.now() - started,
      error: err.message?.slice(0, 500),
    }).catch(() => {});
    throw err;
  }
}

export const aiClient = {
  extractReceipt({ buffer, mimeType, orgId, claimId }) {
    return tracked({
      service: 'receipt-extractor',
      operation: 'extract',
      path: '/v1/extract',
      body: { file_base64: buffer.toString('base64'), media_type: mimeType },
      orgId,
      claimId,
    });
  },

  indexPolicy({ policyId, orgId, title, buffer, mimeType }) {
    return tracked({
      service: 'policy-auditor',
      operation: 'index-policy',
      path: '/v1/policies',
      body: {
        policy_id: policyId.toString(),
        organization_id: orgId.toString(),
        title,
        content_base64: buffer.toString('base64'),
        media_type: mimeType,
      },
      orgId,
      policyId,
    });
  },

  deletePolicy({ policyId }) {
    return request('policy-auditor', 'DELETE', `/v1/policies/${policyId}`);
  },

  auditClaim({ policyId, orgId, claimId, claim }) {
    return tracked({
      service: 'policy-auditor',
      operation: 'audit',
      path: '/v1/audit',
      body: { policy_id: policyId.toString(), organization_id: orgId.toString(), claim },
      orgId,
      claimId,
      policyId,
    });
  },

  async health() {
    const check = async (service) => {
      try {
        const res = await fetch(`${SERVICES[service]()}/health`, { signal: AbortSignal.timeout(5000) });
        return res.ok ? 'ok' : `error (${res.status})`;
      } catch {
        return 'unreachable';
      }
    };
    const [extractor, auditor] = await Promise.all([check('receipt-extractor'), check('policy-auditor')]);
    return { 'receipt-extractor': extractor, 'policy-auditor': auditor };
  },
};
