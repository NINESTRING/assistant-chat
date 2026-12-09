import { isCategory } from './categories';
import { isMonth, kstMonth, monthRange } from './kst';

/** Next가 페이지에 주는 `searchParams`(await한 값). 같은 키가 여러 번 오면 배열이다. */
export type SearchParams = Record<string, string | string[] | undefined>;

export interface SpendingParams {
  month: string;
  from?: string;
  to?: string;
  text?: string;
  category?: string;
}

/** API의 검색어 상한(`searchTransactionsSchema.text`의 max). */
const MAX_TEXT_LENGTH = 100;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** 달력에 있는 `YYYY-MM-DD`인지. `2026-02-30`처럼 없는 날은 아니다. Date로 옮기지 않고 문자열로 돌려준다. */
function isDay(value: string | undefined): value is string {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * 지출 페이지의 쿼리를 API에 보낼 값으로 바꾼다. 순수하고 전부 받는다: 잘못된 값은 API에 보내지 않고 기본값으로 둔다.
 * 달이 없거나 잘못되면 한국 시간의 이번 달, 거래 표의 기간이 없거나 잘못되면 그 달 전체.
 */
export function spendingParams(searchParams: SearchParams, now: Date): SpendingParams {
  const monthValue = first(searchParams.month);
  const month = isMonth(monthValue) ? monthValue : kstMonth(now);
  const whole = monthRange(month);

  const fromValue = first(searchParams.from);
  const toValue = first(searchParams.to);
  let from = isDay(fromValue) ? fromValue : whole.from;
  let to = isDay(toValue) ? toValue : whole.to;
  if (from > to) ({ from, to } = whole); // 'YYYY-MM-DD'는 글자 순서가 날짜 순서

  const params: SpendingParams = { month, from, to };
  const text = first(searchParams.text)?.trim();
  if (text && text.length <= MAX_TEXT_LENGTH) params.text = text;
  const category = first(searchParams.category);
  if (isCategory(category)) params.category = category;
  return params;
}
