import {
  AcademicMilestone,
  GalleryImage,
  PedagogicalProject,
  PedagogicalReflection,
  ProjectAttachment,
  SiteConfig,
  Subject,
} from '../types/portfolio';

export const CURRICULUM_PDF_URL = '/assets/aistudio/MALLA_CURRICULAR_1a23e201.pdf';

export const DEFAULT_IMAGES = {
  portrait: '/src/assets/images/educator_portrait_1795707364016.jpg',
  educationState: '/src/assets/images/education_state_facade_1796769480213.jpg',
  pedagogyStudy: '/src/assets/images/evidence_classroom_1795707364872.jpg',
  psychologyStudy: '/src/assets/images/educational_psychology_study_1796769481506.jpg',
  sociocultural: '/src/assets/images/sociocultural_community_school_1796769482106.jpg',
  secondaryClass: '/src/assets/images/secondary_classroom_learners_1796769482432.jpg',
  digitalTeaching: '/src/assets/images/digital_teaching_classroom_1796769483009.jpg',
  higherEd: '/src/assets/images/higher_education_seminar_1796769482688.jpg',
  studio: '/src/assets/images/subject_pedagogy_studio_1796764464225.jpg',
  workshop: '/src/assets/images/gallery_workshop_notes_1796764469181.jpg',
  teamResearch: '/src/assets/images/cover_team_research_1796783575434.jpg',
  teacherGuidance: '/src/assets/images/cover_teacher_guidance_1796783576524.jpg',
  techWorkshop: '/src/assets/images/cover_tech_workshop_1796783576916.jpg',
  oralPresentation: '/src/assets/images/cover_oral_presentation_1796783591007.jpg',
  curriculumPlanning: '/src/assets/images/cover_curriculum_planning_1796783592426.jpg',
  // Backwards-compatible aliases pointing only to clean realistic photos
  planning: '/src/assets/images/subject_pedagogy_studio_1796764464225.jpg',
  classroom: '/src/assets/images/secondary_classroom_learners_1796769482432.jpg',
  didactics: '/src/assets/images/educational_psychology_study_1796769481506.jpg',
};

export const DEPRECATED_COVER_URLS = new Set<string>([
  '/src/assets/images/evidence_planning_1795707364140.jpg',
  '/src/assets/images/evidence_didactics_1795707364563.jpg',
]);

