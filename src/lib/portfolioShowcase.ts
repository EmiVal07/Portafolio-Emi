import {
  GalleryImage,
  PedagogicalProject,
  PedagogicalReflection,
  PortfolioCategory,
  Subject,
} from '../types/portfolio';

export interface ShowcaseImageItem {
  id: string;
  title: string;
  caption: string;
  date: string;
  imageDataUrl: string;
  subjectId: string;
  subjectName: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  sourceLabel: 'Imagen del trabajo' | 'Galería';
}

export interface ShowcaseReflectionItem {
  id: string;
  source: 'reflection' | 'project';
  published: boolean;
  title: string;
  content: string;
  imageDataUrl: string;
  category: PortfolioCategory;
  date: string;
  tags: string[];
  pinned: boolean;
  subjectId: string;
  subjectName: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  sourceLabel: 'Reflexión';
}

/**
 * Returns published work images (graphic organizers, infographics, illustrative images).
 * Strictly excludes cover images and reflection images so covers stay covers and
 * reflections live exclusively in the single unified Reflections showcase.
 */
export function buildUnifiedShowcaseImages(
  projects: PedagogicalProject[],
  gallery: GalleryImage[],
  subjects: Subject[],
  filterSubjectId?: string
): ShowcaseImageItem[] {
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const excludedUrls = new Set<string>();
  for (const proj of projects) {
    if (proj.coverImage) excludedUrls.add(proj.coverImage);
    if (proj.learningImage) excludedUrls.add(proj.learningImage);
  }

  const seenUrls = new Set<string>();
  const items: ShowcaseImageItem[] = [];

  const publishedGallery = gallery.filter((g) => {
    if (!g.published || !g.imageDataUrl) return false;
    if (filterSubjectId) {
      const linkedProj = g.projectId ? projectMap.get(g.projectId) : undefined;
      return g.subjectId === filterSubjectId || linkedProj?.subjectId === filterSubjectId;
    }
    return true;
  });

  for (const img of publishedGallery) {
    if (seenUrls.has(img.imageDataUrl) || excludedUrls.has(img.imageDataUrl)) continue;
    seenUrls.add(img.imageDataUrl);
    const proj = img.projectId ? projectMap.get(img.projectId) : undefined;
    const resolvedSubjectId = img.subjectId || proj?.subjectId || '';
    const subj = resolvedSubjectId ? subjectMap.get(resolvedSubjectId) : undefined;
    items.push({
      id: img.id,
      title: img.title,
      caption: img.caption,
      date: img.date,
      imageDataUrl: img.imageDataUrl,
      subjectId: resolvedSubjectId,
      subjectName: subj?.name || '',
      projectId: proj && proj.published ? proj.id : '',
      projectCode: proj && proj.published ? proj.code : '',
      projectTitle: proj && proj.published ? proj.title : '',
      sourceLabel: proj ? 'Imagen del trabajo' : 'Galería',
    });
  }

  return items.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Single unified Reflections feed for the entire portfolio (Home, Reflections tab,
 * Subject detail view, Work sidebar, and Admin panel). Combines standalone reflections
 * (image or text) with personal reflection images/notes attached directly to works without duplicates.
 */
export function buildUnifiedShowcaseReflections(
  projects: PedagogicalProject[],
  reflections: PedagogicalReflection[],
  subjects: Subject[],
  filterSubjectId?: string,
  options?: { includeUnpublished?: boolean }
): ShowcaseReflectionItem[] {
  const includeUnpublished = Boolean(options?.includeUnpublished);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const items: ShowcaseReflectionItem[] = [];
  const seenImageUrls = new Set<string>();
  const coveredProjectIds = new Set<string>();

  // 1. Standalone reflections from the Reflexiones collection (may include imageDataUrl)
  const scopedRefs = reflections.filter((r) => {
    if (!includeUnpublished && !r.published) return false;
    if (filterSubjectId) {
      const linkedProj = r.projectId ? projectMap.get(r.projectId) : undefined;
      return r.subjectId === filterSubjectId || linkedProj?.subjectId === filterSubjectId;
    }
    return true;
  });

  for (const ref of scopedRefs) {
    const imgUrl = (ref.imageDataUrl || '').trim();
    if (imgUrl && seenImageUrls.has(imgUrl)) continue;
    if (imgUrl) seenImageUrls.add(imgUrl);

    const proj = ref.projectId ? projectMap.get(ref.projectId) : undefined;
    if (proj) coveredProjectIds.add(proj.id);
    const resolvedSubjectId = ref.subjectId || proj?.subjectId || '';
    const subj = resolvedSubjectId ? subjectMap.get(resolvedSubjectId) : undefined;
    const exposeProject = Boolean(proj && (includeUnpublished || proj.published));

    items.push({
      id: ref.id,
      source: 'reflection',
      published: ref.published,
      title: ref.title,
      content: ref.content || '',
      imageDataUrl: imgUrl,
      category: ref.category,
      date: ref.date,
      tags: ref.tags,
      pinned: ref.pinned,
      subjectId: resolvedSubjectId,
      subjectName: subj?.name || '',
      projectId: exposeProject && proj ? proj.id : '',
      projectCode: exposeProject && proj ? proj.code : '',
      projectTitle: exposeProject && proj ? proj.title : '',
      sourceLabel: 'Reflexión',
    });
  }

  // 2. Reflections attached directly onto works (learningImage, learningObtained, or Reflexiones category)
  const scopedProjects = projects.filter((p) => {
    if (!includeUnpublished && !p.published) return false;
    if (filterSubjectId && p.subjectId !== filterSubjectId) return false;
    return true;
  });

  for (const proj of scopedProjects) {
    const imgUrl = (proj.learningImage || '').trim();
    const text = (proj.learningObtained || '').trim();
    const isReflectionCategory = proj.category === 'Reflexiones';

    if (!imgUrl && !text && !isReflectionCategory) continue;
    if (imgUrl && seenImageUrls.has(imgUrl)) continue;
    if (!imgUrl && !isReflectionCategory && coveredProjectIds.has(proj.id)) continue;

    if (imgUrl) seenImageUrls.add(imgUrl);
    const subj = proj.subjectId ? subjectMap.get(proj.subjectId) : undefined;

    items.push({
      id: `proj-ref-${proj.id}`,
      source: 'project',
      published: proj.published,
      title: proj.title,
      content: text || (isReflectionCategory ? proj.processDescription || proj.summary : ''),
      imageDataUrl: imgUrl,
      category: proj.category,
      date: proj.date,
      tags: proj.tags,
      pinned: false,
      subjectId: proj.subjectId,
      subjectName: subj?.name || '',
      projectId: proj.id,
      projectCode: proj.code,
      projectTitle: proj.title,
      sourceLabel: 'Reflexión',
    });
  }

  return items.sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date)
  );
}
