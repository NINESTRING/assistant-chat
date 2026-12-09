import { Button } from '@/components/ui/button';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">assistant-chat</h1>
      {error !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          로그인하지 못했습니다. 다시 시도해 주세요.
        </p>
      )}
      {/* 링크가 아니라 폼: Route Handler로 가는 전체 이동이라 클라이언트 라우팅이나 프리페치가 끼지 않는다. */}
      <form action="/auth/login" method="get">
        <Button type="submit">로그인</Button>
      </form>
    </main>
  );
}
