import http from 'node:http';
import fs from 'node:fs';
import { WebSocketServer } from 'ws';
import { addParticipant, applyAction, createRealtimeTable, dealNextHand, startHand } from '@poker/engine/game-play';
import type { ClientToServerEvent, ServerToClientEvent, TableSnapshot } from '@poker/shared/realtime';
import { getWorkspaceDataDir, getWorkspaceDataFile } from '@poker/shared/persistence';

type TableRoom = {
  snapshot: TableSnapshot;
  sockets: Set<import('ws').WebSocket>;
};

const dataDir = getWorkspaceDataDir();
const roomsFile = getWorkspaceDataFile('rooms.json');
const rooms = new Map<string, TableRoom>();

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function persistRooms() {
  ensureDataDir();
  const payload = [...rooms.entries()].map(([tableId, room]) => ({
    tableId,
    snapshot: room.snapshot
  }));

  fs.writeFileSync(roomsFile, JSON.stringify(payload, null, 2), 'utf8');
}

function loadRooms() {
  if (!fs.existsSync(roomsFile)) {
    return;
  }

  try {
    const rawRooms = JSON.parse(fs.readFileSync(roomsFile, 'utf8')) as Array<{
      tableId: string;
      snapshot: TableSnapshot;
    }>;

    for (const entry of rawRooms) {
      rooms.set(entry.tableId, {
        snapshot: entry.snapshot,
        sockets: new Set()
      });
    }
  } catch {
    rooms.clear();
  }
}

loadRooms();

function getOrCreateRoom(tableId: string) {
  const existing = rooms.get(tableId);
  if (existing) {
    return existing;
  }

  const room: TableRoom = {
    snapshot: {
      tableId,
      state: createRealtimeTable(tableId, []),
      connectedUsers: []
    },
    sockets: new Set()
  };

  rooms.set(tableId, room);
  return room;
}

function broadcast(room: TableRoom) {
  const payload: ServerToClientEvent = {
    type: 'snapshot',
    snapshot: room.snapshot
  };

  for (const socket of room.sockets) {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }
}

const server = http.createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ ok: true, service: 'poker-realtime' }));
});

const websocketServer = new WebSocketServer({ server });

websocketServer.on('connection', (socket) => {
  const connected: ServerToClientEvent = { type: 'connected', serverTime: new Date().toISOString() };
  socket.send(JSON.stringify(connected));

  socket.on('message', (rawMessage) => {
    try {
      const event = JSON.parse(rawMessage.toString()) as ClientToServerEvent;
      const room = getOrCreateRoom(event.tableId);

      if (event.type === 'join-table') {
        room.sockets.add(socket);
        room.snapshot.connectedUsers = room.snapshot.connectedUsers.includes(event.userId)
          ? room.snapshot.connectedUsers
          : [...room.snapshot.connectedUsers, event.userId];
        room.snapshot.state = addParticipant(room.snapshot.state, {
          userId: event.userId,
          username: event.username
        });
        if (room.snapshot.state.stage === 'waiting' && room.snapshot.state.players.length >= 2) {
          room.snapshot.state = startHand(room.snapshot.state);
        }
        persistRooms();
        broadcast(room);
        return;
      }

      if (event.type === 'leave-table') {
        room.snapshot.connectedUsers = room.snapshot.connectedUsers.filter((userId) => userId !== event.userId);
        room.sockets.delete(socket);
        persistRooms();
        broadcast(room);
        return;
      }

      if (event.type === 'action') {
        room.snapshot.state = applyAction(room.snapshot.state, event.userId, { type: event.action, amount: event.amount ?? 0 });
        persistRooms();
        broadcast(room);
        return;
      }

      if (event.type === 'deal-next-hand') {
        room.snapshot.state = dealNextHand(room.snapshot.state);
        persistRooms();
        broadcast(room);
      }
    } catch (error) {
      const payload: ServerToClientEvent = {
        type: 'error',
        message: error instanceof Error ? error.message : 'Unknown websocket error'
      };

      socket.send(JSON.stringify(payload));
    }
  });
});

const port = Number(process.env.PORT ?? 4010);

server.listen(port, () => {
  console.log(`Poker realtime server running on http://localhost:${port}`);
});