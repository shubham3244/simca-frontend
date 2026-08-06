import type { ReactNode } from 'react';

import { BatchDetail } from '../components/BatchDetail';
import { BatchHistory } from '../components/BatchHistory';
import { ExceptionQueue } from '../components/ExceptionQueue';
import {
  InsurerEditor,
  InsurerWorklist,
  ShopEditor,
  ShopWorklist,
} from '../components/RepairPaths';
import { RunBatch } from '../components/RunBatch';
import * as F from './fixtures';

/**
 * Dev-only states gallery — every state of every batch-posting surface, side by side.
 *
 * Exists because `tsc` and `eslint` prove a port COMPILES and say nothing about whether it
 * renders or matches the mock. These screens were ported pixel-for-pixel from six HTML
 * mocks, and the only way to check that claim is to look at them.
 *
 * It is deliberately unauthenticated and needs no API, no database and no Redis: props are
 * fixtures. That is what makes it usable now, before the routes and page wrappers exist —
 * a rendering fault found here costs minutes, and the same fault found after three page
 * wrappers are built on top of it costs an afternoon.
 *
 * Routed only under `import.meta.env.DEV`, so it cannot ship.
 */

function Section({ id, n, title, note, children }: {
  id: string; n: string; title: string; note?: string; children: ReactNode;
}) {
  return (
    <section id={id} data-state={id} className="mb-8">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-2.5">
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] bg-bp-navy px-1.5 text-[11px] font-bold text-white">
          {n}
        </span>
        <h2 className="m-0 text-[12px] font-bold tracking-[.06em] text-bp-ink uppercase">{title}</h2>
        {note && <span className="text-[11.5px] text-bp-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="mt-10 mb-4 border-b border-bp-line pb-2 text-[19px] font-bold text-bp-navy first:mt-0">
        {title}
      </h1>
      {children}
    </>
  );
}

const noop = () => {};

