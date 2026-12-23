// What ran before, for every model (read_tasks: lib/tasks.js), the same in the app and the terminal: when a turn starts
// with the tool at hand, and what a model that can't call tools gets instead. So does a model on this PC: asked what the
// build printed, small ones run the build again instead of reading it (tried with qwen2.5:3b and qwen3.5:4b).

// "What did the build print?", "show me the earlier commands", "how did the background task go?", in the app's ten
// languages. (public/toolrepair.js loads the tool for these words.)
const W = '(?<![\\p{L}\\p{N}])'; const E = '(?![\\p{L}\\p{N}])';
const PAST_TASKS = new RegExp([
  // English
  `${W}(?:previous|earlier|past|last|finished|recent) (?:background )?(?:commands?|tasks?|builds?|test runs?|runs?|outputs?|logs?)${E}`, // (not "my last job")
  `${W}(?:output|log|result|exit code)s? (?:of|from) (?:the |that |your |my |a |an |this )?(?:[\\w.:-]+ ){0,3}?(?:commands?|tasks?|builds?|tests?|runs?|servers?|scripts?|install(?:ation)?)${E}`,
  `${W}what (?:did|was|were|has|have)${E}[^.!?\\n]{0,50}${W}(?:print(?:ed)?|outputs?|ran|run|logged)${E}`,
  `${W}(?:which|what|show|list|all)${E}[^.!?\\n]{0,30}${W}commands?${E}[^.!?\\n]{0,40}${W}(?:ran|run|used|so far|earlier|before|already|finished|done)${E}`,
  `${W}(?:what|which|show|list|see|read|check|did|is|are|has|have|how|my|those)${E}[^.!?\\n]{0,40}${W}background (?:tasks?|jobs?)${E}`,
  `${W}(?:command|terminal|task) history${E}|${W}how long did (?:the |that |my |your )?(?:[\\w.:-]+ ){0,2}?(?:commands?|tasks?|builds?|tests?|suites?|scripts?|install(?:ation)?|runs?|jobs?) (?:take|run)${E}`,
  // Indonesian
  `${W}(?:perintah|command|tugas|task|build|tes|test|output|keluaran|log)(?:nya)?${E}[^.!?\\n]{0,30}${W}(?:sebelumnya|tadi|terakhir|kemarin|(?:sudah|udah) (?:selesai|jalan|dijalankan))${E}`,
  `${W}(?:output|keluaran|hasil)(?:nya)? (?:dari )?(?:perintah|command|build|tes|test|tugas|task)${E}|${W}(?:perintah|command) apa (?:aja|saja)${E}|${W}tugas latar(?: belakang)?${E}`,
  // Spanish
  `${W}(?:comandos?|tareas?|compilaci[oó]n|pruebas?|salida) (?:anterior(?:es)?|pasad[oa]s?|terminad[oa]s?|previ[oa]s?)${E}|${W}[uú]ltim[oa]s? (?:comandos?|tareas?|compilaci[oó]n|pruebas?|salida)${E}`,
  `${W}salida de(?:l| la| los| las| un| una)? (?:comando|tarea|compilaci[oó]n|prueba|script)|${W}qu[eé] comandos${E}|${W}tareas? en segundo plano${E}`,
  // Portuguese
  `${W}(?:comandos?|tarefas?|compila[cç][aã]o|testes?|sa[ií]da) (?:anterior(?:es)?|passad[oa]s?|terminad[oa]s?|pr[eé]vi[oa]s?)${E}|${W}[uú]ltim[oa]s? (?:comandos?|tarefas?|compila[cç][aã]o|testes?|sa[ií]da)${E}`,
  `${W}sa[ií]da d(?:o|a|os|as|e) (?:comando|tarefa|compila[cç][aã]o|teste|script)|${W}(?:quais|que) comandos${E}|${W}tarefas? em segundo plano${E}`,
  // French
  `${W}(?:commandes?|t[âa]ches?|compilations?|tests?|sorties?) (?:pr[ée]c[ée]dente?s?|pass[ée]e?s?|termin[ée]e?s?)${E}|${W}derni(?:er|[èe]re)s? (?:commandes?|t[âa]ches?|compilations?|builds?|tests?|sorties?)${E}`,
  `${W}sortie (?:de la |du |des |de l['’])(?:commande|t[âa]che|compilation|build|test|script)|${W}quelles commandes${E}|${W}t[âa]ches? (?:en arri[èe]re-plan|de fond)${E}`,
  // German
  `${W}(?:letzte|vorherige|vorige|fr[üu]here|beendete)[nrsm]? (?:befehle?n?|aufgaben?|builds?|testl[äa]uf\\p{L}*|tests?|ausgaben?)${E}`,
  `${W}ausgaben? (?:des|der|vom|von) (?:\\p{L}+ )?(?:befehle?n?s?|aufgaben?|builds?|tests?|skripte?s?)${E}|${W}welche befehle${E}|${W}hintergrund-?aufgaben?${E}`,
  // Russian
  '(?:предыдущ|прошл|последн|ранн|заверш[её]нн)[а-яё]* (?:команд|задач|сборк|тест|вывод|запуск)|вывод (?:команд|задач|сборк|тест|скрипт)|какие команды|фонов[а-яё]* задач',
  // Chinese, Japanese, Korean (no spaces between words)
  '(?:之前|以前|上次|刚才|先前|上一个|最近|已完成)(?:运行|执行)?过?的?(?:命令|任务|构建|测试|输出|日志)|(?:命令|任务|构建|测试)的?(?:输出|日志|运行结果)|(?:哪些|什么)命令|后台任务',
  '(?:前|以前|さっき|先ほど|最後|直前|これまで|完了した)の?(?:コマンド|タスク|ビルド|テスト|出力|ログ)|(?:コマンド|タスク|ビルド|テスト)の(?:出力|ログ|結果)|(?:どの|どんな|何の)コマンド|バックグラウンド(?:の|・)?タスク',
  '(?:이전|지난|마지막|아까|방금|완료된|끝난) (?:명령|작업|빌드|테스트|출력|로그)|(?:명령어?|작업|빌드|테스트)(?:의)? (?:출력|로그|결과)|(?:어떤|무슨) 명령|백그라운드 작업',
].join('|'), 'iu');
export const asksAboutTasks = (text) => { const t = String(text || ''); return t.length < 1000 && PAST_TASKS.test(t); };

