/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type QRType = 'PIX' | 'BOLETO' | 'URL' | 'WIFI' | 'VCARD' | 'TEXT';

export interface ScanResult {
  id?: number;
  content: string;
  type: QRType;
  timestamp: number;
  label: string;
  metadata?: any;
}

export interface PIXMetadata {
  merchantName?: string;
  amount?: string;
  city?: string;
  pixKey?: string;
  transactionId?: string;
  merchantCategoryCode?: string;
}

export interface BoletoMetadata {
  formattedCode?: string;
  isBarcode?: boolean;
}

export interface URLMetadata {
  isSuspicious?: boolean;
  isShortened?: boolean;
  isUnsecure?: boolean;
  domain?: string;
}

export interface WiFiMetadata {
  ssid?: string;
  password?: string;
  encryption?: string;
}
