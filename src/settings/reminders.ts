import { z } from '../protocol/schema.ts';

export const reminderSettings = z.strictObject({
  label: z.string().trim().min(1).max(120),
  minutes: z.int().min(1).max(10080),
  repeat: z.boolean(),
  due: z.number().nonnegative(),
});
export type Reminder = z.infer<typeof reminderSettings>;

export function nextReminder(timer: Reminder, now: number) {
  if (timer.due > now) return timer;
  if (!timer.repeat) return null;
  const period = timer.minutes * 60000;
  return { ...timer, due: timer.due + (1 + Math.floor((now - timer.due) / period)) * period };
}
