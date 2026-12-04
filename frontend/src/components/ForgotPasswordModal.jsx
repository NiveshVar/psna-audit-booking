import { useState, useEffect } from 'react'
import { Mail, KeyRound, Lock, CheckCircle2, ArrowLeft } from 'lucide-react'
import api from '../services/api'
import { DialogModal } from './ui/sheet'
import { Button } from './ui/button'
import { AuthAlert, AuthPasswordField, AuthTextField } from './AuthSplitShell'

/**
 * Two-step Forgot Password modal (1. Request 6-digit email OTP, 2. Verify OTP & set new password).
 */
export default function ForgotPasswordModal({ open, onClose, defaultEmail = '' }) {
  const [step, setStep] = useState('REQUEST') // 'REQUEST' | 'RESET' | 'DONE'
  const [email, setEmail] = useState(defaultEmail)
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setStep('REQUEST')
      setEmail(defaultEmail || '')
      setOtp('')
      setNewPassword('')
      setConfirmPassword('')
      setShowNewPassword(false)
      setErrorMsg('')
      setInfoMsg('')
    }
  }, [open, defaultEmail])

  const handleRequestOtp = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setInfoMsg('')

    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid institutional email address.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.auth.forgotPassword(cleanEmail)
      setInfoMsg(
        res?.message ||
          'If an account matches that email address, a 6-digit verification code has been sent.'
      )
      setStep('RESET')
    } catch (err) {
      setErrorMsg(err.message || 'Unable to send reset code. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetPassword = async (e) => {
    e.preventDefault()
    setErrorMsg('')

    const cleanEmail = email.trim().toLowerCase()
    const cleanOtp = otp.trim()
    const cleanNew = newPassword.trim()
    const cleanConfirm = confirmPassword.trim()

    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg('Please enter the 6-digit numeric verification code sent to your email.')
      return
    }
    if (cleanNew.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.')
      return
    }
    if (cleanNew !== cleanConfirm) {
      setErrorMsg('New password and confirmation do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.auth.resetPassword({
        email: cleanEmail,
        otp: cleanOtp,
        new_password: cleanNew,
      })
      setInfoMsg(res?.message || 'Password reset successfully. You can now sign in.')
      setStep('DONE')
    } catch (err) {
      setErrorMsg(err.message || 'Failed to verify code and reset password.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <DialogModal
      open={Boolean(open)}
      onClose={onClose}
      title="Reset Account Password"
      subtitle="Verify your institutional email with a 6-digit security code"
      icon={KeyRound}
      maxWidth="max-w-md"
      footer={
        step === 'DONE' ? (
          <Button variant="primary" onClick={onClose} className="w-full sm:w-auto justify-center">
            Return to Sign In
          </Button>
        ) : (
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto justify-center">
            Cancel
          </Button>
        )
      }
    >
      {errorMsg && <AuthAlert variant="error">{errorMsg}</AuthAlert>}
      {infoMsg && step !== 'DONE' && <AuthAlert variant="info">{infoMsg}</AuthAlert>}

      {step === 'REQUEST' && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <p className="text-xs text-[#475569] leading-relaxed">
            Enter the email address registered to your portal account. We will send a 6-digit verification code valid for 15 minutes.
          </p>
          <AuthTextField
            label="REGISTERED INSTITUTIONAL EMAIL"
            icon={Mail}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. hod.it@college.edu"
            autoComplete="email"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={isSubmitting}
            className="w-full justify-center"
          >
            {isSubmitting ? 'Sending Code...' : 'Send Verification Code'}
          </Button>
        </form>
      )}

      {step === 'RESET' && (
        <form onSubmit={handleResetPassword} className="space-y-3.5">
          <AuthTextField
            label="6-DIGIT VERIFICATION CODE"
            icon={KeyRound}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Enter 6-digit OTP"
            autoComplete="one-time-code"
          />

          <AuthPasswordField
            label="NEW PASSWORD (MIN 8 CHARS)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            showPassword={showNewPassword}
            onToggleShow={() => setShowNewPassword(!showNewPassword)}
            placeholder="Enter strong new password"
            icon={Lock}
          />

          <AuthPasswordField
            label="CONFIRM NEW PASSWORD"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            showPassword={showNewPassword}
            onToggleShow={() => setShowNewPassword(!showNewPassword)}
            placeholder="Re-enter new password"
            icon={Lock}
          />

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setStep('REQUEST')
                setErrorMsg('')
              }}
              className="justify-center"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Resend / Change Email</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting}
              className="flex-1 justify-center"
            >
              {isSubmitting ? 'Resetting...' : 'Verify & Reset Password'}
            </Button>
          </div>
        </form>
      )}

      {step === 'DONE' && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-sm">Password Reset Successful</p>
            <p className="leading-relaxed text-emerald-800">{infoMsg}</p>
          </div>
        </div>
      )}
    </DialogModal>
  )
}
