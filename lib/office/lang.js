// The language of a built file, and the few words the builders write themselves ("Total", "Contents", "Page 2 of 5",
// "Strengths"…), in the 10 app languages. The words people asked for come from the model; these are the frame around
// them, so a deck written in Indonesian doesn't show "Key insights" or "Thank you" in English.
// The language is read from the file's own text (the writing system, then the little words), with the language the
// user wrote their request in as a hint when the text is too short to tell.
import { detectLang, isStopword } from '../../public/plugins/lang.js';

export const DOC_LANGS = ['en', 'id', 'es', 'pt', 'fr', 'de', 'ru', 'ja', 'ko', 'zh'];
const TAG = { en: 'en-US', id: 'id-ID', es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', ru: 'ru-RU', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN' };
// Fonts for Chinese, Japanese and Korean letters (the theme's own font draws the Latin ones).
const EA = { ja: 'Yu Gothic UI', ko: 'Malgun Gothic', zh: 'Microsoft YaHei' };
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
export const langTag = (code) => own(TAG, code) || 'en-US';
export const eaFont = (code) => own(EA, code) || '';
export const isCjk = (code) => !!own(EA, code);
// Characters that take a full square each and may break a line anywhere (CJK, kana, hangul, full-width forms).
export const WIDE = /[ᄀ-ᅟ⺀-〿぀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;

const NAMES = { english: 'en', indonesian: 'id', bahasa: 'id', malay: 'id', spanish: 'es', espanol: 'es', español: 'es', portuguese: 'pt', portugues: 'pt', português: 'pt', french: 'fr', francais: 'fr', français: 'fr', german: 'de', deutsch: 'de', russian: 'ru', japanese: 'ja', korean: 'ko', chinese: 'zh', mandarin: 'zh' };
// 'id', 'id-ID', 'zh-CN', 'Indonesian' -> one of DOC_LANGS, or ''.
export function normDocLang(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return '';
  const base = s.split(/[-_]/)[0];
  if (DOC_LANGS.includes(base)) return base;
  if (base === 'ms') return 'id';
  return own(NAMES, s) || own(NAMES, base) || '';
}
// The language of a file: what its text is written in; the hint (the language of the request) when that can't be told.
export function docLang(hint, text) {
  const t = String(text || '').slice(0, 4000);
  const found = detectLang(t);
  if (found !== 'en' && DOC_LANGS.includes(found)) return found;
  const words = t.toLowerCase().match(/[a-z']+/g) || [];
  const english = words.reduce((n, w) => n + (isStopword(w, 'en') ? 1 : 0), 0);
  if (found === 'en' && english >= 3) return 'en';
  return normDocLang(hint) || (found !== 'en' && DOC_LANGS.includes(found) ? found : 'en');
}
// Every string in a spec, for telling its language (bounded).
export function specText(spec, max = 4000) {
  const out = [];
  let size = 0;
  const walk = (v, depth) => {
    if (size > max || depth > 6 || v == null) return;
    if (typeof v === 'string') { if (!/^[a-z_]+$/.test(v) && !/^#?[0-9a-f]{6}$/i.test(v)) { out.push(v); size += v.length + 1; } return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['layout', 'type', 'variant', 'theme', 'style', 'template', 'language', 'lang', 'image', 'formula', 'currency', 'accent'].includes(k)) walk(x, depth + 1);
  };
  walk(spec, 0);
  return out.join('\n').slice(0, max);
}
// "Option {0}" -> "Option 2"
export const fill = (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => String(a[Number(i)] ?? ''));

const T = {
  en: {
    total: 'Total', keyInsights: 'Key insights', whatItMeans: 'What it means', vs: 'VS', strengths: 'Strengths', weaknesses: 'Weaknesses', opportunities: 'Opportunities', threats: 'Threats',
    q: 'Q', a: 'A', thankYou: 'Thank you', keyTakeaways: 'Key takeaways', pros: 'Pros', cons: 'Cons', option: 'Option {0}', series: 'Series {0}', presentation: 'Presentation',
    before: 'Before', after: 'After', recommended: 'Recommended', and: 'and',
    titles: { agenda: 'Agenda', stats: 'Key numbers', chart: 'By the numbers', dashboard: 'Overview', table: 'The details', steps: 'How it works', timeline: 'Timeline', roadmap: 'Roadmap', features_grid: 'Highlights', swot: 'SWOT analysis', matrix: 'Priorities', funnel: 'Funnel', progress: 'Progress', pricing: 'Pricing', team: 'The team', checklist: 'Next steps', qa: 'Questions and answers', comparison: 'Comparison', two_column: 'Two sides', bullets: 'Key points', cycle: 'The cycle', pyramid: 'Levels', venn: 'Where they meet', gantt: 'Schedule', before_after: 'Before and after', hierarchy: 'Structure', fallback: 'Overview' },
    contents: 'Contents', summary: 'Summary', memo: 'Memo', to: 'To', from: 'From', date: 'Date', subject: 'Subject', re: 'Re:', sincerely: 'Sincerely,', page: 'Page {0} of {1}',
    types: { report: 'Report', proposal: 'Proposal', memo: 'Memo', letter: 'Letter', essay: 'Essay', article: 'Article', resume: 'Résumé', cv: 'CV', notes: 'Notes', guide: 'Guide', manual: 'Manual', paper: 'Paper', readme: 'Readme', brief: 'Brief', whitepaper: 'Whitepaper', summary: 'Summary', editorial: 'Editorial', newsletter: 'Newsletter', case_study: 'Case study', sop: 'SOP', spec: 'Specification', minutes: 'Meeting minutes', plan: 'Plan', runbook: 'Runbook', document: 'Document' },
    column: 'Column {0}', sheet: 'Sheet{0}',
  },
  id: {
    total: 'Total', keyInsights: 'Poin penting', whatItMeans: 'Artinya', vs: 'VS', strengths: 'Kekuatan', weaknesses: 'Kelemahan', opportunities: 'Peluang', threats: 'Ancaman',
    q: 'T', a: 'J', thankYou: 'Terima kasih', keyTakeaways: 'Poin utama', pros: 'Kelebihan', cons: 'Kekurangan', option: 'Pilihan {0}', series: 'Seri {0}', presentation: 'Presentasi',
    before: 'Sebelum', after: 'Sesudah', recommended: 'Direkomendasikan', and: 'dan',
    titles: { agenda: 'Agenda', stats: 'Angka penting', chart: 'Dalam angka', dashboard: 'Ringkasan', table: 'Rinciannya', steps: 'Cara kerjanya', timeline: 'Lini masa', roadmap: 'Peta jalan', features_grid: 'Sorotan', swot: 'Analisis SWOT', matrix: 'Prioritas', funnel: 'Corong', progress: 'Kemajuan', pricing: 'Harga', team: 'Tim kami', checklist: 'Langkah berikutnya', qa: 'Tanya jawab', comparison: 'Perbandingan', two_column: 'Dua sisi', bullets: 'Poin utama', cycle: 'Siklus', pyramid: 'Tingkatan', venn: 'Titik temu', gantt: 'Jadwal', before_after: 'Sebelum dan sesudah', hierarchy: 'Struktur', fallback: 'Ringkasan' },
    contents: 'Daftar isi', summary: 'Ringkasan', memo: 'Memo', to: 'Kepada', from: 'Dari', date: 'Tanggal', subject: 'Perihal', re: 'Perihal:', sincerely: 'Hormat saya,', page: 'Halaman {0} dari {1}',
    types: { report: 'Laporan', proposal: 'Proposal', memo: 'Memo', letter: 'Surat', essay: 'Esai', article: 'Artikel', resume: 'Resume', cv: 'CV', notes: 'Catatan', guide: 'Panduan', manual: 'Manual', paper: 'Makalah', readme: 'Readme', brief: 'Ringkasan eksekutif', whitepaper: 'Kertas putih', summary: 'Ringkasan', editorial: 'Editorial', newsletter: 'Buletin', case_study: 'Studi kasus', sop: 'SOP', spec: 'Spesifikasi', minutes: 'Notulen rapat', plan: 'Rencana', runbook: 'Buku panduan operasional', document: 'Dokumen' },
    column: 'Kolom {0}', sheet: 'Lembar{0}',
  },
  es: {
    total: 'Total', keyInsights: 'Ideas clave', whatItMeans: 'Qué significa', vs: 'VS', strengths: 'Fortalezas', weaknesses: 'Debilidades', opportunities: 'Oportunidades', threats: 'Amenazas',
    q: 'P', a: 'R', thankYou: 'Gracias', keyTakeaways: 'Conclusiones clave', pros: 'Ventajas', cons: 'Desventajas', option: 'Opción {0}', series: 'Serie {0}', presentation: 'Presentación',
    before: 'Antes', after: 'Después', recommended: 'Recomendado', and: 'y',
    titles: { agenda: 'Agenda', stats: 'Cifras clave', chart: 'En cifras', dashboard: 'Resumen', table: 'Los detalles', steps: 'Cómo funciona', timeline: 'Cronología', roadmap: 'Hoja de ruta', features_grid: 'Lo más destacado', swot: 'Análisis DAFO', matrix: 'Prioridades', funnel: 'Embudo', progress: 'Progreso', pricing: 'Precios', team: 'El equipo', checklist: 'Próximos pasos', qa: 'Preguntas y respuestas', comparison: 'Comparación', two_column: 'Dos caras', bullets: 'Puntos clave', cycle: 'El ciclo', pyramid: 'Niveles', venn: 'Dónde coinciden', gantt: 'Calendario', before_after: 'Antes y después', hierarchy: 'Estructura', fallback: 'Resumen' },
    contents: 'Contenido', summary: 'Resumen', memo: 'Memorándum', to: 'Para', from: 'De', date: 'Fecha', subject: 'Asunto', re: 'Asunto:', sincerely: 'Atentamente,', page: 'Página {0} de {1}',
    types: { report: 'Informe', proposal: 'Propuesta', memo: 'Memorándum', letter: 'Carta', essay: 'Ensayo', article: 'Artículo', resume: 'Currículum', cv: 'CV', notes: 'Notas', guide: 'Guía', manual: 'Manual', paper: 'Trabajo', readme: 'Léame', brief: 'Resumen ejecutivo', whitepaper: 'Libro blanco', summary: 'Resumen', editorial: 'Editorial', newsletter: 'Boletín', case_study: 'Caso de estudio', sop: 'Procedimiento', spec: 'Especificación', minutes: 'Acta de reunión', plan: 'Plan', runbook: 'Manual operativo', document: 'Documento' },
    column: 'Columna {0}', sheet: 'Hoja{0}',
  },
  pt: {
    total: 'Total', keyInsights: 'Pontos-chave', whatItMeans: 'O que significa', vs: 'VS', strengths: 'Forças', weaknesses: 'Fraquezas', opportunities: 'Oportunidades', threats: 'Ameaças',
    q: 'P', a: 'R', thankYou: 'Obrigado', keyTakeaways: 'Principais conclusões', pros: 'Prós', cons: 'Contras', option: 'Opção {0}', series: 'Série {0}', presentation: 'Apresentação',
    before: 'Antes', after: 'Depois', recommended: 'Recomendado', and: 'e',
    titles: { agenda: 'Agenda', stats: 'Números-chave', chart: 'Em números', dashboard: 'Visão geral', table: 'Os detalhes', steps: 'Como funciona', timeline: 'Linha do tempo', roadmap: 'Roteiro', features_grid: 'Destaques', swot: 'Análise SWOT', matrix: 'Prioridades', funnel: 'Funil', progress: 'Progresso', pricing: 'Preços', team: 'A equipe', checklist: 'Próximos passos', qa: 'Perguntas e respostas', comparison: 'Comparação', two_column: 'Dois lados', bullets: 'Pontos principais', cycle: 'O ciclo', pyramid: 'Níveis', venn: 'Onde se encontram', gantt: 'Cronograma', before_after: 'Antes e depois', hierarchy: 'Estrutura', fallback: 'Visão geral' },
    contents: 'Sumário', summary: 'Resumo', memo: 'Memorando', to: 'Para', from: 'De', date: 'Data', subject: 'Assunto', re: 'Assunto:', sincerely: 'Atenciosamente,', page: 'Página {0} de {1}',
    types: { report: 'Relatório', proposal: 'Proposta', memo: 'Memorando', letter: 'Carta', essay: 'Ensaio', article: 'Artigo', resume: 'Currículo', cv: 'CV', notes: 'Notas', guide: 'Guia', manual: 'Manual', paper: 'Artigo', readme: 'Leia-me', brief: 'Resumo executivo', whitepaper: 'Whitepaper', summary: 'Resumo', editorial: 'Editorial', newsletter: 'Boletim', case_study: 'Estudo de caso', sop: 'Procedimento', spec: 'Especificação', minutes: 'Ata de reunião', plan: 'Plano', runbook: 'Manual operacional', document: 'Documento' },
    column: 'Coluna {0}', sheet: 'Planilha{0}',
  },
  fr: {
    total: 'Total', keyInsights: 'Points clés', whatItMeans: 'Ce que cela signifie', vs: 'VS', strengths: 'Forces', weaknesses: 'Faiblesses', opportunities: 'Opportunités', threats: 'Menaces',
    q: 'Q', a: 'R', thankYou: 'Merci', keyTakeaways: 'À retenir', pros: 'Avantages', cons: 'Inconvénients', option: 'Option {0}', series: 'Série {0}', presentation: 'Présentation',
    before: 'Avant', after: 'Après', recommended: 'Recommandé', and: 'et',
    titles: { agenda: 'Programme', stats: 'Chiffres clés', chart: 'En chiffres', dashboard: 'Vue d’ensemble', table: 'Les détails', steps: 'Comment ça marche', timeline: 'Chronologie', roadmap: 'Feuille de route', features_grid: 'Points forts', swot: 'Analyse SWOT', matrix: 'Priorités', funnel: 'Entonnoir', progress: 'Progression', pricing: 'Tarifs', team: 'L’équipe', checklist: 'Prochaines étapes', qa: 'Questions et réponses', comparison: 'Comparaison', two_column: 'Deux faces', bullets: 'Points clés', cycle: 'Le cycle', pyramid: 'Niveaux', venn: 'Points communs', gantt: 'Calendrier', before_after: 'Avant et après', hierarchy: 'Structure', fallback: 'Vue d’ensemble' },
    contents: 'Sommaire', summary: 'Résumé', memo: 'Note de service', to: 'À', from: 'De', date: 'Date', subject: 'Objet', re: 'Objet :', sincerely: 'Cordialement,', page: 'Page {0} sur {1}',
    types: { report: 'Rapport', proposal: 'Proposition', memo: 'Note de service', letter: 'Lettre', essay: 'Essai', article: 'Article', resume: 'CV', cv: 'CV', notes: 'Notes', guide: 'Guide', manual: 'Manuel', paper: 'Article', readme: 'Lisez-moi', brief: 'Synthèse', whitepaper: 'Livre blanc', summary: 'Résumé', editorial: 'Éditorial', newsletter: 'Infolettre', case_study: 'Étude de cas', sop: 'Procédure', spec: 'Spécification', minutes: 'Compte rendu', plan: 'Plan', runbook: 'Guide opérationnel', document: 'Document' },
    column: 'Colonne {0}', sheet: 'Feuille{0}',
  },
  de: {
    total: 'Gesamt', keyInsights: 'Wichtigste Erkenntnisse', whatItMeans: 'Was das bedeutet', vs: 'VS', strengths: 'Stärken', weaknesses: 'Schwächen', opportunities: 'Chancen', threats: 'Risiken',
    q: 'F', a: 'A', thankYou: 'Vielen Dank', keyTakeaways: 'Das Wichtigste', pros: 'Vorteile', cons: 'Nachteile', option: 'Option {0}', series: 'Reihe {0}', presentation: 'Präsentation',
    before: 'Vorher', after: 'Nachher', recommended: 'Empfohlen', and: 'und',
    titles: { agenda: 'Agenda', stats: 'Kennzahlen', chart: 'In Zahlen', dashboard: 'Überblick', table: 'Die Details', steps: 'So funktioniert es', timeline: 'Zeitleiste', roadmap: 'Fahrplan', features_grid: 'Highlights', swot: 'SWOT-Analyse', matrix: 'Prioritäten', funnel: 'Trichter', progress: 'Fortschritt', pricing: 'Preise', team: 'Das Team', checklist: 'Nächste Schritte', qa: 'Fragen und Antworten', comparison: 'Vergleich', two_column: 'Zwei Seiten', bullets: 'Kernpunkte', cycle: 'Der Kreislauf', pyramid: 'Ebenen', venn: 'Gemeinsamkeiten', gantt: 'Zeitplan', before_after: 'Vorher und nachher', hierarchy: 'Struktur', fallback: 'Überblick' },
    contents: 'Inhalt', summary: 'Zusammenfassung', memo: 'Memo', to: 'An', from: 'Von', date: 'Datum', subject: 'Betreff', re: 'Betreff:', sincerely: 'Mit freundlichen Grüßen', page: 'Seite {0} von {1}',
    types: { report: 'Bericht', proposal: 'Angebot', memo: 'Memo', letter: 'Brief', essay: 'Essay', article: 'Artikel', resume: 'Lebenslauf', cv: 'Lebenslauf', notes: 'Notizen', guide: 'Leitfaden', manual: 'Handbuch', paper: 'Arbeit', readme: 'Liesmich', brief: 'Kurzbericht', whitepaper: 'Whitepaper', summary: 'Zusammenfassung', editorial: 'Editorial', newsletter: 'Newsletter', case_study: 'Fallstudie', sop: 'Arbeitsanweisung', spec: 'Spezifikation', minutes: 'Protokoll', plan: 'Plan', runbook: 'Betriebshandbuch', document: 'Dokument' },
    column: 'Spalte {0}', sheet: 'Tabelle{0}',
  },
  ru: {
    total: 'Итого', keyInsights: 'Главные выводы', whatItMeans: 'Что это значит', vs: 'VS', strengths: 'Сильные стороны', weaknesses: 'Слабые стороны', opportunities: 'Возможности', threats: 'Угрозы',
    q: 'В', a: 'О', thankYou: 'Спасибо', keyTakeaways: 'Главное', pros: 'Плюсы', cons: 'Минусы', option: 'Вариант {0}', series: 'Ряд {0}', presentation: 'Презентация',
    before: 'До', after: 'После', recommended: 'Рекомендуем', and: 'и',
    titles: { agenda: 'План', stats: 'Ключевые цифры', chart: 'В цифрах', dashboard: 'Обзор', table: 'Подробности', steps: 'Как это работает', timeline: 'Хронология', roadmap: 'Дорожная карта', features_grid: 'Главное', swot: 'SWOT-анализ', matrix: 'Приоритеты', funnel: 'Воронка', progress: 'Прогресс', pricing: 'Цены', team: 'Команда', checklist: 'Следующие шаги', qa: 'Вопросы и ответы', comparison: 'Сравнение', two_column: 'Две стороны', bullets: 'Ключевые моменты', cycle: 'Цикл', pyramid: 'Уровни', venn: 'Где они пересекаются', gantt: 'График', before_after: 'До и после', hierarchy: 'Структура', fallback: 'Обзор' },
    contents: 'Содержание', summary: 'Кратко', memo: 'Служебная записка', to: 'Кому', from: 'От', date: 'Дата', subject: 'Тема', re: 'Тема:', sincerely: 'С уважением,', page: 'Страница {0} из {1}',
    types: { report: 'Отчёт', proposal: 'Предложение', memo: 'Служебная записка', letter: 'Письмо', essay: 'Эссе', article: 'Статья', resume: 'Резюме', cv: 'Резюме', notes: 'Заметки', guide: 'Руководство', manual: 'Руководство', paper: 'Статья', readme: 'Описание', brief: 'Краткий обзор', whitepaper: 'Аналитический доклад', summary: 'Резюме', editorial: 'Редакционная статья', newsletter: 'Рассылка', case_study: 'Кейс', sop: 'Регламент', spec: 'Спецификация', minutes: 'Протокол встречи', plan: 'План', runbook: 'Инструкция', document: 'Документ' },
    column: 'Столбец {0}', sheet: 'Лист{0}',
  },
  ja: {
    total: '合計', keyInsights: '主なポイント', whatItMeans: 'つまり', vs: 'VS', strengths: '強み', weaknesses: '弱み', opportunities: '機会', threats: '脅威',
    q: 'Q', a: 'A', thankYou: 'ありがとうございました', keyTakeaways: 'まとめ', pros: 'メリット', cons: 'デメリット', option: '案 {0}', series: '系列 {0}', presentation: 'プレゼンテーション',
    before: 'ビフォー', after: 'アフター', recommended: 'おすすめ', and: 'と',
    titles: { agenda: 'アジェンダ', stats: '主要な数字', chart: '数字で見る', dashboard: '概要', table: '詳細', steps: '仕組み', timeline: '年表', roadmap: 'ロードマップ', features_grid: '注目ポイント', swot: 'SWOT 分析', matrix: '優先順位', funnel: 'ファネル', progress: '進捗', pricing: '料金', team: 'チーム', checklist: '次のステップ', qa: '質疑応答', comparison: '比較', two_column: '二つの側面', bullets: '要点', cycle: 'サイクル', pyramid: '階層', venn: '共通点', gantt: 'スケジュール', before_after: 'ビフォー・アフター', hierarchy: '体制', fallback: '概要' },
    contents: '目次', summary: '概要', memo: 'メモ', to: '宛先', from: '差出人', date: '日付', subject: '件名', re: '件名:', sincerely: '敬具', page: '{0} / {1} ページ',
    types: { report: '報告書', proposal: '提案書', memo: 'メモ', letter: '手紙', essay: 'エッセイ', article: '記事', resume: '履歴書', cv: '履歴書', notes: 'ノート', guide: 'ガイド', manual: 'マニュアル', paper: '論文', readme: 'README', brief: 'ブリーフ', whitepaper: 'ホワイトペーパー', summary: '要約', editorial: '論説', newsletter: 'ニュースレター', case_study: '事例紹介', sop: '標準手順書', spec: '仕様書', minutes: '議事録', plan: '計画書', runbook: '運用手順書', document: '文書' },
    column: '列 {0}', sheet: 'シート{0}',
  },
  ko: {
    total: '합계', keyInsights: '핵심 인사이트', whatItMeans: '의미', vs: 'VS', strengths: '강점', weaknesses: '약점', opportunities: '기회', threats: '위협',
    q: 'Q', a: 'A', thankYou: '감사합니다', keyTakeaways: '핵심 요약', pros: '장점', cons: '단점', option: '옵션 {0}', series: '계열 {0}', presentation: '프레젠테이션',
    before: '이전', after: '이후', recommended: '추천', and: '및',
    titles: { agenda: '목차', stats: '핵심 수치', chart: '숫자로 보기', dashboard: '개요', table: '세부 내용', steps: '진행 방식', timeline: '타임라인', roadmap: '로드맵', features_grid: '주요 특징', swot: 'SWOT 분석', matrix: '우선순위', funnel: '퍼널', progress: '진행 상황', pricing: '요금', team: '팀 소개', checklist: '다음 단계', qa: '질의응답', comparison: '비교', two_column: '두 가지 측면', bullets: '핵심 내용', cycle: '순환 과정', pyramid: '단계', venn: '공통점', gantt: '일정', before_after: '이전과 이후', hierarchy: '조직 구조', fallback: '개요' },
    contents: '목차', summary: '요약', memo: '메모', to: '받는 사람', from: '보내는 사람', date: '날짜', subject: '제목', re: '제목:', sincerely: '감사합니다.', page: '{0} / {1} 페이지',
    types: { report: '보고서', proposal: '제안서', memo: '메모', letter: '편지', essay: '에세이', article: '기사', resume: '이력서', cv: '이력서', notes: '노트', guide: '가이드', manual: '매뉴얼', paper: '논문', readme: 'README', brief: '브리프', whitepaper: '백서', summary: '요약', editorial: '사설', newsletter: '뉴스레터', case_study: '사례 연구', sop: '표준운영절차', spec: '명세서', minutes: '회의록', plan: '계획서', runbook: '운영 매뉴얼', document: '문서' },
    column: '열 {0}', sheet: '시트{0}',
  },
  zh: {
    total: '合计', keyInsights: '关键洞察', whatItMeans: '这意味着什么', vs: 'VS', strengths: '优势', weaknesses: '劣势', opportunities: '机会', threats: '威胁',
    q: '问', a: '答', thankYou: '谢谢', keyTakeaways: '要点回顾', pros: '优点', cons: '缺点', option: '方案 {0}', series: '系列 {0}', presentation: '演示文稿',
    before: '之前', after: '之后', recommended: '推荐', and: '和',
    titles: { agenda: '议程', stats: '关键数据', chart: '数据一览', dashboard: '概览', table: '详细信息', steps: '运作方式', timeline: '时间线', roadmap: '路线图', features_grid: '亮点', swot: 'SWOT 分析', matrix: '优先级', funnel: '漏斗', progress: '进度', pricing: '价格', team: '团队', checklist: '下一步', qa: '问答', comparison: '对比', two_column: '两个方面', bullets: '要点', cycle: '循环', pyramid: '层级', venn: '交集', gantt: '时间表', before_after: '前后对比', hierarchy: '组织结构', fallback: '概览' },
    contents: '目录', summary: '摘要', memo: '备忘录', to: '收件人', from: '发件人', date: '日期', subject: '主题', re: '主题：', sincerely: '此致敬礼', page: '第 {0} 页，共 {1} 页',
    types: { report: '报告', proposal: '提案', memo: '备忘录', letter: '信函', essay: '论文', article: '文章', resume: '简历', cv: '简历', notes: '笔记', guide: '指南', manual: '手册', paper: '论文', readme: '说明', brief: '简报', whitepaper: '白皮书', summary: '摘要', editorial: '社论', newsletter: '通讯', case_study: '案例研究', sop: '标准作业程序', spec: '规格说明', minutes: '会议纪要', plan: '计划', runbook: '运维手册', document: '文档' },
    column: '列 {0}', sheet: 'Sheet{0}',
  },
};
export const labels = (code) => own(T, code) || T.en;
// A date written the way that language writes it ("4 Desember 2026", "2026年12月4日").
export function longDate(code, d = new Date()) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  try { return new Intl.DateTimeFormat(langTag(code), { year: 'numeric', month: 'long', day: 'numeric' }).format(d); } catch { return d.toISOString().slice(0, 10); }
}
