import React from 'react';
import { Building2, ShieldCheck, Cpu } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-slate-950 border-t border-slate-800 text-slate-400 text-xs py-8 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
        
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center font-bold">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <span className="font-bold text-slate-200 text-sm">CivicResolve Agent</span>
            <p className="text-[11px] text-slate-500">Autonomous Municipal Grievance Routing & SLA Monitoring Engine</p>
          </div>
        </div>

        <div className="flex items-center gap-6 text-slate-400">
          <div className="flex items-center gap-1.5 text-teal-400">
            <Cpu className="w-4 h-4" />
            <span>Powered by Google Gemini 2.0</span>
          </div>
          <div className="flex items-center gap-1.5 text-sky-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Encrypted SLA Governance</span>
          </div>
        </div>

        <div className="text-slate-500 text-[11px]">
          © 2026 CivicResolve Systems. All rights reserved.
        </div>

      </div>
    </footer>
  );
};
