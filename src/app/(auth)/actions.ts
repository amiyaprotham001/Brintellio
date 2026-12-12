"use server";

import { redirect } from "next/navigation";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { emailOnlySchema, passwordUpdateSchema, profileUpdateSchema, signInSchema, signUpSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient, getAuthCallbackUrl } from "@/lib/supabase/server";

export type AuthActionResult = { error?: string; success?: string };

const unavailableMessage = "Authentication is not configured for this deployment. Add the public Supabase URL and anon key to enable accounts.";
const serviceError = "Authentication could not be completed. Please try again.";

export async function signIn(values: unknown, nextPath?: string): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return { error: "Check your email and password, then try again." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      if (error.code === "email_not_confirmed") return { error: "Verify your email using the link we sent before signing in." };
      return { error: "Email or password is incorrect. Check your details and try again." };
    }
  } catch {
    return { error: serviceError };
  }

  redirect(getSafeNextPath(nextPath));
}

export async function signOut(): Promise<AuthActionResult> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { error } = await supabase.auth.signOut();
    if (error) return { error: "You could not be signed out. Please try again." };
  } catch {
    return { error: serviceError };
  }

  redirect("/login?notice=signed-out");
}

export async function signUp(values: unknown, nextPath?: string): Promise<AuthActionResult> {
  const parsed = signUpSchema.safeParse(values);
  if (!parsed.success) return { error: "Check the details and password requirements, then try again." };

  const emailRedirectTo = getAuthCallbackUrl(getSafeNextPath(nextPath));
  if (!emailRedirectTo) return { error: "Email verification needs a valid server-side APP_BASE_URL configuration." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: { emailRedirectTo, data: { full_name: parsed.data.name } },
    });
    if (error) return { error: "Account registration is temporarily unavailable. Please try again." };
    if (data.session) redirect(getSafeNextPath(nextPath));
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    return { error: serviceError };
  }

  return { success: "If registration is available for this address, a verification link will arrive by email. Check your inbox and spam folder." };
}

export async function resendVerification(values: unknown): Promise<AuthActionResult> {
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { error: "Enter a valid email address." };

  const emailRedirectTo = getAuthCallbackUrl("/app");
  if (!emailRedirectTo) return { error: "Email verification needs a valid server-side APP_BASE_URL configuration." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data.email, options: { emailRedirectTo } });
    if (error) return { error: "A verification link could not be requested. Please try again." };
  } catch {
    return { error: serviceError };
  }

  return { success: "If this address has a pending account, a new verification link will arrive shortly." };
}

export async function requestPasswordReset(values: unknown): Promise<AuthActionResult> {
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { error: "Enter a valid email address." };

  const redirectTo = getAuthCallbackUrl("/reset-password");
  if (!redirectTo) return { error: "Password reset needs a valid server-side APP_BASE_URL configuration." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });
    if (error) return { error: "A reset link could not be requested. Please try again." };
  } catch {
    return { error: serviceError };
  }

  return { success: "If an account matches this address, a password reset link will arrive shortly. Check your inbox and spam folder." };
}

export async function updatePassword(values: unknown): Promise<AuthActionResult> {
  const parsed = passwordUpdateSchema.safeParse(values);
  if (!parsed.success) return { error: "Use a password with at least 8 characters." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) return { error: "This reset link is invalid or expired. Request a new password reset link." };
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return { error: "The password could not be updated. Request a new reset link and try again." };
  } catch {
    return { error: serviceError };
  }

  return { success: "Your password has been updated. Continue to your workspace or sign out from your account menu." };
}

export async function updateAccountProfile(values: unknown): Promise<AuthActionResult> {
  const parsed = profileUpdateSchema.safeParse(values);
  if (!parsed.success) return { error: "Enter a name between 2 and 100 characters." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) return { error: "Sign in again before updating your profile." };
    const { error } = await supabase.auth.updateUser({ data: { full_name: parsed.data.fullName } });
    if (error) return { error: "Your profile could not be updated. Try again." };
  } catch {
    return { error: serviceError };
  }

  return { success: "Your profile was updated." };
}

export async function updateAccountPassword(values: unknown): Promise<AuthActionResult> {
  const parsed = passwordUpdateSchema.safeParse(values);
  if (!parsed.success) return { error: "Use a password between 8 and 128 characters." };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { error: unavailableMessage };
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user) return { error: "Sign in again before changing your password." };
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return { error: "Your password could not be changed. Try again." };
  } catch {
    return { error: serviceError };
  }

  return { success: "Your password was changed." };
}
