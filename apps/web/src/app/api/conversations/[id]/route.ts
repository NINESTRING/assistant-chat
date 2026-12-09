import { forwardConversation } from '@/lib/bff';

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return forwardConversation(request, params);
}

export function DELETE(request: Request, { params }: Context) {
  return forwardConversation(request, params);
}
