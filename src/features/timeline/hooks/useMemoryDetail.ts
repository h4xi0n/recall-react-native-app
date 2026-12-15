import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getCaptureById } from '@db/repositories/captureRepository';
import {
  listEvents,
  listExpensesByMemoryId,
  listReminders,
} from '@db/repositories/extractionRepository';
import {
  deleteMemory,
  getMemoryById,
  getRelatedMemories,
  linkMemories,
  listMemories,
  unlinkMemories,
  updateMemory,
  type MemoryCategory,
  type MemoryRelationType,
  type RelatedMemoryResult,
} from '@db/repositories/memoryRepository';
import { enqueueOutbox } from '@db/repositories/outboxRepository';
import type {
  CaptureRow,
  EventRow,
  ExpenseRow,
  MemoryRow,
  ReminderRow,
} from '@db/schema';
import {
  type AsyncState,
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';

export interface MemoryDetailData {
  readonly memory: MemoryRow;
  readonly capture: CaptureRow | null;
  readonly expenses: readonly ExpenseRow[];
  readonly reminders: readonly ReminderRow[];
  readonly events: readonly EventRow[];
  readonly relatedMemories: readonly RelatedMemoryResult[];
  readonly linkCandidates: readonly MemoryRow[];
}

export interface EditMemoryPayload {
  readonly title?: string;
  readonly summary?: string;
  readonly category?: MemoryCategory;
  readonly tags?: readonly string[];
}

export interface UseMemoryDetailResult {
  readonly state: AsyncState<MemoryDetailData>;
  readonly isMutating: boolean;
  readonly refresh: () => Promise<void>;
  readonly editMemory: (updates: EditMemoryPayload) => Promise<MemoryRow | null>;
  readonly deleteCurrentMemory: () => Promise<boolean>;
  readonly linkRelatedMemory: (
    toMemoryId: string,
    relationType?: MemoryRelationType,
  ) => Promise<void>;
  readonly unlinkRelatedMemory: (
    relatedMemoryId: string,
    relationType: MemoryRelationType,
    direction: 'outgoing' | 'incoming',
  ) => Promise<void>;
}

export function useMemoryDetail(memoryId: string): UseMemoryDetailResult {
  const sqlite = useSQLiteContext();
  const [state, setState] = useState<AsyncState<MemoryDetailData>>(loadingState());
  const [isMutating, setIsMutating] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!memoryId) {
      setState(emptyState());
      return;
    }

    setState((prev) => (prev.status === 'success' ? prev : loadingState()));
    try {
      const memory = getMemoryById(sqlite, memoryId);
      if (!memory) {
        setState(emptyState());
        return;
      }

      const capture = memory.captureId
        ? getCaptureById(sqlite, memory.captureId)
        : null;
      const expenses = listExpensesByMemoryId(sqlite, memoryId);
      const reminders = listReminders(sqlite, { limit: 100 }).filter(
        (r) => r.memoryId === memoryId,
      );
      const events = listEvents(sqlite, { limit: 100 }).filter(
        (e) => e.memoryId === memoryId,
      );
      const relatedMemories = getRelatedMemories(sqlite, memoryId);
      const linkedIds = new Set(relatedMemories.map((r) => r.memory.id));
      const linkCandidates = listMemories(sqlite, { limit: 20 }).filter(
        (m) => m.id !== memoryId && !linkedIds.has(m.id),
      );

      setState(
        successState({
          memory,
          capture,
          expenses,
          reminders,
          events,
          relatedMemories,
          linkCandidates,
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'MEMORY_DETAIL_LOAD_ERROR')));
    }
  }, [sqlite, memoryId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const editMemory = useCallback(
    async (updates: EditMemoryPayload): Promise<MemoryRow | null> => {
      setIsMutating(true);
      try {
        const updated = await updateMemory(sqlite, memoryId, updates);
        await loadDetail();
        return updated;
      } finally {
        setIsMutating(false);
      }
    },
    [sqlite, memoryId, loadDetail],
  );

  const deleteCurrentMemory = useCallback(async (): Promise<boolean> => {
    setIsMutating(true);
    try {
      const existing = getMemoryById(sqlite, memoryId);
      if (!existing) {
        return false;
      }

      if (existing.aurxDocumentId) {
        await enqueueOutbox(sqlite, {
          operationType: 'delete_aurx_doc',
          entityTable: 'memories',
          entityId: existing.id,
          payload: {
            memoryId: existing.id,
            aurxDocumentId: existing.aurxDocumentId,
          },
        });
      }

      const deleted = await deleteMemory(sqlite, existing.id);
      if (deleted) {
        setState(emptyState());
      }
      return deleted;
    } finally {
      setIsMutating(false);
    }
  }, [sqlite, memoryId]);

  const linkRelatedMemory = useCallback(
    async (
      toMemoryId: string,
      relationType: MemoryRelationType = 'related_to',
    ): Promise<void> => {
      setIsMutating(true);
      try {
        linkMemories(sqlite, {
          fromMemoryId: memoryId,
          toMemoryId,
          relationType,
        });
        await loadDetail();
      } finally {
        setIsMutating(false);
      }
    },
    [sqlite, memoryId, loadDetail],
  );

  const unlinkRelatedMemory = useCallback(
    async (
      relatedMemoryId: string,
      relationType: MemoryRelationType,
      direction: 'outgoing' | 'incoming',
    ): Promise<void> => {
      setIsMutating(true);
      try {
        const fromId = direction === 'outgoing' ? memoryId : relatedMemoryId;
        const toId = direction === 'outgoing' ? relatedMemoryId : memoryId;
        unlinkMemories(sqlite, fromId, toId, relationType);
        await loadDetail();
      } finally {
        setIsMutating(false);
      }
    },
    [sqlite, memoryId, loadDetail],
  );

  return {
    state,
    isMutating,
    refresh: loadDetail,
    editMemory,
    deleteCurrentMemory,
    linkRelatedMemory,
    unlinkRelatedMemory,
  };
}
