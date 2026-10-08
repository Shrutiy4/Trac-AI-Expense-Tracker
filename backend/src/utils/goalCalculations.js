const AVERAGE_MONTH_MS = (365.2425 / 12) * 24 * 60 * 60 * 1000;

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function goalDeadline(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return date;
  // Goals are entered as calendar dates. Legacy/date-only midnight values mean
  // the end of that date, not the first instant of the day.
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}

export function calculateGoal(targetAmount, savedAmount, deadline, now = new Date()) {
  const target = Number(targetAmount);
  const saved = Number(savedAmount);
  const remaining = roundMoney(Math.max(target - saved, 0));
  const dueAt = goalDeadline(deadline);
  const daysRemaining = Math.ceil((dueAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  const monthsRemaining = daysRemaining > 0 ? Math.max(1, Math.ceil((dueAt.getTime() - now.getTime()) / AVERAGE_MONTH_MS)) : 0;
  const weeksRemaining = daysRemaining > 0 ? Math.ceil(daysRemaining / 7) : 0;

  return {
    remainingAmount: remaining,
    progressPercentage: target > 0 ? Math.min(100, roundMoney((saved / target) * 100)) : 0,
    daysRemaining: Math.max(0, daysRemaining),
    monthsRemaining,
    requiredMonthlySaving: remaining === 0 ? 0 : monthsRemaining > 0 ? Math.ceil((remaining / monthsRemaining) * 100) / 100 : null,
    requiredWeeklySaving: remaining === 0 ? 0 : weeksRemaining > 0 ? Math.ceil((remaining / weeksRemaining) * 100) / 100 : null,
    isOverdue: remaining > 0 && daysRemaining <= 0,
  };
}

export function validateGoalPayload(body, { partial = false, now = new Date() } = {}) {
  const fields = {};
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 100) return { error: 'Goal name is required and must be 100 characters or fewer.' };
    fields.title = body.title.trim();
  }
  if (!partial || body.targetAmount !== undefined) {
    const amount = Number(body.targetAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { error: 'Target must be a positive amount no greater than 100,000,000.' };
    fields.targetAmount = roundMoney(amount);
  }
  if (!partial || body.savedAmount !== undefined) {
    const amount = body.savedAmount === undefined ? 0 : Number(body.savedAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) return { error: 'Saved amount must be zero or greater.' };
    fields.savedAmount = roundMoney(amount);
  }
  if (!partial || body.deadline !== undefined) {
    const dateOnly = typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline);
    const deadline = new Date(body.deadline);
    if (dateOnly && Number.isFinite(deadline.getTime()) && deadline.toISOString().slice(0, 10) !== body.deadline) return { error: 'Choose a valid future deadline.' };
    if (dateOnly && Number.isFinite(deadline.getTime())) deadline.setUTCHours(23, 59, 59, 999);
    if (Number.isNaN(deadline.getTime()) || deadline <= now) return { error: 'Choose a valid future deadline.' };
    fields.deadline = deadline;
  }
  if (fields.targetAmount !== undefined && fields.savedAmount !== undefined && fields.savedAmount > fields.targetAmount) {
    return { error: 'Saved amount cannot exceed the target.' };
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 1000) return { error: 'Notes must be 1,000 characters or fewer.' };
    fields.notes = body.notes.trim();
  }
  return { fields };
}
