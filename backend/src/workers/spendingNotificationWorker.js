import { setTimeout as delay } from 'node:timers/promises';
import User from '../models/User.js';
import { evaluateSpendingNotifications } from '../services/spendingNotifications.js';
import { logSafeError } from '../utils/safeLogger.js';

export async function startSpendingNotificationWorker({ signal } = {}) {
  while (!signal?.aborted) {
    try {
      const users = User.find({ notificationsEnabled: true, deletionRequestedAt: null })
        .select('_id currency timeZone notificationsEnabled monthlyBudget monthlyBudgetCurrency').lean().cursor();
      for await (const user of users) {
        if (signal?.aborted) break;
        try { await evaluateSpendingNotifications(user); }
        catch (error) { logSafeError('spending_notification_evaluation_failed', error); }
      }
    } catch (error) { logSafeError('spending_notification_scan_failed', error); }
    try { await delay(60 * 60 * 1000, undefined, { signal }); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
  }
}
