import Form from 'next/form';
import Link from 'next/link';
import { Empty } from '@/components/empty';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { DiaryEntry } from '@/lib/api-types';
import type { DiaryParams } from '@/lib/search-params';

/** API가 한 번에 주는 최대 건수(`/diary`의 limit 상한). */
export const DIARY_LIMIT = 100;

/**
 * 일기 필터. 키워드(쉼표로 여러 개)와 기간을 한 GET 폼에 실어 함께 바꾼다. 빈 칸은 `diaryParams`가 뺀다.
 * next/form이라 제출이 클라이언트 이동이다: 대화 패널과 진행 중인 답변이 그대로 남는다.
 */
export function DiaryFilter({ params }: { params: DiaryParams }) {
  return (
    <Form role="search" action="/diary" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        키워드
        <Input name="keywords" defaultValue={params.keywords ?? ''} placeholder="예: 미용실, 염색" className="w-56" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        시작일
        <Input type="date" name="from" defaultValue={params.from ?? ''} className="w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        종료일
        <Input type="date" name="to" defaultValue={params.to ?? ''} className="w-40" />
      </label>
      <Button type="submit">검색</Button>
      <Link href="/diary" className="h-8 px-2 text-sm leading-8 text-muted-foreground underline-offset-4 hover:underline">
        초기화
      </Link>
    </Form>
  );
}

/** 일기 목록(API 순서, 최신순). 내용은 사용자가 쓴 글이라 HTML이 아닌 글로, 줄바꿈을 지켜 자르지 않고 보인다. */
export function DiaryList({ entries }: { entries: DiaryEntry[] }) {
  if (entries.length === 0) return <Empty />;
  return (
    <div className="space-y-4">
      {entries.map((entry) => (
        <article key={entry.id} className="space-y-2 border-b pb-4 last:border-b-0 last:pb-0">
          <p className="text-sm text-muted-foreground tabular-nums">{entry.date}</p>
          <p className="break-words whitespace-pre-wrap">{entry.content}</p>
          {entry.tags.length > 0 && (
            <ul aria-label="태그" className="flex flex-wrap gap-1">
              {entry.tags.map((tag) => (
                <li key={tag}>
                  <Badge variant="secondary">{tag}</Badge>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
      {entries.length >= DIARY_LIMIT && (
        <p className="text-xs text-muted-foreground">최근 {DIARY_LIMIT}건까지 보입니다. 기간이나 키워드로 좁혀 보세요.</p>
      )}
    </div>
  );
}
