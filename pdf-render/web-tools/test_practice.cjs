/* Public behavior: away-time, pause/edit, grading history, historical scoring. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../web-src/practice-model.js');require('../web-src/theme-colors.js');
const P=AstraPractice;let checks=0;
function check(name,fn){fn();checks++;console.log('PASS '+name);}
function paperData(unit){
  const html=fs.readFileSync(path.join(__dirname,'../../astraJLPT/papers',unit+'.html'),'utf8');
  return JSON.parse(/<script[^>]*id="page-data"[^>]*>(.*?)<\/script>/s.exec(html)[1]);
}
check('a revised key preserves selected options and regrades only recoverable first choices',()=>{
  const question={id:'q',key:1,binding:'new',previous:{key:2,binding:'old'}};
  const restore=saved=>P.restoreBoundAnswer(saved,'old',question);
  assert.deepEqual(restore({selected:2,firstSelected:1,firstCorrect:false}),{selected:2,firstSelected:1,firstCorrect:true});
  assert.deepEqual(restore({selected:1,firstCorrect:true}),{selected:1,firstSelected:2,firstCorrect:false});
  const unknown=restore({selected:1,firstCorrect:false});
  assert.deepEqual(unknown,{selected:1,firstUnknown:true});
  assert.equal(P.recordFirstFeedback([question],{q:unknown}),false);
  assert.deepEqual(P.restoreBoundAnswer(unknown,'new',question),unknown);
  assert.deepEqual(P.restoreBoundAnswer({selected:2,firstCorrect:true},'new',question),{selected:2,firstUnknown:true});
  assert.deepEqual(P.restoreBoundAnswer({selected:1,firstSelected:2,firstCorrect:true},'new',question),
    {selected:1,firstSelected:2,firstCorrect:false});
  assert.deepEqual(P.progress([question],{q:unknown}),{total:1,answered:1,correct:1,firstCorrect:0,firstTotal:0});
  const sections=[{groups:[{context:[],questions:[question]}]}];
  const result=P.exportPaper('unit','Unit',sections,{q:unknown},true,'full').sections[0].groups[0].questions[0];
  assert.equal(result.result,'unknown');assert.equal(result.user_answer,null);assert.equal(result.current_answer,unknown.selected);
  assert.equal(P.restoreBoundAnswer({selected:1},'unrelated',question),null);
});
check('the two corrected historical questions count once in the linear website score',()=>{
  for(const [unit,id,key,section,total,maximum,expected] of [
    ['N1_12_2009','reading-q008',1,'reading_grammar',59,200,197],
    ['N2_2004','vocab-q044',4,'vocabulary',65,100,98],
  ]){
    const {paper,questions}=paperData(unit);
    const answers=Object.fromEntries(questions.filter(q=>q.id!==id).map(q=>[q.id,{selected:q.key}]));
    const score=()=>P.score(questions,answers,paper).sections.find(s=>s.id===section);
    const blank=score();
    assert.deepEqual([blank.denominator,blank.total,blank.correct,blank.answered,blank.score,blank.weighted],
      [total,total,total-1,total-1,expected,false]);
    assert.equal(questions.find(q=>q.id===id).key,key);
    answers[id]={selected:key};
    assert.equal(score().score,maximum);
  }
});
check('reload and a throttled background clock preserve real elapsed time',()=>{
  const t=new P.Timer(null,6600,1000);t.tick(601000);assert.equal(t.seconds(),6000);
  const reloaded=new P.Timer(JSON.parse(JSON.stringify(t.state)),6600,901000);assert.equal(reloaded.seconds(),5700);
  reloaded.pause(901000);reloaded.tick(1901000);assert.equal(reloaded.seconds(),5700);
  reloaded.resume(1901000);reloaded.tick(1961000);assert.equal(reloaded.seconds(),5640);
});
check('Real time follows manual pause through completion, unclick, reset and current-time edits',()=>{
  const t=new P.Timer(null,6600,0);
  t.pause(10000);t.setFrozen(true,20000);t.resume(30000);t.tick(40000);
  assert.deepEqual([t.state.elapsed,t.state.realElapsed],[10000,10000]);
  t.setFrozen(false,40000);t.resume(40000);t.setFrozen(true,50000);
  t.pause(55000);t.tick(60000,'up'); // The frozen pause control cannot stop review time.
  assert.deepEqual([t.state.elapsed,t.state.realElapsed],[20000,30000]);
  t.setFrozen(false,60000);t.tick(65000);
  assert.deepEqual([t.state.elapsed,t.state.realElapsed],[25000,35000]);
  t.setFrozen(true,65000);t.setLimit(100,65000);t.setCurrent(90,65000);
  t.tick(68000,'down');
  assert.deepEqual([t.state.elapsed,t.state.realElapsed,t.seconds()],[90000,93000,10]);
  t.setCurrent(80,68000);t.tick(69000);
  assert.deepEqual([t.state.elapsed,t.state.realElapsed],[20000,21000]);
  t.reset(69000);t.tick(71000);
  assert.deepEqual([t.state.elapsed,t.state.realElapsed],[0,2000]);
});
check('v1-compatible saves retain overtime and the manual choice while frozen',()=>{
  const saved={version:1,limit:10000,elapsed:15000,startedAt:23000,running:false,expired:true,
    wallStartedAt:35000,manualRunning:true,direction:'down'};
  const restored=new P.Timer(saved,10,40000,'down',false,12000);
  assert.equal(restored.state.elapsed,20000);assert.equal(restored.advancing,true);
  for(const manualRunning of [true,false]){
    const reopened=new P.Timer({...saved,frozen:true,manualRunning},10,70000,'down',true,12000);
    assert.equal(reopened.state.elapsed,15000);reopened.setFrozen(false,70000);assert.equal(reopened.advancing,manualRunning);
  }
});
check('in-place timer records restore the same pause, overtime, and frozen state as current records',()=>{
  const timer=new P.Timer(null,10,1000);
  function roundTrip(now,offset=0){
    const saved=timer.legacyRecord(offset);
    assert.equal(saved.version,1);
    const read=record=>new P.Timer(record,10,now,'down',timer.state.frozen,offset).state;
    assert.deepEqual(read(saved),read(timer.state));
    return saved;
  }
  assert.equal(roundTrip(21000).running,true); // Countdown passes its limit while the page is closed.
  const offsetClock=roundTrip(21000,500);
  assert.equal(offsetClock.wallStartedAt,1000);assert.equal(offsetClock.startedAt,500);
  timer.pause(5000);assert.equal(roundTrip(21000,54000).running,false);
  timer.resume(6000);timer.setFrozen(true,8000);
  const frozen=roundTrip(21000,1000);
  assert.equal(frozen.running,false);assert.equal(frozen.manualRunning,true);
  assert.equal(frozen.startedAt,7000);assert.equal(frozen.wallStartedAt,8000);
  timer.setFrozen(false,22000);timer.tick(30000);
  const overtime=roundTrip(32000);assert.equal(overtime.expired,true);assert.equal(overtime.manualRunning,true);
});
check('previous timers retain elapsed time, historical offsets and completed results',()=>{
  const old={version:1,limit:600000,elapsed:5000,startedAt:1000,running:true,direction:'down'};
  const migrated=new P.Timer(old,600,91000,'down',false,80000);
  assert.deepEqual([migrated.state.elapsed,migrated.state.realElapsed],[15000,15000]);
  const complete=new P.Timer(old,600,990000,'down',true);
  complete.tick(1000000);assert.equal(complete.state.elapsed,5000);
  assert.equal(complete.state.realElapsed,null);
  complete.setFrozen(false,1001000);complete.tick(1003000);assert.equal(complete.state.elapsed,7000);
  const reopened=new P.Timer(complete.legacyRecord(),600,1100000);
  assert.equal(reopened.state.realElapsed,null);
  reopened.setCurrent(540,1100000);assert.equal(reopened.state.realElapsed,60000);
  complete.reset(1004000);assert.equal(complete.state.realElapsed,0);
  const expired=new P.Timer({...old,expired:true,running:false,elapsed:600000},600,1000000);
  expired.tick(1010000);assert.equal(expired.state.elapsed,610000);
  const paused=new P.Timer({...old,direction:'up',expired:true,running:false,elapsed:610000},600,1000000,'up');
  paused.tick(1010000);assert.equal(paused.state.elapsed,610000);
});
check('direction preserves elapsed time; count-up is unrestricted',()=>{
  const t=new P.Timer(null,600,1000);t.tick(61000,'up');assert.equal(t.seconds(),60);
  t.tick(601000,'up');assert.equal(t.seconds(),600);assert.equal(t.expired,false);
  t.tick(661000,'up');assert.equal(t.seconds(),660);assert.equal(t.state.running,true);
  t.tick(661000,'down');assert.equal(t.seconds(),0);assert.equal(t.expired,true);
  t.tick(661000,'up');assert.equal(t.seconds(),660);
});
check('countdown expires once and cannot become negative',()=>{
  const t=new P.Timer(null,60,1000);t.tick(120000);assert.equal(t.seconds(),0);
  assert.equal(t.expired,true);assert.equal(t.advancing,true);assert.equal(t.state.elapsed,119000);
  t.state.notified=true;t.tick(900000);assert.equal(t.state.notified,true);assert.equal(t.state.elapsed,899000);
});
check('time limit and current time can both be raised or shortened',()=>{
  const t=new P.Timer(null,600,1000);t.pause(61000);
  t.setLimit(1200,61000);assert.equal(t.seconds(),1140);
  t.setCurrent(1800,61000);assert.equal(t.seconds(),1800);assert.equal(t.state.limit,1800000);
  t.setCurrent(30,61000);assert.equal(t.seconds(),30);
  t.reset(61000);assert.equal(t.seconds(),1800);assert.equal(t.state.running,false);
  t.tick(61000,'up');t.reset(61000);assert.equal(t.seconds(),0);
});
check('time parsing rejects ambiguous/invalid fields without restricting exam extensions',()=>{
  assert.equal(P.parse('12:34:56'),45296);assert.equal(P.format(45296),'12:34:56');
  for(const value of ['-1:00:00','1:60:00','1:00:60','1:2:3','Infinity'])assert.equal(P.parse(value),null);
});
const q=[{id:'v',domain:'vocab',key:1},{id:'g',domain:'grammar',key:2},{id:'r',domain:'reading',key:3}];
check('current correctness falls after a wrong revision while answered and first try remain stable',()=>{
  const answers={v:P.answer(undefined,1,1,true),g:P.answer(undefined,2,2,true)};
  assert.deepEqual(P.progress(q,answers),{total:3,answered:2,correct:2,firstCorrect:2,firstTotal:2});
  answers.v=P.answer(answers.v,2,1,true);
  assert.deepEqual(P.progress(q,answers),{total:3,answered:2,correct:1,firstCorrect:2,firstTotal:2});
  assert.equal(P.score(q,answers,{level:'N1'}).correct,1);
});
check('hidden revisions count only when feedback is first shown',()=>{
  const answers={v:P.answer(undefined,2,1,false)};
  answers.v=P.answer(answers.v,1,1,false);
  assert.equal(P.progress(q,answers).firstTotal,0);
  assert.equal(P.recordFirstFeedback(q,answers),true);
  assert.equal(answers.v.firstCorrect,true);
  answers.v=P.answer(answers.v,2,1,false);
  assert.equal(P.recordFirstFeedback(q,answers),false);
  assert.equal(answers.v.firstCorrect,true);
  assert.equal(P.progress(q,answers).correct,0);
});
check('feedback for a wrong answer stays a failed first try after hidden or visible corrections',()=>{
  const answers={v:P.answer(undefined,2,1,false)};
  P.recordFirstFeedback(q,answers);
  answers.v=P.answer(answers.v,1,1,true);
  const counts=P.progress(q,answers);
  assert.equal(counts.correct,1);assert.equal(counts.firstCorrect,0);assert.equal(counts.firstTotal,1);
});
check('reload preserves both pending answers and frozen first results',()=>{
  const answers={v:P.answer(undefined,2,1,false),g:P.answer(undefined,1,2,true)};
  const loaded=Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(answers))).map(([id,a])=>[id,P.restoreAnswer(a)]));
  loaded.v=P.answer(loaded.v,1,1,false);loaded.g=P.answer(loaded.g,2,2,false);
  assert.equal(P.recordFirstFeedback(q,loaded),true);
  assert.equal(loaded.v.firstCorrect,true);assert.equal(loaded.g.firstCorrect,false);
  const snapshot=JSON.stringify(loaded);
  assert.equal(P.recordFirstFeedback(q,loaded),false);assert.equal(JSON.stringify(loaded),snapshot);
});
check('saved first-try booleans survive restoration and later corrections',()=>{
  for(const result of [true,false]){
    const saved={selected:1,firstCorrect:result,completed:true,attempts:2};
    const answers={v:P.restoreAnswer(saved)};
    assert.equal(answers.v.selected,1);assert.equal(P.recordFirstFeedback(q,answers),false);
    answers.v=P.answer(answers.v,2,1,true);answers.v=P.answer(answers.v,1,1,true);
    assert.deepEqual(P.progress(q,answers),{total:3,answered:1,correct:1,firstCorrect:Number(result),firstTotal:1});
    assert.deepEqual(P.restoreAnswer(JSON.parse(JSON.stringify(answers.v))),{selected:1,firstCorrect:result});
  }
});
check('missing or null first results remain pending until feedback appears',()=>{
  for(const saved of [{selected:1},{selected:1,firstCorrect:null},{selected:1,firstFeedbackVersion:1}]){
    const answers={v:P.restoreAnswer(saved)};
    assert.deepEqual(answers.v,{selected:1});
    assert.equal(P.progress(q,answers).firstTotal,0);
    assert.equal(P.recordFirstFeedback(q,answers),true);
    assert.deepEqual(answers.v,{selected:1,firstCorrect:true,firstSelected:1});
  }
});
check('invalid selections do not enter progress or first try',()=>{
  const answers={v:P.answer(undefined,1,1,false),g:P.answer(undefined,5,2,false)};
  P.recordFirstFeedback(q,answers);
  assert.deepEqual(P.progress(q,answers),{total:3,answered:1,correct:1,firstCorrect:1,firstTotal:1});
  assert.equal(Object.hasOwn(answers.g,'firstCorrect'),false);
});
check('modern scores use the current selection for each question',()=>{
  const score=P.score(q,{v:{selected:1},g:{selected:1,completed:true},r:{selected:3}},{level:'N1',generation:'modern-2010'});
  assert.equal(score.total,90);assert.equal(score.questions,3);
  assert.equal(P.score(q,{v:{selected:1},r:{selected:3}},{level:'N4',generation:'modern-2010'}).total,80);
});
check('reference letters use the raw 34 and 67 percent boundaries within each modern subject',()=>{
  const questions=Array.from({length:100},(_,id)=>({id,domain:'vocab',key:1}));
  for(const [count,letter] of [[0,'C'],[33,'C'],[34,'B'],[66,'B'],[67,'A'],[100,'A']]){
    const answers=Object.fromEntries(questions.slice(0,count).map(q=>[q.id,{selected:1}]));
    const score=P.score(questions,answers,{level:'N3'});
    assert.deepEqual(score.letters,['語彙 '+letter,'文法 —']);
  }
  assert.deepEqual(P.score(q,{v:{selected:1}},{level:'N5'}).letters,['語彙 A','文法 C','読解 C']);
  assert.deepEqual(P.score(q,{}, {generation:'historical-1991-2009',level:'3級'}).letters,[]);
});
check('clipboard uses one shared passage and preserves the meaning of old first-try records',()=>{
  const context=[{id:'passage',type:'passage',content:'日本語'}];
  const sections=[{id:'s',instructions:'読んでください。',groups:[{context,questions:q}]}];
  const answers={v:{selected:1,firstCorrect:false,firstSelected:2},
                 g:{selected:2,firstCorrect:false},r:{selected:1,firstCorrect:true}};
  const group=(firstTry,scope)=>P.exportPaper('unit','Unit',sections,answers,firstTry,scope).sections[0].groups[0];
  const misses=group(true,'wrong');
  assert.deepEqual(misses.context,context);
  assert.deepEqual(misses.questions.map(q=>[q.id,q.user_answer,q.current_answer,q.key,q.result]),[['v',2,1,1,'wrong'],['g',null,2,2,'wrong']]);
  assert.match(misses.questions[1].answer_note,/not recorded/);
  assert.deepEqual([group(true,'full').questions[2].user_answer,group(true,'full').questions[2].current_answer],[3,1]);
  assert.deepEqual(group(false,'wrong').questions.map(q=>q.id),['r']);
  for(const scope of ['full','wrong']){
    const first=P.exportPaper('unit','Unit',sections,answers,true,scope);
    const snapshot=P.exportPaper('unit','Unit',sections,answers,false,scope);
    assert.deepEqual([first.correct_answers,first.total_questions],[1,3]);
    assert.deepEqual([snapshot.correct_answers,snapshot.total_questions],[2,3]);
  }
  const full=P.exportPaper('unit','Unit',sections,{},false,'full').sections[0].groups[0].questions;
  assert.deepEqual(full.map(q=>q.result),['unanswered','unanswered','unanswered']);
  assert.ok(full.every(q=>q.user_answer===null&&!Object.hasOwn(q,'current_answer')));
  const blanks=P.exportPaper('unit','Unit',sections,{},true,'full').sections[0].groups[0].questions;
  assert.ok(blanks.every(q=>q.user_answer===null&&q.current_answer===null));
});
check('wrong-only totals distinguish perfect, partially answered and blank papers',()=>{
  const sections=q.map(question=>({groups:[{context:[],questions:[question]}]}));
  for(const count of [0,1,3]){
    const answers=Object.fromEntries(q.slice(0,count).map(q=>[q.id,P.answer(null,q.key,q.key,true)]));
    for(const firstTry of [true,false]){
      const payload=P.exportPaper('unit','Unit',sections,answers,firstTry,'wrong');
      assert.deepEqual(payload,{unit:'unit',title:'Unit',export_scope:'wrong',option_numbering:'1-based',
        answer_basis:firstTry?'first_graded_choice':'grade_now_snapshot',correct_answers:count,total_questions:3,sections:[]});
    }
  }
});
check('missing sections are unavailable; historical estimates keep /100 + /200',()=>{
  const score=P.score(q.slice(0,2),{v:{selected:1}},{level:'1級',generation:'historical-1991-2009'});
  assert.deepEqual(score.sections.map(s=>s.maximum),[100,200]);assert.equal(score.total,100);
  assert.equal(P.score(q.slice(0,1),{}, {level:'N1',generation:'modern-2010'}).sections[1].score,null);
});
check('all verified historical tables cover stable question IDs and reproduce their maximum',()=>{
  const registry=JSON.parse(fs.readFileSync(path.join(__dirname,'../web-src/historical-scoring.json'),'utf8'));
  for(const [unit,profile]of Object.entries(registry.profiles)){
    const data=paperData(unit);
    assert.equal(data.paper.unit,unit);
    const all=Object.fromEntries(data.questions.map(q=>[q.id,{selected:q.key}]));
    const score=P.score(data.questions,all,data.paper);
    for(const [id,section]of Object.entries(profile.sections)){
      assert.equal(Object.values(section.weights).reduce((a,b)=>a+b,0),section.raw_maximum,unit+'/'+id);
      const result=score.sections.find(s=>s.id===id);assert.equal(result.weighted,true,unit+'/'+id);assert.equal(result.score,section.maximum,unit+'/'+id);
    }
  }
});
check('neutral follows reading text, accepts overrides, and shares fill opacity',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../astraJLPT/assets/theme-data.js'),'utf8');
  const data=JSON.parse(source.replace(/^globalThis.AstraThemes = /,'').trim().replace(/;$/,''));
  const theme=data.originals[0],roles=data.colorRoles;
  const a=AstraThemeColors.resolve(theme,'auto',{text:'#123456'},roles,{'cell-fill':25});
  assert.deepEqual(a.neutral,a.text);assert.equal(a['neutral-cell-fill'][3],.25);
  const b=AstraThemeColors.resolve(theme,'auto',{neutral:'#abcdef'},roles);assert.deepEqual(b.neutral,[171,205,239,1]);
});
check('chronological sorting uses month and recommended ordering remains reversible',()=>{
  const rows=[{rank:0,year:2018,month:0},{rank:1,year:2020,month:7},{rank:2,year:2020,month:12},{rank:3,year:2009,month:0}];
  assert.deepEqual([...rows].sort((a,b)=>P.compare(a,b,'newest')).map(r=>r.rank),[2,1,0,3]);
  assert.deepEqual([...rows].sort((a,b)=>P.compare(a,b,'oldest')).map(r=>r.rank),[3,0,1,2]);
});
console.log(JSON.stringify({status:'pass',checks}));
