import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { isAnveshanEnabled } from '../../../config/environment';

/**
 * Blocks access to Anveshan-only endpoints when IS_ENABLED_ANVESHAN is false.
 */
@Injectable()
export class AnveshanEnabledGuard implements CanActivate {
  canActivate(): boolean {
    if (!isAnveshanEnabled()) {
      throw new NotFoundException('Endpoint not available');
    }
    return true;
  }
}
