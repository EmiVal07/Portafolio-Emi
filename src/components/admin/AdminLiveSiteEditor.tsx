import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { FIELD_LIMITS, SiteConfig } from '../../types/portfolio';
import { DEFAULT_IMAGES } from '../../data/samplePortfolio';
import { compressImageToDataUrl } from '../../lib/fileUtils';
import {
  formatDisplayHost,
  parseProfileEntries,
  ProfileEntry,
  sanitizeExternalUrl,
  serializeProfileEntries,
} from '../../lib/profileEntries';
import { ResilientImage } from '../ResilientImage';

interface AdminLiveSiteEditorProps {
  onOpenPublicSite: () => void;
}

interface ProfileEntriesEditorProps {
  entries: ProfileEntry[];
  onChange: (nextEntries: ProfileEntry[]) => void;
  addLabel: string;
  titlePlaceholder: string;
  periodPlaceholder: string;
  descPlaceholder: string;
}

const ProfileEntriesEditor: React.FC<ProfileEntriesEditorProps> = ({
  entries,
  onChange,
  addLabel,
  titlePlaceholder,
  periodPlaceholder,
  descPlaceholder,
}) => {
  const handleItemChange = (index: number, field: keyof ProfileEntry, value: string) => {
    const next = entries.map((item, idx) =>
      idx === index ? { ...item, [field]: value } : item
    );
    onChange(next);
  };

  const handleAdd = () => {
    onChange([...entries, { title: '', period: '', description: '' }]);
  };

  const handleRemove = (index: number) => {
    onChange(entries.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-4">
      <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
        {entries.map((entry, idx) => (
          <div key={idx} className="py-4 first:pt-0 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 flex-1">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    Título / Organización
                  </label>
                  <input
                    type="text"
                    value={entry.title}
                    onChange={(e) => handleItemChange(idx, 'title', e.target.value)}
                    placeholder={titlePlaceholder}
                    className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    Período / Referencia
                  </label>
                  <input
                    type="text"
                    value={entry.period}
                    onChange={(e) => handleItemChange(idx, 'period', e.target.value)}
                    placeholder={periodPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                aria-label="Eliminar elemento"
                className="mt-5 p-2 text-zinc-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                Descripción
              </label>
              <textarea
                rows={2}
                value={entry.description}
                onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                placeholder={descPlaceholder}
                className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-orange-600 dark:text-orange-400 bg-orange-500/10 hover:bg-orange-500/20 rounded-lg transition-colors cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>{addLabel}</span>
      </button>
    </div>
  );
};

export const AdminLiveSiteEditor: React.FC<AdminLiveSiteEditorProps> = ({
  onOpenPublicSite,
}) => {
  const {
    site,
    saveSiteConfig,
    hasPendingPdfProfileSync,
    applyPdfProfileToCloud,
    pushToast,
  } = usePortfolio();
  const [draft, setDraft] = useState<SiteConfig>(site);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');
  const [syncingPdf, setSyncingPdf] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!dirtyRef.current) {
      setDraft(site);
    }
  }, [site]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistNow = async (next: SiteConfig) => {
    setSaveState('saving');
    try {
      await saveSiteConfig(next, true);
      dirtyRef.current = false;
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      pushToast({
        title: 'No se pudo guardar en vivo',
        description: error instanceof Error ? error.message : 'Reintenta en unos segundos.',
        tone: 'error',
      });
    }
  };

  const updateField = <K extends keyof SiteConfig>(
    key: K,
    value: SiteConfig[K],
    immediate = false
  ) => {
    dirtyRef.current = true;
    const next = { ...draft, [key]: value };
    setDraft(next);
    setSaveState('saving');

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (immediate) {
      void persistNow(next);
    } else {
      saveTimerRef.current = window.setTimeout(() => {
        void persistNow(next);
      }, 650);
    }
  };

  const handleApplyPdfProfile = async () => {
    setSyncingPdf(true);
    try {
      dirtyRef.current = false;
      await applyPdfProfileToCloud();
    } catch (error) {
      pushToast({
        title: 'No se pudo sincronizar el perfil del PDF',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setSyncingPdf(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.84);
      updateField('photoDataUrl', compressed, true);
      pushToast({ title: 'Fotografía actualizada en vivo', tone: 'success' });
    } catch (error) {
      pushToast({
        title: 'Error con la fotografía',
        description: error instanceof Error ? error.message : 'Prueba otra imagen.',
        tone: 'error',
      });
    } finally {
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const experienceEntries = useMemo(
    () => parseProfileEntries(draft.workExperience),
    [draft.workExperience]
  );

  const educationEntries = useMemo(
    () => parseProfileEntries(draft.educationAndAwards),
    [draft.educationAndAwards]
  );

  const safeVentureUrl = useMemo(
    () => sanitizeExternalUrl(draft.ventureUrl),
    [draft.ventureUrl]
  );

  const cleanWhatsappDigits = useMemo(
    () => (draft.whatsappNumber || '').replace(/\D/g, ''),
    [draft.whatsappNumber]
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Edición en Tiempo Real
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Editor en vivo del perfil y página pública
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Cada cambio que escribas o actives se guarda automáticamente y se refleja al instante en tu portafolio.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                <span>Guardando en vivo...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span>Guardado al instante</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onOpenPublicSite}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[38px]"
          >
            <span>Ver sitio</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* PDF Profile Sync Banner */}
      <div
        className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          hasPendingPdfProfileSync
            ? 'bg-orange-500/10 border-orange-500/40'
            : 'bg-white dark:bg-[#141418] border-zinc-200 dark:border-[#27272F]'
        }`}
      >
        <div className="flex items-start gap-3">
          <FileText className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
              {hasPendingPdfProfileSync
                ? 'Sincronizar datos de tu PDF de presentación personal'
                : 'Datos de tu PDF de presentación disponibles'}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
              Aplica tu formación en Mecatrónica, docencia en IES 9-015 e IES 9-010, Municipalidad de San Carlos, Innova (innova3d.com.ar), premios e intereses. Conserva tu fotografía actual.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleApplyPdfProfile}
          disabled={syncingPdf}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
        >
          {syncingPdf ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Aplicando perfil...</span>
            </>
          ) : (
            <span>Aplicar perfil del PDF</span>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Intuitive Live Fields */}
        <div className="xl:col-span-8 space-y-6">
          {/* Block 1: Identity & Header */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              01. Identidad y cabecera
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre de la barra superior
                </label>
                <input
                  type="text"
                  value={draft.brandName}
                  onChange={(e) => updateField('brandName', e.target.value)}
                  maxLength={FIELD_LIMITS.site.brandName}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre completo del docente
                </label>
                <input
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  maxLength={FIELD_LIMITS.site.fullName}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Línea superior de portada (tagline)
              </label>
              <input
                type="text"
                value={draft.heroTagline}
                onChange={(e) => updateField('heroTagline', e.target.value)}
                maxLength={FIELD_LIMITS.site.heroTagline}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Especialidad / Rol profesional
                </label>
                <input
                  type="text"
                  value={draft.roleTitle}
                  onChange={(e) => updateField('roleTitle', e.target.value)}
                  maxLength={FIELD_LIMITS.site.roleTitle}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Instituciones de referencia
                </label>
                <input
                  type="text"
                  value={draft.institution}
                  onChange={(e) => updateField('institution', e.target.value)}
                  maxLength={FIELD_LIMITS.site.institution}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre del curso / carrera
                </label>
                <input
                  type="text"
                  value={draft.courseName}
                  onChange={(e) => updateField('courseName', e.target.value)}
                  maxLength={FIELD_LIMITS.site.courseName}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Ciclo académico
                </label>
                <input
                  type="text"
                  value={draft.academicTerm}
                  onChange={(e) => updateField('academicTerm', e.target.value)}
                  maxLength={FIELD_LIMITS.site.academicTerm}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
            </div>
          </section>

          {/* Block 2: Presentation & Philosophy */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              02. Presentación personal y mirada pedagógica
            </h2>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Sobre mí (texto de presentación)
              </label>
              <textarea
                rows={4}
                value={draft.bio}
                onChange={(e) => updateField('bio', e.target.value)}
                maxLength={FIELD_LIMITS.site.bio}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Objetivo de formación
              </label>
              <textarea
                rows={3}
                value={draft.trainingObjective}
                onChange={(e) => updateField('trainingObjective', e.target.value)}
                maxLength={FIELD_LIMITS.site.trainingObjective}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Cita destacada de mirada pedagógica
              </label>
              <textarea
                rows={2}
                value={draft.teachingPhilosophy}
                onChange={(e) => updateField('teachingPhilosophy', e.target.value)}
                maxLength={FIELD_LIMITS.site.teachingPhilosophy}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Correo público de contacto
                </label>
                <input
                  type="email"
                  value={draft.publicEmail}
                  onChange={(e) => updateField('publicEmail', e.target.value)}
                  maxLength={FIELD_LIMITS.site.publicEmail}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Dirección / Ubicación (visible en Perfil)
                </label>
                <input
                  type="text"
                  value={draft.location}
                  onChange={(e) => updateField('location', e.target.value)}
                  maxLength={FIELD_LIMITS.site.location}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Supervisión académica
                </label>
                <input
                  type="text"
                  value={draft.supervisorName}
                  onChange={(e) => updateField('supervisorName', e.target.value)}
                  maxLength={FIELD_LIMITS.site.supervisorName}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-[#27272F] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  WhatsApp de contacto (con código de país)
                </label>
                <input
                  type="tel"
                  value={draft.whatsappNumber}
                  onChange={(e) => updateField('whatsappNumber', e.target.value)}
                  maxLength={FIELD_LIMITS.site.whatsappNumber}
                  placeholder="Ej.: 5492622123456"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
                {cleanWhatsappDigits.length >= 8 ? (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-mono truncate">
                    Enlace activo: wa.me/{cleanWhatsappDigits}
                  </p>
                ) : (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    Ingresá código de país + área + número (ej. 5492622...) para activar el botón de WhatsApp en Inicio.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Mensaje precargado de WhatsApp
                </label>
                <input
                  type="text"
                  value={draft.whatsappMessage}
                  onChange={(e) => updateField('whatsappMessage', e.target.value)}
                  maxLength={FIELD_LIMITS.site.whatsappMessage}
                  placeholder="Hola Emiliano, te escribo desde tu Portafolio Pedagógico."
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  El botón de correo electrónico abre directamente la ventana de redactar en Gmail web.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Texto de pie de página
              </label>
              <input
                type="text"
                value={draft.footerNote}
                onChange={(e) => updateField('footerNote', e.target.value)}
                maxLength={FIELD_LIMITS.site.footerNote}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
          </section>

          {/* Block 3: Work Experience */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                03. Experiencia laboral
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Edita o agrega roles laborales, antigüedades y funciones que se muestran en tu perfil público.
              </p>
            </div>
            <ProfileEntriesEditor
              entries={experienceEntries}
              onChange={(next) => updateField('workExperience', serializeProfileEntries(next))}
              addLabel="Agregar experiencia"
              titlePlaceholder="Ej.: Docencia en IES 9-015"
              periodPlaceholder="Ej.: ~2 años"
              descPlaceholder="Describe brevemente tus tareas o responsabilidades."
            />
          </section>

          {/* Block 4: Education, Projects & Awards */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                04. Formación, proyectos destacados y premios
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Títulos cursados, proyectos comunitarios de impacto y reconocimientos recibidos.
              </p>
            </div>
            <ProfileEntriesEditor
              entries={educationEntries}
              onChange={(next) => updateField('educationAndAwards', serializeProfileEntries(next))}
              addLabel="Agregar título, proyecto o premio"
              titlePlaceholder="Ej.: Técnico Superior en Mecatrónica"
              periodPlaceholder="Ej.: 2018 · Título"
              descPlaceholder="Detalles de la formación, proyecto o distinción."
            />
          </section>

          {/* Block 5: Innova Venture */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                05. Emprendimiento propio (Innova)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Información destacada y enlace web visible en tu perfil.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre del emprendimiento
                </label>
                <input
                  type="text"
                  value={draft.ventureName}
                  onChange={(e) => updateField('ventureName', e.target.value)}
                  maxLength={FIELD_LIMITS.site.ventureName}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Sitio web oficial
                </label>
                <input
                  type="url"
                  value={draft.ventureUrl}
                  onChange={(e) => updateField('ventureUrl', e.target.value)}
                  maxLength={FIELD_LIMITS.site.ventureUrl}
                  placeholder="https://innova3d.com.ar"
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
                {safeVentureUrl && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    Enlace activo:{' '}
                    <span className="font-mono text-orange-600 dark:text-orange-400">
                      {formatDisplayHost(safeVentureUrl)}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Servicios, especialización y proyección
              </label>
              <textarea
                rows={4}
                value={draft.ventureDescription}
                onChange={(e) => updateField('ventureDescription', e.target.value)}
                maxLength={FIELD_LIMITS.site.ventureDescription}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>
          </section>

          {/* Block 6: Interests & Current Focus */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              06. Intereses y actualidad
            </h2>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Descripción de intereses actuales
              </label>
              <textarea
                rows={4}
                value={draft.interestsAndFocus}
                onChange={(e) => updateField('interestsAndFocus', e.target.value)}
                maxLength={FIELD_LIMITS.site.interestsAndFocus}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Áreas clave (separadas con punto medio ·)
              </label>
              <input
                type="text"
                value={draft.interestsTopics}
                onChange={(e) => updateField('interestsTopics', e.target.value)}
                maxLength={FIELD_LIMITS.site.interestsTopics}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
          </section>

          {/* Block 7: Public Visibility Controls */}
          <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              07. Secciones visibles en la página pública
            </h2>

            <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
              {(
                [
                  {
                    key: 'showPublicEmail',
                    title: 'Mostrar correo electrónico (botón Gmail) en portada y perfil',
                    desc: 'Permite que visitantes te escriban directamente abriendo redactar en Gmail web.',
                  },
                  {
                    key: 'showWhatsappButton',
                    title: 'Mostrar botón de WhatsApp en el cuadro de presentación',
                    desc: 'Habilita el botón de contacto directo por WhatsApp en Inicio cuando tengas un número cargado.',
                  },
                  {
                    key: 'showReflections',
                    title: 'Mostrar sección de Reflexiones al público',
                    desc: 'Habilita la pestaña y el bloque de reflexiones pedagógicas publicadas.',
                  },
                  {
                    key: 'showGallery',
                    title: 'Mostrar galería de imágenes en la portada',
                    desc: 'Despliega tu archivo fotográfico de evidencias y aula con visor ampliado.',
                  },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {item.desc}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft[item.key]}
                    onChange={(e) => updateField(item.key, e.target.checked, true)}
                    className="w-4 h-4 accent-orange-600 shrink-0 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Portrait Upload + Live Miniature Preview */}
        <aside className="xl:col-span-4 space-y-6 xl:sticky xl:top-24">
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              Fotografía de perfil y portada
            </h2>
            <div className="aspect-square w-full overflow-hidden rounded-xl bg-zinc-100 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F]">
              <ResilientImage
                src={draft.photoDataUrl}
                alt={`Foto de ${draft.fullName}`}
                fallbackTitle={draft.fullName}
                className="w-full h-full object-cover object-top"
              />
            </div>

            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer min-h-[40px]"
              >
                <Camera className="w-4 h-4" />
                <span>Subir nueva foto</span>
              </button>
              {draft.photoDataUrl !== DEFAULT_IMAGES.portrait && (
                <button
                  type="button"
                  onClick={() => updateField('photoDataUrl', DEFAULT_IMAGES.portrait, true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs text-zinc-500 dark:text-zinc-400 hover:text-orange-500 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar retrato base</span>
                </button>
              )}
            </div>
          </div>

          {/* Instant Live Preview Card */}
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-3">
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              Vista previa instantánea
            </p>
            <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-white leading-tight">
              {draft.fullName || 'Tu nombre'}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {draft.roleTitle}
              {draft.location ? ` · ${draft.location}` : ''}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-4">
              {draft.bio}
            </p>
            {(draft.showPublicEmail && draft.publicEmail.trim()) ||
            (draft.showWhatsappButton && cleanWhatsappDigits.length >= 8) ? (
              <div className="pt-2 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center gap-2 text-[11px]">
                {draft.showWhatsappButton && cleanWhatsappDigits.length >= 8 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp activo</span>
                  </span>
                )}
                {draft.showPublicEmail && draft.publicEmail.trim() && (
                  <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Gmail activo</span>
                  </span>
                )}
              </div>
            ) : null}
            {safeVentureUrl && (
              <div className="pt-2 border-t border-zinc-200 dark:border-[#27272F] text-xs text-orange-600 dark:text-orange-400 font-mono">
                {draft.ventureName || 'Innova'} · {formatDisplayHost(safeVentureUrl)}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
