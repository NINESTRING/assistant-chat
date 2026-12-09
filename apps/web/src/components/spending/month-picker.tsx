import Link from 'next/link';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { nextMonth, previousMonth } from '@/lib/kst';

function monthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return `${year}년 ${mon}월`;
}

/** 이전·다음 달 링크. 한국 시간의 이번 달(`currentMonth`) 뒤로는 가지 않는다. 달을 바꾸면 거래 필터는 비운다. */
export function MonthPicker({ month, currentMonth }: { month: string; currentMonth: string }) {
  const next = nextMonth(month);
  const button = buttonVariants({ variant: 'outline', size: 'icon-sm' });
  return (
    <nav aria-label="달 선택" className="flex items-center gap-2">
      <Link href={`/spending?month=${previousMonth(month)}`} aria-label="이전 달" className={button}>
        <ChevronLeftIcon />
      </Link>
      <span className="min-w-24 text-center font-medium tabular-nums">{monthLabel(month)}</span>
      {next <= currentMonth ? (
        <Link href={`/spending?month=${next}`} aria-label="다음 달" className={button}>
          <ChevronRightIcon />
        </Link>
      ) : (
        <span aria-hidden className={`${button} opacity-40`}>
          <ChevronRightIcon />
        </span>
      )}
    </nav>
  );
}
