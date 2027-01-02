import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const WEB_SRC = path.resolve(__dirname, '../..')

const appointmentsPage = readFileSync(
  path.join(WEB_SRC, 'components/patients/AppointmentsPage.tsx'),
  'utf8',
)
const useAppointments = readFileSync(
  path.join(WEB_SRC, 'hooks/patients/useAppointments.ts'),
  'utf8',
)
const paymentEndpoint = readFileSync(
  path.join(WEB_SRC, 'pages/api/patients/appointments/[id]/payment.ts'),
  'utf8',
)

describe('Patient payment confirmation contract (Issue #1570)', () => {
  it('shows a final review with doctor, schedule, total and balance before/after', () => {
    expect(appointmentsPage).toContain('payment-confirmation-title')
    expect(appointmentsPage).toContain('Saldo antes')
    expect(appointmentsPage).toContain('Saldo después')
    expect(appointmentsPage).toContain('Confirmar y pagar')
    expect(appointmentsPage).toContain('con mi saldo')
  })

  it('creating an appointment only opens the confirmation; it never starts payment inline', () => {
    expect(appointmentsPage).not.toContain('createAppointmentPayment(newAppointment.id')
    expect(appointmentsPage).toContain('await openPaymentConfirmation(newAppointment)')
  })

  it('only the explicit confirm action sends confirmWalletDebit: true', () => {
    expect(appointmentsPage).toContain('confirmWalletDebit: true')
    expect(useAppointments).toContain('expectedOffer?.confirmWalletDebit === true')
    expect(paymentEndpoint).toContain('rawBody?.confirmWalletDebit === true')
  })

  it('guards the confirm button against double-clicks and keeps failures retryable in the modal', () => {
    expect(appointmentsPage).toContain('confirmingPaymentRef.current')
    expect(appointmentsPage).toContain('No se pudo iniciar el pago y no se debitó nada de tu saldo')
    expect(appointmentsPage).toContain('soporte@autamedica.com')
  })

  it('surfaces the restored amount (and the support path on failure) when cancelling', () => {
    expect(appointmentsPage).toContain('Restituimos')
    expect(appointmentsPage).toContain('a tu saldo')
    expect(appointmentsPage).toContain('No se pudo cancelar el turno')
  })
})
