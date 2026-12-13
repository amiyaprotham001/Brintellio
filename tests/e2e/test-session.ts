export function mockSessionCookie() {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: "00000000-0000-4000-8000-000000000031",
    aud: "authenticated",
    role: "authenticated",
    email: "responsive@example.test",
    email_confirmed_at: new Date(now * 1000).toISOString(),
    user_metadata: { full_name: "Responsive Test" },
    app_metadata: { provider: "email", providers: ["email"] },
    created_at: new Date(now * 1000).toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const accessToken = `${encode({ alg: "none", typ: "JWT" })}.${encode({ sub: user.id, aud: "authenticated", role: "authenticated", exp: now + 3600 })}.e2e`;
  return `base64-${encode({ access_token: accessToken, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "e2e-refresh-token", user })}`;
}
