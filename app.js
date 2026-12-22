(() => {
"use strict";
const $ = (selector) => document.querySelector(selector);
const main = $("#main");
const data = window.COURSE_DATA;
if (!data) {
  main.textContent = "تعذّر تحميل مادة المذاكرة. تأكد من وجود data.js بجانب index.html.";
  return;
}
const {books, units, questions, flashcards, glossary, illustrateCards, mockExams, audioTracks} = data;
const sections = units.flatMap(unit => unit.sections.map((section, index) => ({...section, unit, index})));
const sectionById = new Map(sections.map(section => [section.id, section]));
const questionById = new Map(questions.map(question => [question.id, question]));
const unitById = new Map(units.map(unit => [unit.id, unit]));
const examById = new Map(mockExams.map(exam => [exam.id, exam]));
const cardById = new Map(flashcards.map(card => [card.id, card]));
const trackById = new Map(audioTracks.map(track => [track.id, track]));
const legacySections = new Map(sections.filter(section => section.legacyId)
  .map(section => [section.legacyId, section.id]));
const bookIds = new Set(books.map(book => book.id));
const viewNames = ["dashboard", "study", "questions", "cards", "exams", "syllabus"];
const audioRates = [0.75, 1, 1.25, 1.5, 1.75, 2];
const themes = ["dark", "light", "system"];
const ratings = {again: "إعادة", hard: "صعبة", good: "جيدة", easy: "سهلة"};
const types = {mcq: "اختيار من متعدد", tf: "صح أو خطأ", essay: "مقالي / Illustrate"};
const day = 86400000;
const storageKey = "molbio-study-app:v1";
const audioStorageKey = "molbio-study-app:audio:v1";
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const number = new Intl.NumberFormat("ar-EG");
const format = value => number.format(value);
const esc = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const normalize = value => value.toLowerCase().normalize("NFD").replace(/\p{M}|ـ/gu, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/[٠-٩]/g, digit => "٠١٢٣٤٥٦٧٨٩".indexOf(digit));
const match = (index, query) => normalize(query).trim().split(/\s+/u).every(word => index.includes(word));
const sectionIndex = new Map(sections.map(s => [s.id, normalize([s.title, s.unit.title, s.markdown].join(" "))]));
const questionIndex = new Map(questions.map(q => [q.id, normalize([q.prompt, q.answer, q.explanation, ...(q.options || [])].join(" "))]));
const glossaryIndex = new Map(glossary.map(t => [t.id, normalize([t.ar, t.en, t.definition].join(" "))]));
const paths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  study: '<path d="M12 5c-3-2-7-2-9-1v15c3-1 7-1 9 1 3-2 7-2 9-1V4c-2-1-6-1-9 1Zm0 0v15M6 8h3m6 0h3M6 12h3m6 0h3"/>',
  questions: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1.2-1 2.2m0 3h.01"/>',
  cards: '<rect x="6" y="5" width="15" height="14" rx="2"/><path d="M3 8v9q0 5 5 5h10M10 10h7m-7 4h5"/>',
  exams: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6m-3 0v3"/>',
  syllabus: '<path d="M4 5h16M4 12h16M4 19h16M4 5h.01M4 12h.01M4 19h.01"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  arrow: '<path d="M20 12H4m6-6-6 6 6 6"/>',
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + "</svg>";
const record = value => value && typeof value === "object" && !Array.isArray(value);
const text = (value, limit) => typeof value === "string" && value.length <= limit;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
function validateExam(exam, version) {
  if (exam === null) return true;
  return record(exam) && text(exam.title, 200) && Array.isArray(exam.ids) &&
    exam.ids.length > 0 && exam.ids.length <= questions.length &&
    new Set(exam.ids).size === exam.ids.length && exam.ids.every(id => questionById.has(id)) &&
    integer(exam.duration, 1, 180) && (version === 1 ? integer(exam.ends, 1, 8640000000000000) :
      integer(exam.remainingMs, 0, exam.duration * 60000)) &&
    integer(exam.index, 0, exam.ids.length - 1) && typeof exam.finished === "boolean" &&
    record(exam.answers) && Object.entries(exam.answers).every(([id, answer]) =>
      exam.ids.includes(id) && text(answer, 10000) &&
      (questionById.get(id).type === "essay" || questionById.get(id).options.includes(answer))) &&
    (exam.reasons === undefined || (record(exam.reasons) && Object.entries(exam.reasons).every(([id, reason]) =>
      exam.ids.includes(id) && questionById.get(id).type === "tf" && text(reason, 10000)))) &&
    record(exam.marks) && Object.entries(exam.marks).every(([id, checks]) =>
      exam.ids.includes(id) && questionById.get(id).type === "essay" && Array.isArray(checks) &&
      new Set(checks).size === checks.length &&
      checks.every(index => integer(index, 0, questionById.get(id).rubric.length - 1)));
}
function freshState() {
  return {version: 2, theme: "dark", section: sections[0].id, studied: {}, notes: {},
    bookmarks: {}, practice: {}, recall: {}, exam: null, view: "dashboard", studyQuery: "",
    studyBookmarks: false, studyScroll: 0, questionFilters: {search: "", unit: "", type: "", status: ""},
    questionPage: 0, openedAnswers: [], cardUnit: "", cardMode: "due", currentCardId: "", flipped: false,
    examHistory: [], examBuilder: {scope: "", type: "", count: Math.max(1,Math.min(15,questions.length)), minutes: 25}, showBuilder: false,
    syllabusMode: "illustrate", glossaryQuery: "",
    audio: {trackId: audioTracks[0]?.id ?? null, currentTime: 0, playbackRate: 1, autoFollow: true, collapsed: false}};
}
const optionalId = (value, ids) => value === "" || ids.has(value);
const optionalType = value => value === "" || Object.hasOwn(types, value);
function validateAudio(value) {
  if (record(value) && value.trackId === null) {
    return value.currentTime === 0 && audioRates.includes(value.playbackRate) &&
      typeof value.autoFollow === "boolean" && typeof value.collapsed === "boolean";
  }
  const track = record(value) && trackById.get(value.trackId);
  return Boolean(track) && Number.isFinite(value.currentTime) &&
    value.currentTime >= 0 && value.currentTime <= track.duration && audioRates.includes(value.playbackRate) &&
    typeof value.autoFollow === "boolean" && typeof value.collapsed === "boolean";
}
function validated(value) {
  if (!record(value) || ![1, 2].includes(value.version) || !themes.includes(value.theme) ||
      !sectionById.has(value.section) || !validateExam(value.exam, value.version)) return false;
  const rules = {
    studied: (id, value) => sectionById.has(id) && value === true,
    bookmarks: (id, value) => (sectionById.has(id) || questionById.has(id)) && value === true,
    notes: (id, value) => sectionById.has(id) && text(value, 10000),
    practice: (id, answer) => {
      const q = questionById.get(id);
      return q && (q.type === "essay" ? answer === "essay" : q.options.includes(answer));
    },
    recall: (id, value) => flashcards.some(card => card.id === id) && record(value) &&
      Object.hasOwn(ratings, value.rating) && integer(value.due, 0, 8640000000000000) &&
      integer(value.interval, 0, 180),
  };
  if (!Object.entries(rules).every(([key, accept]) =>
    record(value[key]) && Object.entries(value[key]).every(([id, item]) => accept(id, item)))) return false;
  if (value.version === 1) return true;
  const {questionFilters: filters, examBuilder: builder, openedAnswers, examHistory, exam} = value;
  return viewNames.includes(value.view) && typeof value.studyQuery === "string" &&
    typeof value.studyBookmarks === "boolean" && Number.isFinite(value.studyScroll) && value.studyScroll >= 0 &&
    record(filters) && typeof filters.search === "string" && optionalId(filters.unit, unitById) &&
    optionalType(filters.type) && ["", "new", "wrong", "saved"].includes(filters.status) &&
    integer(value.questionPage, 0, Math.max(0,Math.ceil(questions.length / 10) - 1)) &&
    Array.isArray(openedAnswers) && new Set(openedAnswers).size === openedAnswers.length &&
    openedAnswers.every(id => questionById.get(id)?.type === "essay") &&
    optionalId(value.cardUnit, unitById) && ["due", "all", "mastered"].includes(value.cardMode) &&
    optionalId(value.currentCardId, cardById) && typeof value.flipped === "boolean" &&
    record(builder) && (optionalId(builder.scope, unitById) || bookIds.has(builder.scope)) &&
    optionalType(builder.type) && (builder.count === "" || integer(builder.count, 1, Math.max(1,questions.length))) &&
    (builder.minutes === "" || integer(builder.minutes, 1, 180)) && typeof value.showBuilder === "boolean" &&
    Array.isArray(examHistory) && examHistory.every(entry => record(entry) && text(entry.title, 200) &&
      integer(entry.completedAt, 0, 8640000000000000) && integer(entry.total, 1, questions.length) &&
      integer(entry.pending, 0, entry.total) && Number.isFinite(entry.score) &&
      entry.score >= 0 && entry.score <= entry.total - entry.pending) &&
    (!exam || (exam.finished ? integer(exam.historyIndex, 0, examHistory.length - 1) &&
      examHistory[exam.historyIndex].title === exam.title && examHistory[exam.historyIndex].total === exam.ids.length :
      exam.historyIndex === null)) &&
    ["illustrate", "glossary"].includes(value.syllabusMode) &&
    typeof value.glossaryQuery === "string" && validateAudio(value.audio);
}
function migrate(value, audio) {
  if (value.version === 2) return value;
  const migrated = {...freshState(), ...value, version: 2, audio};
  const remap = id => legacySections.get(id) || id;
  migrated.section = remap(value.section);
  for (const key of ["studied", "notes", "bookmarks"]) {
    migrated[key] = Object.fromEntries(Object.entries(value[key]).map(([id, item]) => [remap(id), item]));
  }
  if (value.exam) {
    const {ends, ...exam} = value.exam;
    migrated.exam = {...exam, remainingMs: exam.finished ? 0 :
      Math.max(0, Math.min(exam.duration * 60000, ends - Date.now())), historyIndex: null};
    if (exam.finished) updateExamHistory(migrated);
  }
  return migrated;
}
function announce(message) {
  const status = $("#notification");
  status.textContent = message;
  status.hidden = !message;
}
function readState() {
  const defaults = freshState();
  try {
    const audio = JSON.parse(localStorage.getItem(audioStorageKey));
    if (validateAudio(audio)) defaults.audio = audio;
  } catch {
    // The progress entry can still be restored independently of old audio settings.
  }
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (record(parsed) && parsed.version === 2 && !validateAudio(parsed.audio)) parsed.audio = defaults.audio;
      if (validated(parsed)) return migrate(parsed, defaults.audio);
      announce("تعذّر قراءة بيانات التقدم المحفوظة.");
    }
  } catch {
    announce("التخزين المحلي غير متاح. يمكنك تنزيل نسخة احتياطية.");
  }
  return defaults;
}
let state = readState();
let pendingImport;
let cardIndex = 0;
let examEnds = null;
let savedTimerSecond;
function save() {
  if (state.exam && !state.exam.finished && examEnds !== null) {
    state.exam.remainingMs = remainingTime();
    savedTimerSecond = Math.ceil(state.exam.remainingMs / 1000);
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    if (state.audio.trackId) localStorage.setItem(audioStorageKey, JSON.stringify(state.audio));
  } catch {
    announce("تعذّر حفظ آخر تغيير في المتصفح. يمكنك تنزيل نسخة احتياطية.");
  }
}
function refreshProgress() {
  const count = Object.keys(state.studied).length;
  $("#overall-bar").max = sections.length;
  $("#overall-bar").value = count;
  $("#overall-count").textContent = format(Math.round(count * 100 / sections.length)) + "٪";
}
function applyTheme() {
  const theme = state.theme === "system" ? (systemTheme.matches ? "dark" : "light") : state.theme;
  document.documentElement.dataset.theme = theme;
  $('meta[name="theme-color"]').content = theme === "dark" ? "#0f1517" : "#faf7f0";
  $("#theme").value = state.theme;
}
function options(items, selected) {
  return items.map(([value, label]) => '<option value="' + esc(value) + '"' +
    (value === selected ? " selected" : "") + ">" + esc(label) + "</option>").join("");
}
const unitOptions = [["", "كل الوحدات"], ...units.map(unit => [unit.id, unit.title])];
const typeOptions = [["", "كل الأنواع"], ...Object.entries(types)];
const link = (section, content, classes = "button") =>
  '<a class="' + classes + '" href="#study/' + section.id + '">' + content + "</a>";