export const SAMPLE_SITE_CONFIG: SiteConfig = {
  brandName: 'Mi Portafolio',
  heroTagline: 'Formación Pedagógica · Nivel Secundario y Superior · 18 Materias (770 hs)',
  fullName: 'Emiliano Valenzuela',
  roleTitle: 'Técnico Superior en Mecatrónica · Docente IES 9-015 e IES 9-010',
  institution: 'IES 9-015 (La Consulta) · IES 9-010 Rosario Vera Peñaloza (Eugenio Bustos)',
  courseName: 'Certificación de Formación Pedagógica (Nivel Secundario y Superior)',
  academicTerm: '3 Semestres · 770 horas reloj',
  publicEmail: 'emikapovalenzuela@gmail.com',
  whatsappNumber: '',
  whatsappMessage: 'Hola Emiliano, te escribo desde tu Portafolio Pedagógico.',
  location: 'San Carlos, Mendoza, Argentina',
  supervisorName: 'Trayecto de Formación Pedagógica',
  bio: 'Soy Emiliano, Técnico Superior en Mecatrónica Aplicada a la Industria, egresado en 2018. Me interesa la tecnología aplicada a proyectos concretos, la innovación, el diseño y la fabricación digital. A lo largo de mi recorrido he combinado el trabajo en el ámbito público, la docencia y el desarrollo de un emprendimiento propio.',
  teachingPhilosophy:
    'Conectar la tecnología con la creatividad, la educación y el desarrollo de proyectos productivos para enriquecer los procesos de enseñanza y aprendizaje.',
  photoDataUrl: DEFAULT_IMAGES.portrait,
  footerNote: 'Portafolio de Formación Pedagógica · Emiliano Valenzuela · San Carlos, Mendoza.',
  showPublicEmail: true,
  showWhatsappButton: true,
  showReflections: true,
  showGallery: true,
  showMilestones: true,
  workExperience: [
    'Municipalidad de San Carlos | ~6 años (próximo a cumplir 7) | Desempeño laboral continuo en el ámbito público municipal de San Carlos.',
    'Docencia de Nivel Superior | ~2 años de experiencia | Docente en el IES 9-015 de La Consulta y en el IES 9-010 Rosario Vera Peñaloza de Eugenio Bustos.',
    'Innova – Estudio Gráfico | Desde 2017 | Emprendimiento propio iniciado en impresión 3D y consolidado como estudio integral de comunicación visual y gráfica publicitaria.',
  ].join('\n'),
  educationAndAwards: [
    'Técnico Superior en Mecatrónica Aplicada a la Industria | 2018 · Título | Egreso de la tecnicatura superior con foco en tecnología aplicada, diseño y procesos industriales.',
    'Ingeniería en Mecatrónica — Universidad Nacional de Cuyo | 2019 · Formación universitaria | Inicio de la carrera y cursado completo del primer año en la UNCuyo.',
    'Proyecto solidario de máscaras de protección 3D | 2019–2021 · Impacto comunitario | Impulso, fabricación y donación de más de 3.000 máscaras de protección mediante impresión 3D, con repercusión en el Valle de Uco y Mendoza.',
    'Premio Raíces (Radio LV10) y 3.er lugar Nacional CAME | Reconocimientos | Distinciones recibidas por el proyecto solidario de impresión 3D, compartiendo la instancia nacional de la Confederación Argentina de la Mediana Empresa con otros proyectos innovadores.',
  ].join('\n'),
  ventureName: 'Innova – Estudio Gráfico',
  ventureUrl: 'https://innova3d.com.ar',
  ventureDescription:
    'En Innova realizo trabajos para comercios, empresas, restaurantes, emprendimientos e instituciones. Entre los servicios y productos se encuentran cartelería de distintos tipos —incluida cartelería corpórea, el área en la que más me estoy especializando actualmente—, merchandising, ploteos, vinilos, calcos, llaveros, impresión 3D y otros recursos visuales para comunicación y publicidad. Trabajo desde un espacio propio en mi casa y proyecto concretar un local físico para atención al público y exhibición de trabajos.',
  interestsAndFocus:
    'Actualmente me interesa especialmente la inteligencia artificial y su aplicación al desarrollo de soluciones digitales. Utilizo herramientas de IA para crear aplicaciones y sitios web, y desarrollé con ellas el sistema integral de gestión y la página web de Innova (innova3d.com.ar). También me interesan la impresión 3D, la fabricación digital, el diseño, la comunicación visual y la cartelería.',
  interestsTopics:
    'Inteligencia Artificial · Desarrollo Web y Apps · Impresión 3D · Fabricación Digital · Diseño y Comunicación Visual · Cartelería Corpórea',
  trainingObjective:
    'Busco seguir ampliando mis conocimientos, incorporar nuevas herramientas y conectar la tecnología con la creatividad, la educación y el desarrollo de proyectos productivos. Me interesa especialmente explorar cómo la inteligencia artificial puede potenciar los procesos de diseño, gestión, fabricación y comunicación.',
  shareMessageTemplate: '',
};

