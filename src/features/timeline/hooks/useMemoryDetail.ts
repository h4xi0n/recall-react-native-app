import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import {
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
  type AsyncState,
} from '@core/utils/asyncState';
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
import type {
  CaptureRow,
  EventRow,
  ExpenseRow,
  MemoryRow,
  ReminderRow,
} from '@db/schema';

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
  readonly title: string;
  readonly summary: string;
  readonly category: MemoryCategory;
  readonly tags: readonly string[];
}

/** Loads a single memory, its source capture, linked extractions, and graph relations with edit/link mutations. */
export function useMemoryDetail(memoryId: string): {
  readonly state: AsyncState<MemoryDetailData>;
  readonly isMutating: boolean;
  readonly refresh: () => Promise<void>;
  readonly editMemory: (payload: EditMemoryPayload) => Promise<void>;
  readonly deleteCurrentMemory: () => Promise<boolean>;
  readonly linkRelatedMemory: (
    toMemoryId: string,
    relationType: MemoryRelationType,
  ) => Promise<void>;
  readonly unlinkRelatedMemory: (
    relatedMemoryId: string,
    relationType: MemoryRelationType,
    direction: 'outgoing' | 'incoming',
  ) => Promise<void>;
} {
  const db = useSQLiteContext();
  const [state, setState] = useState<AsyncState<MemoryDetailData>>(loadingState());
  const [isMutating, setIsMutating] = useState(false);

  const load = useCallback(async () => {
    try {
      const memory = getMemoryById(db, memoryId);
      if (!memory) {
        setState(emptyState());
        return;
      }

      const capture = memory.captureId ? getCaptureById(db, memory.captureId) : null;
      const expenses = listExpensesByMemoryId(db, memory.id);
      const reminders = listReminders(db, { limit: 100 }).filter(
        (r) => r.memoryId === memory.id,
      );
      const events = listEvents(db, { limit: 100 }).filter(
        (e) => e.memoryId === memory.id,
      );
      const relatedMemories = getRelatedMemories(db, memory.id);

      const linkedIds = new Set(relatedMemories.map((r) => r.memory.id));
      linkedIds.add(memory.id);
      const linkCandidates = listMemories(db, { limit: 15 }).filter(
        (candidate) => !linkedIds.has(candidate.id),
      );

      setState(
        successState({
          memory,
          capture,
          expenses,
          reminders,
          events,
          relatedMemories,
          linkCandidates: linkCandidates.slice(0, 5),
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'MEMORY_DETAIL_ERROR')));
    }
  }, [db, memoryId]);

  useEffect(() => {
    void load();
  }, [load]);

  const editMemory = useCallback(
    async (payload: EditMemoryPayload) => {
      setIsMutating(true);
      try {
        await updateMemory(db, memoryId, {
          title: payload.title,
          summary: payload.summary,
          category: payload.category,
          tags: payload.tags,
        });
        await load();
      } finally {
        setIsMutating(false);
      }
    },
    [db, load, memoryId],
  );

  const deleteCurrentMemory = useCallback(async (): Promise<boolean> => {
    setIsMutating(true);
    try {
      return await deleteMemory(db, memoryId);
    } finally {
      setIsMutating(false);
    }
  }, [db, memoryId]);

  const linkRelatedMemory = useCallback(
    async (toMemoryId: string, relationType: MemoryRelationType) => {
      setIsMutating(true);
      try {
        linkMemories(db, {
          fromMemoryId: memoryId,
          toMemoryId,
          relationType,
        });
        await load();
      } finally {
        setIsMutating(false);
      }
    },
    [db, load, memoryId],
  );

  const unlinkRelatedMemory = useCallback(
    async (
      relatedMemoryId: string,
      relationType: MemoryRelationType,
      direction: 'outgoing' | 'incoming',
    ) => {
      setIsMutating(true);
      try {
        if (direction === 'outgoing') {
          unlinkMemories(db, memoryId, relatedMemoryId, relationType);
        } else {
          unlinkMemories(db, relatedMemoryId, memoryId, relationType);
        }
        await load();
      } finally {
        setIsMutating(false);
      }
    },
    [db, load, memoryId],
  );

  return {
    state,
    isMutating,
    refresh: load,
    editMemory,
    deleteCurrentMemory,
    linkRelatedMemory,
    unlinkRelatedMemory,
  };
}
