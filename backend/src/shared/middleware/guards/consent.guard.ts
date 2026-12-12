import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { SKIP_CONSENT_CHECK_KEY } from "../decorators/skip-consent-check.decorator";
import { IS_SKIP_JWT_KEY } from "../../../modules/auth/decorators/skip-jwt-auth.decorator";
import { UserRole } from "../../classes/enums";

interface RequestWithUser {
  user?: {
    id: string;
    role: string;
    consentGiven?: boolean;
  };
}

/**
 * Global guard (runs right after JwtAuthGuard) that blocks authenticated public
 * users (`role === 'user'`) from using the application until `consentGiven` is true.
 *
 * When a new Terms of Service or Privacy Policy requiring re-consent is published,
 * public users' `consentGiven` is reset to `false`, stalling API access with
 * HTTP 403 (`CONSENT_REQUIRED`) until they accept via POST /legal-documents/accept.
 */
@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const isSkipJwt = this.reflector.getAllAndOverride<boolean>(
      IS_SKIP_JWT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isSkipJwt) return true;

    const isSkipConsent = this.reflector.getAllAndOverride<boolean>(
      SKIP_CONSENT_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isSkipConsent) return true;

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const user = req?.user;
    if (!user) return true;

    // Staff roles operate the admin/CMS portal and are not subject to public re-consent gating.
    if (user.role !== UserRole.USER) return true;

    if (user.consentGiven !== true) {
      throw new ForbiddenException({
        statusCode: 403,
        error: "Forbidden",
        code: "CONSENT_REQUIRED",
        message:
          "Please review and accept the updated Terms of Service and Privacy Policy to continue using AnnaDatha.",
      });
    }

    return true;
  }
}