// Complete 18 official subjects from MALLA_CURRICULAR_1a23e201.pdf
// accentTone maps Campo de formación:
//   'amber'   = Formación General
//   'vibrant' = Formación Específica
//   'burnt'   = Práctica Profesional
export const SAMPLE_SUBJECTS: Subject[] = [
  // ── 1° SEMESTRE · Certif. Nivel Secundario ──
  {
    id: 'fp-01-educacion-estado',
    code: 'FP-01',
    name: 'Educación, Estado y Sistema Educativo',
    term: '1° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Análisis histórico, político y normativo de la conformación del sistema educativo, las políticas públicas y el rol del Estado garante del derecho a la educación.',
    fullDescription:
      'Espacio del Campo de la Formación General correspondiente al 1° semestre de la Certificación de Formación Pedagógica para el Nivel Secundario (40 horas reloj). Aborda la configuración histórica y política del sistema educativo, marcos legales vigentes, gobierno de la educación y debates actuales sobre democratización e inclusión escolar.',
    pedagogicalFocus:
      'Formación General · Políticas educativas · Derecho a la educación y estructura del sistema escolar (40 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.educationState,
    order: 1,
    published: true,
  },
  {
    id: 'fp-02-pedagogia-contemporanea',
    code: 'FP-02',
    name: 'Pedagogía y Enseñanza en Contextos Contemporáneos',
    term: '1° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Corrientes pedagógicas modernas y contemporáneas, sentidos de la escuela actual y problematización de las prácticas de enseñanza.',
    fullDescription:
      'Espacio del Campo de la Formación General en el 1° semestre (40 horas reloj). Examina las principales tradiciones pedagógicas, los desafíos contemporáneos de la transmisión cultural, la autoridad pedagógica y la construcción de sentidos compartidos en las aulas del nivel secundario.',
    pedagogicalFocus:
      'Formación General · Teorías pedagógicas · Enseñanza situada y desafíos educativos contemporáneos (40 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.pedagogyStudy,
    order: 2,
    published: true,
  },
  {
    id: 'fp-03-psicologia-educativa',
    code: 'FP-03',
    name: 'Psicología Educativa',
    term: '1° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Teorías del aprendizaje, procesos cognitivos, motivación, desarrollo socioafectivo e implicancias para la intervención docente.',
    fullDescription:
      'Espacio del Campo de la Formación General del 1° semestre (40 horas reloj). Profundiza en las perspectivas psicológicas sobre el aprendizaje escolar, la mediación sociohistórica, la construcción del conocimiento y el acompañamiento de trayectorias educativas diversas.',
    pedagogicalFocus:
      'Formación General · Procesos cognitivos y afectivos · Teorías del aprendizaje en contextos escolares (40 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.psychologyStudy,
    order: 3,
    published: true,
  },
  {
    id: 'fp-04-taller-praxis-1',
    code: 'FP-04',
    name: 'Taller de Integración Pedagógica y Praxis Situada I',
    term: '1° Semestre · Nivel Secundario · 60 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Primer acercamiento sistemático a las instituciones educativas mediante observación, registros de campo y reflexión integrada.',
    fullDescription:
      'Espacio articulador del Campo de la Práctica Profesional en el 1° semestre (60 horas reloj). Promueve el análisis institucional, la observación participante en escuelas secundarias, la elaboración de registros etnográficos y la integración crítica con los aportes teóricos del primer tramo.',
    pedagogicalFocus:
      'Práctica Profesional · Observación institucional · Diarios de campo y praxis reflexiva inicial (60 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.workshop,
    order: 4,
    published: true,
  },
  {
    id: 'fp-05-educacion-contextos-socioculturales',
    code: 'FP-05',
    name: 'Educación y Contextos Socioculturales',
    term: '1° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Relación entre escuela, comunidad, diversidad cultural, desigualdades sociales y construcción de ciudadanía democrática.',
    fullDescription:
      'Espacio del Campo de la Formación General del 1° semestre (40 horas reloj). Analiza las tramas socioculturales que atraviesan las instituciones escolares, las juventudes contemporáneas, las problemáticas de desigualdad y la intervención pedagógica con perspectiva intercultural e inclusiva.',
    pedagogicalFocus:
      'Formación General · Sociología de la educación · Diversidad sociocultural y vínculo escuela-comunidad (40 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.sociocultural,
    order: 5,
    published: true,
  },
  {
    id: 'fp-06-sujeto-aprendizaje-escolarizacion',
    code: 'FP-06',
    name: 'Sujeto del Aprendizaje y Contextos de Escolarización',
    term: '1° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Subjetividades juveniles, trayectorias escolares en el nivel secundario y condiciones pedagógicas para alojar la diversidad.',
    fullDescription:
      'Espacio del Campo de la Formación General en el 1° semestre (40 horas reloj). Aborda la constitución subjetiva de adolescentes y jóvenes en contextos de escolarización secundaria, sus modos de vincularse con el saber y estrategias docentes para fortalecer la continuidad pedagógica.',
    pedagogicalFocus:
      'Formación General · Subjetividades adolescentes · Trayectorias escolares e inclusión educativa (40 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.secondaryClass,
    order: 6,
    published: true,
  },

  // ── 2° SEMESTRE · Certif. Nivel Secundario ──
  {
    id: 'fp-07-didactica-general',
    code: 'FP-07',
    name: 'Didáctica General y Diseño de la Enseñanza',
    term: '2° Semestre · Nivel Secundario · 50 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Fundamentos del diseño curricular, planificación de secuencias didácticas, selección metodológica y producción de consignas.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 2° semestre (50 horas reloj). Trabaja la programación de la enseñanza, la articulación entre propósitos, contenidos y estrategias metodológicas, el diseño de secuencias didácticas situadas y la atención a aulas heterogéneas.',
    pedagogicalFocus:
      'Formación Específica · Planificación inversa · Secuencias didácticas y diseño universal de aprendizaje (50 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.studio,
    order: 7,
    published: true,
  },
  {
    id: 'fp-08-taller-praxis-2',
    code: 'FP-08',
    name: 'Taller de Integración Pedagógica y Praxis Situada II',
    term: '2° Semestre · Nivel Secundario · 70 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Diseño de intervenciones áulicas supervisadas, micro-clases, análisis de clases observadas y ateneos de práctica docente.',
    fullDescription:
      'Espacio del Campo de la Práctica Profesional en el 2° semestre (70 horas reloj). Articula los saberes didácticos y evaluativos con experiencias concretas de intervención en el aula secundaria, promoviendo la planificación colaborativa y la revisión crítica de cada experiencia.',
    pedagogicalFocus:
      'Práctica Profesional · Intervenciones situadas · Micro-enseñanza y ateneos reflexivos (70 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.sociocultural,
    order: 8,
    published: true,
  },
  {
    id: 'fp-09-didactica-especifica',
    code: 'FP-09',
    name: 'Didáctica Específica',
    term: '2° Semestre · Nivel Secundario · 40 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Transposición didáctica del campo disciplinar propio, enfoques metodológicos específicos y diseño de propuestas para el aula.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 2° semestre (40 horas reloj). Profundiza en las decisiones epistemológicas y metodológicas propias de la enseñanza de la disciplina de origen en el nivel secundario, elaborando materiales y dispositivos didácticos específicos.',
    pedagogicalFocus:
      'Formación Específica · Transposición didáctica · Recursos y estrategias disciplinares (40 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.psychologyStudy,
    order: 9,
    published: true,
  },
  {
    id: 'fp-10-evaluacion-aprendizaje',
    code: 'FP-10',
    name: 'Evaluación del Aprendizaje',
    term: '2° Semestre · Nivel Secundario · 30 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Evaluación formativa y auténtica, elaboración de rúbricas analíticas, criterios explícitos y retroalimentación para la mejora.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 2° semestre (30 horas reloj). Concibe la evaluación como instancia formativa y reguladora del aprendizaje, abordando el diseño de instrumentos confiables, rúbricas, listas de cotejo, autoevaluación y coevaluación.',
    pedagogicalFocus:
      'Formación Específica · Evaluación auténtica · Rúbricas y retroalimentación formativa (30 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.workshop,
    order: 10,
    published: true,
  },
  {
    id: 'fp-11-tecnologias-digitales-ensenanza',
    code: 'FP-11',
    name: 'Tecnologías Digitales para la Enseñanza',
    term: '2° Semestre · Nivel Secundario · 20 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Integración pedagógica de entornos virtuales, recursos multimedia, ciudadanía digital y diseño de actividades tecnopedagógicas.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 2° semestre (20 horas reloj). Explora criterios didácticos para incorporar herramientas digitales con sentido pedagógico, producción de materiales interactivos, accesibilidad y uso crítico de la tecnología en el aula secundaria.',
    pedagogicalFocus:
      'Formación Específica · Integración TIC · Entornos digitales y diseño tecnopedagógico (20 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.digitalTeaching,
    order: 11,
    published: true,
  },
  {
    id: 'fp-12-residencia-secundario',
    code: 'FP-12',
    name: 'Práctica Profesional Docente y Residencia Pedagógica en el Nivel Secundario',
    term: '2° Semestre · Nivel Secundario · 90 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Residencia intensiva en escuelas secundarias con planificación, dictado de clases supervisadas y memoria reflexiva de cierre.',
    fullDescription:
      'Espacio culminante de la Certificación de Formación Pedagógica para el Nivel Secundario (90 horas reloj, cerrando el tramo de 560 horas reloj). Integra la totalidad del recorrido en la conducción sostenida de clases en aula real con acompañamiento de docentes coformadores y supervisión académica.',
    pedagogicalFocus:
      'Práctica Profesional · Residencia pedagógica · Conducción integral en Nivel Secundario (90 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.secondaryClass,
    order: 12,
    published: true,
  },

  // ── 3° SEMESTRE · Certif. Nivel Superior ──
  {
    id: 'fp-13-sujeto-nivel-superior',
    code: 'FP-13',
    name: 'Sujeto del Aprendizaje en el Nivel Superior',
    term: '3° Semestre · Nivel Superior · 20 hs',
    professor: 'Campo: Formación General',
    shortDescription:
      'Características del estudiantado joven y adulto, alfabetización académica, autonomía intelectual y trayectorias en educación superior.',
    fullDescription:
      'Espacio del Campo de la Formación General correspondiente al 3° semestre y a la Certificación de Formación Pedagógica para el Nivel Superior (20 horas reloj). Analiza las particularidades del aprendizaje adulto y universitario, el acompañamiento en el ingreso y la construcción del oficio de estudiante superior.',
    pedagogicalFocus:
      'Formación General · Educación superior · Alfabetización académica y aprendizaje adulto (20 hs reloj).',
    accentTone: 'amber',
    coverImage: DEFAULT_IMAGES.higherEd,
    order: 13,
    published: true,
  },
  {
    id: 'fp-14-didactica-nivel-superior',
    code: 'FP-14',
    name: 'Didáctica del Nivel Superior',
    term: '3° Semestre · Nivel Superior · 30 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Diseño de programas de cátedra, dispositivos de enseñanza universitaria y terciaria, seminarios y evaluación en educación superior.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 3° semestre (30 horas reloj). Aborda la enseñanza en carreras técnicas, terciarias y universitarias, el diseño de programas de asignatura, el aprendizaje basado en problemas profesionales y la evaluación de competencias complejas.',
    pedagogicalFocus:
      'Formación Específica · Programas de cátedra · Estrategias didácticas para Nivel Superior (30 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.pedagogyStudy,
    order: 14,
    published: true,
  },
  {
    id: 'fp-15-tecnologias-nivel-superior',
    code: 'FP-15',
    name: 'Tecnologías Digitales para la Enseñanza en el Nivel Superior',
    term: '3° Semestre · Nivel Superior · 20 hs',
    professor: 'Campo: Formación Específica',
    shortDescription:
      'Aulas virtuales, modalidades híbridas, curación de contenidos académicos y mediación tecnológica en la educación superior.',
    fullDescription:
      'Espacio del Campo de la Formación Específica del 3° semestre (20 horas reloj). Desarrolla competencias para el diseño de propuestas híbridas y a distancia, gestión de entornos virtuales de aprendizaje (EVA), producción de recursos académicos abiertos y evaluación mediada por tecnologías.',
    pedagogicalFocus:
      'Formación Específica · Modalidades híbridas y EVA · Innovación digital en Nivel Superior (20 hs reloj).',
    accentTone: 'vibrant',
    coverImage: DEFAULT_IMAGES.digitalTeaching,
    order: 15,
    published: true,
  },
  {
    id: 'fp-16-taller-praxis-3',
    code: 'FP-16',
    name: 'Taller de Integración Pedagógica y Praxis Situada III',
    term: '3° Semestre · Nivel Superior · 30 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Observación y análisis de cátedras de nivel superior, diseño de propuestas de intervención y preparación para la residencia.',
    fullDescription:
      'Espacio del Campo de la Práctica Profesional en el 3° semestre (30 horas reloj). Promueve el análisis situado de instituciones de educación superior, la planificación de secuencias de cátedra y el intercambio colegiado previo a la residencia profesional.',
    pedagogicalFocus:
      'Práctica Profesional · Análisis de cátedras · Diseño de intervenciones en Nivel Superior (30 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.workshop,
    order: 16,
    published: true,
  },
  {
    id: 'fp-17-investigacion-educativa',
    code: 'FP-17',
    name: 'Investigación Educativa Aplicada a la Práctica Docente',
    term: '3° Semestre · Nivel Superior · 30 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Metodologías de investigación-acción, sistematización de experiencias docentes y producción de conocimiento situado desde el aula.',
    fullDescription:
      'Espacio del Campo de la Práctica Profesional del 3° semestre (30 horas reloj). Brinda herramientas teórico-metodológicas para formular preguntas de investigación a partir de la práctica docente, recolectar y analizar evidencias empíricas y comunicar hallazgos pedagógicos.',
    pedagogicalFocus:
      'Práctica Profesional · Investigación-acción · Sistematización de prácticas y producción académica (30 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.studio,
    order: 17,
    published: true,
  },
  {
    id: 'fp-18-residencia-nivel-superior',
    code: 'FP-18',
    name: 'Residencia Profesional Docente en el Nivel Superior',
    term: '3° Semestre · Nivel Superior · 80 hs',
    professor: 'Campo: Práctica Profesional',
    shortDescription:
      'Práctica intensiva en cátedras de nivel superior, conducción de clases, evaluación de estudiantes y defensa del portafolio integrador.',
    fullDescription:
      'Espacio de cierre de la Certificación de Formación Pedagógica para el Nivel Superior (80 horas reloj, completando 210 hs del tramo superior y 770 horas reloj totales del trayecto). Integra planificación, dictado de clases, acompañamiento académico y sistematización reflexiva final.',
    pedagogicalFocus:
      'Práctica Profesional · Residencia en Nivel Superior · Cierre integral del trayecto formativo (80 hs reloj).',
    accentTone: 'burnt',
    coverImage: DEFAULT_IMAGES.educationState,
    order: 18,
    published: true,
  },
];

