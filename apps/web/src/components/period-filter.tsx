import Form from 'next/form';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/**
 * 기간만 고르는 GET 폼(운동, 일정). 클라이언트 상태 없이 쿼리를 바꾼다. 초기화는 기본 기간으로 돌아간다.
 * next/form이라 제출이 문서를 다시 불러오지 않는 클라이언트 이동이다: 대화 패널과 진행 중인 답변이 그대로 남는다.
 */
export function PeriodFilter({ action, from, to }: { action: string; from?: string; to?: string }) {
  return (
    <Form role="search" action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        시작일
        <Input type="date" name="from" defaultValue={from ?? ''} className="w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        종료일
        <Input type="date" name="to" defaultValue={to ?? ''} className="w-40" />
      </label>
      <Button type="submit">보기</Button>
      <Link href={action} className="h-8 px-2 text-sm leading-8 text-muted-foreground underline-offset-4 hover:underline">
        초기화
      </Link>
    </Form>
  );
}
