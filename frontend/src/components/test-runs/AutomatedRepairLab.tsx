"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, RefreshCw, Settings2 } from "lucide-react";
import type { TestRun, TestRunExecution } from "@/types";
import Button from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  automationRepairsApi,
  type AutomationRepairJob,
  type AutomationRepairSettings,
} from "@/lib/api/automation-repairs";
import { testRunsApi } from "@/lib/api/test-runs";
import { useHasScope } from "@/lib/useProjectScope";
import { Scope } from "@/lib/scopes";
import TestRunPageTabs from "./TestRunPageTabs";
import { AutomatedRepairJobDetail } from "./AutomatedRepairJobDetail";

export default function AutomatedRepairLab({ run }: { run: TestRun }) {
  const search = useSearchParams();
  const router = useRouter();
  const build = search.get("build");
  const requested = Number(search.get("repairJob")) || null;
  const canWrite = useHasScope(Scope.WRITE_TEST_RUNS);
  const [execution, setExecution] = useState<TestRunExecution | null>(
    run.currentExecution ?? null,
  );
  const [loadingExecution, setLoadingExecution] = useState(Boolean(build));
  const [job, setJob] = useState<AutomationRepairJob | null>(null);
  const [settings, setSettings] = useState<AutomationRepairSettings | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const currentJob = useRef<AutomationRepairJob | null>(null);
  currentJob.current = job;

  useEffect(() => {
    let cancelled = false;
    setLoadingExecution(Boolean(build));
    setError(null);
    if (!build) {
      setExecution(run.currentExecution ?? null);
      return;
    }
    testRunsApi
      .listExecutions(run.id, { index: Number(build) })
      .then((response) => {
        const selected = response.data[0];
        if (!selected) throw new Error("Build not found");
        return testRunsApi.getExecution(run.id, selected.id);
      })
      .then((response) => {
        if (!cancelled) setExecution(response.data);
      })
      .catch((failure) => {
        if (!cancelled) {
          setExecution(null);
          setError(
            failure instanceof Error ? failure.message : "Could not load build",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingExecution(false);
      });
    return () => {
      cancelled = true;
    };
  }, [build, run]);

  useEffect(() => {
    let cancelled = false;
    automationRepairsApi
      .settings(run.projectId)
      .then((response) => {
        if (!cancelled) setSettings(response.data);
      })
      .catch((failure) => {
        if (!cancelled)
          setError(
            failure instanceof Error
              ? failure.message
              : "Could not load repair settings",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [run.projectId]);

  const refresh = useCallback(async () => {
    const version = ++request.current;
    if (!execution?.id || loadingExecution) {
      if (!loadingExecution) setLoading(false);
      return;
    }
    setRefreshing(true);
    try {
      const list = await automationRepairsApi.list(run.id, execution.id);
      const id = requested ?? list.data[0]?.id;
      if (!id) {
        if (version === request.current) {
          setJob(null);
          setError(null);
        }
        return;
      }
      let detail;
      try {
        detail = await automationRepairsApi.get(run.id, id);
      } catch (failure) {
        if (!list.data[0] || list.data[0].id === id) throw failure;
        detail = await automationRepairsApi.get(run.id, list.data[0].id);
      }
      if (version !== request.current) return;
      if (
        detail.data.executionId !== undefined &&
        detail.data.executionId !== execution.id
      )
        throw new Error("This investigation belongs to a different build.");
      const loadedCount =
        currentJob.current?.id === detail.data.id
          ? (currentJob.current.cases?.length ?? 0)
          : 0;
      const pages = [];
      for (let offset = 50; offset < loadedCount; offset += 50)
        pages.push(automationRepairsApi.get(run.id, detail.data.id, offset));
      const extra = await Promise.all(pages);
      if (version !== request.current) return;
      const report = {
        ...detail.data,
        cases: [
          ...(detail.data.cases ?? []),
          ...extra.flatMap((page) => page.data.cases ?? []),
        ],
        hasMoreCases:
          extra.at(-1)?.data.hasMoreCases ?? detail.data.hasMoreCases,
      };
      setJob(report);
      setError(null);
    } catch (failure) {
      if (version === request.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not load build investigation",
        );
    } finally {
      if (version === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [run.id, execution?.id, loadingExecution, requested]);

  useEffect(() => {
    setJob(null);
    setLoading(true);
    void refresh();
    const timer = window.setInterval(() => {
      if (
        ["queued", "running"].includes(currentJob.current?.status ?? "") ||
        ["pending", "publishing"].includes(
          currentJob.current?.publicationStatus ?? "",
        )
      )
        void refresh();
    }, 5000);
    return () => {
      ++request.current;
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!job || requested === job.id) return;
    const params = new URLSearchParams(search.toString());
    params.set("view", "repair-lab");
    params.set("repairJob", String(job.id));
    if (job.executionIndex) params.set("build", String(job.executionIndex));
    router.replace(`/projects/${run.projectId}/test-runs/${run.id}?${params}`, {
      scroll: false,
    });
  }, [
    job?.id,
    job?.executionIndex,
    requested,
    router,
    search,
    run.id,
    run.projectId,
  ]);

  // The run detail endpoint puts current-build cases on run.items; explicit
  // build lookups put them on execution.items. Never borrow current cases for
  // a different selected build.
  const executionItems = execution?.items ?? (!build ? run.items : []) ?? [];
  const failureCount = execution?.summary
    ? (execution.summary.byExecutionStatus.failed ?? 0) +
      (execution.summary.byExecutionStatus.error ?? 0)
    : executionItems.filter((item) =>
        item.tcRefId != null &&
        ["failed", "error"].includes(item.executionStatus),
      ).length;
  const ready = Boolean(
    execution?.repairReportsReadyAt &&
    ["failed", "completed"].includes(execution.status),
  );
  const reason = !canWrite
    ? "You need permission to manage test runs to start an investigation."
    : !run.repairAgentEnabled
      ? "Repair agent is off for this run. Enable it in run settings."
      : !ready
        ? "Waiting for the build and its final results/evidence upload to complete."
        : !failureCount
          ? "This build has no failed cases to investigate."
          : null;
  const investigate = async () => {
    if (!execution || reason || job || queueing || loading) return;
    setQueueing(true);
    setError(null);
    try {
      const response = await automationRepairsApi.create(run.id, {
        executionId: execution.id,
      });
      setJob(response.data);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not queue build investigation",
      );
    } finally {
      setQueueing(false);
    }
  };
  const publish = async () => {
    if (!job || publishing || !canWrite) return;
    setPublishing(true);
    try {
      await automationRepairsApi.publish(run.id, job.id);
      await refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not request draft PR creation",
      );
    } finally {
      setPublishing(false);
    }
  };
  const more = async () => {
    if (!job || loadingMore) return;
    const id = job.id;
    const offset = job.cases?.length ?? 0;
    setLoadingMore(true);
    try {
      const response = await automationRepairsApi.get(run.id, id, offset);
      setJob((current) =>
        current?.id === id
          ? {
              ...current,
              cases: [...(current.cases ?? []), ...(response.data.cases ?? [])],
              hasMoreCases: response.data.hasMoreCases,
            }
          : current,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not load more case outcomes",
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section
      className="mx-auto flex w-full max-w-6xl flex-col gap-6"
      aria-label="Automation repair agent"
    >
      <TestRunPageTabs projectId={run.projectId} runId={run.id} />
      <header className="flex flex-col gap-3">
        <Link
          href={`/projects/${run.projectId}/test-runs/${run.id}${build ? `?build=${encodeURIComponent(build)}` : ""}`}
          className="flex w-fit items-center gap-1 text-sm text-[var(--body)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to results
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[var(--display-sm)] font-normal tracking-tight">Build #{execution?.executionIndex ?? "…"} repair report</h1>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {run.name}{job ? ` · Repair #${job.id}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {job && <Button variant="outline" disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCw data-icon="inline-start" aria-hidden="true" className={refreshing ? "animate-spin motion-reduce:animate-none" : undefined} />
            {refreshing ? "Refreshing…" : "Refresh report"}
          </Button>}
          <Button variant="outline" asChild>
            <Link href={`/projects/${run.projectId}/settings/repair-agent`}>
              <Settings2 data-icon="inline-start" aria-hidden="true" />
              Repair settings
            </Link>
          </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!job && <Badge variant="outline">
            {!settings ? "Loading trigger mode…" : settings.autoQueueEnabled
              ? "Automatic trigger enabled"
              : "Manual trigger · automatic off"}
          </Badge>}
          {!job && <Badge variant="outline">
            {run.repairAgentEnabled
              ? "Enabled for this run"
              : "Off for this run"}
          </Badge>}
        </div>
      </header>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Investigation needs attention</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {error && !job && (
        <div>
          <Button variant="outline" onClick={() => void refresh()}>
            Retry loading report
          </Button>
        </div>
      )}
      {loadingExecution || loading ? (
        <p
          aria-live="polite"
          className="text-sm text-[var(--muted-foreground)]"
        >
          Loading build report…
        </p>
      ) : job ? (
        <>
          <AutomatedRepairJobDetail
            key={job.id}
            run={run}
            job={job}
            settings={settings}
            publishing={publishing}
            canManage={canWrite}
            onPublish={() => void publish()}
          />
          {job.hasMoreCases && (
            <Button
              variant="outline"
              disabled={loadingMore}
              onClick={() => void more()}
            >
              {loadingMore ? "Loading…" : "Load more case outcomes"}
            </Button>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-5">
          <h2 className="text-lg font-semibold">
            {ready && !failureCount
              ? "No repair needed"
              : "Investigate this build"}
          </h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            {failureCount} failed/error cases. One investigation reviews up to 20
            failing cases in saved case order and produces one report. Remaining
            failures are marked uninvestigated and are not processed automatically.
          </p>
          {!settings?.autoQueueEnabled && (
            <p className="text-sm text-[var(--muted-foreground)]">
              Automatic triggering is off in this environment. Start manually
              for local testing.
            </p>
          )}
          {reason && (
            <p role="status" className="text-sm text-[var(--muted-foreground)]">
              {reason}
            </p>
          )}
          {reason?.includes("off for this run") && (
            <Link
              href={`/projects/${run.projectId}/test-runs/${run.id}/settings`}
              className="text-sm underline"
            >
              Edit test run
            </Link>
          )}
          <div>
            <Button
              variant="cta"
              disabled={Boolean(reason) || queueing || Boolean(error)}
              onClick={() => void investigate()}
            >
              {queueing ? "Queuing…" : "Investigate this build"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
