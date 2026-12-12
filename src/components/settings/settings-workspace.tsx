"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { Check, CircleAlert, Monitor, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { updateAccountPassword, updateAccountProfile } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { useShellAccountProfile, useUpdateShellAccountName } from "@/components/shell/application-shell";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { passwordUpdateSchema, profileUpdateSchema } from "@/lib/auth/schemas";

export type AccountProfile = { email: string | null; emailVerified: boolean; fullName: string };
type SectionStatus = "available" | "unavailable";

function settingsId(title: string) {
  return `settings-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function SettingsSection({ title, status, children, description }: { title: string; status: SectionStatus; children: ReactNode; description?: string }) {
  const titleId = `${settingsId(title)}-title`;
  return <section id={settingsId(title)} aria-labelledby={titleId} className="scroll-mt-6 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id={titleId} className="font-editorial text-xl">{title}</h2>{description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>}</div><span className={status === "available" ? "rounded-full border border-primary/25 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary" : "rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground"}>{status === "available" ? "Available" : "Not connected"}</span></div><div className="mt-4">{children}</div></section>;
}

const settingsSections = ["Profile", "Account", "Appearance", "Language and region", "Notifications", "Privacy", "Security", "Connected AI providers", "Usage and subscription", "Data export and deletion"];

function UnavailableMessage({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/20 px-3 py-3 text-sm leading-relaxed text-muted-foreground"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{children}</p>;
}

export function SettingsWorkspace({ initialProfile }: { initialProfile?: AccountProfile | null }) {
  const { theme, setTheme } = useTheme();
  const shellProfile = useShellAccountProfile();
  const updateShellAccountName = useUpdateShellAccountName();
  const profile = initialProfile === undefined ? shellProfile : initialProfile;
  const [fullName, setFullName] = useState(profile?.fullName ?? "");
  const [savedFullName, setSavedFullName] = useState(profile?.fullName ?? "");
  const [profileState, setProfileState] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [profileMessage, setProfileMessage] = useState("");
  const [appearanceMessage, setAppearanceMessage] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordConfirmationOpen, setPasswordConfirmationOpen] = useState(false);
  const profileSaveInFlight = useRef(false);
  const passwordSaveInFlight = useRef(false);
  const profileDirty = Boolean(profile && fullName.trim() !== savedFullName.trim());
  const selectedTheme = theme ?? "system";

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileSaveInFlight.current || profileState === "saving") return;
    const parsed = profileUpdateSchema.safeParse({ fullName });
    if (!parsed.success) {
      setProfileState("error");
      setProfileMessage(parsed.error.issues[0]?.message ?? "Enter a valid name.");
      return;
    }
    const normalizedName = parsed.data.fullName;
    profileSaveInFlight.current = true;
    setProfileState("saving");
    setProfileMessage("");
    try {
      const result = await updateAccountProfile({ fullName: normalizedName });
      setProfileState(result.error ? "error" : "success");
      setProfileMessage(result.error ?? result.success ?? "Profile saved.");
      if (!result.error) {
        setFullName(normalizedName);
        setSavedFullName(normalizedName);
        updateShellAccountName(normalizedName);
      }
    } catch {
      setProfileState("error");
      setProfileMessage("Your profile could not be saved. Try again.");
    } finally {
      profileSaveInFlight.current = false;
    }
  }

  function reviewPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passwordSaving) return;
    setPasswordError("");
    setPasswordMessage("");
    const parsed = passwordUpdateSchema.safeParse({ password: newPassword });
    if (!parsed.success) {
      setPasswordError("Use a password between 8 and 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The password confirmation does not match.");
      return;
    }
    setPasswordConfirmationOpen(true);
  }

  async function confirmPasswordChange() {
    if (passwordSaveInFlight.current || passwordSaving) return;
    passwordSaveInFlight.current = true;
    setPasswordSaving(true);
    setPasswordError("");
    try {
      const result = await updateAccountPassword({ password: newPassword });
      setPasswordConfirmationOpen(false);
      if (result.error) {
        setPasswordError(result.error);
        return;
      }
      setPasswordMessage(result.success ?? "Password changed.");
    } catch {
      setPasswordConfirmationOpen(false);
      setPasswordError("Your password could not be changed. Try again.");
    } finally {
      passwordSaveInFlight.current = false;
      setPasswordSaving(false);
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  function closePasswordConfirmation(open: boolean) {
    setPasswordConfirmationOpen(open);
    if (!open && !passwordSaving) {
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  function chooseTheme(value: "light" | "dark" | "system") {
    setTheme(value);
    setAppearanceMessage("Theme preference saved in this browser.");
  }

  const profileFieldInvalid = profileState === "error" && (profileMessage === "Enter at least 2 characters." || profileMessage === "Use 100 characters or fewer.");
  const passwordFieldInvalid = passwordError.startsWith("Use a password") || passwordError.includes("confirmation does not match");

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Account" title="Settings" description="Manage supported personal account settings. Each section shows whether it is connected to a real account service." />

    <nav aria-label="Settings sections" className="mt-6 rounded-xl border border-border bg-card p-3 shadow-soft"><ul className="flex flex-wrap gap-2">{settingsSections.map((title) => <li key={title}><Link href={`#${settingsId(title)}`} className="inline-flex min-h-[var(--control-height)] items-center rounded-md border border-border px-3 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</Link></li>)}</ul></nav>

    <div className="mt-7 grid gap-4 xl:grid-cols-2">
      <SettingsSection title="Profile" status="available" description="Your display name is stored in your authenticated Supabase profile.">
        {profile ? <form onSubmit={(event) => void saveProfile(event)} noValidate className="space-y-3"><label className="block space-y-1.5"><span className="text-sm font-medium">Full name <span className="text-destructive">*</span></span><Input aria-label="Full name" required autoComplete="name" maxLength={100} value={fullName} disabled={profileState === "saving"} onChange={(event) => { setFullName(event.target.value); setProfileState("idle"); setProfileMessage(""); }} aria-invalid={profileFieldInvalid || undefined} aria-describedby={profileFieldInvalid ? "settings-profile-help settings-profile-error" : "settings-profile-help"} /><span id="settings-profile-help" className="flex justify-between gap-2 text-xs text-muted-foreground"><span>2–100 characters. Changes take effect after the account service confirms them.</span><span className="shrink-0 tabular-nums">{fullName.length}/100</span></span></label><div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={profileState === "saving" || !profileDirty}>{profileState === "saving" ? "Saving profile..." : "Save profile"}</Button>{profileMessage && <p id={profileFieldInvalid ? "settings-profile-error" : undefined} role={profileState === "error" ? "alert" : "status"} className={profileState === "error" ? "text-sm text-destructive" : "text-sm text-primary"}>{profileState === "success" && <Check aria-hidden="true" className="mr-1 inline size-4" />}{profileMessage}</p>}</div></form> : <UnavailableMessage>Your authenticated profile could not be loaded. No profile fields are editable until account data is available.</UnavailableMessage>}
      </SettingsSection>

      <SettingsSection title="Account" status="available" description="Account identity comes from your current authenticated session.">
        {profile?.email ? <dl className="grid gap-3 sm:grid-cols-2"><div><dt className="text-xs font-medium text-muted-foreground">Sign-in email</dt><dd className="mt-1 break-all text-sm">{profile.email}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Email verification</dt><dd className="mt-1 text-sm">{profile.emailVerified ? "Verified" : "Not verified"}</dd></div></dl> : <UnavailableMessage>Account identity could not be loaded from the current session.</UnavailableMessage>}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Email changes and account status controls are not available through the current account API.</p>
      </SettingsSection>

        <SettingsSection title="Appearance" status="available" description="Theme preference is saved locally in this browser and is not synced to your account.">
        <fieldset><legend className="sr-only">Color theme</legend><div className="grid grid-cols-3 gap-2">{([{ value: "light", label: "Light", Icon: Sun }, { value: "dark", label: "Dark", Icon: Moon }, { value: "system", label: "System", Icon: Monitor }] as const).map(({ value, label, Icon }) => <Button key={value} type="button" variant={selectedTheme === value ? "default" : "outline"} aria-pressed={selectedTheme === value} onClick={() => chooseTheme(value)} className="w-full"><Icon aria-hidden="true" />{label}</Button>)}</div></fieldset>{appearanceMessage && <p role="status" className="mt-3 text-xs text-primary">{appearanceMessage}</p>}
      </SettingsSection>

      <SettingsSection title="Language and region" status="unavailable"><UnavailableMessage>Language, locale, time zone, and regional preferences are not backed by an account settings service yet.</UnavailableMessage></SettingsSection>
      <SettingsSection title="Notifications" status="unavailable"><UnavailableMessage>Account-wide notification preferences are not connected. No email, push, or digest settings are shown as active.</UnavailableMessage></SettingsSection>
      <SettingsSection title="Privacy" status="unavailable"><UnavailableMessage>Privacy preferences and data controls are not available from the current account API.</UnavailableMessage></SettingsSection>

      <SettingsSection title="Security" status="available" description="Password changes use the authenticated Supabase Auth session.">
        <form onSubmit={reviewPasswordChange} noValidate className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="block space-y-1.5"><span className="text-sm font-medium">New password <span className="text-destructive">*</span></span><Input aria-label="New password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => { setNewPassword(event.target.value); setPasswordError(""); setPasswordMessage(""); }} aria-invalid={passwordFieldInvalid || undefined} aria-describedby={passwordFieldInvalid ? "settings-password-help settings-password-error" : "settings-password-help"} /></label><label className="block space-y-1.5"><span className="text-sm font-medium">Confirm new password <span className="text-destructive">*</span></span><Input aria-label="Confirm new password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setPasswordError(""); setPasswordMessage(""); }} aria-invalid={passwordFieldInvalid || undefined} aria-describedby={passwordFieldInvalid ? "settings-password-help settings-password-error" : "settings-password-help"} /></label></div><p id="settings-password-help" className="text-xs leading-relaxed text-muted-foreground">Use 8–128 characters and enter the same value in both fields. A confirmation dialog appears before the authenticated password is updated.</p><div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="outline" disabled={passwordSaving || !newPassword || !confirmPassword}>Review password change</Button>{passwordError && <p id={passwordFieldInvalid ? "settings-password-error" : undefined} role="alert" className="text-sm text-destructive">{passwordError}</p>}{passwordMessage && <p role="status" className="text-sm text-primary"><Check aria-hidden="true" className="mr-1 inline size-4" />{passwordMessage}</p>}</div></form>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Multi-factor authentication, active session management, and login history are not available.</p>
      </SettingsSection>

      <SettingsSection title="Connected AI providers" status="unavailable"><UnavailableMessage>No provider connection controls are available. Provider credentials and secrets are never displayed here.</UnavailableMessage></SettingsSection>
      <SettingsSection title="Usage and subscription" status="unavailable"><UnavailableMessage>Usage totals, plan entitlements, and subscription management are not returned by an active account service.</UnavailableMessage></SettingsSection>
      <SettingsSection title="Data export and deletion" status="unavailable"><UnavailableMessage>Export and account deletion endpoints are not implemented. No destructive action is offered until the backend can verify ownership and confirm completion.</UnavailableMessage></SettingsSection>
    </div>

    <Dialog open={passwordConfirmationOpen} onOpenChange={closePasswordConfirmation}>
      <DialogContent><DialogHeader><DialogTitle>Change your password?</DialogTitle><DialogDescription>This updates the password for your signed-in Supabase account. The new password will not be shown here.</DialogDescription></DialogHeader><DialogFooter><DialogClose asChild><Button type="button" variant="outline" disabled={passwordSaving}>Cancel</Button></DialogClose><Button type="button" onClick={() => void confirmPasswordChange()} disabled={passwordSaving}>{passwordSaving ? "Updating password..." : "Confirm password change"}</Button></DialogFooter></DialogContent>
    </Dialog>
  </div>;
}
