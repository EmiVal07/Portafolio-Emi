import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bold,
  Check,
  Code,
  Copy,
  ExternalLink,
  Eye,
  Home,
  Italic,
  Link2,
  List,
  Pencil,
  RotateCcw,
  Save,
  Share2,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { FIELD_LIMITS, PedagogicalProject, Subject } from '../../types/portfolio';
import {
  buildProjectShareLinks,
  copyFormattedMessageToClipboard,
  copyTextToClipboard,
  DEFAULT_SHARE_MESSAGE_TEMPLATE,
  isUsingDevPreviewOrigin,
  SHARE_PLACEHOLDERS,
  tokenizeShareLine,
} from '../../lib/shareLinks';

interface ShareProjectLinksModalProps {
  project: PedagogicalProject;
  subject?: Subject | null;
  onClose: () => void;
}

type CopyTarget = 'all' | 'activity' | 'home' | null;

export const ShareProjectLinksModal: React.FC<ShareProjectLinksModalProps> = ({
  project,
  subject,
  onClose,
}) => {
  const { site, toggleProjectPublished, saveShareMessageTemplate, pushToast } = usePortfolio();
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  const savedTemplate =
    site.shareMessageTemplate && site.shareMessageTemplate.trim().length > 0
      ? site.shareMessageTemplate
      : DEFAULT_SHARE_MESSAGE_TEMPLATE;

  const [draftTemplate, setDraftTemplate] = useState<string>(savedTemplate);
  const [isEditingTemplate, setIsEditingTemplate] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync draft when savedTemplate updates from cloud (unless actively editing dirty text)
  const hasUnsavedChanges = draftTemplate !== savedTemplate;

  useEffect(() => {
    setDraftTemplate(savedTemplate);
  }, [savedTemplate]);

  const links = useMemo(
    () => buildProjectShareLinks(project, subject, site.brandName, draftTemplate),
    [project, subject, site.brandName, draftTemplate]
  );

  const previewLines = useMemo(
    () => links.combinedMessage.split('\n').map((line) => tokenizeShareLine(line)),
    [links.combinedMessage]
  );

  const missingActivityLink = !/\{\{\s*LINK_TRABAJO\s*\}\}/i.test(draftTemplate);
  const missingHomeLink = !/\{\{\s*LINK_PORTAFOLIO\s*\}\}/i.test(draftTemplate);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyWrapFormat = (prefix: string, suffix: string, samplePlaceholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftTemplate((prev) => `${prev}${prefix}${samplePlaceholder}${suffix}`);
      return;
    }

    const start = el.selectionStart ?? draftTemplate.length;
    const end = el.selectionEnd ?? draftTemplate.length;
    const selected = draftTemplate.slice(start, end);

    let nextValue: string;
    let nextSelStart: number;
    let nextSelEnd: number;

    // Toggle off if selection is already wrapped with prefix/suffix
    if (
      selected.length > 0 &&
      draftTemplate.slice(Math.max(0, start - prefix.length), start) === prefix &&
      draftTemplate.slice(end, end + suffix.length) === suffix
    ) {
      nextValue =
        draftTemplate.slice(0, start - prefix.length) +
        selected +
        draftTemplate.slice(end + suffix.length);
      nextSelStart = start - prefix.length;
      nextSelEnd = end - prefix.length;
    } else if (selected.length > 0) {
      nextValue =
        draftTemplate.slice(0, start) + prefix + selected + suffix + draftTemplate.slice(end);
      nextSelStart = start + prefix.length;
      nextSelEnd = end + prefix.length;
    } else {
      nextValue =
        draftTemplate.slice(0, start) +
        prefix +
        samplePlaceholder +
        suffix +
        draftTemplate.slice(end);
      nextSelStart = start + prefix.length;
      nextSelEnd = start + prefix.length + samplePlaceholder.length;
    }

    const clamped = nextValue.slice(0, FIELD_LIMITS.site.shareMessageTemplate);
    setDraftTemplate(clamped);

    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextSelStart, nextSelEnd);
    });
  };

  const applyBulletFormat = () => {
    const el = textareaRef.current;
    if (!el) {
      setDraftTemplate((prev) => `${prev}\n• `);
      return;
    }

    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? start;
    const lineStart = draftTemplate.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const blockEndIdx = draftTemplate.indexOf('\n', end);
    const blockEnd = blockEndIdx === -1 ? draftTemplate.length : blockEndIdx;

    const block = draftTemplate.slice(lineStart, blockEnd);
    const lines = block.split('\n');
    const allBulleted = lines.every((l) => l.trimStart().startsWith('• '));

    const transformed = lines
      .map((l) => {
        if (allBulleted) {
          return l.replace(/^(\s*)•\s/, '$1');
        }
        return l.trimStart().startsWith('• ') ? l : `• ${l}`;
      })
      .join('\n');

    const nextValue = (
      draftTemplate.slice(0, lineStart) +
      transformed +
      draftTemplate.slice(blockEnd)
    ).slice(0, FIELD_LIMITS.site.shareMessageTemplate);

    setDraftTemplate(nextValue);

    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  };

  const insertTokenAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftTemplate((prev) =>
        `${prev}${prev.endsWith('\n') || prev.length === 0 ? '' : '\n'}${token}`.slice(
          0,
          FIELD_LIMITS.site.shareMessageTemplate
        )
      );
      return;
    }

    const start = el.selectionStart ?? draftTemplate.length;
    const end = el.selectionEnd ?? draftTemplate.length;
    const nextValue = (
      draftTemplate.slice(0, start) +
      token +
      draftTemplate.slice(end)
    ).slice(0, FIELD_LIMITS.site.shareMessageTemplate);

    setDraftTemplate(nextValue);
    const caret = Math.min(start + token.length, nextValue.length);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyWrapFormat('*', '*', 'texto en negrita');
    } else if (key === 'i') {
      e.preventDefault();
      applyWrapFormat('_', '_', 'texto en cursiva');
    } else if (key === 'u') {
      e.preventDefault();
      applyWrapFormat('++', '++', 'texto subrayado');
    }
  };

  const handleSaveTemplate = async () => {
    if (!draftTemplate.trim()) {
      pushToast({
        title: 'El mensaje no puede quedar vacío',
        description: 'Escribí el texto o tocá Restablecer para volver al mensaje base.',
        tone: 'warning',
      });
      return;
    }
    setIsSavingTemplate(true);
    try {
      await saveShareMessageTemplate(draftTemplate);
      setIsEditingTemplate(false);
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar el mensaje',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleResetTemplate = () => {
    setDraftTemplate(DEFAULT_SHARE_MESSAGE_TEMPLATE);
  };

  const handleCopyFormatted = async () => {
    const ok = await copyFormattedMessageToClipboard(
      links.plainTextMessage,
      links.htmlMessage
    );
    if (ok) {
      setCopiedTarget('all');
      pushToast({
        title: 'Mensaje con los links copiado',
        description: 'Mantiene negrita y formato al pegar en WhatsApp, Gmail, Campus o Word.',
        tone: 'success',
      });
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === 'all' ? null : curr));
      }, 2400);
    } else {
      pushToast({
        title: 'Copia el texto manualmente',
        description: 'Tu navegador bloqueó el acceso automático al portapapeles.',
        tone: 'warning',
      });
    }
  };

  const handleCopySingleLink = async (
    text: string,
    target: Exclude<CopyTarget, null>,
    label: string
  ) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedTarget(target);
      pushToast({
        title: `${label} copiado`,
        description: 'Listo para pegar y compartir.',
        tone: 'success',
      });
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2200);
    } else {
      pushToast({
        title: 'Selecciona y copia el enlace manualmente',
        description: 'Tu navegador bloqueó el acceso automático al portapapeles.',
        tone: 'warning',
      });
    }
  };

  const handlePublishNow = async () => {
    if (project.published || isPublishing) return;
    setIsPublishing(true);
    try {
      await toggleProjectPublished(project);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-links-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl my-auto bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-50 dark:bg-[#191920] border-b border-zinc-200 dark:border-[#27272F] flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              <Share2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                {project.code}
              </span>
              {subject && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{subject.name}</span>
                </>
              )}
            </div>
            <h2
              id="share-links-title"
              className="font-display text-xl font-bold text-zinc-950 dark:text-white leading-snug"
            >
              Compartir enlaces del trabajo práctico
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de compartir"
            className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-200/60 dark:hover:bg-[#23232C] transition-colors cursor-pointer shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Draft Warning */}
          {!project.published && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    Este trabajo todavía está en borrador (oculto)
                  </p>
                  <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    Publícalo antes de enviar el enlace para que cualquier persona pueda abrirlo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isPublishing}
                onClick={handlePublishNow}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isPublishing ? 'Publicando...' : 'Publicar ahora'}</span>
              </button>
            </div>
          )}

          {/* Customizable Saved Message Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  Mensaje guardado para compartir
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  El texto y formato quedan guardados; en cada trabajo solo cambian los links automáticamente.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsEditingTemplate((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  isEditingTemplate
                    ? 'border-orange-500/50 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                    : 'border-zinc-200 dark:border-[#2E2E38] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{isEditingTemplate ? 'Ocultar editor' : 'Editar mensaje'}</span>
              </button>
            </div>

            {/* Template Editor with Rich Formatting Toolbar */}
            {isEditingTemplate && (
              <div className="rounded-xl border border-orange-500/35 bg-zinc-50 dark:bg-[#18181F] overflow-hidden">
                {/* Formatting Toolbar */}
                <div className="px-3 py-2 bg-white dark:bg-[#1D1D25] border-b border-zinc-200 dark:border-[#2A2A35] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyWrapFormat('*', '*', 'texto en negrita')}
                      title="Negrita (*texto*) · Ctrl+B"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <Bold className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Negrita</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyWrapFormat('_', '_', 'texto en cursiva')}
                      title="Cursiva (_texto_) · Ctrl+I"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <Italic className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Cursiva</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyWrapFormat('++', '++', 'texto subrayado')}
                      title="Subrayado (++texto++) · Ctrl+U"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <Underline className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Subrayado</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyWrapFormat('~', '~', 'texto tachado')}
                      title="Tachado (~texto~)"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <Strikethrough className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyWrapFormat('`', '`', 'texto')}
                      title="Monoespaciado (`texto`)"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <Code className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={applyBulletFormat}
                      title="Viñeta al inicio de la línea (• )"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2A35] hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                    >
                      <List className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Lista</span>
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {draftTemplate.length}/{FIELD_LIMITS.site.shareMessageTemplate}
                  </span>
                </div>

                {/* Dynamic Placeholder Insertion Row */}
                <div className="px-3 py-2 border-b border-zinc-200/80 dark:border-[#262630] flex flex-wrap items-center gap-1.5 bg-zinc-50/80 dark:bg-[#15151B]">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
                    Insertar automático:
                  </span>
                  {SHARE_PLACEHOLDERS.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertTokenAtCursor(item.token)}
                      title={`Insertar ${item.label} (${item.token})`}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                        item.isLink
                          ? 'border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300 hover:bg-orange-500/20'
                          : 'border-zinc-200 dark:border-[#2E2E38] bg-white dark:bg-[#1B1B22] text-zinc-700 dark:text-zinc-300 hover:border-orange-500/40'
                      }`}
                    >
                      + {item.shortLabel}
                    </button>
                  ))}
                </div>

                {/* Editable Textarea */}
                <textarea
                  ref={textareaRef}
                  rows={7}
                  value={draftTemplate}
                  onChange={(e) =>
                    setDraftTemplate(
                      e.target.value.slice(0, FIELD_LIMITS.site.shareMessageTemplate)
                    )
                  }
                  onKeyDown={handleEditorKeyDown}
                  maxLength={FIELD_LIMITS.site.shareMessageTemplate}
                  placeholder="Escribí tu mensaje fijo y dejá {{LINK_TRABAJO}} y {{LINK_PORTAFOLIO}} donde quieras que aparezcan los enlaces..."
                  aria-label="Plantilla editable del mensaje para compartir"
                  className="w-full p-3.5 text-xs sm:text-[13px] font-mono leading-relaxed bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none resize-y"
                />

                {/* Helpful Reminder if Links Were Removed */}
                {(missingActivityLink || missingHomeLink) && (
                  <div className="px-3.5 py-2 bg-amber-500/10 border-t border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Recordatorio:</span>
                    {missingActivityLink && (
                      <button
                        type="button"
                        onClick={() => insertTokenAtCursor('{{LINK_TRABAJO}}')}
                        className="font-semibold underline cursor-pointer"
                      >
                        Agregar {'{{LINK_TRABAJO}}'}
                      </button>
                    )}
                    {missingActivityLink && missingHomeLink && <span>·</span>}
                    {missingHomeLink && (
                      <button
                        type="button"
                        onClick={() => insertTokenAtCursor('{{LINK_PORTAFOLIO}}')}
                        className="font-semibold underline cursor-pointer"
                      >
                        Agregar {'{{LINK_PORTAFOLIO}}'}
                      </button>
                    )}
                  </div>
                )}

                {/* Save / Reset Bar */}
                <div className="px-3.5 py-2.5 bg-white dark:bg-[#1D1D25] border-t border-zinc-200 dark:border-[#2A2A35] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleResetTemplate}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restablecer base</span>
                  </button>

                  <div className="flex items-center gap-2.5">
                    {hasUnsavedChanges && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Cambios sin guardar
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isSavingTemplate || !hasUnsavedChanges}
                      onClick={handleSaveTemplate}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {isSavingTemplate
                          ? 'Guardando...'
                          : hasUnsavedChanges
                          ? 'Guardar mensaje'
                          : 'Guardado'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Live Formatted Preview */}
            <div className="rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A35] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1 border-b border-zinc-200/80 dark:border-[#272731]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Vista previa lista para enviar
                </span>
                {hasUnsavedChanges && !isEditingTemplate && (
                  <button
                    type="button"
                    disabled={isSavingTemplate}
                    onClick={handleSaveTemplate}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    <span>Guardar cambios</span>
                  </button>
                )}
              </div>

              <div className="text-[13px] sm:text-sm leading-relaxed text-zinc-800 dark:text-zinc-100 break-words space-y-1">
                {previewLines.map((tokens, lineIdx) => (
                  <div key={lineIdx} className={tokens.length === 0 ? 'h-3' : undefined}>
                    {tokens.map((tok, tokIdx) => {
                      switch (tok.type) {
                        case 'bold':
                          return (
                            <strong
                              key={tokIdx}
                              className="font-bold text-zinc-950 dark:text-white"
                            >
                              {tok.value}
                            </strong>
                          );
                        case 'italic':
                          return (
                            <em key={tokIdx} className="italic">
                              {tok.value}
                            </em>
                          );
                        case 'strike':
                          return (
                            <s key={tokIdx} className="line-through opacity-75">
                              {tok.value}
                            </s>
                          );
                        case 'underline':
                          return (
                            <u key={tokIdx} className="underline underline-offset-2">
                              {tok.value}
                            </u>
                          );
                        case 'code':
                          return (
                            <code
                              key={tokIdx}
                              className="font-mono text-xs px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-[#272733] text-zinc-900 dark:text-zinc-100"
                            >
                              {tok.value}
                            </code>
                          );
                        case 'link':
                          return (
                            <a
                              key={tokIdx}
                              href={tok.value}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-xs text-orange-600 dark:text-orange-400 underline underline-offset-2 hover:text-orange-500 break-all"
                            >
                              {tok.value}
                            </a>
                          );
                        default:
                          return <React.Fragment key={tokIdx}>{tok.value}</React.Fragment>;
                      }
                    })}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyFormatted}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-xl transition-colors cursor-pointer min-h-[44px]"
            >
              {copiedTarget === 'all' ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Mensaje copiado con formato y links</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copiar mensaje con los links</span>
                </>
              )}
            </button>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 text-center">
              Conserva negrita, cursiva y formato al pegar en WhatsApp, Gmail, Campus Virtual o Word.
            </p>
          </section>

          {/* Individual Copy Rows */}
          <section className="pt-5 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                O copia cada enlace por separado
              </h3>
              {isUsingDevPreviewOrigin() && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Usando URL pública compartible
                </span>
              )}
            </div>

            {/* 1. Direct Activity URL */}
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A35] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
                  <Link2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  <span>Enlace directo a la actividad ({project.code})</span>
                </p>
                <a
                  href={links.activityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-xs font-mono text-zinc-500 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 truncate underline-offset-2 hover:underline"
                >
                  {links.activityUrl}
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={links.activityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir enlace en una pestaña nueva para probarlo"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    handleCopySingleLink(
                      links.activityUrl,
                      'activity',
                      `Enlace de ${project.code}`
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100 hover:border-orange-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                >
                  {copiedTarget === 'activity' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-orange-500" />
                      <span>Copiar link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 2. Portfolio Main Page URL */}
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A35] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
                  <Home className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  <span>Enlace a la página principal del portafolio</span>
                </p>
                <a
                  href={links.homeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-xs font-mono text-zinc-500 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 truncate underline-offset-2 hover:underline"
                >
                  {links.homeUrl}
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={links.homeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir página principal en una pestaña nueva"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    handleCopySingleLink(
                      links.homeUrl,
                      'home',
                      'Enlace del portafolio principal'
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100 hover:border-orange-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                >
                  {copiedTarget === 'home' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-orange-500" />
                      <span>Copiar link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
