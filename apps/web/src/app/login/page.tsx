import { Button } from '@/components/ui/button';

/** `/auth/callback`이 보내는 `error` 값별 문구. 모르는 값은 일반 문구. */
function errorMessage(error: string | string[]): string {
  return error === 'cookie'
    ? '로그인 정보를 저장할 수 없습니다(쿠키 크기 초과). 관리자에게 알려 주세요.'
    : '로그인하지 못했습니다. 다시 시도해 주세요.';
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">assistant-chat</h1>
      {error !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
      {/* 링크가 아니라 폼: Route Handler로 가는 전체 이동이라 클라이언트 라우팅이나 프리페치가 끼지 않는다. */}
      <form action="/auth/login" method="get">
        <Button type="submit">로그인</Button>
      </form>
    </main>
  );
}
