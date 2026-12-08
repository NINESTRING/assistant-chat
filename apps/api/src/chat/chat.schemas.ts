import { z } from 'zod';

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).default('새 대화'),
});
export type CreateConversationDto = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z.object({
  // The tutorial's 4,000 is too few: the app sends 30,000-character texts (a pasted statement) as one message.
  text: z.string().trim().min(1).max(30_000),
});
export type SendMessageDto = z.infer<typeof sendMessageSchema>;
