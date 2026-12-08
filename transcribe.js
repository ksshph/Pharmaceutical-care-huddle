'use strict';
{
const en=document.documentElement.lang==='en';
const t=(ar,english)=>en?english:ar;
let draft={transcript:'',source:'',date:'',locale:'ar-SA'};
try {
  const pending=sessionStorage.getItem('huddle-language-draft');
  if (pending) draft=JSON.parse(pending);
  sessionStorage.removeItem('huddle-language-draft');
} catch {}
window.addEventListener('huddle-language-change',()=>{
  try { sessionStorage.setItem('huddle-language-draft',JSON.stringify(draft)); } catch {}
});
let audioUrl='';
let filename='';
let candidates=[];
let engine;
const patterns = [
  ['decision', /(?:قرار|للنقاش|الأجندة|أجندة|نحتاج موافقة|يحتاج اعتماد|\bagenda\b|\bdecision\b|\bapproval\b|\bdiscuss\b|\bapprove\b)/iu],
  ['action', /(?:متابعة|إجراء|مطلوب|سيتم|تكليف|يتابع|تحديث|\bfollow[- ]?up\b|\baction(?: item)?\b|\bupdate\b|\bwill\b|\bneeds? to\b|\bto do\b)/iu],
  ['issue', /(?:مشكلة|تعطل|تأخر|نقص|لم يتم|معلق|معلّق|\bissue\b|\bblocked\b|\bmissing\b|\bdelay(?:ed)?\b|\bunresolved\b|\bpending\b)/iu]
];
function extract(input) {
  const snippets=input.split(/\n+|(?<=[.!؟?؛])\s+(?=[^\d])/u).map(value=>value.trim()).filter(Boolean);
  return [...new Set(snippets)].flatMap(quote=>{
    const match=patterns.find(([,pattern])=>pattern.test(quote));
    return match?[{quote,kind:match[0]}]:[];
  });
}
function showCandidates() {
  const bulletin=$('candidateList');
  const pending=candidates.filter(item=>!item.done);
  bulletin.replaceChildren();
  const feedback=$('transcriptStatus');
  feedback.textContent=pending.length?t('المقترحات مقتطفات من النص. راجعي الصياغة والتصنيف قبل الحفظ.','Suggestions quote the transcript. Review wording and classification before saving.'):t('لا توجد مقترحات بانتظار المراجعة. يمكنك اختيار مقتطف من النص وإضافته يدويًا.','No suggestions await review. Select a passage in the transcript to add it manually.');
  for (const suggestion of pending) {
    const row=document.createElement('div');
    row.className='candidate';
    const quote=document.createElement('p');
    quote.dir='auto';
    quote.textContent=suggestion.quote;
    const actions=document.createElement('div');
    actions.className='toolbar';
    const select=document.createElement('select');
    select.setAttribute('aria-label',t('اختر بندًا لتحديثه','Choose an item to update'));
    select.innerHTML='<option value="">'+t('اختياري: اختاري بندًا حاليًا','Optional: select an existing item')+'</option>'+items.map(item=>'<option value="'+escapeHtml(item.id)+'">'+escapeHtml(item.title)+'</option>').join('');
    function addButton(label, callback) {
      const button=document.createElement('button');
      button.type='button';
      button.className='button';
      button.textContent=label;
      button.onclick=callback;
      actions.append(button);
      return button;
    }
    addButton(t('مراجعة كبند جديد','Review as new item'),()=>review(suggestion));
    const update=addButton(t('مراجعة كتحديث','Review as update'),()=>{
      const item=items.find(item=>item.id===select.value);
      if (item) review(suggestion,item);
    });
    update.disabled=true;
    select.onchange=()=>{update.disabled=!select.value;};
    addButton(t('استبعاد','Dismiss'),()=>{suggestion.done=true;showCandidates();});
    row.append(quote,select,actions);
    bulletin.append(row);
  }
}
function review(suggestion,item) {
  if (!openEditor(item)) return;
  const fields=form.elements;
  fields.updateType.value='huddle';
  fields.sourceType.value='minutes';
  fields.source.value=(draft.source || filename || t('تفريغ الاجتماع','Meeting transcript')).slice(0,300);
  fields.sourceDate.value=draft.date;
  fields.note.value=suggestion.quote.slice(0,3000);
  if (!item) {
    fields.title.value=suggestion.quote.slice(0,180);
    fields.details.value=suggestion.quote.slice(0,6000);
    fields.kind.value=suggestion.kind;
  }
  const editor=$('editor');
  editor.addEventListener('close',()=>{
    if ($('message').textContent===t('تم حفظ البند.','Item saved.')) {
      suggestion.done=true;
      if ($('candidateList')) showCandidates();
    }
  },{once:true});
  msg('');
}
function setup() {
  $('view').innerHTML='<section class="panel"><div class="section-head"><h2>'+t('التسجيل أو نص الاجتماع','Recording or meeting transcript')+'</h2></div><div class="transcribe-body">'+
    '<div class="transcript-grid"><label>'+t('مرجع الاجتماع','Meeting reference')+'<input id="transcriptSource" maxlength="300"></label><label>'+t('تاريخ الاجتماع','Meeting date')+'<input id="transcriptDate" type="date"></label></div>'+
    '<div class="transcript-grid"><label>'+t('ملف التسجيل الصوتي','Audio recording')+'<input id="meetingAudio" type="file" accept="audio/*,video/mp4,video/webm"></label><label>'+t('لغة التسجيل','Recording language')+'<select id="speechLanguage"><option value="ar-SA">العربية</option><option value="en-US">English</option></select></label></div>'+
    '<audio id="audioPlayer" controls hidden></audio><div class="toolbar"><button class="button" id="speechStart" disabled>'+t('تفريغ التسجيل على الجهاز','Transcribe recording on device')+'</button><button class="button" id="speechStop" hidden>'+t('إيقاف التفريغ','Stop transcription')+'</button></div><p id="audioStatus" role="status">'+t('يتطلب تفريغ التسجيل متصفحًا يدعم التعرّف المحلي وحزمة اللغة. يمكنك لصق النص مباشرة.','Recording transcription requires browser support for on-device speech recognition and an installed language pack. You can paste a transcript directly.')+'</p>'+
    '<label>'+t('نص الاجتماع','Meeting transcript')+'<textarea id="meetingTranscript" dir="auto" rows="9"></textarea></label><div class="toolbar"><button id="suggest" class="button primary">'+t('اقتراح التحديثات والأجندة','Suggest updates and agenda')+'</button><button id="manualQuote" class="button">'+t('مراجعة النص المحدد','Review selected text')+'</button></div>'+
    '<p id="transcriptStatus" role="status"></p><div id="candidateList"></div></div></section>';
  for (const [id,key] of [['meetingTranscript','transcript'],['transcriptSource','source'],['transcriptDate','date'],['speechLanguage','locale']]) {
    $(id).value=draft[key];
    $(id).oninput=()=>{draft[key]=$(id).value;};
  }
  if (audioUrl) attachAudio();
  $('meetingAudio').onchange=()=>{
    const file=$('meetingAudio').files[0];
    if (!file) return;
    if (engine) engine.abort();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl=URL.createObjectURL(file);
    filename=file.name;
    attachAudio();
  };
  $('speechStart').onclick=transcribeAudio;
  $('speechStop').onclick=()=>engine?.stop();
  $('suggest').onclick=()=>{
    candidates=extract(draft.transcript).map(item=>{
      return candidates.find(previous=>previous.quote===item.quote) || item;
    });
    showCandidates();
  };
  $('manualQuote').onclick=()=>{
    const input=$('meetingTranscript');
    const quote=input.value.slice(input.selectionStart,input.selectionEnd).trim();
    if (quote) review({quote,kind:'action'});
    else $('transcriptStatus').textContent=t('حددي مقتطفًا من النص أولًا.','Select a passage in the transcript first.');
  };
  if(candidates.length) showCandidates();
}
function attachAudio() {
  const player=$('audioPlayer');
  player.src=audioUrl;
  player.hidden=false;
  $('speechStart').disabled=false;
}
async function transcribeAudio() {
  const speech=window.SpeechRecognition;
  const player=$('audioPlayer');
  const feedback=$('audioStatus');
  const start=$('speechStart');
  const stop=$('speechStop');
  const unsupported=t('التفريغ المحلي غير متاح لهذا التسجيل أو اللغة في المتصفح الحالي. الصقي نص الاجتماع للمتابعة.','On-device transcription is unavailable for this recording or language in this browser. Paste the transcript to continue.');
  start.disabled=true;
  let stream;
  let completed=false;
  let failed=false;
  let heard=false;
  function cleanup() {
    if (completed) return;
    completed=true;
    player.pause();
    stream?.getTracks().forEach(track=>track.stop());
    engine=undefined;
    stop.hidden=true;
    start.disabled=false;
  }
  try {
    if (!speech?.available || !player.captureStream || !('processLocally' in speech.prototype)) throw new Error();
    const language=draft.locale;
    if (await speech.available({langs:[language],processLocally:true})!=='available') throw new Error();
    if (!player.isConnected) throw new Error();
    player.currentTime=0;
    stream=player.captureStream();
    await player.play();
    const [track]=stream.getAudioTracks();
    if (!track || !player.isConnected) throw new Error();
    const recognition=new speech();
    engine=recognition;
    recognition.processLocally=true;
    recognition.lang=language;
    recognition.continuous=true;
    recognition.onresult=event=>{
      for(let i=event.resultIndex;i<event.results.length;i++) {
        if (!event.results[i].isFinal) continue;
        heard=true;
        draft.transcript=[draft.transcript,event.results[i][0].transcript.trim()].filter(Boolean).join('\n');
      }
      if ($('meetingTranscript')) $('meetingTranscript').value=draft.transcript;
    };
    recognition.onerror=()=>{failed=true;feedback.textContent=unsupported;};
    recognition.onend=()=>{
      if (!failed) feedback.textContent=heard?t('راجعي النص الناتج ثم استخرجي المقترحات.','Review the transcript, then generate suggestions.'):unsupported;
      cleanup();
    };
    player.addEventListener('ended',()=>{if(engine===recognition) recognition.stop();},{once:true});
    recognition.start(track);
    feedback.textContent=t('جارٍ تفريغ التسجيل. اتركي هذه الصفحة مفتوحة.','Transcribing the recording. Keep this page open.');
    stop.hidden=false;
  } catch {
    feedback.textContent=unsupported;
    cleanup();
  }
}
window.addEventListener('huddle-transcribe',setup);
document.addEventListener('click',event=>{
  if (engine && event.target.closest('[data-page]')?.dataset.page && page!=='transcribe') engine.abort();
});
if (page==='transcribe') setup();
}
