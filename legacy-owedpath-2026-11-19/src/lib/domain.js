export const STAGES = [
  { id: 'organizing', label: 'Organizing records', hint: 'Collect and date what you already have.' },
  { id: 'advice', label: 'Seeking advice', hint: 'Check a trusted local option before deciding what to do.' },
  { id: 'submitted', label: 'Claim submitted', hint: 'Keep the sent copy, date, and any receipt.' },
  { id: 'followup', label: 'Follow-up', hint: 'Record who was contacted and when to check back.' },
  { id: 'closed', label: 'Closed', hint: 'Keep an outcome record even if the case is complete.' },
];

export const EVIDENCE_TYPES = [
  'Pay statement or wage slip',
  'Hours, shift, or schedule record',
  'Contract or offer',
  'Message or written agreement',
  'Payment or transfer record',
  'Official letter or case receipt',
  'Witness or support contact',
  'Other record',
];

export function stageFor(id) {
  return STAGES.find((stage) => stage.id === id) || STAGES[0];
}

export function dateLabel(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!value) return 'Not set';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? 'Not set' : new Intl.DateTimeFormat(undefined, options).format(date);
}

export function relativeDate(value) {
  if (!value) return 'No action date';
  const target = new Date(`${value}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return '1 day overdue';
  if (days < -1) return `${Math.abs(days)} days overdue`;
  if (days <= 7) return `In ${days} days`;
  return dateLabel(value, { month: 'short', day: 'numeric' });
}

export function formatAmount(amount, currency) {
  if (amount === undefined || amount === null || amount === '' || !currency) return 'Not recorded';
  const number = Number(amount);
  if (!Number.isFinite(number)) return 'Not recorded';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(number);
  } catch {
    return `${currency} ${number.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }
}

export function newId() {
  return crypto.randomUUID();
}

export function makeCase(form) {
  const record = {
    id: newId(), employer: form.employer.trim(), role: form.role.trim(), route: form.route.trim(),
    currency: form.currency.trim().toUpperCase(), amount: form.amount === '' ? '' : Number(form.amount),
    workStart: form.workStart || '', workEnd: form.workEnd || '', stage: form.stage || 'organizing',
    nextStep: form.nextStep.trim(), nextDue: form.nextDue || '', privateNote: form.privateNote.trim(),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), events: [], evidence: [],
  };
  if (!record.employer) throw new Error('Add an employer name or a private label to continue.');
  if (record.amount !== '' && (!Number.isFinite(record.amount) || record.amount < 0)) throw new Error('Enter an amount of 0 or more.');
  if (record.currency && !/^[A-Z]{3}$/.test(record.currency)) throw new Error('Use a 3-letter currency code, such as USD or KES.');
  return record;
}

export function dueTone(value) {
  if (!value) return 'neutral';
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const due = new Date(`${value}T12:00:00`);
  if (Number.isNaN(due.getTime())) return 'neutral';
  const days = (due.getTime() - today.getTime()) / 86_400_000;
  return days < 0 ? 'late' : days < 3 ? 'soon' : 'neutral';
}
