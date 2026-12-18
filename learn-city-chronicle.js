(()=>{
 const panels=[...document.querySelectorAll('article[id],section[id]')];
 const links=[...document.querySelectorAll('nav a[href^="#"]')];
 if(!panels.length||!links.length)return;
 const motion={letter:'motion-fade',stories:'motion-rise',results:'motion-flip',systems:'motion-slide',books:'motion-zoom',dates:'motion-soft',quiz:'motion-festive'};
 const names=links.map(a=>a.textContent.trim());
 document.documentElement.classList.add('js-magazine');
 let current=0;
 const progress=document.querySelector('.magazine-progress span');
 function show(index,updateHash=true){
  index=Math.max(0,Math.min(panels.length-1,index));
  panels.forEach((panel,i)=>{panel.classList.remove('is-active',...Object.values(motion));panel.setAttribute('aria-hidden',String(i!==index));if(i===index){panel.classList.add('is-active',motion[panel.id]||'motion-fade');panel.removeAttribute('aria-hidden')}});
  links.forEach((link,i)=>{if(i===index)link.setAttribute('aria-current','true');else link.removeAttribute('aria-current')});
  current=index;
  if(progress)progress.style.width=((index+1)/panels.length*100)+'%';
  document.querySelectorAll('.magazine-controls').forEach(bar=>{bar.querySelector('[data-prev]').disabled=index===0;bar.querySelector('[data-next]').disabled=index===panels.length-1;bar.querySelector('[data-count]').textContent=(index+1)+' / '+panels.length})
  if(updateHash)history.replaceState(null,'','#'+panels[index].id);
  window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }
 links.forEach((link,i)=>link.addEventListener('click',e=>{e.preventDefault();show(i)}));
 const bar=document.createElement('div');bar.className='magazine-controls';bar.innerHTML='<button type="button" data-prev aria-label="Previous section">← Previous</button><span data-count aria-live="polite"></span><button type="button" data-next aria-label="Next section">Next →</button>';
 panels.forEach((panel,i)=>{const controls=bar.cloneNode(true);controls.querySelector('[data-prev]').addEventListener('click',()=>show(current-1));controls.querySelector('[data-next]').addEventListener('click',()=>show(current+1));panel.appendChild(controls)});
 function initial(){const id=location.hash.slice(1);const idx=panels.findIndex(p=>p.id===id);show(idx>=0?idx:0,false)}
 initial();
 let x0=0,y0=0;document.addEventListener('touchstart',e=>{if(e.touches.length===1){x0=e.touches[0].clientX;y0=e.touches[0].clientY}},{passive:true});document.addEventListener('touchend',e=>{if(!x0)return;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;if(Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*1.4)show(current+(dx<0?1:-1));x0=0;y0=0},{passive:true});
 const quiz=document.querySelector('#nativity-quiz');
 if(quiz){
  const questions=[...quiz.querySelectorAll('.quiz-question')];
  const result=document.querySelector('#quiz-result');
  const counter=document.querySelector('#quiz-counter');
  const fill=document.querySelector('#quiz-progress-fill');
  let step=0,score=0,locked=false,advanceTimer=null;
  function setQuestion(n){
   step=n;
   questions.forEach((q,i)=>{q.classList.toggle('is-current',i===n);q.setAttribute('aria-hidden',String(i!==n))});
   if(counter)counter.textContent=n<questions.length?'Question '+(n+1)+' of '+questions.length:'All done!';
   if(fill)fill.style.width=Math.min(100,n/questions.length*100)+'%';
  }
  function openGift(){
   setQuestion(questions.length);
   if(fill)fill.style.width='100%';
   result.classList.add('is-visible','gift-result');
   window.setTimeout(()=>result.classList.add('is-open'),120);
   result.querySelector('.gift-title').textContent=score===3?'Congratulations!':'Try again!';
   result.querySelector('.gift-message').textContent=score+' out of 3 correct. '+(score===3?'You know the Nativity story beautifully.':'Open the answers below, then play again to improve your score.');
  }
  function chooseAnswer(question,selected){
   if(locked||!selected||selected.disabled)return;
   locked=true;
   const correct=selected.value===question.dataset.answer;
   if(correct)score++;
   question.dataset.correct=String(correct);
   question.querySelectorAll('input[type=radio]').forEach(input=>{
    input.disabled=true;
    const label=input.closest('.quiz-choice');
    if(input.value===question.dataset.answer)label.classList.add('is-right');
    if(input===selected&&!correct)label.classList.add('is-wrong');
   });
   question.querySelector('.quiz-feedback').classList.add('is-visible');
   question.querySelector('.quiz-next-prompt').classList.add('is-visible');
   const nextButton=question.querySelector('.quiz-step-next');
   if(nextButton)nextButton.classList.add('is-visible');
   advanceTimer=window.setTimeout(()=>advance(question),1300);
  }
  function advance(question){
   if(advanceTimer){window.clearTimeout(advanceTimer);advanceTimer=null}
   const index=questions.indexOf(question);
   locked=false;
   if(index<questions.length-1)setQuestion(index+1);else openGift();
  }
  questions.forEach(question=>{
   question.querySelectorAll('input[type=radio]').forEach(input=>input.addEventListener('change',()=>chooseAnswer(question,input)));
   const next=question.querySelector('.quiz-step-next');
   if(next)next.addEventListener('click',()=>advance(question));
  });
  quiz.querySelector('.quiz-reveal').addEventListener('click',()=>{
   questions.forEach(q=>{const right=q.querySelector('input[value="'+q.dataset.answer+'"]');right.closest('.quiz-choice').classList.add('is-right');q.querySelector('.quiz-feedback').classList.add('is-visible')});
   result.querySelector('.gift-message').textContent='The correct answers are highlighted above, with a short clue for each one.';
  });
  quiz.querySelector('.quiz-reset').addEventListener('click',()=>{
   if(advanceTimer)window.clearTimeout(advanceTimer);
   advanceTimer=null;score=0;locked=false;
   questions.forEach(q=>{q.removeAttribute('data-correct');q.querySelectorAll('input').forEach(input=>{input.disabled=false;input.checked=false;input.closest('.quiz-choice').classList.remove('is-right','is-wrong')});q.querySelector('.quiz-feedback').classList.remove('is-visible');q.querySelector('.quiz-next-prompt').classList.remove('is-visible');const next=q.querySelector('.quiz-step-next');if(next)next.classList.remove('is-visible')});
   result.classList.remove('is-visible','is-open','gift-result');setQuestion(0);
  });
  setQuestion(0);
 }
 const ornaments=['<svg viewBox="0 0 48 48"><path d="M24 4v7" stroke="#49606d" stroke-width="2"/><path d="M19 12h10l4 5v17a9 9 0 0 1-18 0V17z" fill="#d94f59"/><path d="M16 24h17" stroke="#fff" stroke-width="4"/><path d="M16 31l17-8" stroke="#f2a900" stroke-width="3"/></svg>','<svg viewBox="0 0 48 48"><path d="M24 4l5 14 14-5-9 12 10 8-14 1-2 12-7-11-12 5 6-13-11-6 14-1z" fill="#f2a900"/><circle cx="7" cy="8" r="2" fill="#d94f59"/><circle cx="41" cy="7" r="2" fill="#16856a"/></svg>','<svg viewBox="0 0 48 48"><path d="M24 5L12 22h8L9 36h30L28 22h8z" fill="#16856a"/><path d="M24 5l4 6-4 5-4-5z" fill="#f2a900"/><rect x="21" y="36" width="6" height="8" rx="1" fill="#d58c55"/></svg>','<svg viewBox="0 0 48 48"><path d="M4 14c9 0 9 9 18 9s9-9 18-9" fill="none" stroke="#49606d" stroke-width="2"/><path d="M6 21h6l2 7v5a5 5 0 0 1-10 0v-5z" fill="#d94f59"/><path d="M25 23h6l2 7v4a5 5 0 0 1-10 0v-4z" fill="#f2a900"/><circle cx="9" cy="34" r="1.4" fill="#fff"/><circle cx="28" cy="34" r="1.4" fill="#fff"/></svg>','<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="16" fill="#d94f59"/><circle cx="24" cy="24" r="10" fill="#fff"/><circle cx="24" cy="24" r="6" fill="#16856a"/><circle cx="24" cy="24" r="3" fill="#f2a900"/></svg>','<svg viewBox="0 0 48 48"><path d="M24 5v38M8 14l32 20M40 14L8 34M16 8l8 8 8-8M16 40l8-8 8 8" fill="none" stroke="#1454a1" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="5" r="3" fill="#d94f59"/><circle cx="8" cy="14" r="3" fill="#f2a900"/><circle cx="40" cy="14" r="3" fill="#16856a"/></svg>'];
 panels.forEach((panel,i)=>{const h=panel.querySelector('h2');if(h&&!h.querySelector('.ornament-mark')){const m=document.createElement('span');m.className='ornament-mark';m.setAttribute('aria-hidden','true');m.innerHTML=ornaments[i%ornaments.length];h.appendChild(m)}});
 window.addEventListener('hashchange',()=>{const idx=panels.findIndex(p=>p.id===location.hash.slice(1));if(idx>=0&&idx!==current)show(idx,false)});
 document.addEventListener('keydown',e=>{if(e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;if(e.key==='ArrowRight')show(current+1);if(e.key==='ArrowLeft')show(current-1)});
})();
