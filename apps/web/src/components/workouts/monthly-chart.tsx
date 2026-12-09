'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import type { WorkoutSummary } from '@/lib/api-types';
import { kindLabel, monthlyCounts } from '@/lib/workouts';

const COLORS = ['var(--chart-2)', 'var(--chart-4)', 'var(--chart-1)', 'var(--chart-3)', 'var(--chart-5)'];

/**
 * 월별 운동 횟수, 종목별 누적 막대. 같은 숫자는 아래 `MonthlyTable`에 글로 있으므로 그래프는 이름 붙인 그림
 * 하나로 읽히게 하고(role="img") 안쪽 키보드 탐색(accessibilityLayer)은 끈다. 차트 키는 `k0`, `k1`…로 둔다:
 * 종목 이름이 CSS 변수 이름(`--color-<키>`)에 들어가므로 API가 준 문자열을 그대로 쓰지 않는다.
 */
export function MonthlyChart({ byMonth }: { byMonth: WorkoutSummary['byMonth'] }) {
  const { kinds, rows } = monthlyCounts(byMonth);
  const keys = kinds.map((_, index) => `k${index}`);
  const config: ChartConfig = Object.fromEntries(
    kinds.map((kind, index) => [keys[index], { label: kindLabel(kind), color: COLORS[index % COLORS.length] }]),
  );
  const data = rows.map(({ month, counts }) => ({
    month,
    ...Object.fromEntries(kinds.map((kind, index) => [keys[index], counts[kind]])),
  }));
  return (
    <ChartContainer
      config={config}
      role="img"
      aria-label="월별 운동 횟수 누적 막대 그래프. 같은 횟수가 표에 있습니다."
      className="aspect-auto h-56 w-full"
    >
      <BarChart accessibilityLayer={false} data={data} margin={{ left: 0, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        {keys.map((key) => (
          <Bar key={key} dataKey={key} stackId="kinds" fill={`var(--color-${key})`} />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
