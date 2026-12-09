// apps/api/src/spending/categories.ts의 사본(별도 패키지라 import하지 않는다). 두 목록이 같은지는
// search-params.test.ts가 API 파일을 읽어 확인한다.
export const CATEGORIES = [
  '식비',
  '카페·간식',
  '교통',
  '쇼핑',
  '생활',
  '주거·통신',
  '의료',
  '문화·여가',
  '교육',
  '구독',
  '여행',
  '기타',
] as const;

export type Category = (typeof CATEGORIES)[number];

export function isCategory(value: string | undefined): value is Category {
  return value !== undefined && (CATEGORIES as readonly string[]).includes(value);
}
