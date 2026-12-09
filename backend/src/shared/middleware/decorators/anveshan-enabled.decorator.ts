import { UseGuards } from '@nestjs/common';
import { AnveshanEnabledGuard } from '../guards/anveshan-enabled.guard';

/**
 * Marks a controller or route as available only when IS_ENABLED_ANVESHAN=true.
 */
export const RequireAnveshanEnabled = () => UseGuards(AnveshanEnabledGuard);