function toggleFlag(collection, id) {
  if (collection[id]) delete collection[id];
  else collection[id] = true;
}
function dashboard() {
  const recent = sectionById.get(state.section);
  const studied = Object.keys(state.studied).length;
  const due = flashcards.filter(isDue).length;
  const kpis = [
    ["study", "أقسام مكتملة", format(studied) + " / " + format(sections.length)],
    ["questions", "أسئلة راجعتها", format(Object.keys(state.practice).length) + " / " + format(questions.length)],
    ["cards", "بطاقات مستحقة", format(due)],
    ["bookmark", "علامات محفوظة", format(Object.keys(state.bookmarks).length)],
  ];
  main.innerHTML = '<div class="stack"><section class="resume"><div><span class="meta">' +
    (studied || recent !== sections[0] ? "متابعة المذاكرة" : "ابدأ المذاكرة") + '</span>' +
    '<h1>البيولوجيا الجزيئية — Molecular Biology</h1><p class="muted">' +
    esc(recent.unit.title) + " · " + esc(recent.title) + '</p></div>' +
    link(recent, (studied || recent !== sections[0] ? "تابع من حيث توقفت" : "ابدأ القسم الأول") + icon("arrow"), "button primary") +
    `</section><aside class="callout stack tight announcement">
      <h2>إعلان الدكتورة عن الامتحان</h2>
      <p>الشفوي: 5 درجات + نصف درجة الميد ترم (غداً امتحان نظري فقط).</p>
      <p>سؤال المقالي (Illustrate): <strong>معادلات ومسارات فقط</strong> — أهم 4 مواضيع أعلنتها الدكتورة</p>
      <ol class="ltr" dir="ltr">
        <li>Salvage pathway of purine and pyrimidine</li>
        <li>Conversion of ribonucleotides to deoxyribonucleotides</li>
        <li>Causes and symptoms of Gout and orotic aciduria</li>
        <li>Inhibitors of purine and pyrimidine synthesis</li>
      </ol>
      <div class="row"><a class="button" href="#syllabus" id="illustrate-link">ملخص معادلات Illustrate</a>
      <button class="primary" data-action="start-illustrate-exam">ابدأ امتحان الـ Illustrate</button></div>
    </aside><div class="kpis">` + kpis.map(([glyph,label,value]) =>
      '<article class="card kpi"><span class="row muted meta">' + icon(glyph) + esc(label) +
      '</span><bdi>' + esc(value) + '</bdi></article>').join("") + "</div>" +
    books.map(book => '<section class="stack tight"><div class="row spread book-heading"><h2>' + esc(book.title) +
      '</h2></div><div class="grid">' +
      units.filter(unit => unit.book === book.id).map(unit => {
        const count = unit.sections.filter(s => state.studied[s.id]).length;
        const target = unit.sections.find(s => !state.studied[s.id]) || unit.sections[0];
        return '<article class="card unit"><h3 dir="ltr">' + esc(unit.title) + '</h3><span class="meta muted">' +
          format(count) + " من " + format(unit.sections.length) + ' أقسام مكتملة</span><progress aria-label="' +
          esc(unit.title) + '" max="' + unit.sections.length + '" value="' + count + '"></progress><div>' +
          link(target, "فتح الوحدة " + icon("arrow")) + "</div></article>";
      }).join("") + "</div></section>").join("") + "</div>";
}
function study() {
  const section = sectionById.get(state.section);
  const index = sections.indexOf(section);
  main.innerHTML = '<div class="layout"><aside class="card sidebar stack tight" aria-label="فهرس المذاكرة">' +
    '<h2>وحدات المقرر</h2><label class="field">الوحدة<select id="study-unit">' +
    options(unitOptions.slice(1), section.unit.id) + '</select></label>' +
    '<label class="field">بحث في الشرح<input type="search" id="study-search" value="' + esc(state.studyQuery) +
    '" placeholder="عنوان، مفهوم، إنزيم…"></label><button id="study-bookmarks" aria-pressed="' +
    state.studyBookmarks + '">' + icon("bookmark") + 'الأقسام المحفوظة</button><nav id="section-list" class="stack tight" aria-label="الأقسام"></nav></aside>' +
    '<div class="stack"><article id="study-section" class="card viewer" aria-label="الشرح"><div class="viewer-tools row spread"><div>' +
    '<div class="meta muted">' + esc(section.unit.title) + ' · القسم ' + format(section.index + 1) +
    " من " + format(section.unit.sections.length) + '</div></div><div class="row">' +
    (trackById.has(section.audioCue?.trackId) ? '<button id="study-listen" type="button">استمع لهذا القسم</button>' : '') +
    '<button id="study-complete" aria-pressed="' + Boolean(state.studied[section.id]) + '">' + icon("check") +
    (state.studied[section.id] ? "تمت مذاكرته" : "تمت المذاكرة") + '</button>' +
    '<button id="study-bookmark" aria-pressed="' + Boolean(state.bookmarks[section.id]) + '">' + icon("bookmark") +
    (state.bookmarks[section.id] ? "محفوظ" : "حفظ القسم") + '</button></div></div>' +
    '<aside id="study-audio-caption" class="audio-caption" hidden><strong>النص المنطوق الآن</strong>' +
    '<p id="study-audio-text"></p></aside>' + studyHeader(section) + '<div class="prose">' + section.html + '</div><div class="row spread viewer-tools">' +
    (index ? link(sections[index - 1], "القسم السابق") : "<span></span>") +
    (index < sections.length - 1 ? link(sections[index + 1], "القسم التالي " + icon("arrow")) : '<a class="button" href="#questions">راجع بنك الأسئلة</a>') +
    '</div></article><section class="card stack tight"><label for="study-notes"><strong>ملاحظاتي على هذا القسم</strong></label>' +
    '<textarea id="study-notes" maxlength="10000" placeholder="اكتب ملاحظتك هنا...">\n' + esc(state.notes[section.id] || "") +
    '</textarea><small id="note-status">تُحفظ ملاحظاتك أثناء الكتابة.</small></section></div></div>';
  segmentProse();
  scrolledCue = null;
  resetWordHighlight();
  renderRail();
  renderStudyAudio();
}
function segmentProse() {
  const prose = $("#study-section .prose");
  if (!prose) return;
  let seg = null, idx = 0;
  for (const node of [...prose.children]) {
    if (node.tagName === "H2" || node.tagName === "H3") {
      seg = document.createElement("div");
      seg.className = "prose-seg";
      seg.dataset.h = String(idx++);
      prose.insertBefore(seg, node);
      seg.appendChild(node);
    } else if (node.tagName === "HR") {
      seg = null;
    } else if (seg) {
      seg.appendChild(node);
    }
  }
}
function renderRail() {
  const active = sectionById.get(state.section);
  const searching = state.studyQuery.trim();
  const listed = sections.filter(s => (searching || state.studyBookmarks || s.unit === active.unit) &&
    (!state.studyBookmarks || state.bookmarks[s.id]) && match(sectionIndex.get(s.id), state.studyQuery));
  $("#section-list").innerHTML = listed.length ? units.map(unit => {
    const group = listed.filter(s => s.unit === unit);
    if (!group.length) return "";
    return '<div class="rail-group">' + ((searching || state.studyBookmarks) ? '<small>' + esc(unit.title) + "</small>" : "") +
      group.map(s => '<a href="#study/' + s.id + '" class="rail-link' + (state.studied[s.id] ? " done" : "") + '"' +
        (s.id === active.id ? ' aria-current="location"' : "") + ">" + esc(s.title) + "</a>").join("") + "</div>";
  }).join("") : '<p class="muted meta">لا توجد أقسام مطابقة.</p>';
}
function renderAnswer(q) {
  const essay = q.type === "essay";
  return `<div class="answer"><strong>${essay ? "الإجابة النموذجية" : "الإجابة الصحيحة"}</strong>
    ${essay ? equations(q.answer) : `<p class="ltr" dir="ltr">${esc(q.answer)}</p>`}
    <p dir="auto">${esc(q.explanation)}</p>
    <small dir="ltr">${esc(q.source || "")}</small>
    ${essay ? "<ul dir='ltr'>" + q.rubric.map(item => `<li dir="ltr">${esc(item)}</li>`).join("") + "</ul>" : ""}
    ${link(sectionById.get(q.section), "راجع الشرح", "result-link")}</div>`;
}
function bank() {
  main.innerHTML = '<section class="stack"><div><h1>بنك الأسئلة</h1><p class="muted">تدرّب على الاختيارات والصح والخطأ والمسائل المقالية.</p></div>' +
    '<div class="card filters"><label class="field">بحث<input type="search" id="question-search" placeholder="ابحث في نص السؤال أو شرحه..." value="' +
    esc(state.questionFilters.search) + '"></label><label class="field">الوحدة<select id="question-unit">' +
    options(unitOptions, state.questionFilters.unit) + '</select></label><label class="field">النوع<select id="question-type">' +
    options(typeOptions, state.questionFilters.type) + '</select></label><label class="field">الحالة<select id="question-status">' +
    options([["","كل الحالات"],["new","بلا محاولة"],["wrong","إجابة خاطئة"],["saved","محفوظة"]], state.questionFilters.status) +
    '</select></label></div><p id="question-count" class="muted meta" role="status"></p><div class="stack tight" id="question-list"></div></section>';
  renderBank();
}
function questionCard(q) {
  const chosen = state.practice[q.id];
  return '<article class="card question" id="bank-' + q.id + '"><div class="row spread"><div class="row"><span class="pill">' +
    types[q.type] + '</span><small dir="ltr">' + esc(unitById.get(q.unit).title) + '</small>' +
    (q.examPriority ? '<span class="pill warm">⭐ موضع امتحان</span>' : '') + '</div>' +
    '<button data-action="question-bookmark" data-id="' + q.id + '" aria-pressed="' + Boolean(state.bookmarks[q.id]) +
    '" aria-label="حفظ السؤال" title="حفظ السؤال">' + icon("bookmark") + '</button></div><h3 class="q-prompt" dir="ltr">' + esc(q.prompt) + "</h3>" +
    (q.options ? '<div class="choices">' + q.options.map((answer, index) => {
      const feedback = chosen && answer === q.answer ? " good" : chosen === answer ? " bad" : "";
      return '<button dir="ltr" class="choice ltr' + feedback + '" data-action="practice" data-id="' + q.id + '" data-option="' + index +
        '" aria-pressed="' + (chosen === answer) + '">' + esc(answer) + "</button>";
    }).join("") + "</div>" : "") +
    (q.type === "essay" ? '<details data-essay="' + q.id + '"' + (state.openedAnswers.includes(q.id) ? " open" : "") +
      '><summary>الإجابة النموذجية ومعايير التصحيح</summary>' + renderAnswer(q) + "</details>" : (chosen ? renderAnswer(q) : "")) + "</article>";
}
function renderBank() {
  const f = state.questionFilters;
  const matches = questions.filter(q => (!f.unit || q.unit === f.unit) && (!f.type || q.type === f.type) &&
    match(questionIndex.get(q.id), f.search) && (!f.status ||
      (f.status === "saved" && state.bookmarks[q.id]) || (f.status === "new" && !state.practice[q.id]) ||
      (f.status === "wrong" && q.options && state.practice[q.id] && state.practice[q.id] !== q.answer)));
  const size = 10;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  state.questionPage = Math.min(state.questionPage, Math.max(0,pages - 1));
  $("#question-count").textContent = format(matches.length) + " سؤال";
  $("#question-list").innerHTML = matches.length ? matches.slice(state.questionPage * size, (state.questionPage + 1) * size).map(questionCard).join("") +
    (pages > 1 ? '<div class="row spread"><button data-action="question-prev"' + (state.questionPage === 0 ? " disabled" : "") +
      '>السابق</button><span class="muted">' + format(state.questionPage + 1) + " / " + format(pages) +
      '</span><button data-action="question-next"' + (state.questionPage + 1 === pages ? " disabled" : "") + '>التالي</button></div>' : "") :
    '<p class="card muted">لا توجد أسئلة مطابقة.</p>';
}
function isDue(card) {
  return (state.recall[card.id]?.due || 0) <= Date.now();
}
function deck() {
  return flashcards.filter(card => (!state.cardUnit || card.unit === state.cardUnit) &&
    (state.cardMode === "all" || (state.cardMode === "due" && isDue(card)) ||
      (state.cardMode === "mastered" && ["good","easy"].includes(state.recall[card.id]?.rating))));
}
function cards() {
  const filtered = deck();
  const current = filtered.find(card => card.id === state.currentCardId) || filtered[Math.min(cardIndex, filtered.length - 1)];
  if (current && current.id !== state.currentCardId) state.flipped = false;
  state.currentCardId = current?.id || "";
  cardIndex = current ? filtered.indexOf(current) : 0;
  const due = flashcards.filter(card => (!state.cardUnit || card.unit === state.cardUnit) && isDue(card)).length;
  main.innerHTML = '<section class="stack"><div><h1>بطاقات المراجعة</h1><p class="muted">استدعِ الإجابة، ثم اقلب البطاقة وحدّد موعد المراجعة بتقييمك.</p></div>' +
    '<div class="card filters"><label class="field">الوحدة<select id="card-unit">' + options(unitOptions, state.cardUnit) +
    '</select></label><label class="field">المجموعة<select id="card-mode">' +
    options([["due","المستحقة الآن"],["all","كل البطاقات"],["mastered","المتقنة"]], state.cardMode) +
    '</select></label><span class="pill">' + format(due) + ' مستحقة للمراجعة</span></div><div class="flash-area stack">' + (current ?
    '<div class="row spread meta"><span class="muted">' + esc(unitById.get(current.unit).title) + '</span><bdi>' +
    format(cardIndex + 1) + " / " + format(filtered.length) + '</bdi></div><button class="flashcard" id="flip-card" aria-expanded="' +
    state.flipped + '" aria-controls="flash-back"><span class="flash-inner"><span class="flash-face" dir="auto" id="flash-front" aria-hidden="' + state.flipped +
    '"><strong dir="auto">' + esc(current.front) + '</strong><small>اقلب البطاقة</small></span><span class="flash-face back" dir="auto" aria-hidden="' +
    !state.flipped + '" id="flash-back"><strong dir="auto">' + esc(current.back) + '</strong><small>أخفِ الإجابة</small></span></span></button>' +
    '<div class="row spread"><button data-action="card-prev">السابق</button><small>' +
    (state.recall[current.id] ? "آخر تقييم · " + esc(ratings[state.recall[current.id].rating]) : "بطاقة جديدة") +
    '</small><button data-action="card-next">التالي</button></div><div id="card-ratings" class="card stack tight"' +
    (state.flipped ? "" : " hidden") + '><strong>كيف كان استدعاؤك للإجابة؟</strong><div class="row">' +
    Object.entries(ratings).map(([key,label]) => '<button data-action="rate" data-rating="' + key + '">' + label + '</button>').join("") +
    '</div><small>إعادة خلال عشر دقائق، ثم تتباعد المراجعات حسب تقييمك.</small></div>' :
    '<p class="card muted">لا توجد بطاقات في هذه المجموعة حالياً.</p>') + "</div></section>";
}
function rateCard(rating) {
  const previous = state.recall[state.currentCardId]?.interval || 0;
  const interval = rating === "again" ? 0 : rating === "hard" ? 1 :
    Math.min(180, Math.max(rating === "easy" ? 4 : 2, previous * (rating === "easy" ? 3 : 2)));
  state.recall[state.currentCardId] = {rating, interval, due: Date.now() + (interval ? interval * day : 600000)};
  const prior = deck();
  if (prior[cardIndex]?.id === state.currentCardId) cardIndex = (cardIndex + 1) % prior.length;
  state.currentCardId = "";
  state.flipped = false;
  cards();
  $("#flip-card")?.focus();
}
function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const random = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[random]] = [copy[random], copy[i]];
  }
  return copy;
}
function startExam(title, ids, minutes) {
  if (!ids.length || (state.exam && !state.exam.finished)) return;
  state.exam = {title, ids, duration: minutes, remainingMs: minutes * 60000, index: 0,
    finished: false, answers: {}, marks: {}, historyIndex: null};
  resumeTimer();
  state.showBuilder = false;
  save();
  exams();
  focusExam();
}
function examHome() {
  return '<div class="grid">' + mockExams.map(exam => `<article class="card stack tight">
    <h2 dir="ltr">${esc(exam.title)}</h2><p class="muted">${format(exam.questions.length)} سؤال · ${format(exam.minutes)} دقيقة</p>
    <div><button class="primary" data-action="start-exam" data-id="${exam.id}" ${exam.questions.length ? "" : "disabled"}>ابدأ الامتحان</button></div></article>`).join("") +
    '</div><details class="card" id="custom-details"' + (state.showBuilder ? " open" : "") + '><summary><strong>أنشئ امتحاناً مخصصاً</strong></summary>' +
    '<form id="exam-builder" class="stack tight"><div class="filters"><label class="field">الموضوع<select id="exam-scope">' +
    options([["","كل الأجزاء"], ...books.map(b => [b.id,b.title]), ...unitOptions.slice(1)], state.examBuilder.scope) +
    '</select></label><label class="field">نوع الأسئلة<select id="exam-type">' + options(typeOptions, state.examBuilder.type) +
    '</select></label><label class="field">عدد الأسئلة<input id="exam-count" type="number" min="1" required value="' + state.examBuilder.count +
    '"></label><label class="field">المدة بالدقائق<input id="exam-minutes" type="number" min="1" max="180" required value="' +
    state.examBuilder.minutes + '"></label></div><p class="meta muted" id="available-questions" role="status"></p>' +
    '<div><button type="submit" class="primary" id="custom-start">ابدأ الامتحان المخصص</button></div></form></details>' +
    (state.examHistory.length ? '<section class="card stack tight"><h2>سجل الامتحانات</h2><ul>' +
      [...state.examHistory].reverse().map(entry => '<li>' + esc(entry.title) + ' · ' + format(entry.score) +
        ' / ' + format(entry.total - entry.pending) +
        (entry.pending ? ' · بانتظار تقييم ' + format(entry.pending) : '') + '</li>').join("") + '</ul></section>' : "");
}
function customPool() {
  return questions.filter(q => (!state.examBuilder.scope || q.unit === state.examBuilder.scope ||
    unitById.get(q.unit).book === state.examBuilder.scope) && (!state.examBuilder.type || q.type === state.examBuilder.type));
}
function updateBuilder() {
  const available = customPool().length;
  const count = $("#exam-count");
  count.max = Math.max(1, available);
  if (state.examBuilder.count !== "") count.value = Math.min(state.examBuilder.count, Number(count.max));
  $("#available-questions").textContent = format(available) + " سؤال متاح للاختيار العشوائي.";
  $("#custom-start").disabled = !available || Boolean(state.exam && !state.exam.finished);
}
function questionScore(exam, q) {
  if (q.type !== "essay") return Number(exam.answers[q.id] === q.answer);
  if (!exam.answers[q.id]?.trim()) return 0;
  if (!Object.hasOwn(exam.marks,q.id)) return null;
  return exam.marks[q.id].length / q.rubric.length;
}
function updateExamHistory(progress) {
  const {exam, examHistory} = progress;
  if (exam.historyIndex === null) exam.historyIndex = examHistory.length;
  const results = exam.ids.map(id => questionScore(exam, questionById.get(id)));
  examHistory[exam.historyIndex] = {
    title: exam.title, total: exam.ids.length, completedAt: examHistory[exam.historyIndex]?.completedAt ?? Date.now(),
    pending: results.filter(score => score === null).length,
    score: results.reduce((sum, score) => sum + (score ?? 0), 0),
  };
}
function wrongIds(exam) {
  return exam.ids.filter(id => {
    const score = questionScore(exam, questionById.get(id));
    return score !== null && score < 1;
  });
}
function examReview(exam) {
  const wrong = wrongIds(exam);
  const results = exam.ids.map(id => questionScore(exam, questionById.get(id)));
  const pending = results.filter(score => score === null).length;
  const score = results.reduce((sum, value) => sum + (value ?? 0), 0);
  const shownScore = new Intl.NumberFormat("ar-EG", {maximumFractionDigits: 2}).format(score);
  return '<section class="card stack tight"><div class="row spread"><div><h2 dir="auto">' + esc(exam.title) +
    '</h2><p>الدرجة ' + shownScore + " من " + format(exam.ids.length - pending) + " مصححة" +
    (pending ? ' · ' + format(pending) + ' إجابات مقالية بانتظار تقييمك' : "") +
    '</p></div><div class="row"><button class="primary" data-action="retry-wrong"' + (!wrong.length || pending ? " disabled" : "") +
    '>أعد الأسئلة الخاطئة فقط' + (wrong.length ? ' (' + format(wrong.length) + ')' : "") +
    '</button><button data-action="new-exam">امتحان جديد</button></div></div></section>' +
    exam.ids.map((id,index) => {
      const q = questionById.get(id);
      const result = results[index];
      const label = result === null ? "بانتظار تقييمك" : result === 1 ? "صحيحة" : result === 0 ? "بلا درجة" : "درجة جزئية";
      const answer = exam.answers[id]?.trim();
      return '<details class="card rubric" data-review="' + id + '"' + (result === null ? " open" : "") +
        '><summary>' + format(index + 1) + '. <bdi dir="ltr">' + esc(q.prompt) + '</bdi> <span class="pill ' +
        (result === null ? "warm" : result === 1 ? "good" : "bad") + '">' + label + '</span></summary>' +
        '<div class="stack tight"><p><strong>إجابتك</strong> · <bdi dir="auto">' + esc(answer || "لم تُكتب إجابة") + '</bdi></p>' + (exam.reasons?.[id] ? "<p><strong>تعليلك</strong> · " + esc(exam.reasons[id]) + "</p>" : "") + renderAnswer(q) +
        (q.type === "essay" && answer ? '<fieldset><legend>التصحيح الذاتي · نقطة موزعة بالتساوي على المعايير</legend><div class="check-list">' +
          q.rubric.map((item, position) => '<label class="choice ltr" dir="ltr"><input type="checkbox" data-rubric="' + id +
            '" value="' + position + '"' + (exam.marks[id]?.includes(position) ? " checked" : "") + '>' + esc(item) + '</label>').join("") +
          '</div><button type="button" data-action="record-essay" data-id="' + id + '">ثبّت التقييم</button></fieldset>' : "") +
        "</div></details>";
    }).join("");
}
function examActive(exam) {
  const q = questionById.get(exam.ids[exam.index]);
  const chosen = exam.answers[q.id] || "";
  const answered = Object.values(exam.answers).filter(answer => answer.trim()).length;
  return '<div class="card row spread exam-head"><div><h2 dir="auto">' + esc(exam.title) + '</h2><small id="exam-answered">' + format(answered) +
    ' من ' + format(exam.ids.length) + ' مجابة</small></div><div class="row"><span class="pill warm">الوقت المتبقي <time id="timer" class="timer" aria-label="الوقت المتبقي"></time></span>' +
    '<button data-action="submit-exam">إنهاء الامتحان</button></div></div>' +
    '<form class="card stack exam-step" id="exam-answer"><div class="row spread"><span class="pill">' + types[q.type] +
    '</span><span class="muted meta">السؤال ' + format(exam.index + 1) + " من " + format(exam.ids.length) + '</span></div>' +
    '<fieldset class="stack tight"><legend id="exam-prompt" dir="ltr" tabindex="-1">' + esc(q.prompt) + '</legend>' +
    (q.options ? '<div class="choices">' + q.options.map((answer,i) => '<label class="choice ltr" dir="ltr"><input type="radio" name="answer" value="' + i +
      '"' + (chosen === answer ? " checked" : "") + '>' + esc(answer) + '</label>').join("") + '</div>' :
      '<textarea id="exam-essay" dir="ltr" aria-label="إجابتك المقالية" maxlength="10000" rows="5" placeholder="اكتب إجابتك هنا...">\n' + esc(chosen) + '</textarea>') +
    (q.type === "tf" ? '<label class="field">علّل إجابتك (للمراجعة الذاتية)<textarea id="exam-reason" dir="auto" maxlength="10000" rows="3">' +
      esc(exam.reasons?.[q.id] || "") + '</textarea></label>' : "") +
    '</fieldset><div class="row spread"><button type="button" data-action="exam-prev"' + (exam.index === 0 ? " disabled" : "") +
    '>السابق</button><button type="button" data-action="exam-next"' + (exam.index === exam.ids.length - 1 ? " disabled" : "") +
    '>التالي</button></div></form><div class="card row tight" aria-label="الانتقال إلى سؤال">' +
    exam.ids.map((id,i) => '<button data-action="exam-jump" data-option="' + i + '" aria-label="السؤال ' + format(i + 1) +
      '" data-jump-id="' + id + '"' + (i === exam.index ? ' aria-current="step"' : "") +
      (i === exam.index || exam.answers[id]?.trim() ? ' class="selected"' : "") + '>' + format(i + 1) + '</button>').join("") + '</div>';
}
function exams() {
  main.innerHTML = '<section class="stack"><div><h1>محاكي الامتحان</h1><p class="muted">اختبر نفسك بوقت محدد وراجع إجاباتك بعد التسليم.</p></div>' +
    (state.exam ? (state.exam.finished ? examReview(state.exam) : examActive(state.exam)) : examHome()) + '</section>';
  if ($("#exam-builder")) updateBuilder();
  updateTimer();
}
function focusExam() {
  $("#exam-prompt")?.focus();
}
function remainingTime() {
  return Math.max(0, Math.ceil(examEnds - performance.now()));
}
function resumeTimer() {
  examEnds = state.exam && !state.exam.finished ? performance.now() + state.exam.remainingMs : null;
  savedTimerSecond = undefined;
}
function finishExam() {
  if (!state.exam || state.exam.finished) return;
  if (examEnds !== null) state.exam.remainingMs = remainingTime();
  state.exam.finished = true;
  examEnds = null;
  updateExamHistory(state);
  save();
  if (state.view === "exams") {
    exams();
    main.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
function updateTimer() {
  const exam = state.exam;
  if (!exam || exam.finished || examEnds === null) return;
  const remaining = Math.ceil(remainingTime() / 1000);
  if (!remaining) {
    finishExam();
    announce("انتهى الوقت وحُفظت إجابات الامتحان.");
    return;
  }
  if (remaining !== savedTimerSecond) save();
  const timer = $("#timer");
  const label = String(Math.floor(remaining / 60)).padStart(2,"0") + ":" + String(remaining % 60).padStart(2,"0");
  if (timer && timer.textContent !== label) timer.textContent = label;
}
function examAnswer(answer) {
  const exam = state.exam;
  if (!exam || exam.finished) return;
  if (examEnds === null || remainingTime() === 0) {
    updateTimer();
    return;
  }
  const id = exam.ids[exam.index];
  if (answer) exam.answers[id] = answer;
  else delete exam.answers[id];
  save();
  $("#exam-answered").textContent = format(Object.values(exam.answers).filter(value => value.trim()).length) +
    " من " + format(exam.ids.length) + " مجابة";
}
const equations = value => `<pre class="eq-block" dir="ltr">${esc(value)}</pre>`;
const pageLabel = src => "صفحة " + Number(src.match(/(\d+)\.[^.]+$/)?.[1] || 0);
function slides(pages) {
  if (!pages.length) return "";
  return `<div class="slide-strip">${pages.map((src,i) =>
    `<button class="slide-thumb" data-action="open-slide" data-index="${i}">
      <img loading="lazy" src="${esc(src)}" alt=""><span>${pageLabel(src)}</span></button>`).join("")}</div>`;
}
function studyHeader(section) {
  const badge = section.illustrateTopic ? "موضع امتحان — Illustrate" : "مهم جداً للامتحان";
  return `<h1 dir="auto">${esc(section.title)}</h1>
    ${section.highYield ? `<span class="pill warm">⭐ ${badge}</span>` : ""}
    ${section.pages.length ? `<details class="slides-box" open><summary>شرائح المحاضرة الأصلية</summary>${slides(section.pages)}</details>` : ""}`;
}

const lightbox = $("#slide-lightbox");
const slideImage = $("#slide-image");
let slidePages = [];
let slideIndex = 0;
function zoomSlide(zoom) {
  slideImage.classList.toggle("zoomed",zoom);
  $("#slide-zoom").setAttribute("aria-pressed",String(zoom));
  $("#slide-zoom").textContent = zoom ? "تصغير" : "تكبير";
  slideImage.parentElement.scrollTo(0,0);
}
function showSlide(index) {
  if (!slidePages[index]) return;
  slideIndex = index;
  zoomSlide(false);
  slideImage.src = slidePages[index];
  slideImage.alt = pageLabel(slidePages[index]);
  $("#slide-count").textContent = slideImage.alt + " · " + (index+1) + " من " + slidePages.length;
  $("#slide-prev").disabled = index === 0;
  $("#slide-next").disabled = index === slidePages.length-1;
}
$("#slide-prev").onclick = () => showSlide(slideIndex-1);
$("#slide-next").onclick = () => showSlide(slideIndex+1);
$("#slide-zoom").onclick = slideImage.onclick = () => zoomSlide(!slideImage.classList.contains("zoomed"));
lightbox.addEventListener("keydown", event => {
  if (event.key === "Escape") lightbox.close();
  else if (event.key === "ArrowLeft") showSlide(slideIndex-1);
  else if (event.key === "ArrowRight") showSlide(slideIndex+1);
  else return;
  event.preventDefault();
});

function illustrateSummary() {
  const cards = illustrateCards.map(card => `<article class="card stack tight">
    <span class="pill warm">⭐ ${esc(card.badge)}</span><h2 dir="ltr">${esc(card.title)}</h2>
    ${equations(card.equations)}<p class="callout">${esc(card.memoryHook)}</p>
    ${slides(card.pages)}<div>${link(sectionById.get(card.sectionId),"افتح الشرح الكامل")}</div>
  </article>`).join("");
  return cards + `<details class="card"><summary>خريطة المقرر · 3 أجزاء و7 وحدات</summary>
    ${books.map(book => `<section class="stack tight"><h2>${esc(book.title)}</h2>
      ${units.filter(unit => unit.book === book.id).map(unit => `<details>
        <summary dir="ltr">${esc(unit.title)}</summary>
        <nav class="rail-group">${unit.sections.map(s => link(s,esc(s.title),"rail-link")).join("")}</nav>
      </details>`).join("")}</section>`).join("")}</details>`;
}
function renderSyllabus() {
  const summary = state.syllabusMode === "illustrate";
  main.innerHTML = `<section class="stack"><h1>معادلات Illustrate والقاموس</h1>
    <div class="row"><button data-action="show-illustrate" aria-pressed="${summary}">معادلات Illustrate</button>
    <button data-action="show-glossary" aria-pressed="${!summary}">قاموس المصطلحات</button></div>
    ${summary ? illustrateSummary() : `<div class="card"><label class="field">ابحث بالعربية أو بالإنجليزية
      <input type="search" dir="auto" id="glossary-search" value="${esc(state.glossaryQuery)}" placeholder="مثلاً نيوكليوتيد أو Nucleotide"></label></div>
      <p class="meta muted" id="glossary-count" role="status"></p><div id="glossary-list" class="grid"></div>`}
    </section>`;
  if (!summary) fillGlossary();
}
function fillGlossary() {
  const matched = glossary.filter(term => match(glossaryIndex.get(term.id), state.glossaryQuery));
  $("#glossary-count").textContent = format(matched.length) + " مصطلح";
  $("#glossary-list").innerHTML = matched.length ? matched.map(term =>
    '<article class="card term stack tight"><h3>' + esc(term.ar) + '</h3><p><bdi class="translation" lang="en" dir="ltr">' +
    esc(term.en) + '</bdi></p><p dir="auto">' + esc(term.definition) + '</p><small>' +
    esc(unitById.get(term.unit).title) + '</small></article>').join("") : '<p class="card muted">لا توجد مصطلحات مطابقة.</p>';
}
const views = {dashboard,study,questions:bank,cards,exams,syllabus:renderSyllabus};
function route(scroll = true) {
  const [name,id] = location.hash.slice(1).split("/");
  if (name === "main" && scroll) return;
  state.view = !name || name === "main" ? state.view : Object.hasOwn(views,name) ? name : "dashboard";
  if (state.view !== "study") followedCue = null;
  else {
    followedCue = activeCue;
    if (sectionById.has(id) && id !== state.section) {
      state.section = id;
      state.studyScroll = 0;
    }
  }
  document.querySelectorAll(".tabs a").forEach(tab => {
    if (tab.dataset.tab === state.view) tab.setAttribute("aria-current","page");
    else tab.removeAttribute("aria-current");
  });
  views[state.view]();
  renderAudioLink();
  window.scrollTo(0, state.view === "study" ? state.studyScroll : 0);
  if (scroll) main.focus({preventScroll:true});
  save();
}
function navigate(destination) {
  saveStudyScroll();
  if (location.hash !== destination) history.pushState(null, "", destination);
  route();
}
function changeStudy(unitId) {
  const unit = unitById.get(unitId);
  if (!unit) return;
  const target = unit.sections.find(section => !state.studied[section.id]) || unit.sections[0];
  state.studyQuery = "";
  state.studyBookmarks = false;
  navigate("#study/" + target.id);
}
function refreshStudyButtons(section) {
  const complete = $("#study-complete");
  const bookmark = $("#study-bookmark");
  complete.setAttribute("aria-pressed",Boolean(state.studied[section]));
  complete.innerHTML = icon("check") + (state.studied[section] ? "تمت مذاكرته" : "تمت المذاكرة");
  bookmark.setAttribute("aria-pressed",Boolean(state.bookmarks[section]));
  bookmark.innerHTML = icon("bookmark") + (state.bookmarks[section] ? "محفوظ" : "حفظ القسم");
  refreshProgress();
  renderRail();
}
function replaceQuestion(id, focusSelector) {
  if (state.questionFilters.status) {
    renderBank();
    (main.querySelector(focusSelector) || $("#question-status")).focus();
    return;
  }
  const node = $("#bank-" + id);
  node.outerHTML = questionCard(questionById.get(id));
  main.querySelector(focusSelector)?.focus({preventScroll:true});
}
function goToExamQuestion(index) {
  const exam = state.exam;
  if (!exam || exam.finished || !integer(index,0,exam.ids.length - 1)) return;
  exam.index = index;
  save();
  exams();
  focusExam();
}
function recordEssay(id, review) {
  saveEssayMarks(id, review);
  exams();
  const updated = main.querySelector('[data-review="' + id + '"]');
  updated.open = true;
  updated.querySelector('[data-action="record-essay"]').focus({preventScroll:true});
}
function saveEssayMarks(id, review) {
  state.exam.marks[id] = [...review.querySelectorAll("input:checked")].map(control => Number(control.value));
  updateExamHistory(state);
}
const actions = {
  "question-bookmark": button => {
    const id = button.dataset.id;
    toggleFlag(state.bookmarks,id);
    replaceQuestion(id,'[data-action="question-bookmark"][data-id="' + id + '"]');
  },
  practice: button => {
    const {id,option} = button.dataset;
    state.practice[id] = questionById.get(id).options[Number(option)];
    replaceQuestion(id,'[data-action="practice"][data-id="' + id + '"][data-option="' + option + '"]');
  },
  "question-prev": () => moveQuestionPage(-1),
  "question-next": () => moveQuestionPage(1),
  "card-prev": () => moveCard(-1),
  "card-next": () => moveCard(1),
  rate: button => rateCard(button.dataset.rating),
  "open-slide": button => {
    slidePages = Array.from(button.parentElement.querySelectorAll("img"), img => img.getAttribute("src"));
    showSlide(Number(button.dataset.index));
    lightbox.showModal();
  },
  "start-illustrate-exam": () => {
    navigate("#exams");
    if (state.exam && !state.exam.finished) {
      announce("أكمل الامتحان الحالي أولاً. إجاباتك محفوظة.");
      return;
    }
    const exam = examById.get("illustrate");
    if (!exam.questions.length) return announce("لا توجد أسئلة مقالية حالياً.");
    startExam(exam.title,exam.questions,exam.minutes);
  },
  "start-exam": button => {
    const exam = examById.get(button.dataset.id);
    startExam(exam.title,exam.questions,exam.minutes);
  },
  "submit-exam": () => {
    if (window.confirm("هل تريد تسليم الامتحان الآن وعرض النتائج؟")) finishExam();
  },
  "exam-prev": () => goToExamQuestion(state.exam.index - 1),
  "exam-next": () => goToExamQuestion(state.exam.index + 1),
  "exam-jump": button => goToExamQuestion(Number(button.dataset.option)),
  "record-essay": button => recordEssay(button.dataset.id,button.closest("details")),
  "retry-wrong": () => {
    const exam = state.exam;
    const ids = wrongIds(exam);
    startExam("إعادة الأسئلة الخاطئة",ids,Math.max(1,Math.ceil(exam.duration * ids.length / exam.ids.length)));
  },
  "new-exam": () => {
    state.exam = null;
    save();
    exams();
    main.focus({preventScroll:true});
    window.scrollTo(0,0);
  },
  "show-illustrate": () => switchSyllabus("illustrate"),
  "show-glossary": () => switchSyllabus("glossary"),
};
function moveQuestionPage(step) {
  state.questionPage += step;
  renderBank();
  $("#question-search").focus();
}
function moveCard(step) {
  const available = deck();
  if (!available.length) return;
  cardIndex = (cardIndex + available.length + step) % available.length;
  state.currentCardId = "";
  state.flipped = false;
  cards();
  $("#flip-card").focus();
}
function switchSyllabus(mode) {
  state.syllabusMode = mode;
  renderSyllabus();
  main.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
}
main.addEventListener("click", event => {
  const details = event.target.closest("summary")?.parentElement;
  if (details?.dataset.essay || details?.id === "custom-details") {
    event.preventDefault();
    details.open = !details.open;
    const id = details.dataset.essay;
    if (!id) state.showBuilder = details.open;
    else if (details.open) {
      state.openedAnswers.push(id);
      state.practice[id] = "essay";
    } else state.openedAnswers = state.openedAnswers.filter(item => item !== id);
    save();
    return;
  }
  const button = event.target.closest("button");
  if (!button) return;
  const action = button.dataset.action;
  if (Object.hasOwn(actions,action)) {
    actions[action](button);
    save();
    return;
  }
  if (button.id === "study-complete") {
    toggleFlag(state.studied,state.section);
    refreshStudyButtons(state.section);
  } else if (button.id === "study-bookmark") {
    toggleFlag(state.bookmarks,state.section);
    refreshStudyButtons(state.section);
  } else if (button.id === "study-bookmarks") {
    state.studyBookmarks = !state.studyBookmarks;
    button.setAttribute("aria-pressed",state.studyBookmarks);
    renderRail();
  } else if (button.id === "study-listen") {
    const {trackId, start} = sectionById.get(state.section).audioCue;
    scrolledCue = null;
    setAudioPosition(trackId, start);
    followedCue = activeCue;
    studyAudioJump = {sectionId: state.section, cue: activeCue};
    playAudio();
  } else if (button.id === "flip-card") {
    state.flipped = !state.flipped;
    button.setAttribute("aria-expanded",state.flipped);
    $("#flash-front").setAttribute("aria-hidden",state.flipped);
    $("#flash-back").setAttribute("aria-hidden",!state.flipped);
    $("#card-ratings").hidden = !state.flipped;
  } else return;
  save();
});
main.addEventListener("input", event => {
  const {id,value} = event.target;
  if (id === "study-search") {
    state.studyQuery = value;
    renderRail();
  } else if (id === "study-notes") {
    if (value) state.notes[state.section] = value;
    else delete state.notes[state.section];
  } else if (id === "question-search") {
    state.questionFilters.search = value;
    state.questionPage = 0;
    renderBank();
  } else if (id === "glossary-search") {
    state.glossaryQuery = value;
    fillGlossary();
  } else if (id === "exam-reason") {
    const exam = state.exam;
    if (!exam || exam.finished) return;
    exam.reasons ??= {};
    exam.reasons[exam.ids[exam.index]] = value;
  } else if (id === "exam-essay") {
    examAnswer(value);
    return;
  } else if (id === "exam-count" && (value === "" || integer(Number(value),1,questions.length))) {
    state.examBuilder.count = value === "" ? "" : Number(value);
  } else if (id === "exam-minutes" && (value === "" || integer(Number(value),1,180))) {
    state.examBuilder.minutes = value === "" ? "" : Number(value);
  }
  else return;
  save();
});
main.addEventListener("change", event => {
  const {id,name,value} = event.target;
  if (id === "study-unit") changeStudy(value);
  else if (["question-unit","question-type","question-status"].includes(id)) {
    state.questionFilters[id.slice(9)] = value;
    state.questionPage = 0;
    renderBank();
  } else if (id === "card-unit" || id === "card-mode") {
    if (id === "card-unit") state.cardUnit = value;
    else state.cardMode = value;
    state.currentCardId = "";
    cardIndex = 0;
    state.flipped = false;
    cards();
    $("#" + id).focus({preventScroll:true});
  } else if (id === "exam-scope" || id === "exam-type") {
    state.examBuilder[id.slice(5)] = value;
    updateBuilder();
  } else if (name === "answer") {
    examAnswer(questionById.get(state.exam.ids[state.exam.index]).options[Number(value)]);
    return;
  } else if (event.target.dataset.rubric) {
    saveEssayMarks(event.target.dataset.rubric, event.target.closest("details"));
  }
  else return;
  save();
});
main.addEventListener("submit", event => {
  event.preventDefault();
  if (event.target.id !== "exam-builder") return;
  const pool = customPool();
  const count = Number($("#exam-count").value);
  const minutes = Number($("#exam-minutes").value);
  if (integer(count,1,pool.length) && integer(minutes,1,180)) {
    startExam("امتحان مخصص",shuffled(pool).slice(0,count).map(q => q.id),minutes);
  }
});
const dialog = $("#data-dialog");
function backupStatus(message) {
  const status = $("#backup-status");
  status.hidden = !message;
  status.textContent = message;
}
$("#backup").addEventListener("click", () => {
  backupStatus("");
  dialog.showModal();
});
dialog.addEventListener("close", () => {
  pendingImport = undefined;
  $("#import-confirm").hidden = true;
});
$("#export").addEventListener("click", () => {
  flushProgress();
  const file = new Blob([JSON.stringify(state,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "molecular-biology-progress.json";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  backupStatus("جُهّزت النسخة الاحتياطية للتنزيل.");
});
$("#import").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", async event => {
  const [file] = event.target.files;
  event.target.value = "";
  pendingImport = undefined;
  $("#import-confirm").hidden = true;
  if (!file) return;
  try {
    if (file.size > 8000000) throw new Error("size");
    const imported = JSON.parse(await file.text());
    if (!validated(imported)) throw new Error("schema");
    if (!dialog.open) return;
    pendingImport = imported;
    $("#import-confirm").hidden = false;
    backupStatus("تم التحقق من ملف النسخة.");
  } catch {
    backupStatus("تعذّر استيراد الملف. اختر نسخة JSON صالحة من هذا التطبيق.");
  }
});
$("#apply-import").addEventListener("click", () => {
  if (!pendingImport) return;
  state = migrate(pendingImport, state.audio);
  cardIndex = 0;
  resumeTimer();
  refreshProgress();
  applyTheme();
  dialog.close();
  history.replaceState(null, "", state.view === "study" ? "#study/" + state.section : "#" + state.view);
  audio.pause();
  restoreAudio();
  route(false);
  announce("تم استيراد بيانات المذاكرة.");
});
$("#theme").addEventListener("change", event => {
  state.theme = event.target.value;
  applyTheme();
  save();
});
systemTheme.addEventListener("change", () => {
  if (state.theme === "system") applyTheme();
});
const audio = $("#course-audio");
const dock = $("#audio-dock");
const audioTrackSelect = $("#audio-track");
const audioSpeed = $("#audio-speed");
const audioSeek = $("#audio-seek");
const audioFollow = $("#audio-follow");
const audioPlay = $("#audio-play");
const audioCollapse = $("#audio-collapse");
const audioChip = $("#audio-section-chip");
const audioOpenSection = $("#audio-open-section");
const audioTranscript = $("#audio-transcript-text");
const audioTime = $("#audio-time");
const audioError = $("#audio-error");
audioTrackSelect.replaceChildren(...audioTracks.map(track => new Option(track.title,track.id)));
const audioClock = seconds => [Math.floor(seconds / 60), Math.floor(seconds % 60)]
  .map(part => String(part).padStart(2,"0")).join(":");
let audioTrack;
let pendingAudioTime = null;
let activeCue = null;
let followedCue = null;
let scrolledCue = null;
let studyAudioJump = null;
let lastAudioSave = 0;
let renderedDockCue = null;
let renderedCaptionCue = null;
let activeWordMark = null;
let activeLineEl = null;
let lastWordIdx = -1;
let lastHitKey = "";
let proseCursor = 0;
let wordTicker = null;
const escRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function clearProseWordMark() {
  if (activeWordMark?.isConnected) {
    const parent = activeWordMark.parentNode;
    parent.replaceChild(document.createTextNode(activeWordMark.textContent), activeWordMark);
    parent.normalize();
  }
  activeWordMark = null;
  if (activeLineEl?.isConnected) activeLineEl.classList.remove("line-hl");
  activeLineEl = null;
}
function resetWordHighlight() {
  clearProseWordMark();
  renderedCaptionCue = null;
  lastWordIdx = -1;
  lastHitKey = "";
  proseCursor = 0;
}
function findActiveWordIndex(words, pos) {
  if (!words?.length) return -1;
  let lo = 0, hi = words.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid][0] <= pos + 0.08) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
function renderKaraokeWords(container, cue) {
  if (!cue?.words?.length) {
    container.textContent = cue?.text || "لا يوجد نص منطوق عند هذا الموضع.";
    return;
  }
  container.innerHTML = cue.words.map((w, i) =>
    '<span class="karaoke-w" data-wi="' + i + '">' + esc(w[2]) + "</span>"
  ).join(" ");
}
function markKaraokeWord(container, idx) {
  const prev = container.querySelector(".karaoke-w.is-now");
  if (prev && Number(prev.dataset.wi) === idx) return;
  if (prev) prev.classList.remove("is-now");
  const cur = idx >= 0 ? container.querySelector('.karaoke-w[data-wi="' + idx + '"]') : null;
  if (!cur) return;
  cur.classList.add("is-now");
  if (container.scrollHeight > container.clientHeight + 4) {
    container.scrollTop = Math.max(0, cur.offsetTop - container.offsetTop - container.clientHeight / 2 + cur.offsetHeight / 2);
  }
}
function highlightProseTerm(viewer, cue, wordIdx, shouldScroll) {
  const words = cue?.words;
  if (!words?.length || wordIdx < 0) {
    clearProseWordMark();
    lastHitKey = "";
    return;
  }
  if (wordIdx < lastWordIdx) proseCursor = 0;
  let hitIdx = -1;
  for (let i = wordIdx; i >= Math.max(0, wordIdx - 8); i--) {
    if (words[i].length >= 4) { hitIdx = i; break; }
  }
  if (hitIdx < 0) return;
  const entry = words[hitIdx];
  const term = entry[3] === 1
    ? entry[2].replace(/^[«"'(\s]+|[»"'),.:;؟!،؛\s]+$/g, "")
    : String(entry[3]);
  const hitKey = cue.sectionId + ":" + cue.start + ":" + hitIdx + ":" + term;
  if (hitKey === lastHitKey && activeWordMark?.isConnected) return;
  lastHitKey = hitKey;
  clearProseWordMark();
  if (!term) return;
  const segs = [...viewer.querySelectorAll(".prose-seg.is-spoken")];
  const roots = segs.length ? segs : [viewer.querySelector(".prose")].filter(Boolean);
  const nodes = [];
  let totalLen = 0;
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue.trim()) continue;
      nodes.push({node, start: totalLen, len: node.nodeValue.length});
      totalLen += node.nodeValue.length + 1;
    }
  }
  const lead = /^[A-Za-z0-9]/.test(term) ? "(?<![A-Za-z0-9])" : "";
  const trail = /[A-Za-z0-9]$/.test(term) ? "(?![A-Za-z0-9])" : "";
  const re = new RegExp(lead + escRe(term) + trail, "i");
  const searchFrom = Math.max(0, proseCursor - 45);
  let found = null;
  for (const pass of [searchFrom, 0]) {
    for (const item of nodes) {
      if (item.start + item.len < pass) continue;
      const localFrom = Math.max(0, pass - item.start);
      const sub = item.node.nodeValue.slice(localFrom);
      const m = re.exec(sub);
      if (m) {
        found = {node: item.node, offset: localFrom + m.index, length: m[0].length, global: item.start + localFrom + m.index};
        break;
      }
    }
    if (found) break;
  }
  if (!found) return;
  proseCursor = found.global + found.length;
  const target = found.node.splitText(found.offset);
  target.splitText(found.length);
  const mark = document.createElement("mark");
  mark.className = "word-hl";
  mark.textContent = target.nodeValue;
  target.parentNode.replaceChild(mark, target);
  activeWordMark = mark;
  const line = mark.closest("li, tr, p, h2, h3, h4, blockquote, pre");
  if (line) {
    line.classList.add("line-hl");
    activeLineEl = line;
  }
  if (shouldScroll && (!main.contains(document.activeElement) || !document.activeElement.matches("input, textarea, select"))) {
    const rect = mark.getBoundingClientRect();
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-height")) || 56;
    const dockH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--audio-dock-height")) || 120;
    if (rect.top < navH + 55 || rect.bottom > window.innerHeight - dockH - 55) {
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      mark.scrollIntoView({behavior, block: "center"});
    }
  }
}
function syncWordHighlight() {
  if (!activeCue?.words?.length) return;
  const pos = audioPosition();
  const idx = findActiveWordIndex(activeCue.words, pos);
  markKaraokeWord(audioTranscript, idx);
  const viewer = $("#study-section");
  if (!viewer) { lastWordIdx = idx; return; }
  const cueHere = activeCue.sectionId === state.section ||
    (studyAudioJump?.cue === activeCue && studyAudioJump.sectionId === state.section);
  if (cueHere) {
    const spoken = $("#study-audio-text");
    if (spoken) markKaraokeWord(spoken, idx);
    highlightProseTerm(viewer, activeCue, idx, !audio.paused && audioFollow.checked);
  }
  lastWordIdx = idx;
}
function audioPosition() {
  return pendingAudioTime ?? audio.currentTime;
}
function saveAudio() {
  if (!audioTrack) return save();
  lastAudioSave = Date.now();
  state.audio = {
    trackId: audioTrack.id, currentTime: Math.min(audioTrack.duration, audioPosition()),
    playbackRate: Number(audioSpeed.value), autoFollow: audioFollow.checked, collapsed: $("#audio-details").hidden,
  };
  save();
}
function saveStudyScroll() {
  if (state.view !== "study" || state.studyScroll === window.scrollY) return;
  state.studyScroll = window.scrollY;
  save();
}
function flushProgress() {
  if (state.view === "study") state.studyScroll = window.scrollY;
  saveAudio();
}
function renderAudioLink() {
  audioOpenSection.hidden = !activeCue || state.view === "study" || !audioFollow.checked;
  if (activeCue) audioOpenSection.href = "#study/" + activeCue.sectionId;
}
function renderStudyAudio() {
  const viewer = $("#study-section");
  if (!viewer) return;
  const cueHere = activeCue && (activeCue.sectionId === state.section ||
    (studyAudioJump?.cue === activeCue && studyAudioJump.sectionId === state.section));
  const playingHere = !audio.paused && Boolean(cueHere);
  viewer.classList.toggle("is-audio-active", playingHere);
  $("#study-audio-caption").hidden = !cueHere;
  if (cueHere) {
    const spoken = $("#study-audio-text");
    if (renderedCaptionCue !== activeCue) {
      renderedCaptionCue = activeCue;
      renderKaraokeWords(spoken, activeCue);
    }
  } else {
    renderedCaptionCue = null;
    clearProseWordMark();
  }
  const range = cueHere && activeCue.headings;
  let firstMatch = null;
  viewer.querySelectorAll(".prose-seg").forEach(seg => {
    const idx = Number(seg.dataset.h);
    const active = Boolean(range && idx >= range[0] && idx <= range[1]);
    seg.classList.toggle("is-spoken", active);
    seg.classList.toggle("is-paused", active && audio.paused);
    seg.classList.toggle("is-spoken-start", active && !firstMatch);
    if (active && !firstMatch) firstMatch = seg;
  });
  if (cueHere) syncWordHighlight();
  if (playingHere && firstMatch && audioFollow.checked && activeCue !== scrolledCue) {
    if (!main.contains(document.activeElement) || !document.activeElement.matches("input, textarea, select")) {
      scrolledCue = activeCue;
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      (activeWordMark?.isConnected ? activeWordMark : firstMatch).scrollIntoView({behavior, block: "center"});
    }
  }
}
function showAudioSection(sectionId) {
  const destination = "#study/" + sectionId;
  if (state.view !== "study") {
    history.pushState(null, "", destination);
    route(false);
    main.focus({preventScroll:true});
  } else if (state.section !== sectionId) {
    history.replaceState(null, "", destination);
    route(false);
  }
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  const target = $("#study-section .prose-seg.is-spoken-start") || $("#study-section");
  target.scrollIntoView({behavior, block: target.id === "study-section" ? "start" : "center"});
}
function refreshAudio(follow = false) {
  const position = audioPosition();
  const duration = Number.isFinite(audio.duration) ? audio.duration : audioTrack.duration;
  audioSeek.max = duration;
  audioSeek.value = position;
  const time = audioClock(position) + " / " + audioClock(duration);
  if (audioTime.textContent !== time) {
    audioTime.textContent = time;
    audioSeek.setAttribute("aria-valuetext", time);
  }
  const label = audio.paused ? "تشغيل" : "إيقاف مؤقت";
  if (audioPlay.textContent !== label) audioPlay.textContent = label;
  const cue = audioTrack.cues.find(item => item.start <= position && position < item.end) || null;
  if (cue !== activeCue) {
    activeCue = cue;
    studyAudioJump = null;
    resetWordHighlight();
    renderedDockCue = cue;
    renderKaraokeWords(audioTranscript, cue);
    audioChip.hidden = !cue;
    if (cue) {
      audioChip.textContent = cue.sectionTitle;
      audioChip.href = "#study/" + cue.sectionId;
    }
    renderAudioLink();
  } else if (cue && renderedDockCue !== cue) {
    renderedDockCue = cue;
    renderKaraokeWords(audioTranscript, cue);
  }
  renderStudyAudio();
  if (activeCue && !$("#study-section")) syncWordHighlight();
  if (!cue) followedCue = null;
  if (follow && state.view === "study" && !audio.paused && audioFollow.checked && cue && cue !== followedCue) {
    // Keep the current field mounted while a learner is typing.
    if (main.contains(document.activeElement) &&
        document.activeElement.matches("input, textarea, select")) return;
    followedCue = cue;
    if (state.section !== cue.sectionId) showAudioSection(cue.sectionId);
  }
}
function setAudioPosition(trackId, seconds) {
  const track = trackById.get(trackId);
  const switching = track !== audioTrack;
  audioTrack = track;
  const position = Math.max(0, Math.min(seconds, switching || !Number.isFinite(audio.duration)
    ? track.duration : audio.duration));
  audioError.hidden = true;
  if (switching || audio.error) {
    pendingAudioTime = position;
    followedCue = null;
    audioTrackSelect.value = track.id;
    audio.src = track.src;
    audio.load();
  } else if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
    audio.currentTime = position;
  } else {
    pendingAudioTime = position;
  }
  refreshAudio();
  saveAudio();
}
function playAudio() {
  audio.muted = false;
  audio.volume = 1;
  if (audio.error) setAudioPosition(audioTrack.id, audioPosition());
  audio.play().catch(error => {
    if (error.name === "AbortError") return;
    audioError.textContent = "تعذّر تشغيل التسجيل. تأكد من وجود ملف الصوت وحاول مجددًا.";
    audioError.hidden = false;
    refreshAudio();
  });
}
function setAudioCollapsed(collapsed) {
  $("#audio-details").hidden = collapsed;
  audioCollapse.setAttribute("aria-expanded", String(!collapsed));
  audioCollapse.textContent = collapsed ? "توسيع المشغل" : "تصغير المشغل";
}
audio.addEventListener("loadedmetadata", () => {
  if (pendingAudioTime !== null) {
    audio.currentTime = Math.min(pendingAudioTime, audio.duration);
    pendingAudioTime = null;
  }
  audio.playbackRate = Number(audioSpeed.value);
  refreshAudio();
});
audio.addEventListener("timeupdate", () => {
  refreshAudio(true);
  if (Date.now() - lastAudioSave >= 1000) saveAudio();
});
for (const event of ["play", "pause", "seeked", "ended"]) {
  audio.addEventListener(event, () => {
    if (event === "play") {
      clearInterval(wordTicker);
      wordTicker = setInterval(syncWordHighlight, 100);
    } else if (event === "pause" || event === "ended") {
      clearInterval(wordTicker);
      wordTicker = null;
    }
    refreshAudio(true);
    saveAudio();
  });
}
audio.addEventListener("error", () => {
  audioError.textContent = "تعذّر تحميل التسجيل. تأكد من وجود ملف الصوت.";
  audioError.hidden = false;
  refreshAudio();
});
audioPlay.addEventListener("click", () => {
  if (audio.paused) playAudio();
  else audio.pause();
});
audioTrackSelect.addEventListener("change", () => {
  const wasPlaying = !audio.paused;
  setAudioPosition(audioTrackSelect.value, 0);
  if (wasPlaying) playAudio();
});
audioSpeed.addEventListener("change", () => {
  audio.playbackRate = Number(audioSpeed.value);
  saveAudio();
});
audioSeek.addEventListener("input", () => setAudioPosition(audioTrack.id, Number(audioSeek.value)));
$("#audio-back").addEventListener("click", () => setAudioPosition(audioTrack.id, audioPosition() - 10));
$("#audio-forward").addEventListener("click", () => setAudioPosition(audioTrack.id, audioPosition() + 10));
audioFollow.addEventListener("change", () => {
  followedCue = null;
  renderAudioLink();
  refreshAudio(true);
  saveAudio();
});
audioCollapse.addEventListener("click", () => {
  setAudioCollapsed(!$("#audio-details").hidden);
  saveAudio();
});
for (const link of [audioChip, audioOpenSection]) {
  link.addEventListener("click", event => {
    if (!activeCue || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showAudioSection(activeCue.sectionId);
  });
}
window.addEventListener("scroll", saveStudyScroll, {passive: true});
window.addEventListener("beforeunload", flushProgress);
window.addEventListener("pagehide", () => {
  flushProgress();
  examEnds = null;
});
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    resumeTimer();
    updateTimer();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushProgress();
});
function restoreAudio() {
  if (!audioTracks.length) return;
  const {trackId, currentTime, playbackRate, autoFollow, collapsed} = state.audio;
  audioSpeed.value = String(playbackRate);
  audio.playbackRate = playbackRate;
  audioFollow.checked = autoFollow;
  setAudioCollapsed(collapsed);
  const validTrackId = trackId && trackById.has(trackId) ? trackId : audioTracks[0].id;
  setAudioPosition(validTrackId, validTrackId === trackId ? currentTime : 0);
}
restoreAudio();
dock.hidden = !audioTracks.length;
new ResizeObserver(() =>
  document.documentElement.style.setProperty("--audio-dock-height", Math.ceil(dock.getBoundingClientRect().height) + "px")
).observe(dock);
document.querySelectorAll(".tabs a").forEach(tab => tab.insertAdjacentHTML("afterbegin",icon(tab.dataset.tab)));
document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const destination = event.target.closest('a[href^="#"]')?.getAttribute("href");
  if (!destination || !viewNames.includes(destination.slice(1).split("/")[0])) return;
  if (event.target.closest("#illustrate-link")) state.syllabusMode = "illustrate";
  event.preventDefault();
  navigate(destination);
});
window.addEventListener("hashchange", () => route());
const navObserver = new ResizeObserver(([entry]) =>
  document.documentElement.style.setProperty("--nav-height",Math.ceil(entry.target.getBoundingClientRect().height) + "px"));
navObserver.observe($(".nav-band"));
applyTheme();
refreshProgress();
history.scrollRestoration = "manual";
resumeTimer();
route(false);
updateTimer();
setInterval(updateTimer,250);
})();
