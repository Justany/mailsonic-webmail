import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JMAPClient } from '../jmap/client';
import type { Email } from '../jmap/types';
import {
  applyListReceiptRequest, asksForReceipt, isReceiptContentType, peekReadReceipts, receiptDate, receiptsFor,
  reportsDisplayed, requestReadReceipts, type ReadReceipt,
} from '../received-receipts';
import { trackedSentEmail } from '@/components/email/sent-receipt';

const REPORT = 'multipart/report; report-type="disposition-notification";\r\n boundary="b"';
const notification = (type: string) =>
  `Reporting-UA: mail.example.com\r\nFinal-Recipient: rfc822;bob@example.com\r\nDisposition: automatic-action/MDN-sent-automatically;\r\n ${type}\r\n`;
const receipt = (over: Partial<ReadReceipt> = {}): ReadReceipt =>
  ({ messageIds: ['a@x'], email: 'bob@example.com', readAt: '2026-01-02T10:00:00Z', ...over });
const mail = (over: Partial<Email> = {}): Email =>
  ({ id: 'e1', messageId: ['<a@x>'], keywords: {}, mailboxIds: { sent: true }, receivedAt: '2026-01-01T10:00:00Z', receiptRequested: true, ...over }) as Email;

describe('reading a receipt', () => {
  it('tells a receipt from a bounce and a reply', () => {
    expect(isReceiptContentType(REPORT)).toBe(true);
    expect(isReceiptContentType('multipart/report; report-type=delivery-status')).toBe(false);
    expect(isReceiptContentType('text/plain')).toBe(false);
    expect(isReceiptContentType(undefined)).toBe(false);
  });

  it('counts displayed, not deleted unread', () => {
    expect(reportsDisplayed(notification('displayed'))).toBe(true);
    expect(reportsDisplayed(notification('displayed/error'))).toBe(true);
    expect(reportsDisplayed(notification('deleted'))).toBe(false);
    expect(reportsDisplayed('')).toBe(false);
  });

  it('does not trust a clock ahead of the server', () => {
    const receivedAt = '2026-01-02T10:00:00Z';
    expect(receiptDate({ sentAt: '2026-01-02T09:59:00Z', receivedAt })).toBe('2026-01-02T09:59:00Z');
    expect(receiptDate({ sentAt: '2030-01-01T00:00:00Z', receivedAt })).toBe(receivedAt);
    expect(receiptDate({ receivedAt })).toBe(receivedAt);
  });

  it('keeps the first receipt of each reader, for that message only', () => {
    const late = receipt({ readAt: '2026-01-03T10:00:00Z', email: 'BOB@example.com' });
    const other = receipt({ messageIds: ['b@x'], email: 'eve@example.com' });
    expect(receiptsFor(['a@x'], [late, other, receipt()])).toEqual([receipt()]);
  });
});

describe('which mail is followed', () => {
  it('turns the list header into a flag', () => {
    const asked: Record<string, unknown> = { 'header:Disposition-Notification-To': ' me@example.com' };
    const plain: Record<string, unknown> = { 'header:Disposition-Notification-To': null };
    applyListReceiptRequest(asked);
    applyListReceiptRequest(plain);
    expect(asked).toEqual({ receiptRequested: true });
    expect(plain).toEqual({});
  });

  it('leaves drafts, scheduled and plain mail alone', () => {
    expect(asksForReceipt(mail())).toBe(true);
    expect(asksForReceipt(mail({ receiptRequested: undefined, headers: { 'disposition-notification-to': 'me@x' } }))).toBe(true);
    expect(asksForReceipt(mail({ receiptRequested: undefined }))).toBe(false);
    expect(asksForReceipt(mail({ keywords: { $draft: true } }))).toBe(false);
    expect(asksForReceipt(mail({ isScheduled: true }))).toBe(false);
  });

  it('follows the newest sent mail of a row, never a received one', () => {
    const sent = { mailboxId: 'sent', role: 'sent' };
    const newer = mail({ id: 'e2', receivedAt: '2026-01-02T10:00:00Z' });
    const received = mail({ id: 'e3', receivedAt: '2026-01-03T10:00:00Z', mailboxIds: { inbox: true } });
    expect(trackedSentEmail([mail(), newer, received], sent)?.id).toBe('e2');
    expect(trackedSentEmail([mail()], { mailboxId: 'inbox', role: 'inbox' })).toBeUndefined();
    expect(trackedSentEmail([mail({ sourceFolderRole: 'sent' })], { mailboxId: '', role: null })?.id).toBe('e1');
  });
});

