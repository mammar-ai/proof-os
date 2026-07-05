import * as jwt from 'jsonwebtoken';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { SupabaseAuthGuard } from './supabase-auth.guard';

const SECRET = 'test-secret-at-least-32-characters-long';

function contextWithHeader(authorization?: string): ExecutionContext {
  // getRequest() must return the SAME object on every call, matching real
  // Nest behavior (one request object per HTTP request) — a fresh literal
  // per call would silently drop the guard's `request.user = ...` mutation.
  const request = { headers: { authorization } };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('SupabaseAuthGuard', () => {
  const originalSecret = process.env.SUPABASE_JWT_SECRET;

  beforeEach(() => {
    process.env.SUPABASE_JWT_SECRET = SECRET;
  });

  afterEach(() => {
    process.env.SUPABASE_JWT_SECRET = originalSecret;
  });

  it('accepts a validly signed token and attaches the user', () => {
    const token = jwt.sign({ sub: 'user-123', email: 'a@example.com', role: 'authenticated' }, SECRET);
    const ctx = contextWithHeader(`Bearer ${token}`);
    const guard = new SupabaseAuthGuard();

    expect(guard.canActivate(ctx)).toBe(true);
    const request = ctx.switchToHttp().getRequest();
    expect(request.user).toEqual({ id: 'user-123', email: 'a@example.com', role: 'authenticated' });
  });

  it('rejects a missing authorization header', () => {
    const ctx = contextWithHeader(undefined);
    const guard = new SupabaseAuthGuard();
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a token signed with the wrong secret', () => {
    const token = jwt.sign({ sub: 'user-123' }, 'wrong-secret-at-least-32-characters');
    const ctx = contextWithHeader(`Bearer ${token}`);
    const guard = new SupabaseAuthGuard();
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
