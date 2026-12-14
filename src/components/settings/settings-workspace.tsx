"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { updateAccountPassword, updateAccountProfile } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { useShellAccountProfile, useUpdateShellAccountName } from "@/components/shell/application-shell";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { passwordUpdateSchema, profileUpdateSchema } from "@/lib/auth/schemas";

export type AccountProfile = { email: string | null; emailVerified: boolean; fullName: string };

const unavailableSections = [
  ["Language and region", "Language, locale, time zone, and regional preferences are not connected."],
  ["Notifications", "Account-wide email, push, and digest preferences are not connected."],
  ["Privacy", "Privacy preferences and data controls are not available through the account service."],
  ["Connected AI providers", "Provider connection and credential controls are not available."],
  ["Usage and subscription", "Usage totals, plan entitlements, and subscription management are not available."],
  ["Data export and deletion", "Export and account deletion are not available."],
] as const;

function settingsId(title: string) {
  return `settings-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function SettingsSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = settingsId(title);
  return <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-border py-6 sm:py-8">
    <div className="grid gap-4 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] md:gap-8">
      <div><h2 id={`${id}-title`} className="font-editorial text-xl">{title}</h2>{description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>}</div>
      <div className="min-w-0">{children}</div>
    </div>
  </section>;
}

export function SettingsWorkspace({ initialProfile }: { initialProfile?: AccountProfile | null }) {
  const { theme, setTheme } = useTheme();
  const [themeReady, setThemeReady] = useState(false);
  const shellProfile = useShellAccountProfile();
  const updateShellAccountName = useUpdateShellAccountName();
  const profile = initialProfile === undefined ? shellProfile : initialProfile;
  const [fullName, setFullName] = useState(profile?.fullName ?? "");
  const [savedFullName, setSavedFullName] = useState(profile?.fullName ?? "");
  const [profileState, setProfileState] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [profileMessage, setProfileMessage] = useState("");
  const [profileFieldInvalid, setProfileFieldInvalid] = useState(false);
  const [appearanceMessage, setAppearanceMessage] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordFieldInvalid, setPasswordFieldInvalid] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordConfirmationOpen, setPasswordConfirmationOpen] = useState(false);
  const profileSaveInFlight = useRef(false);
  const passwordSaveInFlight = useRef(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const profileDirty = Boolean(profile && fullName.trim() !== savedFullName.trim());

  useEffect(() => { setThemeReady(true); }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || profileSaveInFlight.current) return;
    const parsed = profileUpdateSchema.safeParse({ fullName });
    if (!parsed.success) {
      setProfileFieldInvalid(true);
      setProfileState("error");
      setProfileMessage(parsed.error.issues[0]?.message ?? "Enter a valid name.");
      return;
    }
    const normalizedName = parsed.data.fullName;
    profileSaveInFlight.current = true;
    setProfileFieldInvalid(false);
    setProfileState("saving");
    setProfileMessage("");
    try {
      const result = await updateAccountProfile({ fullName: normalizedName });
      if (result.error || !result.success) {
        setProfileState("error");
        setProfileMessage(result.error ?? "The account service did not confirm the update. Refresh to check your profile.");
        return;
      }
      setProfileState("success");
      setProfileMessage(result.success);
      setFullName(normalizedName);
      setSavedFullName(normalizedName);
      updateShellAccountName(normalizedName);
    } catch {
      setProfileState("error");
      setProfileMessage("The update could not be confirmed. Refresh to check your profile before trying again.");
    } finally {
      profileSaveInFlight.current = false;
    }
  }

  function reviewPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || passwordSaveInFlight.current) return;
    setPasswordError("");
    setPasswordFieldInvalid(false);
    setPasswordMessage("");
    if (!passwordUpdateSchema.safeParse({ password: newPassword }).success) {
      setPasswordFieldInvalid(true);
      setPasswordError("Use a password between 8 and 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFieldInvalid(true);
      setPasswordError("The password confirmation does not match.");
      return;
    }
    setPasswordConfirmationOpen(true);
  }

  async function confirmPasswordChange() {
    if (!profile || passwordSaveInFlight.current) return;
    passwordSaveInFlight.current = true;
    setPasswordSaving(true);
    setPasswordError("");
    try {
      const result = await updateAccountPassword({ password: newPassword });
      if (result.error || !result.success) {
        setPasswordError(result.error ?? "The account service did not confirm the password update.");
      } else {
        setPasswordMessage(result.success);
      }
    } catch {
      setPasswordError("The password update could not be confirmed. Check your account access before trying again.");
    } finally {
      passwordSaveInFlight.current = false;
      setPasswordSaving(false);
      setPasswordConfirmationOpen(false);
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  function closePasswordConfirmation(open: boolean) {
    if (passwordSaveInFlight.current) return;
    setPasswordConfirmationOpen(open);
    if (!open) {
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  function chooseTheme(value: "light" | "dark" | "system") {
    setTheme(value);
    setAppearanceMessage("Theme changed for this browser. Persistence depends on browser storage.");
  }

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Account" title="Settings" description="Manage your account and browser appearance, and see which controls are not connected." />

    <div className="mt-7 grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
      <nav aria-label="Settings sections" className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">On this page</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2 lg:flex-col lg:gap-1">
          {["Account", "Profile", "Security", "Appearance", "Other settings"].map((title) => <li key={title}><Link href={`#${settingsId(title)}`} className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</Link></li>)}
        </ul>
      </nav>

      <div className="min-w-0 max-w-4xl">
        <SettingsSection title="Account" description="Identity from your current session.">
          {profile ? <dl className="grid gap-4 sm:grid-cols-2"><div><dt className="text-xs font-medium text-muted-foreground">Sign-in email</dt><dd className="mt-1 break-all text-sm">{profile.email ?? "Not available"}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Email verification</dt><dd className="mt-1 text-sm">{profile.email ? (profile.emailVerified ? "Verified" : "Not verified") : "Not available"}</dd></div></dl> : <p role="status" className="text-sm text-muted-foreground">Account identity could not be loaded from the current session.</p>}
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Email changes and account status controls are not available here.</p>
        </SettingsSection>

        <SettingsSection title="Profile" description="Your display name is stored in Supabase Auth account metadata.">
          {profile ? <form onSubmit={(event) => void saveProfile(event)} noValidate className="space-y-4">
            <label className="block space-y-1.5"><span className="text-sm font-medium">Full name <span aria-hidden="true" className="text-destructive">*</span></span><Input aria-label="Full name" required autoComplete="name" maxLength={100} value={fullName} disabled={profileState === "saving"} onChange={(event) => { setFullName(event.target.value); setProfileState("idle"); setProfileMessage(""); setProfileFieldInvalid(false); }} aria-invalid={profileFieldInvalid || undefined} aria-describedby={profileFieldInvalid ? "settings-profile-help settings-profile-error" : "settings-profile-help"} /><span id="settings-profile-help" className="flex justify-between gap-2 text-xs text-muted-foreground"><span>2-100 characters.</span><span className="shrink-0 tabular-nums">{fullName.length}/100</span></span></label>
            <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={profileState === "saving" || !profileDirty}>{profileState === "saving" ? "Saving profile..." : "Save profile"}</Button>{profileMessage && <p id={profileFieldInvalid ? "settings-profile-error" : undefined} role={profileState === "error" ? "alert" : "status"} className={profileState === "error" ? "text-sm text-destructive" : "text-sm text-primary"}>{profileMessage}</p>}</div>
          </form> : <p className="text-sm text-muted-foreground">Your authenticated profile could not be loaded. Profile editing is unavailable.</p>}
        </SettingsSection>

        <SettingsSection title="Security" description="Change the password for your signed-in account.">
          {profile ? <form onSubmit={reviewPasswordChange} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5"><span className="text-sm font-medium">New password <span aria-hidden="true" className="text-destructive">*</span></span><Input ref={passwordInputRef} aria-label="New password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} disabled={passwordSaving} onChange={(event) => { setNewPassword(event.target.value); setPasswordError(""); setPasswordFieldInvalid(false); setPasswordMessage(""); }} aria-invalid={passwordFieldInvalid || undefined} aria-describedby={passwordFieldInvalid ? "settings-password-help settings-password-error" : "settings-password-help"} /></label>
              <label className="block space-y-1.5"><span className="text-sm font-medium">Confirm new password <span aria-hidden="true" className="text-destructive">*</span></span><Input aria-label="Confirm new password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} disabled={passwordSaving} onChange={(event) => { setConfirmPassword(event.target.value); setPasswordError(""); setPasswordFieldInvalid(false); setPasswordMessage(""); }} aria-invalid={passwordFieldInvalid || undefined} aria-describedby={passwordFieldInvalid ? "settings-password-help settings-password-error" : "settings-password-help"} /></label>
            </div>
            <p id="settings-password-help" className="text-xs leading-relaxed text-muted-foreground">Use 8-128 characters and enter the same value in both fields. Confirm before submitting the change.</p>
            <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="outline" disabled={passwordSaving || !newPassword || !confirmPassword}>Review password change</Button>{passwordError && <p id={passwordFieldInvalid ? "settings-password-error" : undefined} role="alert" className="text-sm text-destructive">{passwordError}</p>}{passwordMessage && <p role="status" className="text-sm text-primary">{passwordMessage}</p>}</div>
          </form> : <p className="text-sm text-muted-foreground">Password changes are unavailable while account identity cannot be loaded.</p>}
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Multi-factor authentication, active session management, and login history are not available here.</p>
        </SettingsSection>

        <SettingsSection title="Appearance" description="Choose a theme for this browser, not your account.">
          <fieldset><legend className="text-sm font-medium">Color theme</legend><div className="mt-3 flex flex-wrap gap-2">{([{ value: "light", label: "Light", Icon: Sun }, { value: "dark", label: "Dark", Icon: Moon }, { value: "system", label: "System", Icon: Monitor }] as const).map(({ value, label, Icon }) => <Button key={value} type="button" variant={themeReady && theme === value ? "default" : "outline"} aria-pressed={themeReady && theme === value} onClick={() => chooseTheme(value)}><Icon aria-hidden="true" />{label}</Button>)}</div></fieldset>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">The preference uses browser storage when available and is not synced to your account.</p>
          {appearanceMessage && <p role="status" className="mt-2 text-xs text-muted-foreground">{appearanceMessage}</p>}
        </SettingsSection>

        <div id="settings-other-settings" className="scroll-mt-6 border-t border-border pt-6 sm:pt-8"><h2 className="font-editorial text-xl">Other settings</h2><p className="mt-1 text-sm text-muted-foreground">These controls are not connected. No changes can be made here.</p></div>
        {unavailableSections.map(([title, description]) => <section key={title} id={settingsId(title)} aria-labelledby={`${settingsId(title)}-title`} className="scroll-mt-6 border-b border-border py-4 sm:grid sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-8"><h3 id={`${settingsId(title)}-title`} className="text-sm font-medium">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground sm:mt-0"><span className="font-medium">Not connected.</span> {description}</p></section>)}
      </div>
    </div>

    <Dialog open={passwordConfirmationOpen} onOpenChange={closePasswordConfirmation}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); passwordInputRef.current?.focus(); }}><DialogHeader><DialogTitle>Change your password?</DialogTitle><DialogDescription>This submits the new password to Supabase Auth for your signed-in account. The new password will not be shown here.</DialogDescription></DialogHeader><DialogFooter><DialogClose asChild><Button type="button" variant="outline" disabled={passwordSaving}>Cancel</Button></DialogClose><Button type="button" onClick={() => void confirmPasswordChange()} disabled={passwordSaving}>{passwordSaving ? "Updating password..." : "Confirm password change"}</Button></DialogFooter></DialogContent>
    </Dialog>
  </div>;
}