describe('requestReadReceipts', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('asks once for the rows of one render and remembers the answer', async () => {
    const queryReadReceipts = vi.fn(async () => [receipt()]);
    const source = { queryReadReceipts };
    const first = vi.fn();
    const second = vi.fn();
    requestReadReceipts(source, 'acc', mail(), first);
    requestReadReceipts(source, 'acc', mail({ id: 'e2', messageId: 'b@x' }), second);
    await vi.advanceTimersByTimeAsync(60);
    expect(queryReadReceipts).toHaveBeenCalledExactlyOnceWith(['a@x', 'b@x'], 'acc');
    expect(first).toHaveBeenCalledExactlyOnceWith([receipt()]);
    expect(second).toHaveBeenCalledExactlyOnceWith([]);

    requestReadReceipts(source, 'acc', mail(), first);
    await vi.advanceTimersByTimeAsync(60);
    expect(queryReadReceipts).toHaveBeenCalledTimes(1);
    expect(peekReadReceipts(source, 'acc', mail())).toEqual([receipt()]);

    await vi.advanceTimersByTimeAsync(61_000);
    requestReadReceipts(source, 'acc', mail(), first);
    await vi.advanceTimersByTimeAsync(60);
    expect(queryReadReceipts).toHaveBeenCalledTimes(2);
  });

  it('says nothing when the lookup fails or the row is gone', async () => {
    const failing = { queryReadReceipts: vi.fn(async () => { throw new Error('offline'); }) };
    const onLoad = vi.fn();
    requestReadReceipts(failing, 'acc', mail(), onLoad);
    await vi.advanceTimersByTimeAsync(60);
    expect(onLoad).not.toHaveBeenCalled();

    const idle = { queryReadReceipts: vi.fn(async () => []) };
    requestReadReceipts(idle, 'acc', mail(), onLoad)();
    await vi.advanceTimersByTimeAsync(60);
    expect(idle.queryReadReceipts).not.toHaveBeenCalled();
  });
});

describe('queryReadReceipts', () => {
  it('reads only receipts, and keeps only the displayed ones', async () => {
    const client = new JMAPClient('https://jmap.example.com', 'user@example.com', 'pass');
    Object.assign(client, { accountId: 'me', capabilities: { 'urn:ietf:params:jmap:core': { maxObjectsInGet: 50 } } });
    const answer = (id: string, type: string) => ({
      id, from: [{ name: 'Bob', email: `${id}@example.com` }], inReplyTo: ['<a@x>'],
      sentAt: '2026-01-02T10:00:00Z', receivedAt: '2026-01-02T10:00:05Z', 'header:Content-Type': type,
    });
    const calls: [string, Record<string, unknown>][] = [];
    vi.spyOn(client as unknown as { request: (c: [string, Record<string, unknown>, string][]) => Promise<unknown> }, 'request')
      .mockImplementation(async (batch) => ({
        methodResponses: batch.map(([method, args, id]) => {
          calls.push([method, args]);
          if (method === 'Email/query') return [method, { ids: ['read', 'deleted', 'reply'] }, id];
          if ((args.properties as string[]).includes('bodyStructure')) {
            return [method, { list: (args.ids as string[]).map((mailId) => ({
              id: mailId,
              bodyStructure: { type: 'multipart/report', subParts: [{ type: 'text/plain', blobId: 'text' }, { type: 'message/disposition-notification', blobId: mailId }] },
            })) }, id];
          }
          return [method, { list: [answer('read', REPORT), answer('deleted', REPORT), answer('reply', 'text/plain')] }, id];
        }),
      }));
    const blob = vi.spyOn(client, 'fetchBlobArrayBuffer').mockImplementation(async (blobId) =>
      new TextEncoder().encode(notification(blobId === 'read' ? 'displayed' : 'deleted')).buffer as ArrayBuffer);

    expect(await client.queryReadReceipts(['a@x'])).toEqual([
      { messageIds: ['a@x'], name: 'Bob', email: 'read@example.com', readAt: '2026-01-02T10:00:00Z' },
    ]);
    expect(calls[0][1].filter).toEqual({ operator: 'OR', conditions: [{ header: ['In-Reply-To', 'a@x'] }, { header: ['In-Reply-To', '<a@x>'] }] });
    expect(blob.mock.calls.map(([blobId]) => blobId).sort()).toEqual(['deleted', 'read']);
  });
});
