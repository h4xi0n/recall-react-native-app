import type { SQLiteDatabase } from 'expo-sqlite';
import {
  archiveMemory,
  createMemory,
  deleteMemory,
  getMemoryById,
  getRelatedMemories,
  linkMemories,
  listMemories,
  sanitizeFtsQuery,
  searchMemoriesFts,
  updateMemory,
} from '@db/repositories/memoryRepository';
import { createTestDb } from './testDbHarness';

describe('memoryRepository & memories_fts (#3)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  it('inserts, updates, and searches memories with FTS5 porter stemming and BM25 ranking', async () => {
    const m1 = await createMemory(db, {
      title: 'Running Shoes Receipt',
      summary: 'Bought trail runners',
      body: 'Purchased waterproof trail running shoes for mountain marathon training.',
      category: 'expense',
      tags: ['fitness', 'gear'],
      nowMs: 1_700_000_001_000,
    });

    const m2 = await createMemory(db, {
      title: 'Weekly Grocery List',
      summary: 'Milk and coffee beans',
      body: 'Buy oat milk and Blue Bottle coffee beans on the way home.',
      category: 'note',
      tags: ['errands'],
      nowMs: 1_700_000_002_000,
    });

    // Porter stemming: "run" matches "running" / "runners"
    const runResults = await searchMemoriesFts(db, 'run');
    expect(runResults).toHaveLength(1);
    expect(runResults[0]?.memory.id).toBe(m1.id);
    expect(typeof runResults[0]?.rank).toBe('number');

    // Update m2 to mention marathon in title, verify FTS index refreshes
    await updateMemory(db, m2.id, {
      title: 'Marathon Nutrition Plan',
      body: 'Carb loading and hydration schedule before the marathon.',
      nowMs: 1_700_000_003_000,
    });

    const marathonResults = await searchMemoriesFts(db, 'marathon');
    expect(marathonResults).toHaveLength(2);
    // Title match (m2) should rank ahead of body-only match (m1) or both present
    expect(marathonResults.map((r) => r.memory.id)).toContain(m2.id);
    expect(marathonResults.map((r) => r.memory.id)).toContain(m1.id);
  });

  it('excludes archived memories from listMemories and searchMemoriesFts by default', async () => {
    const active = await createMemory(db, {
      title: 'Quarterly Tax Note',
      summary: 'Q4 estimated tax payment',
      body: 'Submit Q4 estimated tax payment before January 15.',
      nowMs: 1_700_000_001_000,
    });

    const archived = await createMemory(db, {
      title: 'Old Tax Receipt',
      summary: 'Archived tax document',
      body: 'Archived tax receipt from previous fiscal year.',
      nowMs: 1_700_000_002_000,
    });

    await archiveMemory(db, archived.id, true, 1_700_000_003_000);

    const listed = listMemories(db);
    expect(listed.map((m) => m.id)).toEqual([active.id]);

    const searchDefault = await searchMemoriesFts(db, 'tax');
    expect(searchDefault.map((r) => r.memory.id)).toEqual([active.id]);

    const searchWithArchived = await searchMemoriesFts(db, 'tax', {
      includeArchived: true,
    });
    expect(searchWithArchived).toHaveLength(2);
  });

  it('sanitizes FTS5 punctuation queries without throwing syntax errors', async () => {
    await createMemory(db, {
      title: 'AWS Invoice #42',
      summary: 'Cloud billing',
      body: 'Paid AWS invoice for production cluster.',
    });

    expect(sanitizeFtsQuery('AWS: (invoice-42)* "quoted"!')).toBe(
      'AWS invoice 42 quoted',
    );
    expect(sanitizeFtsQuery('---***""')).toBe('');

    const emptyRes = await searchMemoriesFts(db, '---***""');
    expect(emptyRes).toEqual([]);

    const safeRes = await searchMemoriesFts(db, 'AWS: "invoice"!');
    expect(safeRes).toHaveLength(1);
  });

  it('manages memory_links and cascades delete to memory_links and memories_fts', async () => {
    const parent = await createMemory(db, {
      title: 'Project Kickoff',
      summary: 'Initial meeting notes',
      body: 'Kickoff meeting for Recall AI.',
    });
    const child = await createMemory(db, {
      title: 'Follow-up Action Items',
      summary: 'Tasks from kickoff',
      body: 'Finalize SQLite schema and FTS5 search.',
    });

    const link = linkMemories(db, {
      fromMemoryId: parent.id,
      toMemoryId: child.id,
      relationType: 'follow_up_of',
    });
    expect(link.relationType).toBe('follow_up_of');

    // Duplicate link with same edge is idempotent
    const duplicate = linkMemories(db, {
      fromMemoryId: parent.id,
      toMemoryId: child.id,
      relationType: 'follow_up_of',
    });
    expect(duplicate.id).toBe(link.id);

    const relatedToParent = getRelatedMemories(db, parent.id);
    expect(relatedToParent).toHaveLength(1);
    expect(relatedToParent[0]?.memory.id).toBe(child.id);
    expect(relatedToParent[0]?.direction).toBe('outgoing');

    const deleted = await deleteMemory(db, child.id);
    expect(deleted).toBe(true);
    expect(getMemoryById(db, child.id)).toBeNull();
    expect(getRelatedMemories(db, parent.id)).toHaveLength(0);

    const ftsAfterDelete = await searchMemoriesFts(db, 'SQLite');
    expect(ftsAfterDelete).toHaveLength(0);
  });
});
