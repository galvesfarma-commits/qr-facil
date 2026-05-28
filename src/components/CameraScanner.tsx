/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { motion, AnimatePresence } from 'motion/react';
import { X, Camera } from 'lucide-react';

interface CameraScannerProps {
  onScan: (content: string) => void;
  onClose: () => void;
}

export const CameraScanner: React.FC<CameraScannerProps> = ({ onScan, onClose }) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const html5QrCode = new Html5Qrcode("reader", {
      verbose: false,
      formatsToSupport: [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.CODE_39,
      ]
    });
    scannerRef.current = html5QrCode;

    const startScanner = async () => {
      try {
        if (isMounted) setIsInitializing(true);
        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            onScan(decodedText);
            stopScanner();
            onClose();
          },
          () => {
            // No-op for scan errors
          }
        );
        if (isMounted) setIsInitializing(false);
      } catch (err: any) {
        console.error("Camera init error:", err);
        if (isMounted) {
          setError("Não foi possível acessar a câmera. Verifique as permissões.");
          setIsInitializing(false);
        }
      }
    };

    startScanner();

    return () => {
      isMounted = false;
      stopScanner();
    };
  }, []);

  const stopScanner = async () => {
    if (scannerRef.current && (scannerRef.current.isScanning || scannerRef.current.getState() !== 1)) {
      try {
        await scannerRef.current.stop();
      } catch (err) {
        // Safe to ignore stop errors during cleanup
      }
    }
  };

  const handleCapture = async () => {
    // Shutter effect: brief flash
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-white z-[60] opacity-0 transition-opacity duration-100 pointer-events-none';
    document.body.appendChild(overlay);
    setTimeout(() => {
      overlay.style.opacity = '0.8';
    }, 0);
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => {
        if (document.body.contains(overlay)) {
          document.body.removeChild(overlay);
        }
      }, 100);
    }, 100);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <div className="flex items-center justify-between p-6 bg-gradient-to-b from-black to-transparent">
        <div className="flex flex-col">
          <h2 className="text-xl font-bold tracking-tight font-sans">Escanear agora</h2>
          <span className="text-[10px] text-green-500 font-bold uppercase tracking-[0.2em]">Câmera Fotográfica</span>
        </div>
        <button 
          onClick={onClose}
          className="p-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors backdrop-blur-md"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
      
      <div className="flex-1 flex flex-col items-center justify-center relative bg-black overflow-hidden">
        <div id="reader" className="w-full h-full flex items-center justify-center">
          {isInitializing && (
             <div className="flex flex-col items-center gap-4 text-gray-500">
                <div className="w-16 h-16 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-sm font-bold tracking-widest uppercase italic">Iniciando Lente...</p>
             </div>
          )}
          {error && (
            <div className="p-8 text-center max-w-xs">
              <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                <Camera className="w-10 h-10 text-red-500" />
              </div>
              <p className="text-white font-bold text-lg mb-2">Erro de Acesso</p>
              <p className="text-gray-400 text-sm mb-8 leading-relaxed">{error}</p>
              <button 
                onClick={onClose}
                className="w-full py-4 bg-white text-black rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-gray-200 transition-colors"
              >
                Voltar ao Início
              </button>
            </div>
          )}
        </div>

        {!error && !isInitializing && (
          <>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[280px] h-[280px] border border-white/20 rounded-3xl pointer-events-none">
              <div className="absolute inset-0 border-2 border-green-500/50 rounded-3xl animate-pulse"></div>
              {/* Specialized Corners */}
              <div className="absolute -top-1 -left-1 w-12 h-12 border-t-4 border-l-4 border-green-500 rounded-tl-2xl"></div>
              <div className="absolute -top-1 -right-1 w-12 h-12 border-t-4 border-r-4 border-green-500 rounded-tr-2xl"></div>
              <div className="absolute -bottom-1 -left-1 w-12 h-12 border-b-4 border-l-4 border-green-500 rounded-bl-2xl"></div>
              <div className="absolute -bottom-1 -right-1 w-12 h-12 border-b-4 border-r-4 border-green-500 rounded-br-2xl"></div>
              
              {/* Scanline */}
              <motion.div 
                animate={{ top: ['5%', '95%', '5%'] }}
                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                className="absolute left-4 right-4 h-[2px] bg-green-500 shadow-[0_0_15px_rgba(34,197,94,0.8)] z-10"
              />
            </div>

            {/* Shutter Button UI */}
            <div className="absolute bottom-12 left-0 right-0 flex flex-col items-center gap-6">
              <p className="text-[10px] text-white/50 font-bold uppercase tracking-[0.3em] mb-2">Pressione o disparador para focar</p>
              <div className="flex items-center gap-12">
                <div className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center opacity-50">
                  <div className="w-6 h-6 bg-white/10 rounded-lg"></div>
                </div>
                
                <button 
                  onClick={handleCapture}
                  className="group relative flex items-center justify-center"
                >
                  <div className="absolute w-24 h-24 rounded-full border-4 border-white/30 group-active:scale-95 transition-transform"></div>
                  <div className="w-20 h-20 bg-white rounded-full border-4 border-black/10 group-active:scale-90 transition-transform flex items-center justify-center">
                    <div className="w-16 h-16 rounded-full border border-black/5"></div>
                  </div>
                </button>

                <div className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center opacity-50 text-[10px] font-bold">
                  1x
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="bg-black py-8 px-12 flex justify-center border-t border-white/5">
        <div className="flex gap-8 text-[10px] font-black uppercase tracking-widest text-white/40">
          <span className="text-green-500">Foto</span>
          <span>Vídeo</span>
          <span>Retrato</span>
        </div>
      </div>
    </motion.div>
  );
};
