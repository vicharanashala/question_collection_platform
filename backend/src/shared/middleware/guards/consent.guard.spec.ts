import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UserRole } from "../../classes/enums";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { SKIP_CONSENT_CHECK_KEY } from "../decorators/skip-consent-check.decorator";
import { IS_SKIP_JWT_KEY } from "../../../modules/auth/decorators/skip-jwt-auth.decorator";
import { ConsentGuard } from "./consent.guard";

function makeContext(user?: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe("ConsentGuard", () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  let guard: ConsentGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    guard = new ConsentGuard(reflector);
  });

  it("blocks public users whose consentGiven is false with 403 CONSENT_REQUIRED", () => {
    const ctx = makeContext({
      id: "u1",
      role: UserRole.USER,
      consentGiven: false,
    });

    try {
      guard.canActivate(ctx);
      fail("Expected ForbiddenException");
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const response = (err as ForbiddenException).getResponse() as Record<
        string,
        unknown
      >;
      expect(response.code).toBe("CONSENT_REQUIRED");
      expect(response.statusCode).toBe(403);
    }
  });

  it("allows public users whose consentGiven is true", () => {
    const ctx = makeContext({
      id: "u1",
      role: UserRole.USER,
      consentGiven: true,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("allows staff roles regardless of consentGiven", () => {
    for (const role of [
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.CURATOR,
      UserRole.FINANCE,
      UserRole.DISTRIBUTOR,
    ]) {
      const ctx = makeContext({ id: "staff-1", role, consentGiven: false });
      expect(guard.canActivate(ctx)).toBe(true);
    }
  });

  it("allows routes decorated with @SkipConsentCheck()", () => {
    (reflector.getAllAndOverride as jest.Mock).mockImplementation(
      (key: string) => key === SKIP_CONSENT_CHECK_KEY,
    );
    const ctx = makeContext({
      id: "u1",
      role: UserRole.USER,
      consentGiven: false,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("allows @Public() and @SkipJwtAuth() routes", () => {
    (reflector.getAllAndOverride as jest.Mock).mockImplementation(
      (key: string) => key === IS_PUBLIC_KEY,
    );
    expect(
      guard.canActivate(
        makeContext({ id: "u1", role: UserRole.USER, consentGiven: false }),
      ),
    ).toBe(true);

    (reflector.getAllAndOverride as jest.Mock).mockImplementation(
      (key: string) => key === IS_SKIP_JWT_KEY,
    );
    expect(
      guard.canActivate(
        makeContext({ id: "u1", role: UserRole.USER, consentGiven: false }),
      ),
    ).toBe(true);
  });
});
