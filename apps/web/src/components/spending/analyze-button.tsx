'use client';

import { useState } from 'react';
import { SparklesIcon } from 'lucide-react';
import { useChatPanel } from '@/components/chat/chat-context';
import { Button } from '@/components/ui/button';

/** 버튼 이름: 보고 있는 달이 한국 시간 이번 달이면 `이번 달`, 아니면 `11월`처럼 그 달. */
function labelOf(month: string, currentMonth: string): string {
  return month === currentMonth ? '이번 달 지출 분석' : `${Number(month.slice(5, 7))}월 지출 분석`;
}

/**
 * 같은 출처 BFF에서 분석 요청 문장을 받아 대화 패널에서 새 대화로 보낸다. 실패하면 짧은 오류만 보인다.
 * `month`는 보고 있는 달, `currentMonth`는 요청 때의 한국 시간 이번 달(둘 다 `YYYY-MM`).
 */
export function AnalyzeButton({ month, currentMonth }: { month: string; currentMonth: string }) {
  const { startWith } = useChatPanel();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function analyze() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/prompts/analyze-month?month=${encodeURIComponent(month)}`, { cache: 'no-store' });
      const body: unknown = response.ok ? await response.json() : null;
      const text = (body as { text?: unknown } | null)?.text;
      if (typeof text === 'string' && text !== '') startWith(text);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="outline" onClick={analyze} disabled={pending}>
        <SparklesIcon />
        {labelOf(month, currentMonth)}
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          분석을 시작하지 못했습니다. 잠시 뒤 다시 눌러 주세요.
        </p>
      )}
    </div>
  );
}
