"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { FormSubmitButton } from "@/components/ui/form-feedback";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emailOnlySchema, profileUpdateSchema } from "@/lib/auth/schemas";

const contactSchema = z.object({
  name: profileUpdateSchema.shape.fullName,
  email: emailOnlySchema.shape.email,
  subject: z.string().trim().min(3, "Enter a short subject.").max(120, "Use 120 characters or fewer."),
  message: z.string().trim().min(10, "Enter at least 10 characters.").max(4000, "Use 4,000 characters or fewer."),
});

type ContactValues = z.infer<typeof contactSchema>;

export function ContactForm() {
  const [ready, setReady] = useState(false);
  const [submissionState, setSubmissionState] = useState<"idle" | "validated">("idle");
  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    mode: "onBlur",
    defaultValues: { name: "", email: "", subject: "", message: "" },
  });

  useEffect(() => setReady(true), []);

  function onSubmit() {
    setSubmissionState("validated");
  }

  function onEdit() {
    setSubmissionState("idle");
  }

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <div role="note" className="rounded-md border border-warning/30 bg-warning/5 p-4 text-sm leading-6 text-foreground">
          Contact delivery is not connected. This form is a validated interface only; its values stay in this page and are not sent to a service.
        </div>

        {!ready && <p role="status" className="text-sm text-muted-foreground">Local validation requires JavaScript.</p>}
        <fieldset disabled={!ready} className="space-y-5">
          <legend className="sr-only">Local contact form preview</legend>

        <FormField control={form.control} name="name" render={({ field }) => (
          <FormItem>
            <FormLabel>Your name <span aria-hidden="true" className="text-destructive">*</span></FormLabel>
            <FormControl><Input autoComplete="name" required maxLength={100} {...field} onChange={(event) => { field.onChange(event); onEdit(); }} /></FormControl>
            <FormDescription className="flex justify-between gap-2"><span>2–100 characters.</span><span className="shrink-0 tabular-nums">{field.value.length}/100</span></FormDescription>
            <FormMessage />
          </FormItem>
        )} />

        <FormField control={form.control} name="email" render={({ field }) => (
          <FormItem>
            <FormLabel>Email address <span aria-hidden="true" className="text-destructive">*</span></FormLabel>
            <FormControl><Input type="email" autoComplete="email" inputMode="email" required maxLength={254} {...field} onChange={(event) => { field.onChange(event); onEdit(); }} /></FormControl>
            <FormDescription>Enter a valid email format.</FormDescription>
            <FormMessage />
          </FormItem>
        )} />

        <FormField control={form.control} name="subject" render={({ field }) => (
          <FormItem>
            <FormLabel>Subject <span aria-hidden="true" className="text-destructive">*</span></FormLabel>
            <FormControl><Input required maxLength={120} {...field} onChange={(event) => { field.onChange(event); onEdit(); }} /></FormControl>
            <FormDescription className="flex justify-between gap-2"><span>3–120 characters.</span><span className="shrink-0 tabular-nums">{field.value.length}/120</span></FormDescription>
            <FormMessage />
          </FormItem>
        )} />

        <FormField control={form.control} name="message" render={({ field }) => (
          <FormItem>
            <FormLabel>Message <span aria-hidden="true" className="text-destructive">*</span></FormLabel>
            <FormControl><Textarea required rows={6} maxLength={4000} {...field} onChange={(event) => { field.onChange(event); onEdit(); }} /></FormControl>
            <FormDescription className="flex flex-col gap-1 sm:flex-row sm:justify-between"><span>10–4,000 characters. Do not include sensitive or confidential information.</span><span className="shrink-0 tabular-nums">{field.value.length}/4,000</span></FormDescription>
            <FormMessage />
          </FormItem>
        )} />

        {submissionState === "validated" && <p role="status" className="rounded-md border border-warning/30 bg-warning/5 p-3 text-sm leading-relaxed">Details validated in this browser only. Your message was not sent; contact delivery is not configured.</p>}

        <FormSubmitButton isLoading={form.formState.isSubmitting} loadingText="Validating details...">
          Validate details (not sent)
        </FormSubmitButton>
        </fieldset>
      </form>
    </Form>
  );
}
