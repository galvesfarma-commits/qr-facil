/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import * as pdfjs from 'pdfjs-dist';
import jsQR from 'jsqr';

// Use Vite's ?url suffix to get the URL for the worker file
// @ts-ignore - Vite handled suffix
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';

// Configure worker for pdfjs
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

/**
 * Configure supported formats for wider coverage including barcodes
 */
const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.ITF, // Important for Brazilian Boletos
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

/**
 * Internal helper to scan a canvas using multiple engines (html5-qrcode + jsQR)
 */
async function scanCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const tryJsQR = (cvs: HTMLCanvasElement) => {
    try {
      const imgData = ctx.getImageData(0, 0, cvs.width, cvs.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: "dontInvert",
      });
      return code ? code.data : null;
    } catch (err) {
      console.warn("jsQR failed:", err);
      return null;
    }
  };

  const tryHtml5Qrcode = async (cvs: HTMLCanvasElement): Promise<string | null> => {
    return new Promise((resolve) => {
      const tempId = `temp-scanner-${Math.random().toString(36).substring(2, 11)}`;
      const container = document.createElement('div');
      container.id = tempId;
      container.style.display = 'none';
      document.body.appendChild(container);

      const scanner = new Html5Qrcode(tempId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false
      });

      cvs.toBlob(async (blob) => {
        if (!blob) {
          if (container.parentNode) document.body.removeChild(container);
          return resolve(null);
        }

        try {
          const file = new File([blob], 'snapshot.png', { type: 'image/png' });
          const result = await scanner.scanFileV2(file, false);
          resolve(result.decodedText);
        } catch {
          resolve(null);
        } finally {
          if (container.parentNode) document.body.removeChild(container);
        }
      }, 'image/png', 1.0);
    });
  };

  // MULTI-ENGINE PASS STRATEGY
  
  // 1. ORIGINAL WITH BOTH ENGINES
  // jsQR first as it's faster for basic QR
  let result = tryJsQR(canvas);
  if (result) return result;
  
  result = await tryHtml5Qrcode(canvas);
  if (result) return result;

  // 2. ENHANCED (Grayscale + High Contrast)
  const enhancedCanvas = document.createElement('canvas');
  const ectx = enhancedCanvas.getContext('2d', { willReadFrequently: true });
  if (!ectx) return null;

  enhancedCanvas.width = canvas.width;
  enhancedCanvas.height = canvas.height;
  ectx.filter = 'grayscale(100%) contrast(220%) brightness(110%)';
  ectx.drawImage(canvas, 0, 0);
  
  result = tryJsQR(enhancedCanvas);
  if (result) return result;
  
  result = await tryHtml5Qrcode(enhancedCanvas);
  if (result) return result;

  // 3. SHARPENED & BINARIZED ATTEMPT
  ectx.filter = 'contrast(200%) brightness(100%) grayscale(100%)';
  ectx.drawImage(canvas, 0, 0);
  // Manual sharpening (pseudo)
  ectx.globalAlpha = 0.5;
  ectx.drawImage(canvas, -1, 0);
  ectx.drawImage(canvas, 1, 0);
  ectx.drawImage(canvas, 0, -1);
  ectx.drawImage(canvas, 0, 1);
  ectx.globalAlpha = 1.0;
  
  result = tryJsQR(enhancedCanvas);
  if (result) return result;

  // 4. INVERTED (Dark mode prints)
  ectx.filter = 'invert(100%) grayscale(100%) contrast(180%)';
  ectx.drawImage(canvas, 0, 0);
  result = tryJsQR(enhancedCanvas);
  if (result) return result;
  result = await tryHtml5Qrcode(enhancedCanvas);
  if (result) return result;

  // 5. RESIZED (FOR SMALL CODES IN LARGE IMAGES)
  if (canvas.width > 1200) {
    const scale = 800 / canvas.width;
    enhancedCanvas.width = canvas.width * scale;
    enhancedCanvas.height = canvas.height * scale;
    ectx.filter = 'grayscale(100%) contrast(150%)';
    ectx.drawImage(canvas, 0, 0, enhancedCanvas.width, enhancedCanvas.height);
    result = tryJsQR(enhancedCanvas);
    if (result) return result;
    result = await tryHtml5Qrcode(enhancedCanvas);
    if (result) return result;
  }

  return result;
}

/**
 * Scans an image file for codes (QR/Barcodes)
 */
export async function scanImage(file: File): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject('Could not get context');

        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);

        const result = await scanCanvas(canvas);
        resolve(result ? [result] : []);
      };
      img.onerror = () => reject('Could not load image');
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject('Could not read file');
    reader.readAsDataURL(file);
  });
}

/**
 * Scans all pages of a PDF for codes (QR/Barcodes)
 */
export async function scanPDF(file: File, password?: string): Promise<string[]> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({ 
      data: arrayBuffer,
      password: password,
      disableFontFace: true,
      verbosity: 0
    });

    const pdf = await loadingTask.promise;
    const codes: string[] = [];

    // Process pages
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      // Using a higher scale for better barcode recognition
      const viewport = page.getViewport({ scale: 2.0 }); 
      
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const foundText = await scanCanvas(canvas);
      
      if (foundText) {
        codes.push(foundText);
      }

      page.cleanup();
    }

    return [...new Set(codes)]; // Unique results
  } catch (err: any) {
    if (err?.message?.includes('password')) {
      throw new Error('Este PDF possui senha. Por favor, use um arquivo sem proteção.');
    }
    throw err;
  }
}
