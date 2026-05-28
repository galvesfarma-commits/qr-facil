/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Copy, 
  ExternalLink, 
  Wifi, 
  User, 
  FileText, 
  Smartphone, 
  Check,
  X,
  CreditCard,
  Share2,
  AlertTriangle,
  ShieldCheck,
  Info,
  MapPin,
  Lock,
  Globe
} from 'lucide-react';
import { ScanResult } from '../types';
import { cn } from '../lib/utils';
import confetti from 'canvas-confetti';

interface ResultModalProps {
  result: ScanResult | null;
  onClose: () => void;
}

export const ResultModal: React.FC<ResultModalProps> = ({ result, onClose }) => {
  const [copied, setCopied] = React.useState(false);

  if (!result) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(result.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    
    if (result.type === 'PIX' || result.type === 'BOLETO') {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#22c55e', '#000000', '#ffffff']
      });
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Scan QR Fácil: ${result.type}`,
          text: result.content,
        });
      } catch (err) {
        console.error("Error sharing:", err);
      }
    } else {
      handleCopy();
      alert("Link copiado para a área de transferência.");
    }
  };

  const handleOpenLink = () => {
    if (result.type === 'URL') {
      window.open(result.content, '_blank');
    }
  };

  const getIcon = () => {
    switch (result.type) {
      case 'PIX': return <CreditCard className="w-6 h-6 text-green-500" />;
      case 'BOLETO': return <FileText className="w-6 h-6 text-blue-500" />;
      case 'URL': return <Globe className="w-6 h-6 text-blue-500" />;
      case 'WIFI': return <Wifi className="w-6 h-6 text-orange-500" />;
      case 'VCARD': return <User className="w-6 h-6 text-purple-500" />;
      default: return <Smartphone className="w-6 h-6 text-gray-500" />;
    }
  };

  const getBadges = () => {
    if (result.type === 'URL' && result.metadata) {
      const { isSuspicious, isUnsecure, isShortened } = result.metadata;
      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {isUnsecure && <span className="bg-red-50 text-red-600 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border border-red-100 flex items-center gap-1"><Lock className="w-3 h-3" /> Não Seguro (HTTP)</span>}
          {isShortened && <span className="bg-orange-50 text-orange-600 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border border-orange-100 flex items-center gap-1"><Info className="w-3 h-3" /> Link Curto</span>}
          {!isSuspicious && <span className="bg-green-50 text-green-600 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border border-green-100 flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Link Seguro</span>}
        </div>
      );
    }
    return null;
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/60 backdrop-blur-md"
        />
        
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative w-full max-w-md bg-white rounded-[32px] shadow-2xl overflow-hidden"
        >
          {/* Safe Preview Content */}
          <div className="p-8">
            {/* Header Section */}
            <div className="flex justify-between items-start mb-8">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-gray-50 rounded-xl">
                    {getIcon()}
                  </div>
                  <h3 className="text-2xl font-black tracking-tight text-gray-900 italic">modo seguro</h3>
                </div>
                <div className="flex items-center gap-2 text-green-500 font-bold text-[10px] uppercase tracking-widest leading-none mt-2">
                  <ShieldCheck className="w-3 h-3" />
                  Visualização Protegida
                </div>
              </div>
              <button 
                onClick={onClose}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X className="w-6 h-6 text-gray-400" />
              </button>
            </div>

            {/* Content Details */}
            <div className="space-y-6 mb-8">
              {/* Data Type Badge */}
              <div className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Tipo de Conteúdo</span>
                  <span className="text-sm font-black text-gray-900 uppercase">{result.type}</span>
                </div>
                {getBadges()}
              </div>

              {/* PIX Details */}
              {result.type === 'PIX' && result.metadata && (
                <div className="bg-green-50/50 p-5 rounded-2xl border border-green-100 space-y-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1">Recebedor</span>
                    <span className="text-lg font-black text-gray-900">{result.metadata.merchantName || 'Não identificado'}</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1">Valor</span>
                      <span className="text-xl font-black text-green-600 italic">
                        {result.metadata.amount ? `R$ ${result.metadata.amount}` : 'Valor Aberto'}
                      </span>
                    </div>
                    {result.metadata.city && (
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1">Cidade</span>
                        <div className="flex items-center gap-1 text-gray-700 font-bold text-xs uppercase">
                          <MapPin className="w-3 h-3 text-green-500" />
                          {result.metadata.city}
                        </div>
                      </div>
                    )}
                  </div>

                  {result.metadata.pixKey && (
                    <div className="pt-3 border-t border-green-100/50 flex flex-col">
                      <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1 block">Chave PIX</span>
                      <span className="text-[10px] font-mono text-gray-600 break-all">{result.metadata.pixKey}</span>
                    </div>
                  )}

                  {(result.metadata.transactionId || result.metadata.merchantCategoryCode) && (
                    <div className="pt-3 flex gap-4 border-t border-green-100/50">
                      {result.metadata.transactionId && (
                        <div className="flex flex-col flex-1">
                          <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1">ID Transação</span>
                          <span className="text-[10px] font-mono text-gray-500 break-all">{result.metadata.transactionId}</span>
                        </div>
                      )}
                      {result.metadata.merchantCategoryCode && (
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-green-600/60 uppercase tracking-widest mb-1">Categoria</span>
                          <span className="text-[10px] font-mono text-gray-500">{result.metadata.merchantCategoryCode}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Boleto Details */}
              {result.type === 'BOLETO' && result.metadata && (
                <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100 space-y-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-blue-600/60 uppercase tracking-widest mb-1">Linha Digitável</span>
                    <span className="text-sm font-mono font-bold text-gray-900 leading-relaxed tracking-tight">
                      {result.metadata.formattedCode}
                    </span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-blue-100/50 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-blue-500" />
                    <span className="text-[10px] font-bold text-blue-700 uppercase">Verifique no seu banco ao pagar</span>
                  </div>
                </div>
              )}

              {/* URL Details */}
              {result.type === 'URL' && result.metadata && (
                <div className={cn(
                  "p-5 rounded-2xl border space-y-3",
                  result.metadata.isSuspicious 
                    ? "bg-red-50 border-red-100 text-red-900" 
                    : "bg-blue-50/50 border-blue-100 text-gray-900"
                )}>
                  <div className="flex items-center gap-2">
                    <Globe className={cn("w-4 h-4", result.metadata.isSuspicious ? "text-red-500" : "text-blue-500")} />
                    <span className="text-sm font-black tracking-tight">{result.metadata.domain}</span>
                  </div>
                  <div className="text-xs font-mono break-all opacity-60">
                    {result.content}
                  </div>
                </div>
              )}

              {/* WiFi Details */}
              {result.type === 'WIFI' && result.content.startsWith('WIFI:') && (
                <div className="bg-orange-50/50 p-5 rounded-2xl border border-orange-100 space-y-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-orange-600/60 uppercase tracking-widest mb-1">Rede Wi-Fi</span>
                    <div className="flex items-center gap-2">
                      <Wifi className="w-5 h-5 text-orange-500" />
                      <span className="text-lg font-black text-gray-900">
                        {result.content.match(/S:([^;]+);/)?.[1] || 'SSID Oculto'}
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex gap-4">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-bold text-orange-600/60 uppercase tracking-widest mb-1">Segurança</span>
                      <div className="flex items-center gap-1 text-gray-700 font-bold text-xs uppercase">
                        <Lock className="w-3 h-3 text-orange-400" />
                        {result.content.match(/T:([^;]+);/)?.[1] || 'WPA'}
                      </div>
                    </div>
                    {result.content.includes('P:') && (
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-orange-600/60 uppercase tracking-widest mb-1">Senha</span>
                        <span className="text-xs font-bold text-gray-700 italic">Disponível ao copiar</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Raw Data if not PIX/Boleto/WiFi or if URL is suspicious */}
              {(result.type === 'TEXT' || (result.type === 'WIFI' && !result.content.startsWith('WIFI:')) || result.type === 'VCARD') && (
                <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">Conteúdo Decodificado</span>
                  <div className="text-sm font-mono text-gray-600 break-all max-h-32 overflow-y-auto">
                    {result.content}
                  </div>
                </div>
              )}

              {/* Security Warning */}
              <div className="bg-orange-50 p-4 rounded-2xl border border-orange-100 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
                <div className="space-y-1">
                  <span className="block text-[10px] font-black text-orange-700 uppercase tracking-widest">Aviso de Segurança</span>
                  <p className="text-[11px] font-bold text-orange-600 leading-tight">
                    Sempre confirme o recebedor e o valor final em seu aplicativo antes de confirmar qualquer pagamento.
                  </p>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-3 font-sans">
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleCopy}
                  className={cn(
                    "flex items-center justify-center gap-2 py-4 px-6 rounded-2xl font-black uppercase text-xs tracking-widest transition-all duration-300",
                    copied 
                      ? "bg-green-500 text-white shadow-lg shadow-green-500/20" 
                      : "bg-black text-white hover:bg-gray-800 active:scale-95"
                  )}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? "Copiado!" : "Copiar"}
                </button>
                <button
                  onClick={handleShare}
                  className="flex items-center justify-center gap-2 py-4 px-6 bg-white border-2 border-gray-100 text-gray-900 rounded-2xl font-black uppercase text-xs tracking-widest hover:bg-gray-50 transition-all active:scale-95"
                >
                  <Share2 className="w-4 h-4" />
                  Compartilhar
                </button>
              </div>

              {result.type === 'URL' && (
                <button
                  onClick={handleOpenLink}
                  className="w-full flex items-center justify-center gap-2 py-5 bg-blue-600 text-white rounded-[24px] font-black uppercase text-sm tracking-widest hover:bg-blue-700 shadow-xl shadow-blue-600/20 transition-all active:scale-95"
                >
                  <ExternalLink className="w-5 h-5" />
                  Acessar Website
                </button>
              )}

              {result.type === 'PIX' && (
                <div className="text-center">
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] italic">
                    Abra o app do seu banco e selecione PIX Copia e Cola
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
