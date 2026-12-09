'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

/**
 * API에 닿지 못했을 때 그 자리에만 보이는 오류. 다시 시도는 서버 컴포넌트를 다시 그려 데이터를 새로 받는다
 * (`router.refresh()`: 클라이언트 상태와 열린 대화 패널은 그대로 둔다).
 */
export function LoadError() {
  const router = useRouter();
  return (
    <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center text-sm">
      <p className="text-muted-foreground">데이터를 불러오지 못했습니다.</p>
      <Button type="button" variant="outline" size="sm" onClick={() => router.refresh()}>
        다시 시도
      </Button>
    </div>
  );
}
