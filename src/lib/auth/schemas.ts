import { z } from "zod";
export { getSafeNextPath, isSafeNextPath } from "./return-path";

const emailSchema = z.string().trim().email("Enter a valid email address.").max(254, "Use 254 characters or fewer.").transform((value) => value.toLowerCase());

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128, "Password is too long."),
});

export const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(100, "Use 100 characters or fewer."),
  email: emailSchema,
  password: z.string().min(8, "Use at least 8 characters.").max(128, "Password is too long."),
});

export const emailOnlySchema = z.object({ email: emailSchema });

export const passwordUpdateSchema = z.object({
  password: z.string().min(8, "Use at least 8 characters.").max(128, "Password is too long."),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, "Enter at least 2 characters.").max(100, "Use 100 characters or fewer."),
});

export type SignInValues = z.infer<typeof signInSchema>;
export type SignUpValues = z.infer<typeof signUpSchema>;
export type EmailOnlyValues = z.infer<typeof emailOnlySchema>;
export type PasswordUpdateValues = z.infer<typeof passwordUpdateSchema>;
