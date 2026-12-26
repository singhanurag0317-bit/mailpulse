export interface SyncAccountResult {
  accountId: string;
  email: string;
  synced: number;
  newThreads?: number;
  notified: number;
  failedThreads: number;
  alreadyCurrent?: boolean;
  error?: string;
}

export function summarizeSync(results: SyncAccountResult[]) {
  const failedAccounts = results.filter((account) => account.error).length;
  const synced = results.reduce((total, account) => total + account.synced, 0);
  const failedThreads = results.reduce((total, account) => total + account.failedThreads, 0);
  const newThreads = results.reduce((total, account) => total + (account.newThreads || 0), 0);
  return { ok: results.length > 0 && failedAccounts === 0 && failedThreads === 0, accountsChecked: results.length, failedAccounts, synced, newThreads, failedThreads };
}

// Wait for every started job before reporting account status. A failed job
// must not detach work or prevent unrelated threads in a batch from completing.
export async function settleSyncBatch<T>(items: T[], job: (item: T) => Promise<void>, onFailure?: (reason: unknown) => void) {
  const settled = await Promise.allSettled(items.map(async (item) => job(item)));
  const failed = settled.filter(result => result.status === 'rejected');
  for (const failure of failed) if (failure.status === 'rejected') onFailure?.(failure.reason);
  return failed.length;
}
