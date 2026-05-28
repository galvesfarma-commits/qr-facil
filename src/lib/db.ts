/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import Dexie, { Table } from 'dexie';
import { ScanResult } from '../types';

export class QRDatabase extends Dexie {
  scans!: Table<ScanResult>;
  access!: Table<{ id: string; lifetime: boolean }>;

  constructor() {
    super('QRDatabase');
    this.version(2).stores({
      scans: '++id, timestamp, type',
      access: 'id'
    });
  }
}

export const db = new QRDatabase();
