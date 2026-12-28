'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from '@/components/icons';
import { useEmailStoreApi } from '@/hooks/use-email-store-api';
import { useReadReceipts } from '@/hooks/use-read-receipts';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/date-format';
import type { Email } from '@/lib/jmap/types';
import { asksForReceipt, peekReadReceipts, requestReadReceipts, type LoadReadReceipts, type ReadReceipt } from '@/lib/received-receipts';
import { isSelfSent, ownReplyAddresses } from '@/lib/reply-recipients';
import { useAccountStore } from '@/stores/account-store';
import { useAuthStore } from '@/stores/auth-store';
import { resolveEmailBlobContext } from '@/stores/email/routing';
import type { EmailBlobContext } from '@/stores/email/types';
import { useIdentityStore } from '@/stores/identity-store';
import { useSettingsStore } from '@/stores/settings-store';

const READ_COLOR = 'text-green-700 dark:text-green-400';

function useFormatWhen(): (date: string) => string {
  const timeFormat = useSettingsStore((state) => state.timeFormat);
  return (date) => formatDateTime(date, timeFormat, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * The mail of a row whose receipts the row tells about: its newest sent one
 * that asked for them. A received mail that asks for a receipt is not ours to
 * follow, so only mail in the Sent folder counts.
 */
export function trackedSentEmail(emails: Email[], folder: { mailboxId: string; role?: string | null }): Email | undefined {
  let newest: Email | undefined;
  for (const email of emails) {
    const inSent = email.sourceFolderRole
      ? email.sourceFolderRole === 'sent'
      : folder.role === 'sent' && (emails.length === 1 || !!email.mailboxIds?.[folder.mailboxId]);
    if (!inSent || !asksForReceipt(email)) continue;
    if (!newest || email.receivedAt > newest.receivedAt) newest = email;
  }
  return newest;
}

const readerName = (receipt: ReadReceipt): string => receipt.name?.trim() || receipt.email;

function recipientsOf(email: Email): Set<string> {
  return new Set([...(email.to ?? []), ...(email.cc ?? []), ...(email.bcc ?? [])].flatMap((r) => (r.email ? [r.email.toLowerCase()] : [])));
}

/** Who read it goes without saying only when the mail's one recipient did; an alias or a forward brings another reader. */
const namesReader = (receipt: ReadReceipt, recipients: Set<string>): boolean =>
  recipients.size !== 1 || !recipients.has(receipt.email.toLowerCase());

export interface RowReceipt {
  read: boolean;
  label: string;
}

/** What a list row says about the receipts of `email`; null when it says nothing. */
export function useRowReceipt(email: Email | undefined, load: LoadReadReceipts | undefined): RowReceipt | null {
  const t = useTranslations('email_viewer.sent_receipt');
  const formatWhen = useFormatWhen();
  const receipts = useReadReceipts(email, load);
  if (!receipts) return null;
  const last = receipts.at(-1);
  if (!last) return { read: false, label: t('none') };
  const date = formatWhen(last.readAt);
  return { read: true, label: namesReader(last, recipientsOf(email!)) ? t('read_by_on', { name: readerName(last), date }) : t('read_on', { date }) };
}

/** The eye on a sent row: green once a receipt came back, grey until then. */
export function ReceiptMark({ receipt }: { receipt: RowReceipt | null }) {
  if (!receipt) return null;
  const Icon = receipt.read ? Eye : EyeOff;
  return (
    <span data-receipt-mark={receipt.read ? 'read' : 'none'} title={receipt.label} className="inline-flex shrink-0">
      <Icon className={cn('h-3.5 w-3.5', receipt.read ? READ_COLOR : 'text-muted-foreground/70')} aria-hidden="true" />
      <span className="sr-only">{receipt.label}</span>
    </span>
  );
}

/** Above an open sent mail that asked for receipts: who read it and when, or that no receipt came back. */
export function SentReceiptBanner({ email, blobSource, className }: { email: Email; blobSource?: EmailBlobContext; className?: string }) {
  const t = useTranslations('email_viewer.sent_receipt');
  const formatWhen = useFormatWhen();
  const emailStore = useEmailStoreApi();
  const client = useAuthStore((state) => state.client);
  const identities = useIdentityStore((state) => state.identities);
  const activeAccountId = useAuthStore((state) => state.activeAccountId);
  const account = useAccountStore((state) => (activeAccountId ? state.getAccountById(activeAccountId) : undefined));
  const ownEmails = useMemo(
    () => ownReplyAddresses(identities.map((identity) => identity.email), [account?.email, account?.username]),
    [identities, account?.email, account?.username],
  );
  const tracked = isSelfSent(email, ownEmails) && asksForReceipt(email);

  const load = useMemo<LoadReadReceipts>(() => {
    const sourceOf = (message: Email) => blobSource ?? resolveEmailBlobContext(emailStore.getState, message, client);
    const request: LoadReadReceipts = (message, onLoad) => {
      const source = sourceOf(message);
      return source.client ? requestReadReceipts(source.client, source.accountId, message, onLoad) : () => {};
    };
    request.peek = (message) => {
      const source = sourceOf(message);
      return source.client ? peekReadReceipts(source.client, source.accountId, message) : undefined;
    };
    return request;
    // The source object changes identity freely; its client and account do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobSource?.client, blobSource?.accountId, client, emailStore]);

  const receipts = useReadReceipts(tracked ? email : undefined, load);
  if (!receipts) return null;
  const recipients = recipientsOf(email);

  return (
    <div
      role="note"
      data-testid="sent-receipt-banner"
      data-notice-bar=""
      className={cn('flex flex-col gap-1 border-b border-border bg-muted/30 px-4 py-2 text-sm text-muted-foreground sm:px-6', className)}
    >
      {receipts.map((receipt) => (
        <span key={receipt.email} className={cn('flex items-start gap-2', READ_COLOR)}>
          <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words" title={receipt.email}>
            {namesReader(receipt, recipients)
              ? t('read_by_on', { name: readerName(receipt), date: formatWhen(receipt.readAt) })
              : t('read_on', { date: formatWhen(receipt.readAt) })}
          </span>
        </span>
      ))}
      {receipts.length === 0 && (
        <span className="flex items-start gap-2">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('none')}
        </span>
      )}
      {receipts.length > 0 && receipts.length < recipients.size && (
        <span className="flex items-start gap-2">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('none_others')}
        </span>
      )}
    </div>
  );
}
