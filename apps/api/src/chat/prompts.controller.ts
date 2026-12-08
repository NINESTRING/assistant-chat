import { Controller, Get, Query } from '@nestjs/common';
import { month } from '../spending/spending.tools.js';

/**
 * The text of assistant-mcp's `analyze-month` prompt (`analyzeMonth` in `spending/spending.tools.ts`), character
 * for character: the web app sends it as the user's message.
 */
export function analyzeMonthPrompt(month: string): string {
  return `${month} 지출을 분석해 줘. summarize-spending과 compare-months를 호출해서 나온 숫자만 쓰고, 직접 더하거나 추정하지 마. 순서대로: (1) 총지출과 전월 대비 증감, (2) 카테고리별 금액과 비중, (3) 전월보다 가장 많이 늘어난 카테고리 3개와 그 원인이 된 가맹점(search-transactions로 확인), (4) 지출이 큰 가맹점 5곳, (5) 다음 달에 줄일 수 있는 항목 한두 가지. 데이터가 없는 달이면 그렇다고만 말해 줘.`;
}

/** Ready-made messages, as assistant-mcp serves them as MCP prompts. Signed-in users only, as every route. */
@Controller('prompts')
export class PromptsController {
  @Get('analyze-month')
  analyzeMonth(@Query('month', { schema: month }) value: string) {
    return { text: analyzeMonthPrompt(value) };
  }
}
