/** 데이터가 없을 때의 문구. 서버·클라이언트 어디서나 쓴다. */
export function Empty({ message = '기록이 없습니다' }: { message?: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{message}</p>;
}
