import { setBounded } from '@/lib/bounded-map';
import { debug } from '@/lib/debug';
import { stripMessageIdBrackets } from '@/lib/email-threading';
import { firstHeaderValue } from '@/lib/header-value';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { Email } from '@/lib/jmap/types';
import { mapFor } from '@/lib/map-for';
import { messageIdsOf } from '@/lib/reply-drafts';

/**
 * The read receipts that came back for mail the user sent (RFC 8098). A
 * receipt is a mail of its own that names the sent one in In-Reply-To.
 *
 * No receipt never means "not read": most programs ask the reader first, and
 * many never answer.
 */
export interface ReadReceipt {
  /** Message-IDs the receipt names, without brackets. */
  messageIds: string[];
  /** Who sent it: the reader. */
  name?: string;
  email: string;
  readAt: string;
}

/** What a list fetch asks for, so a sent row knows whether a receipt was requested. */
export const LIST_RECEIPT_PROPERTIES = ['header:Disposition-Notification-To'] as const;

/** Turns the list property above into `receiptRequested` and drops the raw one. */
export function applyListReceiptRequest(record: Record<string, unknown>): void {
  const raw = record['header:Disposition-Notification-To'];
  delete record['header:Disposition-Notification-To'];
  if (typeof raw === 'string' && raw.trim()) record.receiptRequested = true;
}

/** Whether the mail asks its readers for a receipt: a draft or a scheduled mail has no reader yet. */
export function asksForReceipt(email: Pick<Email, 'headers' | 'receiptRequested' | 'keywords' | 'isScheduled'>): boolean {
  if (email.keywords?.$draft || email.isScheduled) return false;
  return !!email.receiptRequested || !!firstHeaderValue(email.headers, 'Disposition-Notification-To')?.trim();
}

/** Whether a Content-Type header is that of a read receipt, not of a bounce or an ordinary reply. */
export function isReceiptContentType(contentType: string | undefined): boolean {
  const value = (contentType ?? '').toLowerCase();
  return value.includes('multipart/report') && /report-type\s*=\s*"?disposition-notification/.test(value);
}

/**
 * Whether a message/disposition-notification part says the mail was shown.
 * Exchange sends the same kind of report for a mail deleted unread
 * ("Not read: ..."), with `deleted` in place of `displayed`.
 */
export function reportsDisplayed(notification: string): boolean {
  const unfolded = notification.replace(/\r?\n[ \t]+/g, ' ');
  return /^disposition\s*:[^;\r\n]*;\s*displayed\b/im.test(unfolded);
}

/** The receipt's own date, unless its clock runs ahead of our server's. */
export function receiptDate(receipt: Pick<Email, 'sentAt' | 'receivedAt'>): string {
  const sent = Date.parse(receipt.sentAt ?? '');
  return Number.isNaN(sent) || sent > Date.parse(receipt.receivedAt) ? receipt.receivedAt : receipt.sentAt!;
}

/** The receipts for one message, oldest first, one per reader. */
export function receiptsFor(messageIds: string[], receipts: ReadReceipt[]): ReadReceipt[] {
  const seen = new Set<string>();
  return receipts
    .filter((receipt) => receipt.messageIds.some((id) => messageIds.includes(stripMessageIdBrackets(id))))
    .sort((a, b) => Date.parse(a.readAt) - Date.parse(b.readAt))
    .filter(({ email }) => {
      const key = email.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export type ReadReceiptSource = Pick<IJMAPClient, 'queryReadReceipts'>;

type Listener = (receipts: ReadReceipt[]) => void;

/** Loader handed to sent rows, as LoadListAttachments is for their attachments. */
export interface LoadReadReceipts {
  (email: Email, onLoad: Listener): () => void;
  peek: (email: Email) => ReadReceipt[] | undefined;
}

interface Queue {
  pending: Map<string, Set<Listener>>;
  inFlight: Map<string, Set<Listener>>;
  timer: ReturnType<typeof setTimeout> | null;
}

// Collects the rows of one render or scroll step into one request.
const FLUSH_DELAY_MS = 50;
const CACHE_LIMIT = 2000;
// Another reader's receipt can arrive at any time: an answer older than this
// still draws at once, but is asked for again.
const FRESH_MS = 60_000;

const queues = new WeakMap<ReadReceiptSource, Map<string, Queue>>();
const caches = new WeakMap<ReadReceiptSource, Map<string, { receipts: ReadReceipt[]; at: number }>>();

const cacheKey = (accountId: string | undefined, messageId: string) => `${accountId ?? ''}\u0000${messageId}`;

async function flush(source: ReadReceiptSource, accountId: string | undefined, queue: Queue): Promise<void> {
  queue.timer = null;
  const batch = new Map([...queue.pending].filter(([, listeners]) => listeners.size > 0));
  queue.pending.clear();
  if (batch.size === 0) return;
  for (const [id, listeners] of batch) queue.inFlight.set(id, listeners);
  try {
    const found = (await source.queryReadReceipts([...batch.keys()], accountId)) ?? [];
    const cache = mapFor(caches, source);
    for (const [id, listeners] of batch) {
      const receipts = receiptsFor([id], found);
      setBounded(cache, cacheKey(accountId, id), { receipts, at: Date.now() }, CACHE_LIMIT);
      for (const listener of listeners) listener(receipts);
    }
  } catch (error) {
    // Rows show no eye at all then: "no confirmation" would be a guess.
    debug.warn('email', 'Failed to look up read receipts:', error);
  } finally {
    for (const id of batch.keys()) queue.inFlight.delete(id);
  }
}

/** The last answer for a sent mail, however old, without asking the server. */
export function peekReadReceipts(source: ReadReceiptSource, accountId: string | undefined, email: Email): ReadReceipt[] | undefined {
  const messageId = messageIdsOf(email)[0];
  return messageId ? caches.get(source)?.get(cacheKey(accountId, messageId))?.receipts : undefined;
}

/** Asks for one sent mail's receipts; returns a cancel. Nothing is called back when the lookup fails. */
export function requestReadReceipts(source: ReadReceiptSource, accountId: string | undefined, email: Email, onLoad: Listener): () => void {
  const messageId = messageIdsOf(email)[0];
  if (!messageId) return () => {};
  const cached = mapFor(caches, source).get(cacheKey(accountId, messageId));
  if (cached) {
    onLoad(cached.receipts);
    if (Date.now() - cached.at < FRESH_MS) return () => {};
  }

  const perAccount = mapFor(queues, source);
  let queue = perAccount.get(accountId ?? '');
  if (!queue) {
    queue = { pending: new Map(), inFlight: new Map(), timer: null };
    perAccount.set(accountId ?? '', queue);
  }
  let listeners = queue.inFlight.get(messageId) ?? queue.pending.get(messageId);
  if (!listeners) {
    listeners = new Set();
    queue.pending.set(messageId, listeners);
  }
  listeners.add(onLoad);
  const waiting = queue;
  if (waiting.pending.has(messageId) && !waiting.timer) {
    waiting.timer = setTimeout(() => void flush(source, accountId, waiting), FLUSH_DELAY_MS);
  }
  const joined = listeners;
  return () => { joined.delete(onLoad); };
}
