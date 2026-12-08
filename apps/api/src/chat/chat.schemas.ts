import { z } from 'zod';

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).default('새 대화'),
});
export type CreateConversationDto = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z.object({
  // The tutorial's 4,000 is too few: the app sends 30,000-character texts (a pasted statement) as one message.
  text: z
    .string()
    .trim()
    .min(1)
    .max(30_000)
    // PostgreSQL's jsonb refuses NUL: such a turn could never be saved, so it is refused before the model is called.
    .refine((text) => !text.includes('\u0000'), { message: '메시지에 사용할 수 없는 문자(NUL)가 들어 있습니다' }),
});
export type SendMessageDto = z.infer<typeof sendMessageSchema>;
