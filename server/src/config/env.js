const required = (name, fallback) => {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const isTest = process.env.NODE_ENV === 'test';

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest,
  port: Number(process.env.PORT ?? 5000),
  clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  mongoUri: required('MONGODB_URI', isTest ? 'mongodb://unused' : undefined),
  jwtSecret: required('JWT_SECRET', isTest ? 'test-secret' : undefined),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  extractorUrl: process.env.EXTRACTOR_URL ?? 'http://localhost:8001',
  auditorUrl: process.env.AUDITOR_URL ?? 'http://localhost:8002',
  serviceApiKey: process.env.SERVICE_API_KEY ?? '',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 90000),
};
