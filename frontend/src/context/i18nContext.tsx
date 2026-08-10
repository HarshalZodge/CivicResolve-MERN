import React, { createContext, useContext, useState } from 'react';

export type Language = 'en' | 'es' | 'hi';

const translations: Record<Language, Record<string, string>> = {
  en: {
    app_name: 'CivicResolve',
    tagline: 'AI-Powered Municipal Grievance Redressal Agent',
    report_issue: 'Report an Issue',
    track_issue: 'Track Issue',
    staff_portal: 'Staff Dashboard',
    analytics: 'City Analytics',
    login: 'Log In',
    register: 'Register',
    logout: 'Log Out',
    hero_title: 'Empowering Citizens, Accelerating City Resolution',
    hero_subtitle: 'Report potholes, waste, water leaks & electrical outages. Our Gemini AI automatically classifies, routes, and escalates municipal grievances.',
    live_stats: 'Live Municipal Impact',
    total_reported: 'Issues Reported',
    total_resolved: 'Successfully Resolved',
    sla_rate: 'SLA On-Time Rate',
    avg_hours: 'Avg Resolution Hours',
    step_description: '1. Describe Issue',
    step_location: '2. Location & Media',
    step_ai_reveal: '3. AI Classification',
    step_confirm: '4. Tracking Number',
    ai_analyzing: 'Gemini AI is analyzing your report & checking spatial duplicates...',
    ai_detected: 'AI Classification Reveal',
    category: 'Category',
    department: 'Assigned Department',
    priority: 'Severity Priority',
    justification: 'AI Reasoning & Justification',
    duplicate_warning: 'Duplicate Issue Detected Nearby',
    co_reporter_msg: 'A matching open report already exists. Submit as co-reporter to boost priority.',
    submit_btn: 'Confirm & Lodging Grievance',
    tracking_id_lbl: 'Your Tracking ID:',
    search_placeholder: 'Enter Tracking ID (e.g. CR-2026-1001)'
  },
  es: {
    app_name: 'CivicResolve',
    tagline: 'Agente de Resolución de Quejas Cívicas con IA',
    report_issue: 'Reportar un Problema',
    track_issue: 'Rastrear Problema',
    staff_portal: 'Panel de Personal',
    analytics: 'Análisis de la Ciudad',
    login: 'Iniciar Sesión',
    register: 'Registrarse',
    logout: 'Cerrar Sesión',
    hero_title: 'Empoderando a los Ciudadanos, Acelerando la Ciudad',
    hero_subtitle: 'Reporte baches, basura, fugas de agua y cortes de luz. Nuestra IA Gemini clasifica y enruta automáticamente las quejas.',
    live_stats: 'Impacto Municipal en Vivo',
    total_reported: 'Problemas Reportados',
    total_resolved: 'Resueltos con Éxito',
    sla_rate: 'Tasa a Tiempo SLA',
    avg_hours: 'Horas Promedio de Resolución',
    step_description: '1. Descripción',
    step_location: '2. Ubicación y Fotos',
    step_ai_reveal: '3. Clasificación IA',
    step_confirm: '4. Número de Rastreo',
    ai_analyzing: 'Gemini IA está analizando su reporte...',
    ai_detected: 'Revelación de Clasificación IA',
    category: 'Categoría',
    department: 'Departamento Asignado',
    priority: 'Prioridad de Severidad',
    justification: 'Razonamiento de la IA',
    duplicate_warning: 'Problema Duplicado Detectado Cerca',
    co_reporter_msg: 'Ya existe un reporte abierto coincidente.',
    submit_btn: 'Confirmar y Presentar Queja',
    tracking_id_lbl: 'Su ID de Rastreo:',
    search_placeholder: 'Ingrese ID de Rastreo (ej. CR-2026-1001)'
  },
  hi: {
    app_name: 'CivicResolve',
    tagline: 'एआई-संचालित नागरिक शिकायत निवारण एजेंट',
    report_issue: 'समस्या दर्ज करें',
    track_issue: 'स्थिति ट्रैक करें',
    staff_portal: 'कर्मचारी डैशबोर्ड',
    analytics: 'शहर विश्लेषिकी',
    login: 'लॉग इन करें',
    register: 'पंजीकरण',
    logout: 'लॉग आउट',
    hero_title: 'नागरिकों को सशक्त बनाना, त्वरित समाधान',
    hero_subtitle: 'गड्ढे, कचरा, पानी के रिसाव और बिजली कटौती की रिपोर्ट करें। जेमिनी एआई स्वचालित रूप से वर्गीकृत और अग्रेषित करता है।',
    live_stats: 'लाइव नगर निगम प्रभाव',
    total_reported: 'दर्ज शिकायतें',
    total_resolved: 'सफलतापूर्वक हल',
    sla_rate: 'एसएलए समय दर',
    avg_hours: 'औसत समाधान घंटे',
    step_description: '1. विवरण दें',
    step_location: '2. स्थान और फोटो',
    step_ai_reveal: '3. एआई वर्गीकरण',
    step_confirm: '4. ट्रैकिंग नंबर',
    ai_analyzing: 'जेमिनी एआई आपकी शिकायत का विश्लेषण कर रहा है...',
    ai_detected: 'एआई वर्गीकरण परिणाम',
    category: 'श्रेणी',
    department: 'आवंटित विभाग',
    priority: 'प्राथमिकता',
    justification: 'एआई तर्क और औचित्य',
    duplicate_warning: 'पास में समान शिकायत पाई गई',
    co_reporter_msg: 'एक समान शिकायत पहले से मौजूद है।',
    submit_btn: 'शिकायत दर्ज करें',
    tracking_id_lbl: 'आपकी ट्रैकिंग आईडी:',
    search_placeholder: 'ट्रैकिंग आईडी दर्ज करें (जैसे CR-2026-1001)'
  }
};

interface I18nContextType {
  lang: Language;
  setLang: (l: Language) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextType>({
  lang: 'en',
  setLang: () => {},
  t: (k) => k
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLang] = useState<Language>('en');

  const t = (key: string): string => {
    return translations[lang]?.[key] || translations['en']?.[key] || key;
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = () => useContext(I18nContext);
