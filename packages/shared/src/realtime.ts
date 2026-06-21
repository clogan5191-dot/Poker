import type { TableState } from '@poker/engine';

export type TableSnapshot = {
  tableId: string;
  state: TableState;
  connectedUsers: string[];
};

export type ClientToServerEvent =
  | {
      type: 'join-table';
      tableId: string;
      userId: string;
      username: string;
    }
  | {
      type: 'action';
      tableId: string;
      userId: string;
      action: 'check' | 'call' | 'raise' | 'fold';
      amount?: number;
    }
  | {
      type: 'deal-next-hand';
      tableId: string;
      userId: string;
    }
  | {
      type: 'leave-table';
      tableId: string;
      userId: string;
    };

export type ServerToClientEvent =
  | {
      type: 'snapshot';
      snapshot: TableSnapshot;
    }
  | {
      type: 'error';
      message: string;
    }
  | {
      type: 'connected';
      serverTime: string;
    };