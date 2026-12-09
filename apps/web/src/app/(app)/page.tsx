import { DiaryCard } from '@/components/home/diary-card';
import { RunningCard } from '@/components/home/running-card';
import { SchedulesCard } from '@/components/home/schedules-card';
import { SpendingCard } from '@/components/home/spending-card';
import { apiGet } from '@/lib/api';
import type { DiaryEntry, ScheduleList, SpendingComparison, SpendingSummary, WorkoutSummary } from '@/lib/api-types';
import { kstMonth, monthRange } from '@/lib/kst';

// 카드마다 따로 실패한다: 한 호출이 실패해도 나머지 카드는 그려진다.
export default async function HomePage() {
  const month = kstMonth(new Date()); // 요청 때의 한국 시간 이번 달
  const { from, to } = monthRange(month);
  const [spending, spendingSummary, running, schedules, diary] = await Promise.all([
    apiGet<SpendingComparison>('/spending/compare', { month }),
    // 건수만 쓴다: 이 달 거래가 없으면 카드가 `0원` 대신 `기록이 없습니다`를 보인다.
    apiGet<SpendingSummary>('/spending/summary', { month }),
    apiGet<WorkoutSummary>('/workouts/summary', { from, to }),
    apiGet<ScheduleList>('/schedules', { limit: 5 }), // from이 없으면 지금 이후 일정만
    apiGet<DiaryEntry[]>('/diary', { limit: 3 }),
  ]);
  return (
    <div className="space-y-4 p-6">
      <h1 className="text-2xl font-semibold">홈</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <SpendingCard result={spending} summary={spendingSummary} />
        <RunningCard result={running} />
        <SchedulesCard result={schedules} />
        <DiaryCard result={diary} />
      </div>
    </div>
  );
}
