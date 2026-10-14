import { CronExpressionParser } from 'cron-parser';

export function nextRepairSchedule(time: string, timeZone: string, from: Date): Date {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Enter a daily time in HH:mm format');
  new Intl.DateTimeFormat('en', { timeZone }).format(from);
  const [hour, minute] = time.split(':').map(Number);
  return CronExpressionParser.parse(`0 ${minute} ${hour} * * *`, { tz: timeZone, currentDate: from }).next().toDate();
}
