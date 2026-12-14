"use client";

import * as React from "react";
import { Controller, FormProvider, useFormContext, useFormState, type ControllerProps, type FieldPath, type FieldValues } from "react-hook-form";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import { Label } from "./label";

const Form = FormProvider;

function FormField<TFieldValues extends FieldValues, TName extends FieldPath<TFieldValues>>(
  props: ControllerProps<TFieldValues, TName>,
) {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
}

type FormFieldContextValue = { name: string };
const FormFieldContext = React.createContext<FormFieldContextValue | null>(null);
type FormItemContextValue = {
  id: string;
  controlId: string | null;
  setControlId: React.Dispatch<React.SetStateAction<string | null>>;
  hasDescription: boolean;
  setHasDescription: React.Dispatch<React.SetStateAction<boolean>>;
};
const FormItemContext = React.createContext<FormItemContextValue | null>(null);

function useFormField() {
  const field = React.useContext(FormFieldContext);
  const item = React.useContext(FormItemContext);
  const form = useFormContext();

  if (!field || !item) {
    throw new Error("Form field components must be used inside FormField and FormItem.");
  }

  const { errors } = useFormState({ name: field.name });
  const error = field.name.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object" && key in value) {
      return (value as Record<string, unknown>)[key];
    }
    return undefined;
  }, errors);
  const message = error && typeof error === "object" && "message" in error ? error.message : undefined;

  return {
    name: field.name,
    formItemId: item.controlId ?? `${item.id}-form-item`,
    formDescriptionId: `${item.id}-form-item-description`,
    formMessageId: `${item.id}-form-item-message`,
    hasDescription: item.hasDescription,
    setControlId: item.setControlId,
    setHasDescription: item.setHasDescription,
    error: typeof message === "string" ? message : undefined,
    control: form.control,
  };
}

function FormItem({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const id = React.useId();
  const [controlId, setControlId] = React.useState<string | null>(null);
  const [hasDescription, setHasDescription] = React.useState(false);
  return (
    <FormItemContext.Provider value={{ id, controlId, setControlId, hasDescription, setHasDescription }}>
      <div className={cn("space-y-2", className)} {...props} />
    </FormItemContext.Provider>
  );
}

function FormLabel({ className, ...props }: React.ComponentProps<typeof Label>) {
  const { error, formItemId } = useFormField();
  return <Label htmlFor={formItemId} data-invalid={Boolean(error)} className={cn(error && "text-destructive", className)} {...props} />;
}

function FormControl({ children, id, "aria-describedby": callerDescribedBy, "aria-invalid": callerInvalid, ...props }: React.ComponentProps<typeof Slot>) {
  const { error, formDescriptionId, formItemId, formMessageId, hasDescription, setControlId } = useFormField();
  React.useEffect(() => {
    setControlId(id ?? null);
    return () => setControlId(null);
  }, [id, setControlId]);
  const childProps = React.isValidElement(children)
    ? (children.props as { "aria-describedby"?: string; "aria-invalid"?: boolean | "true" | "false" })
    : {};
  const describedBy = Array.from(new Set([
    hasDescription ? formDescriptionId : undefined,
    error ? formMessageId : undefined,
    callerDescribedBy,
    childProps["aria-describedby"],
  ].flatMap((value) => value?.split(/\s+/).filter(Boolean) ?? []))).join(" ") || undefined;
  const controlId = id ?? formItemId;
  const invalid = Boolean(error) || callerInvalid === true || callerInvalid === "true" || childProps["aria-invalid"] === true || childProps["aria-invalid"] === "true";
  const control = React.isValidElement(children)
    ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
        id: controlId,
        "aria-describedby": describedBy,
        "aria-invalid": invalid || undefined,
      })
    : children;

  return (
    <Slot {...props} id={controlId} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
      {control}
    </Slot>
  );
}

function FormDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  const { formDescriptionId, setHasDescription } = useFormField();
  React.useEffect(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);
  return <p id={formDescriptionId} className={cn("text-ui leading-relaxed text-muted-foreground", className)} {...props} />;
}

function FormMessage({ className, children, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  const { error, formMessageId } = useFormField();
  const body = error ?? children;
  if (!body) return null;

  return (
    <p id={formMessageId} role="alert" className={cn("text-ui font-medium text-destructive", className)} {...props}>
      {body}
    </p>
  );
}

export { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, useFormField };
