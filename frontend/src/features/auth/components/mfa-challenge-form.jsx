import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { codeSchema, recoverySchema } from '../schemas/auth.schema.js'

export function MfaChallengeForm({ mode, onSubmit }) {
  const recovery = mode === 'recovery'
  const name = recovery ? 'recovery_code' : 'code'
  const label = recovery ? 'Recovery code' : 'Verification code'
  const submitting = useRef(false)
  const form = useForm({
    resolver: zodResolver(recovery ? recoverySchema : codeSchema),
    defaultValues: { [name]: '' },
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values) {
    try {
      await onSubmit(values)
    } catch (error) {
      const message = error.errors?.[name]?.[0]
      if (message) form.setError(name, { message }, { shouldFocus: true })
      form.setError('root', { message: error.message || 'Sign-in failed.' })
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting.current) return
    submitting.current = true
    try {
      await form.handleSubmit(submit)(event)
    } finally {
      submitting.current = false
    }
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={name}>{label}</Label>
        <div className="relative">
          <Input
            id={name}
            required
            autoComplete={recovery ? 'off' : 'one-time-code'}
            inputMode={recovery ? undefined : 'numeric'}
            {...form.register(name)}
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? name + '-error' : undefined}
          />
        </div>
        {errors[name] && (
          <p id={name + '-error'} className="text-sm text-destructive">
            {errors[name].message}
          </p>
        )}
      </div>
      {errors.root && (
        <p role="alert" className="text-sm text-destructive">
          {errors.root.message}
        </p>
      )}
      <Button
        type="submit"
        className="relative w-full mt-4"
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Verifying…' : 'Verify'}
      </Button>
    </form>
  )
}
