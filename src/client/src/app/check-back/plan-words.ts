import type { Plan } from '../core/api/models';
import { isTonight } from '../features/reports/words';

/** "You wanted {break} ready for tonight." Only the late hours are "tonight". */
export function planSentence(plan: Plan): string {
  const day = isTonight(plan.hour) ? 'tonight' : 'today';
  return plan.break
    ? `You wanted ${plan.break.name} ready for ${day}.`
    : `You wanted a check-in ${day}.`;
}
