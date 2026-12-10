import { jsPDF } from 'jspdf';
import {
  AcademicMilestone,
  PedagogicalProject,
  PedagogicalReflection,
  ProjectAttachment,
  SiteConfig,
  Subject,
} from '../types/portfolio';
import { formatBytes } from './fileUtils';

const CHARCOAL: [number, number, number] = [18, 18, 22];
const ORANGE_DEEP: [number, number, number] = [234, 88, 12];
const INK: [number, number, number] = [24, 24, 27];
const MUTED: [number, number, number] = [100, 100, 112];
const HAIRLINE: [number, number, number] = [224, 224, 230];
const SURFACE_TINT: [number, number, number] = [248, 248, 250];

function sanitizeFilename(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function formatDateReadable(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  const months = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  const monthIdx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${Number(d)} de ${months[monthIdx]} de ${y}`;
}

function addPageHeaderFooter(doc: jsPDF, site: SiteConfig, docLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(`${site.fullName} · ${docLabel}`, 18, 12);
      doc.setDrawColor(...HAIRLINE);
      doc.setLineWidth(0.3);
      doc.line(18, 14.5, pageWidth - 18, 14.5);
    }
    doc.setDrawColor(...HAIRLINE);
    doc.setLineWidth(0.3);
    doc.line(18, pageHeight - 15, pageWidth - 18, pageHeight - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      `${site.courseName || 'Portafolio Pedagógico'} · ${site.institution || ''}`.trim(),
      18,
      pageHeight - 10
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 18, pageHeight - 10, {
      align: 'right',
    });
  }
}

function writeWrappedParagraph(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  marginBottom = 22
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  const paragraphs = (text || 'Sin información registrada.').split(/\n+/);
  let cursorY = y;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const lines = doc.splitTextToSize(trimmed, maxWidth) as string[];
    for (const line of lines) {
      if (cursorY > pageHeight - marginBottom) {
        doc.addPage();
        cursorY = 24;
      }
      doc.text(line, x, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 2.5;
  }
  return cursorY;
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 22) {
    doc.addPage();
    return 24;
  }
  return currentY;
}

function renderProjectSection(
  doc: jsPDF,
  project: PedagogicalProject,
  attachments: ProjectAttachment[],
  subjects: Subject[],
  startY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 36;
  const subject = subjects.find((s) => s.id === project.subjectId);
  let y = startY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ORANGE_DEEP);
  const kicker = [
    project.code,
    subject ? subject.name.toUpperCase() : project.category.toUpperCase(),
    formatDateReadable(project.date),
  ].join('  ·  ');
  doc.text(kicker, 18, y);
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...CHARCOAL);
  const titleLines = doc.splitTextToSize(project.title, contentWidth) as string[];
  for (const line of titleLines) {
    y = ensureSpace(doc, y, 8);
    doc.text(line, 18, y);
    y += 6.8;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const tagsLine =
    project.tags.length > 0 ? `Etiquetas: ${project.tags.join(' · ')}` : 'Sin etiquetas temáticas';
  doc.text(`${project.category}  |  ${tagsLine}`, 18, y + 1);
  y += 6;

  doc.setDrawColor(...HAIRLINE);
  doc.setLineWidth(0.4);
  doc.line(18, y, pageWidth - 18, y);
  y += 7;

  if (project.summary.trim()) {
    const summaryLines = doc.splitTextToSize(project.summary.trim(), contentWidth - 10) as string[];
    const boxHeight = summaryLines.length * 5 + 8;
    y = ensureSpace(doc, y, boxHeight + 6);
    doc.setFillColor(...SURFACE_TINT);
    doc.rect(18, y - 2, contentWidth, boxHeight, 'F');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(summaryLines, 23, y + 4);
    y += boxHeight + 7;
  }

  let sectionIndex = 1;

  y = ensureSpace(doc, y, 16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...CHARCOAL);
  doc.text(`${sectionIndex}. Descripción y Proceso Realizado`, 18, y);
  sectionIndex += 1;
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  y = writeWrappedParagraph(doc, project.processDescription, 18, y, contentWidth, 5.2);
  y += 3;

  if (project.learningObtained.trim()) {
    y = ensureSpace(doc, y, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...ORANGE_DEEP);
    doc.text(`${sectionIndex}. Reflexión Personal`, 18, y);
    sectionIndex += 1;
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    y = writeWrappedParagraph(doc, project.learningObtained, 18, y, contentWidth, 5.2);
    y += 3;
  }

  if (project.competencies.trim()) {
    y = ensureSpace(doc, y, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...CHARCOAL);
    doc.text(`${sectionIndex}. Competencias Pedagógicas Desarrolladas`, 18, y);
    sectionIndex += 1;
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    y = writeWrappedParagraph(doc, project.competencies, 18, y, contentWidth, 5);
    y += 3;
  }

  const projectFiles = attachments.filter((a) => a.projectId === project.id);
  const videoLink = (project.videoUrl || '').trim();
  y = ensureSpace(doc, y, 16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...CHARCOAL);
  doc.text(`${sectionIndex}. Documentación y Recursos Adjuntos`, 18, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);

  if (videoLink) {
    y = ensureSpace(doc, y, 8);
    doc.setTextColor(...INK);
    y = writeWrappedParagraph(doc, `• Video vinculado: ${videoLink}`, 20, y, contentWidth - 2, 5);
  }

  if (projectFiles.length === 0 && !videoLink) {
    doc.text('No se adjuntaron documentos ni enlaces de video a esta producción.', 18, y);
    y += 6;
  } else {
    for (const file of projectFiles) {
      y = ensureSpace(doc, y, 7);
      const kindLabel = file.fileKind === 'pdf' ? 'PDF' : 'Word';
      doc.setTextColor(...INK);
      doc.text(`• ${file.fileName}`, 20, y);
      doc.setTextColor(...MUTED);
      doc.text(`[${kindLabel} · ${formatBytes(file.sizeBytes)}]`, pageWidth - 18, y, {
        align: 'right',
      });
      y += 5.5;
    }
  }

  return y + 6;
}

export function exportProjectToPdf(
  project: PedagogicalProject,
  site: SiteConfig,
  attachments: ProjectAttachment[],
  subjects: Subject[] = []
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...CHARCOAL);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...ORANGE_DEEP);
  doc.rect(0, 34, pageWidth, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 146, 60);
  doc.text('FICHA DE EVIDENCIA DOCENTE · PORTAFOLIO DE FORMACIÓN PEDAGÓGICA', 18, 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(site.fullName || 'Docente en Formación', 18, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(212, 212, 216);
  const subHeader = [site.institution, site.academicTerm].filter(Boolean).join(' · ');
  doc.text(subHeader || site.courseName, 18, 28);

  let y = 44;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  const contactLine = [
    site.supervisorName ? `Supervisión: ${site.supervisorName}` : '',
    site.showPublicEmail && site.publicEmail ? `Contacto: ${site.publicEmail}` : '',
  ]
    .filter(Boolean)
    .join('   |   ');
  if (contactLine) {
    doc.text(contactLine, 18, y);
    y += 7;
  }

  renderProjectSection(doc, project, attachments, subjects, y);
  addPageHeaderFooter(doc, site, `Ficha ${project.code}`);

  const fileName = `Ficha_${sanitizeFilename(project.code)}_${sanitizeFilename(project.title)}.pdf`;
  doc.save(fileName);
}

export interface DossierExportOptions {
  site: SiteConfig;
  subjects: Subject[];
  projects: PedagogicalProject[];
  attachments: ProjectAttachment[];
  reflections: PedagogicalReflection[];
  milestones: AcademicMilestone[];
  scopeLabel: string;
  includeReflections: boolean;
  includeMilestones: boolean;
}

export function exportDossierToPdf(options: DossierExportOptions): void {
  const {
    site,
    subjects,
    projects,
    attachments,
    reflections,
    milestones,
    scopeLabel,
    includeReflections,
    includeMilestones,
  } = options;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - 36;

  // COVER PAGE — Obsidian & Orange Editorial Monograph
  doc.setFillColor(...CHARCOAL);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFillColor(...ORANGE_DEEP);
  doc.rect(0, 84, pageWidth, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(251, 146, 60);
  doc.text('DOSSIER ACADÉMICO DE EVIDENCIAS DOCENTES', 18, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.setTextColor(255, 255, 255);
  const courseLines = doc.splitTextToSize(
    site.courseName || 'Portafolio de Formación Pedagógica',
    contentWidth
  ) as string[];
  doc.text(courseLines, 18, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(212, 212, 216);
  doc.text(site.institution || 'Institución Formadora', 18, 67);
  doc.text(`${site.academicTerm || 'Ciclo Académico'}  ·  Selección: ${scopeLabel}`, 18, 74);

  let y = 102;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ORANGE_DEEP);
  doc.text('PRESENTACIÓN DEL DOCENTE EN FORMACIÓN', 18, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...CHARCOAL);
  doc.text(site.fullName || 'Docente en Formación', 18, y);
  y += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...MUTED);
  doc.text(site.roleTitle || 'Formación Pedagógica', 18, y);
  y += 10;

  doc.setFillColor(...SURFACE_TINT);
  doc.rect(18, y - 3, contentWidth, 28, 'F');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(
    `Contacto: ${site.showPublicEmail && site.publicEmail ? site.publicEmail : '—'}`,
    23,
    y + 4
  );
  doc.text(`Ubicación: ${site.location || '—'}`, 23, y + 11);
  doc.text(`Materias registradas: ${subjects.length}`, 23, y + 18);
  doc.text(`Supervisión: ${site.supervisorName || '—'}`, pageWidth / 2 + 4, y + 4);
  doc.text(`Evidencias incluidas: ${projects.length}`, pageWidth / 2 + 4, y + 11);
  doc.text(
    `Emitido el: ${formatDateReadable(new Date().toISOString().slice(0, 10))}`,
    pageWidth / 2 + 4,
    y + 18
  );
  y += 35;

  if (site.bio.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...CHARCOAL);
    doc.text('Presentación Personal', 18, y);
    y += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    y = writeWrappedParagraph(doc, site.bio, 18, y, contentWidth, 5.2, 28);
    y += 4;
  }

  if (site.teachingPhilosophy.trim()) {
    y = ensureSpace(doc, y, 26);
    doc.setDrawColor(...ORANGE_DEEP);
    doc.setLineWidth(0.5);
    doc.line(18, y, pageWidth - 18, y);
    y += 6;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(11);
    doc.setTextColor(...CHARCOAL);
    y = writeWrappedParagraph(
      doc,
      `“${site.teachingPhilosophy.trim()}”`,
      18,
      y,
      contentWidth,
      5.8,
      25
    );
    doc.setDrawColor(...HAIRLINE);
    doc.line(18, y, pageWidth - 18, y);
  }

  // PAGE 2: Index of Subjects & Projects
  doc.addPage();
  y = 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ORANGE_DEEP);
  doc.text('ÍNDICE DE MATERIAS Y EVIDENCIAS', 18, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...CHARCOAL);
  doc.text('Relación General de Trabajos Pedagógicos', 18, y);
  y += 10;

  if (projects.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...MUTED);
    doc.text('No hay proyectos incluidos en esta selección.', 18, y);
  } else {
    projects.forEach((proj, idx) => {
      y = ensureSpace(doc, y, 16);
      const subj = subjects.find((s) => s.id === proj.subjectId);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...CHARCOAL);
      doc.text(`${String(idx + 1).padStart(2, '0')}. [${proj.code}] ${proj.title}`, 18, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      const count = attachments.filter((a) => a.projectId === proj.id).length;
      doc.text(
        `${subj ? `${subj.name} · ` : ''}${proj.category} · ${formatDateReadable(proj.date)} · ${count} adjunto(s)`,
        24,
        y
      );
      y += 5;
      doc.setDrawColor(...HAIRLINE);
      doc.setLineWidth(0.2);
      doc.line(18, y, pageWidth - 18, y);
      y += 5;
    });
  }

  projects.forEach((proj) => {
    doc.addPage();
    renderProjectSection(doc, proj, attachments, subjects, 24);
  });

  if (includeReflections && reflections.length > 0) {
    doc.addPage();
    y = 24;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...ORANGE_DEEP);
    doc.text('CUADERNO DE REFLEXIONES DOCENTES', 18, y);
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...CHARCOAL);
    doc.text('Notas y Reflexiones Pedagógicas', 18, y);
    y += 10;

    reflections.forEach((ref) => {
      y = ensureSpace(doc, y, 28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...CHARCOAL);
      doc.text(ref.title, 18, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(
        `${ref.category} · ${formatDateReadable(ref.date)}${ref.tags.length ? ` · ${ref.tags.join(', ')}` : ''}`,
        18,
        y
      );
      y += 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.8);
      doc.setTextColor(...INK);
      y = writeWrappedParagraph(doc, ref.content, 18, y, contentWidth, 5);
      doc.setDrawColor(...HAIRLINE);
      doc.setLineWidth(0.2);
      doc.line(18, y, pageWidth - 18, y);
      y += 7;
    });
  }

  if (includeMilestones && milestones.length > 0) {
    if (y > pageHeight - 60 || !includeReflections) {
      doc.addPage();
      y = 24;
    } else {
      y += 8;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...ORANGE_DEEP);
    doc.text('CRONOGRAMA Y SEGUIMIENTO', 18, y);
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...CHARCOAL);
    doc.text('Hitos Académicos y Fechas de Entrega', 18, y);
    y += 10;

    milestones.forEach((ms) => {
      y = ensureSpace(doc, y, 16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...CHARCOAL);
      const stateText = ms.completed ? '[Entregado]' : '[Pendiente]';
      doc.text(`${stateText} ${ms.title}`, 18, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(
        `${formatDateReadable(ms.dueDate)}${ms.dueTime ? ` · ${ms.dueTime}` : ''}`,
        pageWidth - 18,
        y,
        { align: 'right' }
      );
      y += 5;
      if (ms.notes.trim()) {
        doc.setTextColor(...INK);
        y = writeWrappedParagraph(doc, ms.notes, 22, y, contentWidth - 4, 4.8);
      } else {
        y += 3;
      }
    });
  }

  addPageHeaderFooter(doc, site, 'Dossier de Portafolio Pedagógico');
  const fileName = `Dossier_Portafolio_${sanitizeFilename(site.fullName || 'Docente')}.pdf`;
  doc.save(fileName);
}
