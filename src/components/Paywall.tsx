/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, Zap, Smartphone, Check, CreditCard, Lock, AlertTriangle, QrCode as QrIcon, LogIn } from 'lucide-react';
import { db } from '../lib/db';
import confetti from 'canvas-confetti';
import { User as FirebaseUser, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

interface PaywallProps {
  onUnlock: () => void;
  user: FirebaseUser | null;
}

interface PaymentData {
  id: string;
  qr_code: string;
  qr_code_base64: string;
}

export const Paywall: React.FC<PaywallProps> = ({ onUnlock, user }) => {
  const [step, setStep] = useState<'intro' | 'payment'>('intro');
  const [isCreatingPayment, setIsCreatingPayment] = useState(false);
  const [paymentData, setPaymentData] = useState<PaymentData | null>(null);
  const [showPixCode, setShowPixCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setError("Erro ao fazer login com Google.");
      console.error(err);
    }
  };

  const handleStartPayment = async () => {
    if (!user) {
      await handleLogin();
      return;
    }

    setIsCreatingPayment(true);
    setError(null);
    try {
      const response = await fetch('/api/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email: user.email, 
          userId: user.uid 
        })
      });

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        console.error("Non-JSON response received:", text.substring(0, 100));
        throw new Error('O servidor retornou uma resposta inesperada. Tente novamente mais tarde.');
      }

      if (!response.ok) {
        throw new Error(data.message || data.error || 'Falha ao criar pagamento');
      }

      setPaymentData(data);
      setStep('payment');
    } catch (err: any) {
      console.error(err);
      
      const msg = err.message || "";
      if (msg.includes("ALREADY_PAID")) {
        // User already paid, App.tsx should handle this via onSnapshot but we can help it
        setError("Você já possui acesso vitalício! Aguarde a sincronização...");
      } else if (msg.includes("COLLECTOR USER WITHOUT KEY ENABLED") || msg.includes("Chave PIX")) {
        setError("Configuração Pendente: A conta do vendedor não possui PIX ativo.");
      } else if (msg.includes("Financial Identity Use Case") || msg.includes("KYC")) {
        setError("Identidade Necessária: Verificação de documentos pendente no Mercado Pago.");
      } else {
        setError(msg || 'Erro ao conectar com servidor de pagamento');
      }
    } finally {
      setIsCreatingPayment(false);
    }
  };

  // Poll for payment status
  useEffect(() => {
    if (step === 'payment' && paymentData?.id) {
      const checkStatus = async () => {
        try {
          const response = await fetch(`/api/check-payment/${paymentData.id}`);
          if (!response.ok) return;
          
          const text = await response.text();
          let data;
          try {
            data = JSON.parse(text);
          } catch (e) {
            return; // Ignore non-JSON in polling
          }
          
          if (data.status === 'approved') {
            await db.access.put({ id: 'status', lifetime: true });
            confetti({
              particleCount: 150,
              spread: 100,
              origin: { y: 0.6 },
              colors: ['#22c55e', '#ffffff', '#fbbf24']
            });
            onUnlock();
          }
        } catch (err) {
          console.error("Status check error:", err);
        }
      };

      pollingRef.current = setInterval(checkStatus, 5000);
    }

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, [step, paymentData?.id, onUnlock]);

  const handleCopyPix = () => {
    if (!paymentData?.qr_code) return;
    navigator.clipboard.writeText(paymentData.qr_code);
    setShowPixCode(true);
    setTimeout(() => setShowPixCode(false), 3000);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center p-6 text-center overflow-y-auto">
      <AnimatePresence mode="wait">
        {step === 'intro' ? (
          <motion.div
            key="intro"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="max-w-sm w-full space-y-8"
          >
            <div className="space-y-4">
              <div className="w-20 h-20 bg-green-500 rounded-[28px] flex items-center justify-center mx-auto shadow-xl shadow-green-500/20">
                <QrIcon className="text-white w-10 h-10" />
              </div>
              <div className="space-y-2">
                <h1 className="text-3xl font-black tracking-tighter text-gray-900 italic">QR FÁCIL PRO</h1>
                <p className="text-gray-500 font-medium">Acesso vitalício ao melhor leitor.</p>
              </div>
            </div>

            <div className="space-y-4 py-8">
              <div className="flex items-center gap-4 text-left p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                  <Zap className="w-5 h-5 text-green-500" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">Velocidade Máxima</h3>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">Sem limites de scan</p>
                </div>
              </div>

              <div className="flex items-center gap-4 text-left p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                  <ShieldCheck className="w-5 h-5 text-green-500" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">Modo Seguro</h3>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">Análise anti-fraude PIX</p>
                </div>
              </div>

              <div className="flex items-center gap-4 text-left p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                  <Smartphone className="w-5 h-5 text-green-500" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">Histórico Infinito</h3>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">Sincronizado no aparelho</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col items-center">
                <span className="text-gray-400 text-xs font-bold uppercase tracking-[0.2em] mb-1">Acesso Vitalício</span>
                <div className="flex items-baseline gap-1">
                  <span className="text-sm font-bold text-gray-400 italic">R$</span>
                  <span className="text-4xl font-black text-gray-900 italic">9,90</span>
                </div>
                <span className="text-[10px] font-bold text-green-500 uppercase tracking-widest leading-none mt-2">Pagamento Único • Sem Assinatura</span>
              </div>

              <button
                onClick={handleStartPayment}
                disabled={isCreatingPayment}
                className="w-full bg-black text-white py-5 rounded-[24px] font-black uppercase text-sm tracking-widest hover:bg-gray-800 transition-all active:scale-95 shadow-xl shadow-black/10 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isCreatingPayment ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Processando...
                  </>
                ) : (
                  !user ? (
                    <>
                      <LogIn className="w-4 h-4" />
                      Login para Ativar
                    </>
                  ) : 'Ativar Agora'
                )}
              </button>

              {user && !isCreatingPayment && (
                <button
                  onClick={async () => {
                    setError("Verificando seu pagamento...");
                    try {
                      const res = await fetch(`/api/sync-access/${user.uid}?email=${encodeURIComponent(user.email || "")}`);
                      const text = await res.text();
                      let data;
                      try {
                        data = JSON.parse(text);
                      } catch (e) {
                        setError("Erro na resposta do servidor (formato inválido).");
                        return;
                      }

                      if (res.ok) {
                        setError(null);
                        // Trigger confetti for a good experience
                        confetti({
                          particleCount: 100,
                          spread: 70,
                          origin: { y: 0.6 }
                        });
                        // Access is real-time via App.tsx onSnapshot
                      } else {
                        setError(data.message || "Pagamento não encontrado.");
                      }
                    } catch (e) {
                      setError("Erro ao conectar com servidor.");
                    }
                  }}
                  className="w-full text-gray-400 font-bold uppercase text-[10px] tracking-widest py-2 hover:text-green-500 transition-colors"
                >
                  Já pagou? Restaurar Acesso
                </button>
              )}
              {!user && (
                <p className="text-[9px] text-gray-400 font-bold uppercase tracking-tight">Sincronize seu acesso entre dispositivos</p>
              )}
              {error && (
                <p className="text-[10px] text-red-500 font-bold uppercase tracking-tight">{error}</p>
              )}
              
              <div className="pt-4 border-t border-gray-100 mt-4 space-y-4">
                <p className="text-[10px] text-gray-400 font-medium">Liberação instantânea via PIX</p>
                
                <button
                  onClick={async () => {
                    if (user) {
                      try {
                        await fetch(`/api/reset-access/${user.uid}`, { method: 'POST' });
                      } catch (e) {
                        console.error("Reset error:", e);
                      }
                    }
                    await auth.signOut();
                    window.location.reload();
                  }}
                  className="text-[9px] font-bold text-gray-300 hover:text-gray-500 uppercase tracking-[0.2em] transition-colors"
                >
                  Reiniciar Cadastro (Reset)
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="payment"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-sm w-full space-y-6"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2 text-green-500 font-bold text-[10px] uppercase tracking-widest">
                <Lock className="w-3 h-3" />
                Checkout Seguro Mercado Pago
              </div>
              <h2 className="text-2xl font-black text-gray-900 uppercase italic">Pagamento PIX</h2>
            </div>

            <div className="bg-gray-50 p-6 rounded-[32px] border border-gray-100 space-y-6">
              <div className="w-48 h-48 bg-white rounded-3xl mx-auto shadow-sm p-4 border border-gray-100 flex items-center justify-center">
                {paymentData?.qr_code_base64 ? (
                  <img 
                    src={`data:image/png;base64,${paymentData.qr_code_base64}`} 
                    alt="PIX QR" 
                    className="w-full h-full object-contain" 
                  />
                ) : (
                  <div className="w-8 h-8 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-bold text-gray-900 italic uppercase tracking-tight">Escaneie o código ACIMA</p>
                <p className="text-xs text-gray-400 font-medium whitespace-nowrap overflow-hidden text-ellipsis px-4">
                  {paymentData?.qr_code}
                </p>
              </div>

              <button
                onClick={handleCopyPix}
                className="w-full flex items-center justify-center gap-2 py-4 bg-white border-2 border-gray-200 text-gray-900 rounded-2xl font-black uppercase text-xs tracking-widest hover:bg-gray-50 transition-all active:scale-95"
              >
                {showPixCode ? <Check className="w-4 h-4 text-green-500" /> : <CreditCard className="w-4 h-4" />}
                {showPixCode ? "Código Copiado!" : "PIX Copia e Cola"}
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 bg-orange-50 rounded-2xl border border-orange-100">
                <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
                <p className="text-[10px] font-bold text-orange-600 text-left leading-tight">
                  Após o pagamento, aguarde alguns segundos nesta tela para a liberação automática do seu acesso vitalício.
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 text-green-600 font-bold text-sm">
                <div className="w-4 h-4 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                Aguardando pagamento...
              </div>

              <button
                onClick={() => setStep('intro')}
                className="text-[10px] font-bold text-gray-400 uppercase tracking-widest hover:text-gray-600 transition-colors"
              >
                Voltar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
