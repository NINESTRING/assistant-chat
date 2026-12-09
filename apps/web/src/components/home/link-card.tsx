import Link from 'next/link';
import type { ReactNode } from 'react';
import { LoadError } from '@/components/load-error';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * 홈 카드. 제목 링크가 `after:inset-0`으로 카드 전체를 덮어 어디를 눌러도 이동한다(링크 안에 버튼을 넣지 않으려고
 * 카드를 <a>로 감싸지 않는다). 카드 안의 버튼은 `CardLoadError`처럼 링크 위로 올린다.
 */
export function LinkCard({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  return (
    <Card className="relative transition-colors hover:bg-muted/40 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50">
      <CardHeader>
        <CardTitle>
          <Link href={href} className="outline-none after:absolute after:inset-0 after:content-['']">
            {title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** 카드 링크 위에 놓인 불러오기 오류: 다시 시도 버튼이 링크에 가리지 않는다. */
export function CardLoadError() {
  return (
    <div className="relative z-10">
      <LoadError />
    </div>
  );
}
