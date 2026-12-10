import React, { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  GraduationCap,
  Mail,
  MapPin,
  UserCheck,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PublicTab } from '../types/portfolio';
import {
  formatDisplayHost,
  parseProfileEntries,
  sanitizeExternalUrl,
} from '../lib/profileEntries';
import { ResilientImage } from './ResilientImage';

interface PublicProfileViewProps {
  onSelectTab: (tab: PublicTab) => void;
}

export const PublicProfileView: React.FC<PublicProfileViewProps> = ({
  onSelectTab,
}) => {
  const { site, subjects, projects, reflections, gallery } = usePortfolio();

  const stats = useMemo(() => {
    const pubSubjects = subjects.filter((s) => s.published).length;
    const pubProjects = projects.filter((p) => p.published).length;
    const pubReflections = reflections.filter((r) => r.published).length;
    const pubGallery = gallery.filter((g) => g.published).length;
    return { pubSubjects, pubProjects, pubReflections, pubGallery };
  }, [subjects, projects, reflections, gallery]);

  const experienceEntries = useMemo(
    () => parseProfileEntries(site.workExperience),
    [site.workExperience]
  );

  const educationEntries = useMemo(
    () => parseProfileEntries(site.educationAndAwards),
    [site.educationAndAwards]
  );

  const safeVentureUrl = useMemo(
    () => sanitizeExternalUrl(site.ventureUrl),
    [site.ventureUrl]
  );
  const displayVentureHost = useMemo(
    () => formatDisplayHost(site.ventureUrl),
    [site.ventureUrl]
  );

  return (
    <div className="space-y-10">
      <header className="pb-6 border-b border-zinc-200 dark:border-[#27272F]">
        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
          Presentación Personal y Recorrido Formativo
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-1 text-balance">
          Perfil profesional y docente
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
          Trayectoria técnica, labor docente, emprendimiento propio, proyectos destacados e intereses de formación.
        </p>
      </header>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Portrait, Academic Info & Innova Link */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-4">
            <div className="aspect-[4/5] rounded-xl overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
              <ResilientImage
                src={site.photoDataUrl}
                alt={`Fotografía de ${site.fullName}`}
                fallbackTitle={site.fullName}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="pt-4 px-1 space-y-1">
              <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
                {site.fullName}
              </h2>
              {site.roleTitle && (
                <p className="text-xs font-medium text-orange-600 dark:text-orange-400 leading-relaxed">
                  {site.roleTitle}
                </p>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-3.5 text-xs">
            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
              Datos institucionales y contacto
            </h3>

            {site.institution && (
              <div className="flex items-start gap-2.5 text-zinc-600 dark:text-zinc-300">
                <GraduationCap className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                    {site.institution}
                  </p>
                  {site.courseName && (
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1">{site.courseName}</p>
                  )}
                  {site.academicTerm && (
                    <p className="font-mono text-[11px] text-orange-600 dark:text-orange-400 mt-1 tabular-nums">
                      {site.academicTerm}
                    </p>
                  )}
                </div>
              </div>
            )}

            {site.location && (
              <div className="flex items-start gap-2.5 text-zinc-600 dark:text-zinc-300">
                <MapPin className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    Dirección
                  </p>
                  <p className="text-zinc-800 dark:text-zinc-200 mt-0.5">{site.location}</p>
                </div>
              </div>
            )}

            {site.supervisorName && (
              <div className="flex items-start gap-2.5 text-zinc-600 dark:text-zinc-300">
                <UserCheck className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                <span>{site.supervisorName}</span>
              </div>
            )}

            {site.showPublicEmail && site.publicEmail && (
              <div className="flex items-center gap-2.5 text-zinc-600 dark:text-zinc-300">
                <Mail className="w-4 h-4 text-orange-500 shrink-0" />
                <a
                  href={`mailto:${site.publicEmail}`}
                  className="hover:text-orange-600 dark:hover:text-orange-400 underline-offset-2 hover:underline break-all"
                >
                  {site.publicEmail}
                </a>
              </div>
            )}
          </div>

          {(site.ventureName || safeVentureUrl) && (
            <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-3">
              <div>
                <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                  Emprendimiento propio
                </p>
                <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white mt-0.5">
                  {site.ventureName || 'Innova – Estudio Gráfico'}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Cartelería corpórea, gráfica publicitaria, comunicación visual e impresión 3D.
                </p>
              </div>
              {safeVentureUrl && (
                <a
                  href={safeVentureUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-[#1B1B21] hover:bg-orange-600 hover:text-white dark:hover:bg-orange-600 rounded-lg transition-colors min-h-[40px]"
                >
                  <span className="truncate font-mono">{displayVentureHost}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}
            </div>
          )}
        </aside>

        {/* Right Column: Full Editorial Monograph */}
        <div className="lg:col-span-8 space-y-6">
          {/* 01. Sobre mí & Objetivo de formación */}
          <article className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                01. Sobre mí
              </p>
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                Presentación personal
              </h2>
              <p className="text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] mt-4 whitespace-pre-line">
                {site.bio || 'Sin presentación cargada todavía.'}
              </p>
            </div>

            {site.trainingObjective && (
              <div className="pt-6 border-t border-zinc-200 dark:border-[#27272F]">
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Objetivo de formación
                </p>
                <p className="text-[15px] text-zinc-800 dark:text-zinc-200 leading-[1.75] mt-2.5 whitespace-pre-line">
                  {site.trainingObjective}
                </p>
              </div>
            )}

            {site.teachingPhilosophy && (
              <div className="pt-6 border-t border-zinc-200 dark:border-[#27272F]">
                <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  Mirada pedagógica
                </p>
                <blockquote className="mt-2 font-display text-lg font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed">
                  “{site.teachingPhilosophy}”
                </blockquote>
              </div>
            )}
          </article>

          {/* 02. Experiencia laboral */}
          {experienceEntries.length > 0 && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  02. Recorrido profesional
                </p>
                <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                  Experiencia laboral
                </h2>
              </div>

              <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
                {experienceEntries.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="py-5 first:pt-1 last:pb-0 space-y-1.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4">
                      <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                        {item.title}
                      </h3>
                      {item.period && (
                        <span className="font-mono text-xs font-medium text-orange-600 dark:text-orange-400 tabular-nums shrink-0">
                          {item.period}
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 03. Formación y proyectos destacados (incluidos premios) */}
          {educationEntries.length > 0 && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  03. Trayectoria académica y distinciones
                </p>
                <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                  Formación, proyectos y premios
                </h2>
              </div>

              <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
                {educationEntries.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="py-5 first:pt-1 last:pb-0 space-y-1.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4">
                      <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                        {item.title}
                      </h3>
                      {item.period && (
                        <span className="font-mono text-xs font-medium text-orange-600 dark:text-orange-400 tabular-nums shrink-0">
                          {item.period}
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 04. Innova: diseño, gráfica y fabricación */}
          {(site.ventureDescription || safeVentureUrl) && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                    04. Emprendimiento y producción
                  </p>
                  <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                    {site.ventureName || 'Innova – Estudio Gráfico'}: diseño, gráfica y fabricación
                  </h2>
                </div>
                {safeVentureUrl && (
                  <a
                    href={safeVentureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[38px]"
                  >
                    <span>Visitar {displayVentureHost}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              {site.ventureDescription && (
                <p className="text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] whitespace-pre-line">
                  {site.ventureDescription}
                </p>
              )}
            </section>
          )}

          {/* 05. Intereses y actualidad */}
          {(site.interestsAndFocus || site.interestsTopics) && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-4">
              <div>
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  05. Proyección tecnológica
                </p>
                <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                  Intereses y actualidad
                </h2>
              </div>

              {site.interestsAndFocus && (
                <p className="text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] whitespace-pre-line">
                  {site.interestsAndFocus}
                </p>
              )}

              {site.interestsTopics && (
                <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F]">
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {site.interestsTopics}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Portfolio Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y sm:divide-y-0 divide-x divide-zinc-200 dark:divide-[#27272F]">
            <div className="p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Materias</p>
              <p className="font-mono text-2xl font-semibold text-zinc-950 dark:text-white mt-1 tabular-nums">
                {stats.pubSubjects}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Trabajos prácticos</p>
              <p className="font-mono text-2xl font-semibold text-zinc-950 dark:text-white mt-1 tabular-nums">
                {stats.pubProjects}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Reflexiones</p>
              <p className="font-mono text-2xl font-semibold text-zinc-950 dark:text-white mt-1 tabular-nums">
                {stats.pubReflections}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Imágenes</p>
              <p className="font-mono text-2xl font-semibold text-zinc-950 dark:text-white mt-1 tabular-nums">
                {stats.pubGallery}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectTab('materias')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer min-h-[42px]"
            >
              <span>Explorar materias del trayecto</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {site.showReflections && (
              <button
                type="button"
                onClick={() => onSelectTab('reflexiones')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-lg transition-colors cursor-pointer min-h-[42px]"
              >
                <span>Leer reflexiones</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
