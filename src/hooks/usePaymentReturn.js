import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getPaymentStatus } from '../services/payments.service';

const ATTEMPTS = 6;
const WAIT_MS = 5000;

/**
 * Regresso do checkout da PaySuite (/settings?payment=return&ref=...):
 * confirma o pagamento no servidor e recarrega a página com o plano novo.
 * Se a confirmação não chegar a tempo, avisa e limpa o endereço.
 */
export function usePaymentReturn({ onPending }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const reference = searchParams.get('payment') === 'return' ? searchParams.get('ref') : null;

  useEffect(() => {
    if (!reference) return undefined;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < ATTEMPTS && !cancelled; attempt++) {
        try {
          const { status } = await getPaymentStatus(reference);
          if (status === 'paid') { window.location.replace('/settings'); return; }
          if (status === 'failed') break;
        } catch { break; }
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      }
      if (!cancelled) {
        onPending?.();
        setSearchParams({}, { replace: true });
      }
    })();
    return () => { cancelled = true; };
  }, [reference]); // eslint-disable-line react-hooks/exhaustive-deps
}
