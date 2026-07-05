import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import type { SupabaseService } from '../supabase/supabase.service';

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

function fakeSupabaseService(
  getUser: (token: string) => Promise<{ data: { user: unknown }; error: unknown }>,
): SupabaseService {
  return { client: { auth: { getUser } } } as unknown as SupabaseService;
}

describe('SupabaseAuthGuard', () => {
  it('accepts a token Supabase reports as valid and attaches the user', async () => {
    const supabase = fakeSupabaseService(async (token) => {
      expect(token).toBe('good-token');
      return {
        data: { user: { id: 'user-123', email: 'a@example.com', role: 'authenticated' } },
        error: null,
      };
    });
    const guard = new SupabaseAuthGuard(supabase);
    const ctx = contextWithHeader('Bearer good-token');

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    const request = ctx.switchToHttp().getRequest();
    expect(request.user).toEqual({ id: 'user-123', email: 'a@example.com', role: 'authenticated' });
  });

  it('rejects a missing authorization header', async () => {
    const supabase = fakeSupabaseService(async () => ({ data: { user: null }, error: null }));
    const guard = new SupabaseAuthGuard(supabase);
    const ctx = contextWithHeader(undefined);
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a token Supabase reports as invalid or expired', async () => {
    const supabase = fakeSupabaseService(async () => ({
      data: { user: null },
      error: { message: 'invalid' },
    }));
    const guard = new SupabaseAuthGuard(supabase);
    const ctx = contextWithHeader('Bearer bad-token');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });
});
