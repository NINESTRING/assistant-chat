// 프로세스 시간대(TZ)에 기대지 않는다: 한국은 서머타임이 없어 +09:00 고정 오프셋으로 계산한다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function kstIso(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString(); // 'YYYY-MM-DDTHH:mm:ss.sssZ'의 숫자가 한국 시각
}

/** 지금의 한국 날짜 `YYYY-MM-DD`. */
export function kstToday(now: Date = new Date()): string {
  return kstIso(now).slice(0, 10);
}

/** 그 순간의 한국 시각 `HH:MM`. */
export function kstTime(at: Date): string {
  return kstIso(at).slice(11, 16);
}

/** 지금의 한국 월 `YYYY-MM`. */
export function kstMonth(now: Date = new Date()): string {
  return kstIso(now).slice(0, 7);
}

export function previousMonth(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, '0')}`;
}

export function nextMonth(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, '0')}`;
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, mon] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate(); // 다음 달 0일 = 이 달 말일
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function weekdayOf(year: number, month: number, day: number): string {
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/** 날짜만 있는 값 `YYYY-MM-DD`를 `2026년 12월 13일 (일)`로. 시간대를 거치지 않고 요일은 달력 날짜에서 구한다. */
export function formatDayHeading(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일 (${weekdayOf(year, month, day)})`;
}

/** API가 준 한국 로컬 시각 `YYYY-MM-DDTHH:mm`을 옮기지 않고 보인다. 요일은 달력 날짜에서 구한다. */
export function formatScheduleTime(startsAt: string): string {
  const [date, time] = startsAt.split('T');
  const [year, month, day] = date.split('-').map(Number);
  return `${month}월 ${day}일 (${weekdayOf(year, month, day)}) ${time.slice(0, 5)}`;
}

export function isMonth(value: string | undefined): value is string {
  return value !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
