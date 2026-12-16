function readString(
  environment: Record<string, unknown>,
  key: string,
  fallback: string,
) {
  const value = environment[key] ?? fallback;
  if (typeof value !== 'string') {
    throw new Error(`${key} must be a string`);
  }
  return value.trim();
}

export function validateEnvironment(environment: Record<string, unknown>) {
  const port = Number(readString(environment, 'PORT', '3000'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const origins = readString(
    environment,
    'FRONTEND_ORIGIN',
    'http://localhost:4321,http://127.0.0.1:4321',
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (!origins.length) {
    throw new Error('FRONTEND_ORIGIN must contain at least one HTTP origin');
  }
  for (const origin of origins) {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error('FRONTEND_ORIGIN must contain HTTP origins without paths');
    }
  }

  return {
    ...environment,
    PORT: port,
    HOST: readString(environment, 'HOST', '127.0.0.1') || '127.0.0.1',
    FRONTEND_ORIGINS: origins,
  };
}
