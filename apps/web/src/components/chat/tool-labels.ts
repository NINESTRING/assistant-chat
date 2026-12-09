// 대화 패널에서 Tool이 도는 동안 보이는 한 줄. 이름은 apps/api의 `*.tools.ts`의 `name`과 같다(테스트가 맞춰 본다).
// 문구는 모두 "… 중"으로 끝난다: 끝나면 "… 완료", 실패하면 "… 실패", 끝나지 않은 채 답변이 멈추면 "… 중단"으로 바꿔 보인다.
export const TOOL_LABELS: Record<string, string> = {
  'write-diary': '일기 작성 중',
  'search-diary': '일기 검색 중',
  'update-diary-entry': '일기 수정 중',
  'delete-diary-entry': '일기 삭제 중',
  'import-transactions': '거래 내역 가져오기 중',
  'search-transactions': '거래 내역 검색 중',
  'update-transaction': '거래 수정 중',
  'delete-transaction': '거래 삭제 중',
  'summarize-spending': '지출 요약 조회 중',
  'compare-months': '월별 지출 비교 중',
  'list-recurring': '정기 결제 조회 중',
  'set-merchant-category': '가맹점 분류 변경 중',
  'log-workout': '운동 기록 중',
  'list-workouts': '운동 기록 조회 중',
  'summarize-workouts': '운동 요약 조회 중',
  'personal-records': '개인 기록 조회 중',
  'update-workout': '운동 기록 수정 중',
  'delete-workout': '운동 기록 삭제 중',
  'add-schedule': '일정 추가 중',
  'list-schedules': '일정 조회 중',
  'update-schedule': '일정 수정 중',
  'delete-schedule': '일정 삭제 중',
};

const UNKNOWN = '작업 중';

/** 도는 동안의 문구. 모르는 이름은 `작업 중`. */
export function toolLabel(name: string): string {
  return Object.hasOwn(TOOL_LABELS, name) ? TOOL_LABELS[name] : UNKNOWN;
}

export function toolDoneLabel(name: string): string {
  return toolLabel(name).replace(/ 중$/, ' 완료');
}

export function toolFailedLabel(name: string): string {
  return toolLabel(name).replace(/ 중$/, ' 실패');
}

export function toolStoppedLabel(name: string): string {
  return toolLabel(name).replace(/ 중$/, ' 중단');
}
