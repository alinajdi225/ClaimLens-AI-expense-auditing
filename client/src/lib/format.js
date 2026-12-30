export const formatMoney = (amount, currency = 'USD') => {
  if (amount == null || Number.isNaN(amount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
};

export const formatCompactMoney = (amount, currency = 'USD') =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(
    amount ?? 0,
  );

export const formatDate = (value) => {
  if (!value) return '—';
  const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatRelative = (value) => {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(value);
};

export const CATEGORY_LABELS = {
  meals: 'Meals',
  travel: 'Travel',
  lodging: 'Lodging',
  ground_transport: 'Ground transport',
  office_supplies: 'Office supplies',
  software: 'Software',
  entertainment: 'Entertainment',
  training: 'Training',
  other: 'Other',
};

export const STATUS_LABELS = {
  processing: 'Processing',
  pending_review: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  needs_info: 'Needs info',
};

export const VERDICT_LABELS = {
  compliant: 'Compliant',
  needs_review: 'Needs review',
  violation: 'Violation',
};

export const ROLE_LABELS = { employee: 'Employee', manager: 'Manager', admin: 'Admin' };
