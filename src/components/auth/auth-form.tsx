"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { z } from "zod";
import { requestPasswordReset, resendVerification, signIn, signUp, updatePassword, type AuthActionResult } from "@/app/(auth)/actions";
import { FormSuccess, FormSubmitButton } from "@/components/ui/form-feedback";
import { Input } from "@/components/ui/input";
import { emailOnlySchema, passwordUpdateSchema, signInSchema, signUpSchema } from "@/lib/auth/schemas";

type AuthFormKind = "login" | "register" | "verify" | "forgot" | "reset";
type AuthFormValues = { name: string; email: string; password: string; confirmPassword: string };

function authSchema(kind: AuthFormKind) {
  return z.object({
    name: kind === "register" ? signUpSchema.shape.name : z.string(),
    email: kind === "reset" ? z.string() : emailOnlySchema.shape.email,
    password: kind === "login" ? signInSchema.shape.password : kind === "register" ? signUpSchema.shape.password : kind === "reset" ? passwordUpdateSchema.shape.password : z.string(),
    confirmPassword: z.string(),
  }).superRefine((values, context) => {
    if ((kind === "register" || kind === "reset") && values.password !== values.confirmPassword) {
      context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
    }
  });
}

function Field({ id, label, hint, error, registration, disabled = false, onValueChange, type = "text", autoComplete }: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  registration: UseFormRegisterReturn;
  disabled?: boolean;
  onValueChange?: () => void;
  type?: string;
  autoComplete?: string;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input
        {...registration}
        id={id}
        type={type}
        autoComplete={autoComplete}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={[hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}
        maxLength={type === "email" ? 254 : 100}
        onChange={(event) => { void registration.onChange(event); onValueChange?.(); }}
      />
      {hint && <p id={hintId} className="text-xs leading-5 text-muted-foreground">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

function PasswordField({ id, label, hint, error, registration, disabled = false, onValueChange, autoComplete }: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  registration: UseFormRegisterReturn;
  disabled?: boolean;
  onValueChange?: () => void;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <Input
          {...registration}
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={[hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}
          maxLength={128}
          onChange={(event) => { void registration.onChange(event); onValueChange?.(); }}
          className="pr-12"
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
      </div>
      {hint && <p id={hintId} className="text-xs leading-5 text-muted-foreground">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

const submitLabels: Record<AuthFormKind, { idle: string; loading: string }> = {
  login: { idle: "Sign in", loading: "Signing in..." },
  register: { idle: "Create account", loading: "Creating account..." },
  verify: { idle: "Resend verification email", loading: "Requesting link..." },
  forgot: { idle: "Send reset link", loading: "Requesting link..." },
  reset: { idle: "Update password", loading: "Updating password..." },
};

export function AuthForm({ kind, nextPath = "/app" }: { kind: AuthFormKind; nextPath?: string }) {
  const [feedback, setFeedback] = useState<AuthActionResult>({});
  const form = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema(kind)),
    mode: "onBlur",
    defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
  });
  const errorFor = (field: keyof AuthFormValues) => form.formState.errors[field]?.message;
  const clearFeedback = () => setFeedback({});
  const submitting = form.formState.isSubmitting;
  const nameValue = form.watch("name");

  async function onSubmit(values: AuthFormValues) {
    setFeedback({});
    let result: AuthActionResult;
    try {
      if (kind === "login") result = await signIn({ email: values.email, password: values.password }, nextPath);
      else if (kind === "register") result = await signUp({ name: values.name, email: values.email, password: values.password }, nextPath);
      else if (kind === "verify") result = await resendVerification({ email: values.email });
      else if (kind === "forgot") result = await requestPasswordReset({ email: values.email });
      else result = await updatePassword({ password: values.password });
    } catch {
      result = { error: "Authentication could not be completed. Please try again." };
    }
    setFeedback(result);
    if (kind === "reset" && result.success) {
      form.resetField("password");
      form.resetField("confirmPassword");
    }
  }

  const { idle, loading } = submitLabels[kind];
  const complete = kind === "reset" && Boolean(feedback.success);

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
      {kind === "register" && <Field id="auth-name" label="Your name" hint={`${nameValue.length}/100 characters. Use 2–100 characters.`} autoComplete="name" registration={form.register("name")} error={errorFor("name")} disabled={submitting} onValueChange={clearFeedback} />}
      {kind !== "reset" && <Field id="auth-email" label="Email address" type="email" autoComplete="email" registration={form.register("email")} error={errorFor("email")} disabled={submitting} onValueChange={clearFeedback} />}

      {(kind === "login" || kind === "register" || kind === "reset") && (
        <PasswordField
          id="auth-password"
          label={kind === "reset" ? "New password" : "Password"}
          hint={(kind === "register" || kind === "reset") ? "Use at least 8 characters." : undefined}
          autoComplete={kind === "login" ? "current-password" : kind === "register" ? "new-password" : "new-password"}
          registration={form.register("password")}
          error={errorFor("password")}
          disabled={submitting}
          onValueChange={clearFeedback}
        />
      )}

      {(kind === "register" || kind === "reset") && (
        <PasswordField
          id="auth-confirm-password"
          label="Confirm password"
          autoComplete="new-password"
          registration={form.register("confirmPassword")}
          error={errorFor("confirmPassword")}
          disabled={submitting}
          onValueChange={clearFeedback}
        />
      )}

      {kind === "login" && <div className="-mt-2 flex justify-end"><Link href="/forgot-password" className="rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">Forgot password?</Link></div>}
      {feedback.error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm leading-5 text-destructive">{feedback.error}</p>}
      {feedback.success && <FormSuccess className="rounded-md border border-success/25 bg-success/5 px-3 py-2.5 leading-5">{feedback.success}</FormSuccess>}
      {feedback.success && kind === "register" && <Link href="/verify-email" className="inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline">Go to email verification</Link>}
      {feedback.success && kind === "reset" && <Link href="/app" className="inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline">Continue to workspace</Link>}

      <FormSubmitButton className="w-full" isLoading={form.formState.isSubmitting} loadingText={loading} disabled={complete}>
        {idle}
      </FormSubmitButton>

      {(kind === "login" || kind === "register") && (
        <p className="pt-1 text-center text-sm text-muted-foreground">
          {kind === "login" ? "New to Brintellio? " : "Already have an account? "}
          <Link href={kind === "login" ? `/register${nextPath === "/app" ? "" : `?next=${encodeURIComponent(nextPath)}`}` : `/login${nextPath === "/app" ? "" : `?next=${encodeURIComponent(nextPath)}`}`} className="font-medium text-primary underline-offset-4 hover:underline">
            {kind === "login" ? "Create an account" : "Sign in"}
          </Link>
        </p>
      )}
      {(kind === "verify" || kind === "forgot" || kind === "reset") && (
        <p className="pt-1 text-center text-sm"><Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">Return to sign in</Link></p>
      )}
    </form>
  );
}
