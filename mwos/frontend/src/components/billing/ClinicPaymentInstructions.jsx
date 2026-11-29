import React, { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import api from '../../utils/api'
import { formatBillAmount } from '../../utils/billingDisplay'
import { consultationBillingLink } from '../../utils/consultationBilling'

export default function ClinicPaymentInstructions({ billId, patient = false, linkToConsultation = false }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const userId = useAuthStore(state => state.user?.id)
  const instructions = useQuery({
    queryKey: ['bill-payment-instructions', userId, billId],
    queryFn: async () => (await api.get(`/billing/${billId}/payment-instructions`)).data.data,
    enabled: open && Boolean(userId),
    gcTime: 0,
    retry: false,
  })
  const info = instructions.data
  return <div className="space-y-3">
    <button type="button" className="btn-secondary btn-sm" aria-expanded={open} aria-controls={open ? panelId : undefined}
      onClick={() => setOpen(value => !value)}>
      {open ? 'Hide payment instructions' : 'View payment instructions'}
    </button>
    {open && <div id={panelId} className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
      {instructions.isFetching ? <p role="status">Checking the current balance…</p>
        : instructions.isError ? <div role="alert">Payment instructions could not be loaded. <button type="button" className="underline" onClick={() => instructions.refetch()}>Try again</button></div>
        : info?.status === 'available' ? <div className="flex flex-wrap items-start gap-5">
          <img src={info.image} width="256" height="257" className="h-auto max-w-full rounded bg-white" alt={`InstaPay payment QR for ${info.recipient}, account ending ${info.accountSuffix}`} />
          <div className="min-w-0 flex-1 space-y-2">
            <h4 className="font-semibold">Pay with InstaPay</h4>
            <p>Enter <strong>{formatBillAmount(info.amount)}</strong> in your bank or e-wallet app. Check the recipient <strong>{info.recipient}</strong> and account ending <strong>{info.accountSuffix}</strong> before sending.</p>
            <a href={info.image} download="MWOS-InstaPay.png" className="inline-block underline">Save payment QR</a>
            <p>{info.consultationId ? 'After transferring, submit the transaction reference for clinic verification.' : 'Keep the transaction reference and give it to the clinic so staff can verify and record your payment.'}</p>
            {patient && linkToConsultation && info.consultationId &&
              <Link className="inline-block underline" to={info.onlineConsultation ? consultationBillingLink(info.consultationId) : '/my/scheduling'}>Open consultation payment review</Link>}
          </div>
        </div> : <p role="status">{info?.message}</p>}
    </div>}
  </div>
}
