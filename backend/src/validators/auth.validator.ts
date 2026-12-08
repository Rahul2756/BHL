export interface LoginValidationResult {
  isValid: boolean;
  error?: string;
  identifier?: string;
  password?: string;
}

export function validateLoginInput(body: any): LoginValidationResult {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body must be a JSON object.' };
  }

  const rawIdentifier = body.usernameOrEmail ?? body.email ?? body.username;
  if (typeof rawIdentifier !== 'string' || rawIdentifier.trim().length < 3) {
    return { isValid: false, error: 'Please enter a valid username or email address.' };
  }

  if (typeof body.password !== 'string' || body.password.length === 0) {
    return { isValid: false, error: 'Password is required.' };
  }

  return {
    isValid: true,
    identifier: rawIdentifier.trim().toLowerCase(),
    password: body.password,
  };
}
