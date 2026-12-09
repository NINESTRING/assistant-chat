import { describe, expect, it } from 'vitest';
import { formatDelta, formatDistance, formatWon } from './format';

describe('formatWon', () => {
  it('천 단위 구분과 음수를 그대로 보인다', () => {
    expect(formatWon(12300)).toBe('12,300원');
    expect(formatWon(-4500)).toBe('-4,500원');
    expect(formatWon(0)).toBe('0원');
    expect(formatWon(1234567)).toBe('1,234,567원');
  });
});

describe('formatDistance', () => {
  it('소수점 한 자리 km로 보인다', () => {
    expect(formatDistance(5000)).toBe('5.0km');
    expect(formatDistance(0)).toBe('0.0km');
    expect(formatDistance(21097)).toBe('21.1km');
  });
});

describe('formatDelta', () => {
  it('부호와 비율을 보인다', () => {
    expect(formatDelta(4500, 37000)).toBe('+4,500원 (+12%)');
    expect(formatDelta(-15500, 37000)).toBe('-15,500원 (-42%)');
  });
  it('0이면 부호 없이 0원', () => {
    expect(formatDelta(0, 37000)).toBe('0원');
    expect(formatDelta(0, 0)).toBe('0원');
  });
  it('기준이 0 이하면 비율을 생략한다', () => {
    expect(formatDelta(4500, 0)).toBe('+4,500원');
    expect(formatDelta(-4500, -100)).toBe('-4,500원');
  });
  it('비율은 정수로 반올림한다', () => {
    expect(formatDelta(1, 3)).toBe('+1원 (+33%)');
    expect(formatDelta(-2, 3)).toBe('-2원 (-67%)');
  });
});
