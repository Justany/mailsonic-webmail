import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: { name?: string }) => (values?.name ? `${key} [${values.name}]` : key),
}));

import { SentReceiptBanner } from '../sent-receipt';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { Email, Identity } from '@/lib/jmap/types';
import type { ReadReceipt } from '@/lib/received-receipts';
import { useIdentityStore } from '@/stores/identity-store';

const bob = { name: 'Bob', email: 'bob@example.org' };
const eve = { name: 'Eve', email: 'eve@example.org' };
const sent = (over: Partial<Email> = {}): Email => ({
  id: 'm1', threadId: 't1', mailboxIds: { sent: true }, keywords: {}, size: 100,
  receivedAt: '2026-11-03T08:00:00Z', messageId: ['budget@example.org'],
  from: [{ name: 'Me', email: 'me@example.org' }], to: [bob], subject: 'Budget',
  headers: { 'Disposition-Notification-To': 'me@example.org' }, ...over,
} as unknown as Email);
const receiptOf = (reader: typeof bob): ReadReceipt =>
  ({ ...reader, messageIds: ['budget@example.org'], readAt: '2026-11-04T14:30:00Z' });
const show = (email: Email, receipts: ReadReceipt[]) => {
  const query = vi.fn(async () => receipts);
  render(<SentReceiptBanner email={email} blobSource={{ client: { queryReadReceipts: query } as unknown as IJMAPClient, accountId: 'acct' }} />);
  return query;
};

beforeEach(() => {
  useIdentityStore.setState({ identities: [{ id: 'i1', email: 'me@example.org', name: 'Me' } as Identity] });
});
afterEach(() => {
  useIdentityStore.setState({ identities: [] });
});

describe('SentReceiptBanner', () => {
  it('says when the only recipient read it', async () => {
    show(sent(), [receiptOf(bob)]);
    expect(await screen.findByText('read_on')).toBeTruthy();
    expect(screen.queryByText('none_others')).toBeNull();
  });

  it('names who read it among several, and that the others did not confirm', async () => {
    show(sent({ cc: [eve] }), [receiptOf(bob)]);
    expect(await screen.findByText('read_by_on [Bob]')).toBeTruthy();
    expect(screen.getByText('none_others')).toBeTruthy();
  });

  it('names a reader the mail was not addressed to', async () => {
    show(sent(), [receiptOf(eve)]);
    expect(await screen.findByText('read_by_on [Eve]')).toBeTruthy();
  });

  it('says that no confirmation came back', async () => {
    show(sent(), []);
    expect(await screen.findByText('none')).toBeTruthy();
  });

  it('stays away from mail without a request and from received mail', async () => {
    const plain = show(sent({ headers: {} }), []);
    const received = show(sent({ from: [bob] }), []);
    await waitFor(() => expect(screen.queryByTestId('sent-receipt-banner')).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(plain).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });
});
