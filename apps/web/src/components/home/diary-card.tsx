import { Empty } from '@/components/empty';
import type { ApiResult } from '@/lib/api';
import type { DiaryEntry } from '@/lib/api-types';
import { CardLoadError, LinkCard } from './link-card';

export function DiaryCard({ result }: { result: ApiResult<DiaryEntry[]> }) {
  return (
    <LinkCard href="/diary" title="최근 일기">
      {!result.ok ? (
        <CardLoadError />
      ) : result.data.length === 0 ? (
        <Empty />
      ) : (
        <ul className="space-y-2">
          {result.data.map((entry) => (
            <li key={entry.id} className="flex flex-col">
              <span className="text-muted-foreground tabular-nums">{entry.date}</span>
              <span className="line-clamp-2">{entry.content}</span>
            </li>
          ))}
        </ul>
      )}
    </LinkCard>
  );
}
