import { z } from 'zod'

const email = z.string().trim().email('Enter a valid email address.')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean(),
})

export const forgotPasswordSchema = z.object({ email })

export const resetPasswordSchema = z
  .object({
    password: z.string().min(1, 'Enter a new password.'),
    password_confirmation: z.string().min(1, 'Confirm your new password.'),
  })
  .refine(
    ({ password, password_confirmation }) => password === password_confirmation,
    {
      path: ['password_confirmation'],
      message: 'Passwords must match.',
    },
  )

export const codeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the six-digit code.'),
})

export const recoverySchema = z.object({
  recovery_code: z.string().trim().min(1, 'Enter your recovery code.'),
})
