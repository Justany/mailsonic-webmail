"use client";

import { useEffect, useState } from 'react';
import type { Email } from '@/lib/jmap/types';
import type { LoadReadReceipts, ReadReceipt } from '@/lib/received-receipts';

/**
 * The receipts that came back for `email`, a mail the user sent with a
 * request for them. `undefined` for no mail, and while the answer is out.
 */
export function useReadReceipts(email: Email | undefined, load: LoadReadReceipts | undefined): ReadReceipt[] | undefined {
  const [loaded, setLoaded] = useState<{ id: string; receipts: ReadReceipt[] } | null>(null);
  const id = email?.id;

  useEffect(() => {
    if (!email || !load) return;
    return load(email, (receipts) => setLoaded({ id: email.id, receipts }));
    // The row's email object is replaced on every keyword change; only
    // another message needs another answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, load]);

  if (!email) return undefined;
  return loaded?.id === id ? loaded?.receipts : load?.peek(email);
}
