import { forward } from '@/lib/bff';

// `month`는 쿼리 그대로 넘긴다. 형식 검사는 API가 한다.
export function GET(request: Request) {
  return forward(request, '/prompts/analyze-month');
}
