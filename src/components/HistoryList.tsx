/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ScanResult } from '../types';
import { 
  CreditCard, 
  FileText, 
  ExternalLink, 
  Wifi, 
  User, 
  Smartphone,
  ChevronRight,
  Clock,
  Trash2
} from 'lucide-react';
import { motion } from 'motion/react';

interface HistoryListProps {
  scans: ScanResult[];
  onSelect: (scan: ScanResult) => void;
  onDelete: (id: number) => void;
}

export const HistoryList: React.FC<HistoryListProps> = ({ scans, onSelect, onDelete }) => {
  if (scans.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-400">
        <Clock className="w-12 h-12 mb-4 opacity-20" />
        <p className="text-sm font-medium">Nenhum histórico disponível</p>
      </div>
    );
  }

  const getIcon = (type: string) => {
    switch (type) {
      case 'PIX': return <CreditCard className="w-5 h-5 text-green-500" />;
      case 'BOLETO': return <FileText className="w-5 h-5 text-blue-500" />;
      case 'URL': return <ExternalLink className="w-5 h-5 text-blue-500" />;
      case 'WIFI': return <Wifi className="w-5 h-5 text-orange-500" />;
      case 'VCARD': return <User className="w-5 h-5 text-purple-500" />;
      default: return <Smartphone className="w-5 h-5 text-gray-400" />;
    }
  };

  const formatDate = (timestamp: number) => {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(timestamp));
  };

  return (
    <div className="space-y-3">
      {scans.map((scan, index) => (
        <motion.div
          key={scan.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05 }}
          className="group relative"
        >
          <div 
            onClick={() => onSelect(scan)}
            className="flex items-center gap-4 p-4 bg-white rounded-2xl border border-gray-100 shadow-sm hover:border-green-200 hover:shadow-md transition-all cursor-pointer active:scale-[0.98]"
          >
            <div className="p-3 bg-gray-50 rounded-xl group-hover:bg-green-50 transition-colors">
              {getIcon(scan.type)}
            </div>
            
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-bold text-gray-900 truncate">{scan.label}</h4>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 font-bold uppercase tracking-wider">
                  {scan.type}
                </span>
                <span className="text-[10px] text-gray-400 font-medium">
                  {formatDate(scan.timestamp)}
                </span>
              </div>
            </div>

            <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-green-500 transition-colors" />
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              if (scan.id) onDelete(scan.id);
            }}
            className="absolute -right-2 -top-2 p-1.5 bg-red-50 text-red-500 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-sm hover:bg-red-500 hover:text-white"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </motion.div>
      ))}
    </div>
  );
};
