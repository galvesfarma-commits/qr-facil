/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Camera, Image as ImageIcon, QrCode, Trash2, History as HistoryIcon, Info, LogOut, User } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { CameraScanner } from './components/CameraScanner';
import { ResultModal } from './components/ResultModal';
import { HistoryList } from './components/HistoryList';
import { processScan } from './lib/scannerLogic';
import { scanImage } from './lib/fileScanner';
import { db } from './lib/db';
import { ScanResult } from './types';
import { cn } from './lib/utils';
import { useLiveQuery } from 'dexie-react-hooks';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db as fsDb, handleFirestoreError, OperationType } from './lib/firebase';

import { Paywall } from './components/Paywall';

export default function App() {
  const [activeResult, setActiveResult] = useState<ScanResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [hasPersistentAccess, setHasPersistentAccess] = useState<boolean>(false);

  // Load history from IndexedDB
  const scans = useLiveQuery(() => db.scans.orderBy('timestamp').reverse().toArray()) || [];

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setHasPersistentAccess(false);
      return;
    }

    // Real-time check for access in Firestore
    const userPath = `users/${user.uid}`;
    const userRef = doc(fsDb, 'users', user.uid);
    const unsubscribe = onSnapshot(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setHasPersistentAccess(!!data.hasLifetimeAccess);
      } else {
        setHasPersistentAccess(false);
      }
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, userPath);
    });

    return unsubscribe;
  }, [user]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!hasPersistentAccess) {
    return <Paywall user={user} onUnlock={() => setHasPersistentAccess(true)} />;
  }

  const handleLogout = () => {
    signOut(auth);
  };

  const handleScanSuccess = async (content: string) => {
    try {
      const result = processScan(content);
      const id = await db.scans.add(result);
      setActiveResult({ ...result, id: id as number });
    } catch (err) {
      console.error("Error saving scan:", err);
      setError("Erro ao salvar o scan no histórico.");
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event?.target?.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setError(null);

    try {
      const results = await scanImage(file);

      if (results.length > 0) {
        handleScanSuccess(results[0]);
      } else {
        setError("Não conseguimos ler este QR Code. Se for uma foto, tente aproximar mais ou melhorar a iluminação. Prints costumam funcionar melhor!");
      }
    } catch (err: any) {
      setError(err?.message || "Erro ao processar o arquivo.");
      console.error(err);
    } finally {
      setIsProcessing(false);
      if (event?.target) event.target.value = '';
    }
  };

  const clearHistory = async () => {
    if (confirm("Deseja realmente limpar todo o histórico?")) {
      await db.scans.clear();
    }
  };

  const deleteScan = async (id: number) => {
    await db.scans.delete(id);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-black font-sans selection:bg-green-100 pb-12">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-bottom border-gray-100 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-green-500 rounded-2xl flex items-center justify-center shadow-lg shadow-green-500/20">
            <QrCode className="text-white w-6 h-6" />
          </div>
          <div className="flex flex-col">
            <h1 className="text-xl font-black tracking-tighter text-gray-900 italic leading-none">QR FÁCIL</h1>
            <span className="text-[10px] font-bold text-green-500 uppercase tracking-widest leading-none mt-1">Extremamente Fácil!</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {user && (
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-end hidden sm:flex">
                <span className="text-[10px] font-black text-gray-900 leading-none">{user.displayName}</span>
                <span className="text-[8px] font-bold text-green-500 uppercase tracking-tighter leading-none mt-1">PRO</span>
              </div>
              <button 
                onClick={handleLogout}
                className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                title="Sair"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          )}
          <button className="p-2 text-gray-400 hover:text-gray-900 transition-colors">
            <Info className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-md mx-auto px-6 pt-8 space-y-8">
        
      {/* Main Action Section */}
      <section className="space-y-4">
        <div className="flex flex-col gap-4">
          {/* Live Camera Button */}
          <button 
            onClick={() => setIsCameraOpen(true)}
            className="w-full bg-green-500 hover:bg-green-600 transition-colors p-8 rounded-[32px] flex flex-col items-center justify-center gap-4 text-white shadow-xl shadow-green-500/30 active:scale-[0.98]"
          >
            <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center backdrop-blur-md">
              <Camera className="w-8 h-8" />
            </div>
            <div className="text-center">
              <span className="block text-2xl font-black tracking-tight uppercase">ABRIR CÂMERA</span>
              <span className="text-white/70 text-[10px] font-bold uppercase tracking-widest italic tracking-tighter leading-none">Scaneie QR Codes ao vivo</span>
            </div>
          </button>

          {/* Gallery Upload - Secondary Action */}
          <label className="block bg-white p-4 rounded-[32px] shadow-sm border border-gray-100 cursor-pointer group active:scale-[0.98] transition-all hover:bg-gray-50 flex items-center justify-center gap-3">
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={(e) => handleFileUpload(e)} 
            />
            <ImageIcon className="w-5 h-5 text-gray-400" />
            <span className="text-sm font-bold text-gray-600 uppercase tracking-tight">Fazer upload de foto ou print</span>
          </label>
        </div>
      </section>

        {/* Processing State */}
        {isProcessing && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center gap-3 py-6 bg-green-50 text-green-600 rounded-[32px] font-bold text-sm border border-green-100 shadow-sm"
          >
            <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></div>
            <div className="text-center px-4">
              <span className="block text-green-700 uppercase tracking-tight">Realizando Varredura Profunda...</span>
              <span className="text-[10px] text-green-500/70 font-medium lowercase">Aplicando filtros de nitidez e contraste para melhor reconhecimento</span>
            </div>
          </motion.div>
        )}

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-red-50 text-red-600 p-4 rounded-2xl text-xs font-bold border border-red-100 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span>{error}</span>
                <button onClick={() => setError(null)} className="p-1">
                  <Trash2 className="w-4 h-4 opacity-50 hover:opacity-100" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* History Section */}
        <section className="space-y-6">
          <div className="relative flex items-center justify-center">
            <div className="flex items-center gap-2">
              <HistoryIcon className="w-5 h-5 text-gray-400" />
              <h2 className="text-lg font-black tracking-tight text-gray-900 lowercase italic underline underline-offset-8 decoration-green-500/30">histórico</h2>
            </div>
            {scans.length > 0 && (
              <button 
                onClick={clearHistory}
                className="absolute right-0 text-[10px] font-bold text-gray-400 hover:text-red-500 uppercase tracking-widest transition-colors"
              >
                Limpar tudo
              </button>
            )}
          </div>

          <HistoryList 
            scans={scans} 
            onSelect={setActiveResult} 
            onDelete={deleteScan}
          />
        </section>
      </main>

      {/* Modals */}
      <AnimatePresence>
        {isCameraOpen && (
          <CameraScanner 
            onScan={handleScanSuccess} 
            onClose={() => setIsCameraOpen(false)} 
          />
        )}
      </AnimatePresence>

      <ResultModal 
        result={activeResult} 
        onClose={() => setActiveResult(null)} 
      />

    </div>
  );
}

