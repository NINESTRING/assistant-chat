export const NAV_ITEMS = [
  { href: '/', label: '홈' },
  { href: '/spending', label: '지출' },
  { href: '/diary', label: '일기' },
  { href: '/workouts', label: '운동' },
  { href: '/schedules', label: '일정' },
] as const;

/** 홈(`/`)은 정확히 그 경로만, 나머지는 경로 조각 단위의 접두어로 본다(`/spendingx`는 `/spending`이 아니다). */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
