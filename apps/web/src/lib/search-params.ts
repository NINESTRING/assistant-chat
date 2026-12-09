import { isCategory } from './categories';
import { isMonth, kstMonth, kstToday, monthRange } from './kst';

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

/** 기간 쿼리(`from`, `to`)를 따로 검사한다. 없는 날은 그쪽만 빼고, 둘 다 있는데 `from > to`이면 둘 다 뺀다. */
function optionalRange(searchParams: SearchParams): { from?: string; to?: string } {
  const fromValue = first(searchParams.from);
  const toValue = first(searchParams.to);
  const range: { from?: string; to?: string } = {};
  if (isDay(fromValue)) range.from = fromValue;
  if (isDay(toValue)) range.to = toValue;
  if (range.from !== undefined && range.to !== undefined && range.from > range.to) return {};
  return range;
}

export interface DiaryParams {
  /** 쉼표로 이은 키워드(`미용실,염색`). 비면 넣지 않는다: API는 `keywords=`(빈 값)를 400으로 거절한다. */
  keywords?: string;
  from?: string;
  to?: string;
}

/** API의 키워드 상한(`searchDiarySchema.keywords`: 한 단어 40자, 20개). */
const MAX_KEYWORD_LENGTH = 40;
const MAX_KEYWORDS = 20;

/** 일기 페이지의 쿼리. 순수하고 전부 받는다: API가 거절할 값은 보내지 않고 뺀다. 기간이 없으면 전체 기간. */
export function diaryParams(searchParams: SearchParams): DiaryParams {
  const params: DiaryParams = optionalRange(searchParams);
  const words = (first(searchParams.keywords) ?? '')
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
  if (words.length > 0 && words.length <= MAX_KEYWORDS && words.every((word) => word.length <= MAX_KEYWORD_LENGTH)) {
    params.keywords = words.join(',');
  }
  return params;
}

export interface WorkoutParams {
  from: string;
  to: string;
}

/** 운동 페이지의 기간. 없거나 잘못되면 한국 시간 올해 1월 1일~오늘, `from > to`이면 둘 다 그 기본값. */
export function workoutParams(searchParams: SearchParams, now: Date): WorkoutParams {
  const today = kstToday(now);
  const whole = { from: `${today.slice(0, 4)}-01-01`, to: today };
  const fromValue = first(searchParams.from);
  const toValue = first(searchParams.to);
  const from = isDay(fromValue) ? fromValue : whole.from;
  const to = isDay(toValue) ? toValue : whole.to;
  return from > to ? whole : { from, to };
}

/** 일정 페이지의 기간(날짜). 비어 있으면 다가오는 일정을 본다(API에 `from`을 보내지 않는다). */
export interface ScheduleParams {
  from?: string;
  to?: string;
}

export function scheduleParams(searchParams: SearchParams): ScheduleParams {
  return optionalRange(searchParams);
}

/**
 * `/schedules`의 `from`·`to`는 날짜가 아니라 한국 로컬 시각 `YYYY-MM-DDTHH:mm`만 받는다(`KST_LOCAL`). API는 `to`를
 * 포함(`<=`)하고 시각은 분 단위라, 시작일 00:00부터 종료일 23:59까지가 그 날들 전체다.
 */
export function scheduleApiRange({ from, to }: ScheduleParams): { from?: string; to?: string } {
  const range: { from?: string; to?: string } = {};
  if (from !== undefined) range.from = `${from}T00:00`;
  if (to !== undefined) range.to = `${to}T23:59`;
  return range;
}
