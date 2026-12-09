import type { NextRequest } from 'next/server';
import { authDeps, handleLogin } from '@/lib/auth-routes';

export function GET(request: NextRequest) {
  return handleLogin(request, authDeps);
}
