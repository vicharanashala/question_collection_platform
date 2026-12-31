const DEFAULT_ANVESHAN_URL = 'https://anveshan.annam.ai/'

const appEnv = import.meta.env.VITE_APP_ENV || 'development'
const isProduction = appEnv === 'production'
const isStaging = appEnv === 'staging'

/**
 * Centralized runtime environment configuration.
 * All Vite environment variables are read and normalized here.
 */
export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  appEnv,
  isDev: import.meta.env.DEV,
  isProd: import.meta.env.PROD,
  isProductionBuild: isProduction,
  isStagingBuild: isStaging,
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL,
  anveshanPlatformUrl:
    (isProduction
      ? import.meta.env.VITE_ANVESHAN_URL
      : import.meta.env.VITE_ANVESHAN_URL_STAGING) || DEFAULT_ANVESHAN_URL,
  takePhotoEnabled: !isProduction,
} as const

export type AppEnvConfig = typeof env
