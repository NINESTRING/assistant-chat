import { forward } from '@/lib/bff';

export function GET(request: Request) {
  return forward(request, '/conversations');
}

export function POST(request: Request) {
  return forward(request, '/conversations');
}
