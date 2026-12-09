# assistant-chat

개인 비서의 대화 백엔드와 웹 앱을 담은 pnpm 모노레포다. `apps/api`(NestJS)는 Authentik 토큰을 검증하고, 대화를 저장하며, 모델이 지출·일기·운동·일정 Tool을 불러 답하게 한다. 같은 데이터를 대시보드용 GET 조회로도 내준다. `apps/web`(Next.js)은 그 데이터를 보기 전용 페이지로 보여 주고, 오른쪽 패널에서 비서와 대화하게 한다. 도메인 데이터는 `assistant-mcp`와 같은 DB를 쓴다.

## 로컬에서 띄우는 순서

1. `apps/api`: DB(Docker)를 띄우고 마이그레이션을 적용한 뒤 `pnpm --filter api start:dev`(포트 3000). 자세한 절차는 [apps/api/README.md](apps/api/README.md).
2. `apps/web`: Authentik 리다이렉트 주소와 `apps/web/.env.local`을 준비한 뒤 `pnpm --filter web dev`(포트 3001). 자세한 절차와 브라우저 스모크 테스트는 [apps/web/README.md](apps/web/README.md).
