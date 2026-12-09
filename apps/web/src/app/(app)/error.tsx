'use client';

import { Button } from '@/components/ui/button';

// 오류 내용(error.message)은 보이지 않는다: 서버 쪽 사정이 화면에 새지 않게.
// retry()를 쓴다(reset()이 아니라): Next 16.5 문서의 권장으로, 서버 컴포넌트를 다시 받아 그린다. reset()은 다시 받지
// 않고 같은 결과를 다시 그릴 뿐이라 서버에서 난 오류에서는 회복하지 못한다.
export default function AppError({ retry }: { error: unknown; reset: () => void; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 p-10 text-center">
      <p>문제가 생겼습니다.</p>
      <Button type="button" variant="outline" onClick={() => retry()}>
        다시 시도
      </Button>
    </div>
  );
}