export function BatchPostingGalleryPage() {
  return (
    <div className="min-h-screen bg-bp-page px-6 py-8">
      <div className="mx-auto max-w-[1180px]">
        <p className="mb-8 rounded-[10px] border border-bp-warn-line bg-bp-warn-soft px-4 py-3 text-[12.5px] text-bp-warn-text">
          <b>Dev-only states gallery.</b> Fixture data, no API. Compare against the six HTML
          mocks in the design handoff. Not routed outside development.
        </p>

        <Group title="Run a batch">
          <Section id="run-1" n="1" title="Ready to run · preview loaded" note="the everyday state — held-back is the only coloured figure">
            <RunBatch preview={F.PREVIEW} pool={F.POOL} staleAfterMinutes={30} onRun={noop} />
          </Section>

          <Section id="run-1b" n="1b" title="All clear · nothing held back" note="the one state where a figure turns green">
            <RunBatch preview={F.PREVIEW_ALL_CLEAR} pool={null} staleAfterMinutes={30} />
          </Section>

          <Section id="run-2" n="2" title="Everything held · one shared cause" note="the current real state — normal, not a crash">
            <RunBatch preview={F.PREVIEW_ALL_HELD} pool={null} staleAfterMinutes={30} />
          </Section>

          <Section id="run-3" n="3" title="Running · uninterruptible" note="no cancel — it would imply a rollback that does not exist">
            <RunBatch preview={F.PREVIEW} running={{ startedAt: '2026-08-05T12:04:00.000Z' }} staleAfterMinutes={30} />
          </Section>

          <Section id="run-4" n="4" title="Refused · not queued" note="the concurrency guard working, not an error">
            <RunBatch
              preview={F.PREVIEW}
              refusal={{ runningStartedAt: '2026-08-05T12:04:00.000Z', staleAfterMinutes: 30 }}
              staleAfterMinutes={30}
            />
          </Section>

          <Section id="run-5" n="5" title="Finished · PARTIAL" note="not an error, not a clean success">
            <RunBatch result={F.RESULT_PARTIAL} staleAfterMinutes={30} />
          </Section>

          <Section id="run-5b" n="5b" title="Finished · COMPLETED" note="green is earned here, unlike on PARTIAL">
            <RunBatch result={F.RESULT_COMPLETED} staleAfterMinutes={30} />
          </Section>

          <Section id="run-5c" n="5c" title="FAILED · the run threw" note="self-heals; re-running may well succeed">
            <RunBatch result={F.RESULT_FAILED} staleAfterMinutes={30} />
          </Section>

          <Section id="run-5e" n="5e" title="VOIDED by an operator" note="documents return to the pool">
            <RunBatch result={F.RESULT_VOIDED} staleAfterMinutes={30} />
          </Section>

          <Section id="run-5f" n="5f" title="ABORTED by a safety check" note="re-running will NOT help — the opposite of 5e">
            <RunBatch result={F.RESULT_ABORTED} staleAfterMinutes={30} />
          </Section>

          <Section id="run-5g" n="5g" title="VOIDED by the reaper" note="must not read as an operator void — same status, opposite advice">
            <RunBatch result={F.RESULT_REAPED} staleAfterMinutes={30} />
          </Section>

          <Section id="run-6" n="6" title="Empty · nothing pending to preview" note="distinct from 'no batch has ever run', which is a history fact">
            <RunBatch preview={null} pool={null} staleAfterMinutes={30} />
          </Section>
        </Group>

        <Group title="Exception queue">
          <Section id="eq-1" n="1" title="Several causes · longest held first">
            <ExceptionQueue causes={F.CAUSES_MANY} willExport={176} heldDocumentCount={8} />
          </Section>

          <Section id="eq-2" n="2" title="One cause holding everything" note="say it once; count the fixes, not the documents">
            <ExceptionQueue causes={F.CAUSES_ONE} willExport={0} heldDocumentCount={183} />
          </Section>

          <Section id="eq-4" n="4" title="Nothing excluded · warnings only" note="a clean queue must read as clean, not empty">
            <ExceptionQueue causes={F.CAUSES_WARN_ONLY} willExport={183} heldDocumentCount={0} />
          </Section>

          <Section id="eq-5" n="5" title="Empty · nothing waiting at all" note="no documents audited yet — not the same as 'all clear'">
            <ExceptionQueue causes={[]} willExport={0} heldDocumentCount={0} />
          </Section>
        </Group>

        <Group title="Batch detail">
          <Section id="bd-1" n="1" title="Not yet uploaded · everything still reversible">
            <BatchDetail batch={F.DETAIL_NOT_UPLOADED} />
          </Section>

          <Section id="bd-3" n="3" title="Uploaded · void is GONE from the DOM, not disabled">
            <BatchDetail batch={F.DETAIL_UPLOADED} />
          </Section>

          <Section id="bd-4" n="4" title="COMPLETED · nothing held back">
            <BatchDetail batch={F.DETAIL_COMPLETED} />
          </Section>

          <Section id="bd-5" n="5" title="VOIDED · files nullified, documents kept as evidence">
            <BatchDetail batch={F.DETAIL_VOIDED} />
          </Section>

          <Section id="bd-6" n="6" title="ABORTED · no files and no documents">
            <BatchDetail batch={F.DETAIL_ABORTED} />
          </Section>

          <Section id="bd-6b" n="6b" title="FAILED · self-heals, offers Release documents now">
            <BatchDetail batch={F.DETAIL_FAILED} />
          </Section>
        </Group>

        <Group title="Batch history">
          <Section id="bh-1" n="1" title="Default · newest first" note="runs identified by START TIME — no batch number, no actor">
            <BatchHistory
              items={F.HISTORY}
              total={438}
              backlog={{ count: 2, oldestStartedAt: '2026-07-25T09:03:00.000Z', oldestDays: 11 }}
              query={{ take: 25, skip: 0 }}
              onQueryChange={noop}
              earliestStartedAt="2022-02-04T09:00:00.000Z"
            />
          </Section>

          <Section id="bh-2" n="2" title="Unuploaded backlog" note="the one thing only history can catch">
            <BatchHistory
              items={F.HISTORY_BACKLOG}
              total={2}
              backlog={{ count: 2, oldestStartedAt: '2026-07-25T09:03:00.000Z', oldestDays: 11 }}
              query={{ take: 25, skip: 0, uploaded: 'no' }}
              onQueryChange={noop}
            />
          </Section>

          <Section id="bh-3" n="3" title="Empty · no batch has ever run">
            <BatchHistory
              items={[]}
              total={0}
              backlog={{ count: 0, oldestStartedAt: null, oldestDays: 0 }}
              query={{ take: 25, skip: 0 }}
              onQueryChange={noop}
            />
          </Section>
        </Group>

        <Group title="Repair path — insurer">
          <Section id="ins-1" n="1" title="Worklist" note="a repair queue, not a directory — aging first">
            <InsurerWorklist insurers={F.INSURERS} unlinked={F.INSURER_UNLINKED} totalHeld={183} />
          </Section>

          <Section id="ins-2" n="2" title="Editor · blocking" note="arrive with context: how many claims, for how many runs">
            <InsurerEditor insurer={F.INSURER_BLOCKING} />
          </Section>

          <Section id="ins-3" n="3" title="Saved · released" note="name the consequence, never a generic toast">
            <InsurerEditor insurer={F.INSURER_SAVED} saved />
          </Section>

          <Section id="ins-4" n="4" title="Worklist cleared" note="nothing held on a carrier account">
            <InsurerWorklist insurers={[]} unlinked={null} totalHeld={0} />
          </Section>
        </Group>

        <Group title="Repair path — shop">
          <Section id="shp-1" n="1" title="Worklist, grouped by cause" note="NO_REGION is the only reachable cause — still a group">
            <ShopWorklist shops={F.SHOPS} totalHeld={70} />
          </Section>

          <Section id="shp-2" n="2" title="Editor · blocking (no region)" note="the anti-guessing panel shows Unresolved">
            <ShopEditor shop={F.SHOP_BLOCKING} regions={F.REGIONS} />
          </Section>

          <Section id="shp-3" n="3" title="Saved · exportable now" note="resolved values with their source">
            <ShopEditor shop={F.SHOP_SAVED} regions={F.REGIONS} saved />
          </Section>

          <Section id="shp-4" n="4" title="Worklist cleared">
            <ShopWorklist shops={[]} totalHeld={0} />
          </Section>
        </Group>
      </div>
    </div>
  );
}
