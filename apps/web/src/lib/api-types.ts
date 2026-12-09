// apps/api의 JSON 응답을 옮긴 타입. apps/api에서 import하지 않는다(별도 패키지). Date는 JSON에서 ISO 문자열이 된다.
// 날짜만 있는 값('2026-11-03')과 월('2026-11')은 문자열 그대로 다룬다.

export interface CategoryTotal {
  category: string;
  total: number;
  count: number;
}

export interface MerchantTotal {
  merchant: string;
  total: number;
  count: number;
}

export interface SpendingSummary {
  month: string;
  total: number;
  count: number;
  byCategory: CategoryTotal[];
  topMerchants: MerchantTotal[];
}

export interface CategoryComparison {
  category: string;
  total: number;
  baseTotal: number;
  difference: number;
}

export interface SpendingComparison {
  month: string;
  baseMonth: string;
  total: number;
  baseTotal: number;
  difference: number;
  categories: CategoryComparison[];
}

export interface Transaction {
  id: number;
  date: string;
  merchant: string;
  amount: number; // 원, 환불은 음수
  category: string;
  card: string | null;
  memo: string | null;
}

export interface RecurringCharge {
  merchant: string;
  category: string;
  amount: number;
  months: string[];
  lastChargedOn: string;
}

export interface Recurring {
  from: string;
  through: string;
  recurring: RecurringCharge[];
}

export interface DiaryEntry {
  id: number;
  date: string;
  content: string;
  tags: string[];
}

export interface Workout {
  id: number;
  date: string;
  kind: string;
  distanceM: number | null;
  durationS: number | null;
  memo: string | null;
  duration: string | null;
  pace: string | null;
}

export interface WorkoutKindSummary {
  kind: string;
  count: number;
  lastDoneOn: string;
  totalDuration: string | null;
}

export interface RunningSummary {
  count: number;
  totalDistanceM: number;
  totalDuration: string;
  averagePace: string | null;
  longest: Workout | null;
  fastest: Workout | null;
}

export interface WorkoutSummary {
  from: string | null;
  to: string | null;
  byKind: WorkoutKindSummary[];
  running: RunningSummary | null;
  byMonth: { month: string; kind: string; count: number }[];
}

export interface PersonalRecord {
  distance: string; // '5K' | '10K' | '하프' | '풀'
  meters: number;
  record: Workout | null;
}

export type ReminderState = 'pending' | 'sent' | 'skipped';

export interface Schedule {
  id: number;
  title: string;
  startsAt: string; // 한국 로컬 시각 'YYYY-MM-DDTHH:mm' (UTC 순간이 아니다)
  place: string | null;
  memo: string | null;
  reminders: { dayBefore: ReminderState; hourBefore: ReminderState };
}

export interface ScheduleList {
  schedules: Schedule[];
}

// GET /conversations 항목 (chat.conversations 행). ownerId는 응답에 들어 있지만 화면에서 쓰지 않는다.
export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  answeringUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

// 저장된 AI SDK ModelMessage + createdAt. part는 느슨하게 둔다: 화면이 쓰는 것은 text, tool-call(toolCallId, toolName,
// input), tool-result(toolCallId, toolName, output: { type: 'text' | 'json' | 'error-text' | ..., value })뿐이고,
// components/chat/history.ts가 모양을 확인하며 꺼낸다. 모르는 part는 건너뛴다.
export interface MessagePart {
  type: string;
  text?: string;
  [key: string]: unknown;
}

export interface StoredMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | MessagePart[];
  createdAt: string;
}

export interface ConversationDetail extends Conversation {
  messages: StoredMessage[];
}
