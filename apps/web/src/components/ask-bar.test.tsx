// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { AskBar } from './ask-bar';

const startWith = vi.fn<(text: string) => boolean>(() => true);
vi.mock('./chat/chat-context', () => ({ useChatPanel: () => ({ startWith }) }));

afterEach(() => {
  cleanup();
  startWith.mockReset();
  startWith.mockImplementation(() => true);
});

test('AskBar는 앞뒤 공백을 뺀 글로 startWith를 부르고 입력을 비운다', async () => {
  render(<AskBar />);
  const input = screen.getByPlaceholderText('비서에게 묻기…');
  expect(input.getAttribute('maxlength')).toBe('30000');
  await userEvent.type(input, '  이번 달 지출은?  {Enter}');
  expect(startWith).toHaveBeenCalledExactlyOnceWith('이번 달 지출은?');
  expect((input as HTMLInputElement).value).toBe('');
});

test('AskBar는 보내기 버튼으로도 제출한다', async () => {
  render(<AskBar />);
  await userEvent.type(screen.getByPlaceholderText('비서에게 묻기…'), '안녕');
  await userEvent.click(screen.getByRole('button', { name: '보내기' }));
  expect(startWith).toHaveBeenCalledExactlyOnceWith('안녕');
});

test('AskBar는 빈 글이나 공백만 있으면 아무것도 하지 않는다', async () => {
  render(<AskBar />);
  const input = screen.getByPlaceholderText('비서에게 묻기…');
  await userEvent.click(screen.getByRole('button', { name: '보내기' }));
  await userEvent.type(input, '   {Enter}');
  expect(startWith).not.toHaveBeenCalled();
  expect((input as HTMLInputElement).value).toBe('   ');
});

test('답변 중이라 새 대화를 시작하지 못하면 쓴 글을 남긴다', async () => {
  startWith.mockImplementation(() => false);
  render(<AskBar />);
  const input = screen.getByPlaceholderText('비서에게 묻기…');
  await userEvent.type(input, '다음 질문{Enter}');
  expect(startWith).toHaveBeenCalledExactlyOnceWith('다음 질문');
  expect((input as HTMLInputElement).value).toBe('다음 질문');
});

test('AskBar는 여러 줄 입력칸이고 붙여 넣은 줄바꿈을 그대로 보낸다', async () => {
  render(<AskBar />);
  const input = screen.getByRole('textbox', { name: '비서에게 묻기' });
  expect(input.tagName).toBe('TEXTAREA');
  await userEvent.click(input);
  await userEvent.paste('a\nb');
  await userEvent.click(screen.getByRole('button', { name: '보내기' }));
  expect(startWith).toHaveBeenCalledExactlyOnceWith('a\nb');
});

test('AskBar는 Shift+Enter로 줄을 바꾸고 Enter로 보낸다', async () => {
  render(<AskBar />);
  const input = screen.getByRole('textbox', { name: '비서에게 묻기' });
  await userEvent.type(input, 'a{Shift>}{Enter}{/Shift}b');
  expect(startWith).not.toHaveBeenCalled();
  expect((input as HTMLTextAreaElement).value).toBe('a\nb');
  await userEvent.type(input, '{Enter}');
  expect(startWith).toHaveBeenCalledExactlyOnceWith('a\nb');
  expect((input as HTMLTextAreaElement).value).toBe('');
});

test('AskBar는 한글 조합 중의 Enter로 보내지 않는다', async () => {
  render(<AskBar />);
  const input = screen.getByRole('textbox', { name: '비서에게 묻기' });
  await userEvent.type(input, '안녕');
  fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 229 });
  expect(startWith).not.toHaveBeenCalled();
  expect((input as HTMLTextAreaElement).value).toBe('안녕');
});
