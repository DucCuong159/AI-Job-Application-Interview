import { z } from "zod";

const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;
const MAX_BCRYPT_UTF8_BYTES = 72;
const utf8Encoder = new TextEncoder();

function isWithinBcryptByteLimit(value: string): boolean {
  return utf8Encoder.encode(value).length <= MAX_BCRYPT_UTF8_BYTES;
}

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .refine(isWithinBcryptByteLimit, "Password must be at most 72 UTF-8 bytes")
    .regex(PASSWORD_COMPLEXITY_REGEX, "Password must contain at least one letter and one number")
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  password: z
    .string()
    .min(1, "Password is required")
    .refine(isWithinBcryptByteLimit, "Password must be at most 72 UTF-8 bytes")
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthUserSummary {
  id: string;
  email: string;
  name: string;
}
