import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role: string;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers['authorization'];

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice('Bearer '.length);

    // Supabase issues per-project asymmetric (ES256) JWTs -- there is no
    // shared HS256 secret to verify locally the way a plain jsonwebtoken
    // .verify(token, SUPABASE_JWT_SECRET) call assumes (that was this
    // guard's original implementation, and it silently rejected every real
    // Supabase-issued token; the bug went unnoticed because the only test
    // covering it fabricated its own HS256 token instead of using a real
    // one -- see apps/api/test/users.e2e-spec.ts). The correct approach,
    // matching apps/web's proxy.ts, is to ask Supabase Auth itself to
    // validate the token.
    const { data, error } = await this.supabase.client.auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user: AuthenticatedUser = {
      id: data.user.id,
      email: data.user.email,
      role: data.user.role ?? 'authenticated',
    };
    request.user = user;
    return true;
  }
}
