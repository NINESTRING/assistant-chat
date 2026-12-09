import { errorLabel } from './error-label';
import type { Session } from './session-cookie';

const REUSE_MS = 30_000;

interface Entry {
  promise: Promise<Session | null>;
  /** 결과가 나온 뒤 재사용을 멈출 시각(ms). 진행 중이면 undefined */
  reuseUntil?: number;
}

// 프로세스 메모리의 단일 실행 맵. proxy는 Node 런타임에서 한 프로세스 안에 돌고(next start), 모듈은 한 번 불러와
// 요청 사이에 유지된다. 인스턴스를 여러 개 띄우면 인스턴스마다 따로 갱신한다.
// 키는 리프레시 토큰이다: 메모리에만 있고 기록하지 않는다.
const inFlight = new Map<string, Entry>();

/**
 * 같은 `refreshToken`에 대한 동시 호출은 `refresher`를 한 번만 부르고, 결과를 30초간 재사용한다. 리프레시 토큰을
 * 회전시키는 IdP에서 같은 옛 쿠키를 든 동시 요청이 서로의 새 토큰을 무효로 만들지 않게 하려는 것이다.
 * 실패하면 null이고 저장하지 않아서 다음 호출은 다시 시도한다.
 */
export async function refreshSession(
  session: Session,
  refresher: (refreshToken: string) => Promise<Session>,
): Promise<Session | null> {
  const now = Date.now();
  for (const [key, entry] of inFlight) {
    if (entry.reuseUntil !== undefined && entry.reuseUntil <= now) inFlight.delete(key);
  }

  const key = session.refreshToken;
  const existing = inFlight.get(key);
  if (existing) return existing.promise;

  let started: Promise<Session>;
  try {
    started = refresher(key);
  } catch (error) {
    started = Promise.reject(error);
  }
  const entry: Entry = {
    promise: started.then(
      (refreshed) => {
        entry.reuseUntil = Date.now() + REUSE_MS;
        return refreshed;
      },
      (error: unknown) => {
        inFlight.delete(key);
        // 토큰 엔드포인트의 응답 본문이 오류 문구에 들어 있을 수 있어 고정 문구와 오류 이름만 남긴다.
        console.error('세션 갱신 실패', errorLabel(error));
        return null;
      },
    ),
  };
  inFlight.set(key, entry);
  return entry.promise;
}