export function getRecommendedCoverForSubject(subject: {
  id?: string;
  code?: string;
  name?: string;
}): string {
  const matched = SAMPLE_SUBJECTS.find(
    (s) =>
      (subject.id && s.id === subject.id) ||
      (subject.code && s.code.toLowerCase() === subject.code.toLowerCase()) ||
      (subject.name && s.name.trim().toLowerCase() === subject.name.trim().toLowerCase())
  );
  if (matched) return matched.coverImage;

  const text = `${subject.name || ''} ${subject.code || ''}`.toLowerCase();
  if (text.includes('tecnolog') || text.includes('digital')) return DEFAULT_IMAGES.digitalTeaching;
  if (text.includes('psicolog')) return DEFAULT_IMAGES.psychologyStudy;
  if (text.includes('estado') || text.includes('sistema')) return DEFAULT_IMAGES.educationState;
  if (text.includes('sociocultural') || text.includes('comunidad')) return DEFAULT_IMAGES.sociocultural;
  if (text.includes('superior') || text.includes('universi')) return DEFAULT_IMAGES.higherEd;
  if (text.includes('evaluaci') || text.includes('taller')) return DEFAULT_IMAGES.workshop;
  if (text.includes('residencia') || text.includes('sujeto') || text.includes('secundar')) {
    return DEFAULT_IMAGES.secondaryClass;
  }
  if (text.includes('pedagog')) return DEFAULT_IMAGES.pedagogyStudy;
  return DEFAULT_IMAGES.studio;
}

export const SAMPLE_PROJECTS: PedagogicalProject[] = [];

export const SAMPLE_ATTACHMENTS: ProjectAttachment[] = [];

export const SAMPLE_REFLECTIONS: PedagogicalReflection[] = [];

export const SAMPLE_GALLERY: GalleryImage[] = [];

export const SAMPLE_MILESTONES: AcademicMilestone[] = [];

