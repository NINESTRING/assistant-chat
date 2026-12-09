import { DIARY_LIMIT, DiaryFilter, DiaryList } from '@/components/diary/diary-list';
import { LoadError } from '@/components/load-error';
import { Card, CardContent } from '@/components/ui/card';
import { apiGet } from '@/lib/api';
import type { DiaryEntry } from '@/lib/api-types';
import { diaryParams, type SearchParams } from '@/lib/search-params';

export default async function DiaryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = diaryParams(await searchParams);
  const entries = await apiGet<DiaryEntry[]>('/diary', { ...params, limit: DIARY_LIMIT });

  return (
    <div className="space-y-4 p-6">
      <h1 className="text-2xl font-semibold">일기</h1>
      <Card>
        <CardContent className="space-y-6">
          <DiaryFilter params={params} />
          {entries.ok ? <DiaryList entries={entries.data} /> : <LoadError />}
        </CardContent>
      </Card>
    </div>
  );
}
