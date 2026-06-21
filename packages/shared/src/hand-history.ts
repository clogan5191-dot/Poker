import type { HandEvent } from '@poker/engine';
import type { TableSnapshot } from './realtime';

export type PersistedRoomSnapshot = {
  tableId: string;
  snapshot: TableSnapshot;
};

export type HandHistoryEntry = {
  tableId: string;
  handId: string | null;
  summary: string;
  winnerName: string | null;
  actionCount: number;
  eventCount: number;
  recentEvents: string[];
};

export function describeHandEvent(event: HandEvent) {
  if (event.type === 'table-created') {
    return `Table created: ${event.tableId}`;
  }

  if (event.type === 'player-joined') {
    return `${event.username} joined`;
  }

  if (event.type === 'hand-started') {
    return `Hand started ${event.handId}`;
  }

  if (event.type === 'street-advanced') {
    return `Street advanced to ${event.street}`;
  }

  if (event.type === 'player-action') {
    return `${event.userId} ${event.action} ${event.amount} (contributed ${event.contributed}, pot ${event.pot})`;
  }

  if (event.type === 'showdown') {
    return `Showdown ${event.handName}: ${event.winners.join(', ') || 'no winners'}`;
  }

  return `Hand complete: ${event.winnerName ?? 'nobody'}`;
}

export function summarizeHandEvents(tableId: string, events: HandEvent[]): HandHistoryEntry[] {
  const entries: HandHistoryEntry[] = [];
  let currentHandId: string | null = null;
  let currentEvents: HandEvent[] = [];

  for (const event of events) {
    if (event.type === 'hand-started') {
      if (currentEvents.length > 0) {
        entries.push(createEntry(tableId, currentHandId, currentEvents));
      }

      currentHandId = event.handId;
      currentEvents = [event];
      continue;
    }

    currentEvents.push(event);

    if (event.type === 'hand-complete') {
      entries.push(createEntry(tableId, currentHandId, currentEvents));
      currentHandId = null;
      currentEvents = [];
    }
  }

  return entries;
}

export function buildPlayerHandHistory(rooms: PersistedRoomSnapshot[], allowedTableIds?: string[]) {
  const allowed = allowedTableIds && allowedTableIds.length > 0 ? new Set(allowedTableIds) : null;
  return rooms
    .filter((room) => (allowed ? allowed.has(room.tableId) : true))
    .flatMap((room) => summarizeHandEvents(room.tableId, room.snapshot.state.handEvents))
    .slice()
    .reverse();
}

export function findHandHistoryEntry(room: PersistedRoomSnapshot, handId: string) {
  const entries = summarizeHandEvents(room.tableId, room.snapshot.state.handEvents);
  return entries.find((entry) => entry.handId === handId) ?? null;
}

export function findHandEventSlice(room: PersistedRoomSnapshot, handId: string) {
  const events: HandEvent[] = [];
  let collecting = false;

  for (const event of room.snapshot.state.handEvents) {
    if (event.type === 'hand-started') {
      collecting = event.handId === handId;
      if (collecting) {
        events.push(event);
      }
      continue;
    }

    if (!collecting) {
      continue;
    }

    events.push(event);

    if (event.type === 'hand-complete') {
      break;
    }
  }

  return events;
}

function createEntry(tableId: string, handId: string | null, events: HandEvent[]): HandHistoryEntry {
  const eventLabels = events.map(describeHandEvent);
  const actionCount = events.filter((event) => event.type === 'player-action').length;
  const completion = events.find((event) => event.type === 'hand-complete');
  const showdown = events.find((event) => event.type === 'showdown');
  const winnerName = completion && completion.type === 'hand-complete' ? completion.winnerName : null;
  const summary = completion || showdown ? `Winner: ${winnerName ?? showdown?.handName ?? 'Pending'}` : 'Hand in progress';

  return {
    tableId,
    handId,
    summary,
    winnerName,
    actionCount,
    eventCount: events.length,
    recentEvents: eventLabels.slice(-4)
  };
}