/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { QRType, ScanResult, PIXMetadata } from '../types';

/**
 * Smart detection engine for QR content
 */
export function identifyQRType(content: string): QRType {
  const trimmed = content.trim();

  // PIX Detection (BR Code starts with 000201)
  if (trimmed.startsWith('000201') && trimmed.includes('BR.GOV.BCB.PIX')) {
    return 'PIX';
  }

  // Boleto Detection (Numeric lines: 44 digits for raw barcode, 47/48 for formatted line)
  if (/^\d{44}$/.test(trimmed) || /^\d{47,48}$/.test(trimmed)) {
    return 'BOLETO';
  }

  // URL Detection
  if (/^https?:\/\//i.test(trimmed)) {
    return 'URL';
  }

  // WiFi Detection
  if (trimmed.startsWith('WIFI:')) {
    return 'WIFI';
  }

  // vCard Detection
  if (trimmed.startsWith('BEGIN:VCARD')) {
    return 'VCARD';
  }

  return 'TEXT';
}

/**
 * Extracts metadata for PIX payments
 * Based on EMV QRCPS (Merchant Presented Mode)
 */
export function parsePIX(payload: string): PIXMetadata {
  const metadata: PIXMetadata = {};
  
  let i = 0;
  while (i < payload.length) {
    const tag = payload.substring(i, i + 2);
    const lengthStr = payload.substring(i + 2, i + 4);
    const length = parseInt(lengthStr, 10);
    
    if (isNaN(length)) break;
    
    const value = payload.substring(i + 4, i + 4 + length);
    
    switch (tag) {
      case '26': {
        // Tag 26 is Merchant Account Information - Specific for PIX
        // Inside tag 26, there are sub-tags. Tag 01 is usually the PIX Key.
        let j = 0;
        while (j < value.length) {
          const subTag = value.substring(j, j + 2);
          const subLength = parseInt(value.substring(j + 2, j + 4), 10);
          if (isNaN(subLength)) break;
          const subValue = value.substring(j + 4, j + 4 + subLength);
          if (subTag === '01') metadata.pixKey = subValue;
          j += 4 + subLength;
        }
        break;
      }
      case '52': metadata.merchantCategoryCode = value; break;
      case '54': metadata.amount = value; break;
      case '59': metadata.merchantName = value; break;
      case '60': metadata.city = value; break;
      case '62': {
        // Tag 62 is Additional Data Field Template
        let j = 0;
        while (j < value.length) {
          const subTag = value.substring(j, j + 2);
          const subLength = parseInt(value.substring(j + 2, j + 4), 10);
          if (isNaN(subLength)) break;
          const subValue = value.substring(j + 4, j + 4 + subLength);
          if (subTag === '05') metadata.transactionId = subValue;
          j += 4 + subLength;
        }
        break;
      }
    }
    
    i += 4 + length;
  }

  return metadata;
}

/**
 * Formats boleto/barcode into a human-readable "linha digitável" if possible
 * For Brazilian bank slips, converts 44-digit barcode to 47-digit linha digitável
 */
export function formatBoleto(content: string): { formattedCode: string, isBarcode: boolean } {
  const digits = content.replace(/\D/g, '');
  
  // Basic Barcode (44 digits) -> Convert to Linha Digitável (47 digits)
  if (digits.length === 44) {
    const calcDV = (num: string) => {
      let sum = 0;
      let multiplier = 2;
      for (let i = num.length - 1; i >= 0; i--) {
        let res = parseInt(num[i]) * multiplier;
        sum += res > 9 ? (res - 9) : res;
        multiplier = multiplier === 2 ? 1 : 2;
      }
      const dv = 10 - (sum % 10);
      return dv === 10 ? 0 : dv;
    };

    try {
      // Group 1: Bank (3) + Currency (1) + First 5 of Field 1 (5) + DV (1)
      const g1 = digits.slice(0, 3) + digits[3] + digits.slice(19, 24);
      const dv1 = calcDV(g1);
      
      // Group 2: Middle 10 of Field 2 (10) + DV (1)
      const g2 = digits.slice(24, 34);
      const dv2 = calcDV(g2);
      
      // Group 3: Last 10 of Field 3 (10) + DV (1)
      const g3 = digits.slice(34, 44);
      const dv3 = calcDV(g3);
      
      // Field 4: Barcode General DV
      const dvG = digits[4];
      
      // Field 5: Expiry Factor (4) + Amount (10)
      const f5 = digits.slice(5, 19);

      const formatted = `${g1.slice(0, 5)}.${g1.slice(5)}${dv1} ${g2.slice(0, 5)}.${g2.slice(5)}${dv2} ${g3.slice(0, 5)}.${g3.slice(5)}${dv3} ${dvG} ${f5}`;
      return { formattedCode: formatted, isBarcode: true };
    } catch {
      return { 
        formattedCode: `${digits.slice(0, 4)} ${digits.slice(4, 11)} ${digits.slice(11, 23)} ${digits.slice(23, 34)} ${digits.slice(34, 44)}`, 
        isBarcode: true 
      };
    }
  }
  
  if (digits.length === 47) {
    // Typical "Linha Digitável" (47 digits) - just format it beautifully
    return {
      formattedCode: `${digits.slice(0, 5)}.${digits.slice(5, 10)} ${digits.slice(10, 15)}.${digits.slice(15, 21)} ${digits.slice(21, 26)}.${digits.slice(26, 32)} ${digits.slice(32, 33)} ${digits.slice(33, 47)}`,
      isBarcode: false
    };
  }

  return { formattedCode: content, isBarcode: digits.length <= 44 };
}

/**
 * Basic security check for URLs
 */
export function checkURLSecurity(url: string) {
  let domain = '';
  try {
    domain = new URL(url).hostname;
  } catch (e) {
    domain = url.split('/')[0];
  }

  const shortenedDomains = [
    'bit.ly', 't.co', 'goo.gl', 'tinyurl.com', 'is.gd', 'buff.ly', 'ow.ly', 'rebrand.ly'
  ];

  const isShortened = shortenedDomains.some(d => domain.toLowerCase().includes(d));
  const isUnsecure = url.startsWith('http://');
  const isSuspicious = isShortened || isUnsecure || domain.split('.').length > 4;

  return { domain, isShortened, isUnsecure, isSuspicious };
}

/**
 * Formats a scan result with proper labels and metadata
 */
export function processScan(content: string): ScanResult {
  const type = identifyQRType(content);
  let metadata: any = undefined;
  let label = content.substring(0, 30);

  if (type === 'PIX') {
    metadata = parsePIX(content);
    label = metadata.merchantName ? `PIX: ${metadata.merchantName}` : 'PIX Copia e Cola';
    if (metadata.amount) label += ` - R$ ${metadata.amount}`;
  } else if (type === 'BOLETO') {
    metadata = formatBoleto(content);
    label = 'Boleto / Código de Barras';
  } else if (type === 'URL') {
    metadata = checkURLSecurity(content);
    label = metadata.domain;
  } else if (type === 'WIFI') {
    const ssidMatch = content.match(/S:([^;]+);/);
    label = ssidMatch ? `WiFi: ${ssidMatch[1]}` : 'WiFi Network';
  }

  return {
    content,
    type,
    timestamp: Date.now(),
    label,
    metadata
  };
}
