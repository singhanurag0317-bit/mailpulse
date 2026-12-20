-- Optional additive migration for incremental synchronization.
-- Gmail's watch history_id is separate; renewing a watch must never skip mail changes.
alter table public.email_accounts add column if not exists sync_history_id text;
