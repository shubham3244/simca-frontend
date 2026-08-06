import { useCallback, useEffect, useRef, useState } from 'react';

import type { ApiErrorResponse } from '../../types/api.types';

/**
 * The fetch pattern for the batch-posting pages.
 *
 * This repo has no query library — every existing screen hand-rolls
 * `useEffect` + `useState` + a `let cancelled = false` flag. That is fine once; across six
 * pages, two of which POLL, it is six chances to get the cancellation or the interval
 * teardown subtly wrong. So the pattern lives here, deliberately local to this feature
 * rather than presented as a repo-wide convention.
 *
 * `setState` happens only inside promise callbacks, never synchronously in the effect body
 * — the same shape the existing pages use, and what keeps `react-hooks/set-state-in-effect`
 * satisfied.
 */

export interface BatchData<T> {
  data:    T | null;
  loading: boolean;
  /** A message worth showing the operator, already unwrapped from ApiErrorResponse. */
  error:   string | null;
  /** Re-fetch now. Used by every Refresh and Check now button. */
  reload:  () => void;
  /**
   * When this data arrived, stamped in the fetch callback.
   *
   * Screens need a clock for "Previewed 12:04" and "9 d waiting", and reading it during
   * render is wrong twice over: it makes the component impure (the same props would render
   * differently on a re-render caused by something else entirely), and it measures aging
   * from the render rather than from the data — so a screen left open would slowly claim
   * the queue was older than the figures beside it.
   */
  fetchedAt: string | null;
}

export function useBatchData<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[],
  opts: {
    /**
     * Poll interval in ms. The run screen needs this for its running / refused / failed
     * states, which resolve on the SERVER with nothing to notify the browser.
     *
     * Pass 0 or omit to fetch once. Polling stops the moment it is set back to 0, so a
     * screen can arm it for exactly as long as it is waiting on something.
     */
    pollMs?: number;
    /**
     * Show the spinner on a re-fetch. False by default: a poll that blanks the screen every
     * few seconds is worse than no poll at all, because the operator cannot read anything.
     */
    loadingOnReload?: boolean;
  } = {},
): BatchData<T> {
  const { pollMs = 0, loadingOnReload = false } = opts;

  const [data, setData]       = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [tick, setTick]       = useState(0);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  // The fetcher is a fresh closure on every render, so it cannot go in the dependency
  // array without re-fetching forever. Held in a ref and called through it, with `deps`
  // carrying what actually changes.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    let cancelled = false;
    if (loadingOnReload || tick === 0) setLoading(true);

    fetcherRef.current()
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError(null);
        // Inside the callback, never in render — see `fetchedAt` on BatchData.
        setFetchedAt(new Date().toISOString());
      })
      .catch((err: ApiErrorResponse | undefined) => {
        if (!cancelled) setError(err?.message ?? 'Could not load this. Try again.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, loadingOnReload, ...deps]);

  useEffect(() => {
    if (pollMs <= 0) return;
    const id = setInterval(() => setTick((n) => n + 1), pollMs);
    return () => clearInterval(id);
  }, [pollMs]);

  return { data, loading, error, reload, fetchedAt };
}

/** The inline loading / error copy the rest of the repo uses, so these pages match. */
export const bpLoadingText = 'py-12 text-center text-sm text-bp-muted';
export const bpErrorText   = 'rounded-md bg-bp-danger-soft px-4 py-3 text-sm text-bp-danger';