// "Which test failed, and where?", "did it pass?", "what was the error?": how something went, in the same ten languages.
// Words this common only mean what ran here when something did (pastTasksWanted).
const ASKS = new RegExp(['[?？]', `^\\W*(?:${[
  'which|what|whats|what[’\']s|why|how|did|does|is|are|was|were|has|have|any|where|when|show|tell', 'apa|apakah|kenapa|mengapa|mana|yang mana|berapa|gimana|bagaimana|udah|sudah|kok',
  'qu[eé]|cu[aá]l(?:es)?|por qu[eé]|c[oó]mo|cu[aá]nt[oa]s?|d[oó]nde|hay|pas[oó]', 'qual|quais|o que|porque|como|quant[oa]s?|onde|deu|houve|passou', 'quel(?:le)?s?|pourquoi|comment|combien|o[uù]|est-ce|il y a',
  'welche[rsmn]?|was|warum|wieso|wie|wo|ist|sind|hat|haben|gab|gibt|lief|läuft', 'как(?:ой|ая|ие|ое)?|что|почему|сколько|где|был[аои]?|есть|прош[её]л|прошли'].join('|')})${E}`, '什么|哪|为什么|怎么|吗|多少|几个|何|なぜ|どの|どう|どこ|いくつ|(?:か|の)[。\\s]*$|뭐|무엇|왜|어떤|어느|어디|몇|나요|까요'].join('|'), 'iu');
const FAILED = new RegExp([`${W}(?:fail(?:s|ed|ing|ures?)?|errors?|crash(?:ed|es)?|broke|broken|warnings?|gagal|eror|peringatan|fall(?:[oó]|aron|an?|ad[oa]s?|os?)|advertencias?|falh(?:ou|aram|as?|ando)|erros?|avisos?|[ée]chou[ée]\\p{L}*|[ée]checs?|erreurs?|plant[ée]|avertissements?|fehlgeschlagen\\p{L}*|schlug(?:en)?|fehler\\p{L}*|abgest[üu]rzt|warnung(?:en)?)${E}`,
  'упал[аои]?|упавш|ошибк|провал|предупрежден|失败|报错|错误|崩溃|警告|失敗|エラー|落ちた|クラッシュ|실패|오류|에러|경고'].join('|'), 'iu');
const WENT = new RegExp([`${W}(?:pass(?:es|ed)?|exit(?:ed)? code|outputs?|print(?:s|ed)?|logs?|logged|succeed(?:ed)?|finished|still running|lolos|lulus|berhasil|sukses|keluaran|masih jalan|pas(?:[oó]|aron)|salida|termin[oó]|funcion[oó]|passou|passaram|sa[ií]da|terminou|funcionou|pass[ée]e?s?|sortie|termin[ée]e?s?|r[ée]ussi\\p{L}*|bestanden|durchgelaufen|ausgabe|geklappt|l[äa]uft|fertig)${E}`,
  'прош[её]?л[аи]?|вывод|вывел|завершил|работает ли|通过|输出|日志|完成|成功|通った|通り|出力|ログ|終わ|통과|출력|로그|성공|끝났'].join('|'), 'iu');
export const asksWhatFailed = (text) => FAILED.test(String(text || ''));
export const asksHowItWent = (text) => { const t = String(text || ''); return t.length < 300 && ASKS.test(t) && (FAILED.test(t) || WENT.test(t)); };
// Whether a message is answered by what ran before. ran: something did, in this chat (ranBefore).
export const pastTasksWanted = (text, ran) => asksAboutTasks(text) || (!!ran && asksHowItWent(text));

// Something ran in this chat before the message that is answered now: read_tasks is at hand from the first step. (Only what
// ran before it: the list of tools stays the same for the whole turn, and the model has what this turn printed anyway.)
const RUNS = new Set(['run_command', 'manage_task']);
export function ranBefore(messages) {
  const list = messages || []; const at = list.map((m) => m.role).lastIndexOf('user');
  return list.slice(0, Math.max(0, at)).some((m) => m.role === 'tool' && RUNS.has(m.toolName));
}
// Whether Chat mode, which sends every tool it has with each message, offers it for this one.
export const wantsPastTasks = (messages, words) => asksAboutTasks(words) || ranBefore(messages);

// For a model that can't call tools, or runs on this PC: what the harness found (lib/tasks.js tasksFor), beside the user's
// message, with what to do with it. (Not in the system prompt: a change there makes a local model read the whole chat again.)
export const pastTasksNote = (text) => `[What ran before, looked up by Comedy Harness just now (commands and background tasks, newest first; not typed by the user):\n${text}\n\nThat is what they printed then. Answer a question about it from this text: nothing has to run again for that. If it does not cover the question, say what is missing. Never make up a command or its output.]`;
