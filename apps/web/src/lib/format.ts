const won = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

export function formatWon(amount: number): string {
  return `${won.format(amount)}원`;
}

export function formatDistance(meters: number): string {
  return `${(meters / 1000).toFixed(1)}km`;
}

/** 부호를 항상 보인다. 비율은 API의 difference와 baseTotal로만 만들고, 기준이 0 이하면 뺀다. */
export function formatDelta(difference: number, baseTotal: number): string {
  if (difference === 0) return '0원';
  const sign = difference > 0 ? '+' : '-';
  const amount = `${sign}${formatWon(Math.abs(difference))}`;
  if (baseTotal <= 0) return amount;
  const percent = Math.round(Math.abs(difference) / baseTotal * 100);
  return `${amount} (${sign}${percent}%)`;
}
