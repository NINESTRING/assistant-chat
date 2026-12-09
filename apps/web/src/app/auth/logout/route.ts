import type { NextRequest } from 'next/server';
import { authDeps, handleLogout } from '@/lib/auth-routes';

export function POST(request: NextRequest) {
  return handleLogout(request, authDeps);
}
