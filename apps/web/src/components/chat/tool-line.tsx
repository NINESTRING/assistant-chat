import { CheckIcon, CircleSlashIcon, LoaderCircleIcon, XIcon } from 'lucide-react';
import type { ChatMessage } from './history';
import { TOOL_NO_RESULT } from './history';
import { toolDoneLabel, toolFailedLabel, toolLabel, toolStoppedLabel } from './tool-labels';

type ToolState = Extract<ChatMessage['parts'][number], { toolCallId: string }>['state'];

/**
 * Tool 호출 하나를 한 줄로: 도는 동안 "… 중", 끝나면 "… 완료", 실패하면 "… 실패". 답변이 끝났는데 결과가 없으면(멈춤,
 * 끊김) "… 중단": 끝난 답변에서 도는 표시가 남지 않게 한다. Tool의 입력과 출력은 보이지 않는다.
 */
export function ToolLine({
  name,
  state,
  errorText,
  answering,
}: {
  name: string;
  state: ToolState;
  errorText?: string;
  /** 이 Tool이 든 답변이 아직 오는 중인가 */
  answering: boolean;
}) {
  let icon = <LoaderCircleIcon className="animate-spin" aria-hidden />;
  let label = toolLabel(name);
  if (state === 'output-available') {
    icon = <CheckIcon aria-hidden />;
    label = toolDoneLabel(name);
  } else if (state === 'output-error' && errorText === TOOL_NO_RESULT) {
    icon = <CircleSlashIcon aria-hidden />;
    label = toolStoppedLabel(name);
  } else if (state === 'output-error' || state === 'output-denied') {
    icon = <XIcon aria-hidden />;
    label = toolFailedLabel(name);
  } else if (!answering) {
    icon = <CircleSlashIcon aria-hidden />;
    label = toolStoppedLabel(name);
  }
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0">
      {icon}
      <span>{label}</span>
    </p>
  );
}
