"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { signOut, updateAccountPassword, updateAccountProfile } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { useShellAccountProfile, useUpdateShellAccountName } from "@/components/shell/application-shell";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { passwordUpdateSchema, profileUpdateSchema } from "@/lib/auth/schemas";
import { fetchApi } from "@/lib/api/client";

export type AccountProfile = { email: string | null; emailVerified: boolean; fullName: string };

const unavailableSections = [
  ["Language and region", "Language, locale, time zone, and regional preferences are not connected."],
  ["Notifications", "Account-wide email, push, and digest preferences are not connected."],
  ["Connected AI providers", "Provider connection and credential controls are not available."],
  ["Data export", "A downloadable account export is not available."],
] as const;

const billingStateSchema = z.object({
  planId: z.string().nullable(),
  status: z.string(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  byokEligible: z.boolean(),
}).strict();
const billingPlansSchema = z.object({
  plans: z.array(z.object({ planId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/) }).strict()),
}).strict();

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

function BillingStatusSection() {
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [portalState, setPortalState] = useState<"idle" | "opening" | "error">("idle");
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState(false);
  const [offers, setOffers] = useState<{ kind: "loading" } | { kind: "ready"; plans: string[] }>({ kind: "loading" });
  const [checkoutReturned, setCheckoutReturned] = useState(false);
  const [state, setState] = useState<{ kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; value: z.infer<typeof billingStateSchema> }>({ kind: "loading" });

  useEffect(() => {
    setCheckoutReturned(new URLSearchParams(window.location.search).get("checkout") === "complete");
  }, []);

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    setOffers({ kind: "loading" });
    void (async () => {
      try {
        const response = await fetchApi("/api/v1/billing/state");
        if (!response.ok) throw new Error("BILLING_STATE_UNAVAILABLE");
        const parsed = billingStateSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("BILLING_STATE_INVALID");
        if (active) setState({ kind: "ready", value: parsed.data });
        if (parsed.data.status === "free") {
          try {
            const plansResponse = await fetchApi("/api/v1/billing/plans");
            const available = plansResponse.ok ? billingPlansSchema.safeParse(await plansResponse.json()) : null;
            if (active) setOffers({ kind: "ready", plans: available?.success ? available.data.plans.map((plan) => plan.planId) : [] });
          } catch {
            if (active) setOffers({ kind: "ready", plans: [] });
          }
        } else if (active) setOffers({ kind: "ready", plans: [] });
      } catch {
        if (active) setState({ kind: "unavailable" });
        if (active) setOffers({ kind: "ready", plans: [] });
      }
    })();
    return () => { active = false; };
  }, [loadAttempt]);

  async function openCustomerPortal() {
    if (portalState === "opening") return;
    setPortalState("opening");
    try {
      const response = await fetchApi("/api/v1/billing/portal", { method: "POST" });
      if (!response.ok) throw new Error("PORTAL_UNAVAILABLE");
      const payload = z.object({ url: z.string().url() }).strict().parse(await response.json());
      const url = new URL(payload.url);
      if (url.protocol !== "https:" || !(url.hostname === "polar.sh" || url.hostname.endsWith(".polar.sh"))
        || url.username || url.password) throw new Error("PORTAL_URL_INVALID");
      window.location.assign(url.toString());
    } catch {
      setPortalState("error");
    } finally {
      setPortalState((current) => current === "opening" ? "idle" : current);
    }
  }

  async function startCheckout(planId: string) {
    if (checkoutPlan) return;
    setCheckoutPlan(planId);
    setCheckoutError(false);
    try {
      const response = await fetchApi("/api/v1/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ planId }),
      });
      if (!response.ok) throw new Error("CHECKOUT_UNAVAILABLE");
      const payload = z.object({ url: z.string().url() }).strict().parse(await response.json());
      const url = new URL(payload.url);
      if (url.protocol !== "https:" || !(url.hostname === "polar.sh" || url.hostname.endsWith(".polar.sh"))
        || url.username || url.password) throw new Error("CHECKOUT_URL_INVALID");
      window.location.assign(url.toString());
    } catch {
      setCheckoutError(true);
      setCheckoutPlan(null);
    }
  }

  return <SettingsSection title="Usage and subscription" description="Plan status and customer portal controls from the billing service.">
    {state.kind === "loading" ? <p className="text-sm text-muted-foreground">Loading subscription state...</p>
      : state.kind === "unavailable" ? <div role="note" className="space-y-3"><p className="text-sm text-muted-foreground">Billing state is unavailable. No plan, entitlement, or checkout status is inferred.</p><Button type="button" variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry billing status</Button></div>
        : <><dl className="grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-xs font-medium text-muted-foreground">Plan ID</dt><dd className="mt-1">{state.value.planId ?? "Not reported"}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Subscription status</dt><dd className="mt-1">{state.value.status}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Current period ends</dt><dd className="mt-1">{state.value.currentPeriodEnd ?? "Not reported"}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Cancellation at period end</dt><dd className="mt-1">{state.value.cancelAtPeriodEnd ? "Yes" : "No"}</dd></div></dl>{checkoutReturned && <div className="mt-4 space-y-2"><p role="status" className="text-sm text-muted-foreground">You returned from checkout. Access changes only after the verified Polar billing event is processed; this return alone does not confirm payment.</p><Button type="button" variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Refresh billing status</Button></div>}{["active", "trialing", "past_due"].includes(state.value.status) && <div className="mt-4 space-y-2"><Button type="button" variant="outline" disabled={portalState === "opening"} onClick={() => void openCustomerPortal()}>{portalState === "opening" ? "Opening customer portal..." : "Manage subscription"}</Button>{portalState === "error" && <p role="alert" className="text-sm text-destructive">The customer portal is unavailable. Your subscription has not been changed.</p>}</div>}{state.value.status === "free" && <div className="mt-4 space-y-3">{offers.kind === "loading" ? <p className="text-sm text-muted-foreground">Loading approved plans...</p> : offers.plans.length > 0 ? <><p className="text-sm text-muted-foreground">Prices and payment terms are shown for review on Polar before payment.</p><div className="flex flex-wrap gap-2">{offers.plans.map((planId) => <Button key={planId} type="button" disabled={checkoutPlan !== null} onClick={() => void startCheckout(planId)}>{checkoutPlan === planId ? "Opening checkout..." : `Choose ${planId}`}</Button>)}</div></> : <p className="text-sm text-muted-foreground">Checkout is unavailable until an owner-approved plan and Polar product mapping are configured.</p>}{checkoutError && <p role="alert" className="text-sm text-destructive">Checkout could not be started. No subscription or payment was confirmed.</p>}</div>}</>}
  </SettingsSection>;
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
  const [deletionConfirmationOpen, setDeletionConfirmationOpen] = useState(false);
  const [deletionConfirmation, setDeletionConfirmation] = useState("");
  const [deletionSaving, setDeletionSaving] = useState(false);
  const [deletionMessage, setDeletionMessage] = useState("");
  const [deletionError, setDeletionError] = useState("");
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

  async function submitAccountDeletion() {
    if (deletionConfirmation !== "DELETE MY ACCOUNT" || deletionSaving) return;
    setDeletionSaving(true);
    setDeletionError("");
    let queued = false;
    try {
      const response = await fetch("/api/backend/v1/account/deletion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
      });
      if (!response.ok) {
        setDeletionError("The deletion request could not be queued. Your account has not been deleted.");
        return;
      }
      queued = true;
      setDeletionMessage("The deletion request is queued. Your account will be signed out while private data is removed.");
      setDeletionConfirmationOpen(false);
    } catch {
      setDeletionError("The request could not be confirmed. Check your account status before retrying.");
    } finally {
      setDeletionSaving(false);
      setDeletionConfirmation("");
    }
    if (queued) {
      try {
        const result = await signOut("account-deletion-requested");
        if (result?.error) setDeletionError("The request is queued, but sign-out did not complete. Sign out now and do not continue using this account.");
      } catch {
        setDeletionError("The request is queued, but sign-out did not complete. Sign out now and do not continue using this account.");
      }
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
          {["Account", "Profile", "Security", "Appearance", "Privacy", "Other settings"].map((title) => <li key={title}><Link href={`#${settingsId(title)}`} className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</Link></li>)}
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
         <SettingsSection title="Privacy" description="Control the deletion of your account and associated private data.">
           {profile ? <div className="space-y-3"><p className="text-sm leading-relaxed text-muted-foreground">Deleting your account queues cleanup of private files and derivatives, processing jobs, and account records. Billing records required by the configured retention policy may be retained for a limited period without your account identity. If a retention policy or external storage cleanup is missing, deletion pauses for review rather than removing the Auth account prematurely.</p><Button type="button" variant="destructive" onClick={() => { setDeletionError(""); setDeletionConfirmationOpen(true); }}>Delete account</Button>{deletionMessage && <p role="status" className="text-sm text-primary">{deletionMessage}</p>}{deletionError && <p role="alert" className="text-sm text-destructive">{deletionError}</p>}</div> : <p className="text-sm text-muted-foreground">Account deletion requires a verified signed-in account.</p>}
         </SettingsSection>
          {unavailableSections.map(([title, description]) => <section key={title} id={settingsId(title)} aria-labelledby={`${settingsId(title)}-title`} className="scroll-mt-6 border-b border-border py-4 sm:grid sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-8"><h3 id={`${settingsId(title)}-title`} className="text-sm font-medium">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground sm:mt-0"><span className="font-medium">Not connected.</span> {description}</p></section>)}
          <BillingStatusSection />
      </div>
    </div>

    <Dialog open={passwordConfirmationOpen} onOpenChange={closePasswordConfirmation}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); passwordInputRef.current?.focus(); }}><DialogHeader><DialogTitle>Change your password?</DialogTitle><DialogDescription>This submits the new password to Supabase Auth for your signed-in account. The new password will not be shown here.</DialogDescription></DialogHeader><DialogFooter><DialogClose asChild><Button type="button" variant="outline" disabled={passwordSaving}>Cancel</Button></DialogClose><Button type="button" onClick={() => void confirmPasswordChange()} disabled={passwordSaving}>{passwordSaving ? "Updating password..." : "Confirm password change"}</Button></DialogFooter></DialogContent>
    </Dialog>
    <Dialog open={deletionConfirmationOpen} onOpenChange={(open) => { if (!deletionSaving) { setDeletionConfirmationOpen(open); if (!open) setDeletionConfirmation(""); } }}>
      <DialogContent><DialogHeader><DialogTitle>Delete your account permanently?</DialogTitle><DialogDescription>This queues deletion of your account, private database records, stored files and derivatives, and processing jobs. Temporary failures retry. If a legal billing retention policy or external storage cleanup is missing, the request pauses for review. Required billing records may be retained without your account identity until the configured expiry.</DialogDescription></DialogHeader><label className="block space-y-2 text-sm"><span>Type <strong>DELETE MY ACCOUNT</strong> to confirm.</span><Input aria-label="Deletion confirmation" autoComplete="off" value={deletionConfirmation} disabled={deletionSaving} onChange={(event) => setDeletionConfirmation(event.target.value)} /></label>{deletionError && <p role="alert" className="text-sm text-destructive">{deletionError}</p>}<DialogFooter><DialogClose asChild><Button type="button" variant="outline" disabled={deletionSaving}>Cancel</Button></DialogClose><Button type="button" variant="destructive" disabled={deletionSaving || deletionConfirmation !== "DELETE MY ACCOUNT"} onClick={() => void submitAccountDeletion()}>{deletionSaving ? "Queueing deletion..." : "Permanently delete account"}</Button></DialogFooter></DialogContent>
    </Dialog>
  </div>;
}
