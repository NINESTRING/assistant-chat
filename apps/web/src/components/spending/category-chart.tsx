'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { formatWon } from '@/lib/format';

const chartConfig = { total: { label: '금액', color: 'var(--chart-2)' } } satisfies ChartConfig;

const ROW_HEIGHT = 36;

/**
 * 카테고리별 금액 가로 막대. 같은 숫자는 옆의 `CategoryTable`에 글로 있으므로, 그래프는 이름 붙인 그림 하나로 읽히게
 * 하고(role="img") 안쪽 키보드 탐색(accessibilityLayer)은 끈다.
 */
export function CategoryChart({ data }: { data: { category: string; total: number }[] }) {
  return (
    <ChartContainer
      config={chartConfig}
      role="img"
      aria-label="카테고리별 지출 막대 그래프. 같은 금액이 표에 있습니다."
      className="aspect-auto w-full"
      style={{ height: data.length * ROW_HEIGHT + 24 }}
    >
      <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" hide />
        <YAxis dataKey="category" type="category" tickLine={false} axisLine={false} width={80} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(value) => formatWon(Number(value))} />} />
        <Bar dataKey="total" fill="var(--color-total)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
