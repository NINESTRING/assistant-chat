import type { NextRequest } from 'next/server';
import { authDeps, handleCallback } from '@/lib/auth-routes';

export function GET(request: NextRequest) {
  return handleCallback(request, authDeps);
}
