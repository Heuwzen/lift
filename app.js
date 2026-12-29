/* Lift. Preserve the existing daily data, session records and rest timer across upgrades.
   The current workout is keyed by gym date and session, even when viewing another day. */
(function () {
  'use strict';
  var L = window.LiftLogic;
  var $ = function (id) { return document.getElementById(id); };
  var K = { data: 'lift.data', sess: 'lift.sessions', timer: 'lift.timer', day: 'lift.day' };
  function rd(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(id) { return '<svg class="i"><use href="#' + id + '"/></svg>'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }


  var C = rd(K.data);                 // content
  var S = rd(K.sess) || {};           // sessions on this phone, by "date|session"
  var T = rd(K.timer);                // {end, total}
  var view = { tab: 'today', day: L.todayKey() };
  /* A day he picked in the week strip holds until the gym day ends, even when he locks the phone or switches
     apps and iOS reloads the page (Arda, 13 Dec: picked Pull B, the app jumped back to today on every return). */
  (function () { var p = rd(K.day); if (p && p.on === L.todayKey() && p.day) view.day = p.day; })();
  function pickDay(k) { view.day = k; wr(K.day, { day: k, on: L.todayKey() }); }
  var manual = null;                  // a set he tapped open: {ex, i}
  var sheet = null;
  var wake = null;                    // screen wake lock while a rest runs (and 60 s after)
  function keepAwake(on) {
    if (!('wakeLock' in navigator)) return;
    if (on && !wake) { wake = 'asking'; navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }, function () { wake = null; }); }
    else if (!on && wake && wake.release) { wake.release(); wake = null; }
  }

  /* ---------- sessions ---------- */
  function today() { return L.todayKey(); }
  function locals() { return Object.keys(S).map(function (k) { return S[k]; }); }
  function sessFor(sKey) { var k = today() + '|' + sKey; return S[k] || { date: today(), s: sKey, ex: {} }; }
  function save(rec) {
    S[rec.date + '|' + rec.s] = rec;
    var keep = L.addDays(today(), -90);
    Object.keys(S).forEach(function (k) { if (S[k].date < keep) delete S[k]; });
    wr(K.sess, S);
  }
  function exList(sKey) { return C.plan.sessions[sKey].ex; }
  function stage() { return L.stageOf(C, view.day); }

  /* An exercise's entry: what he logged, or the prefill from the morning content (kept unsaved until he acts). */
  function entry(rec, sKey, ex, pickedChoice) {
    var e = rec.ex[ex.id];
    if (e && !pickedChoice) return e;
    var card = L.cardFor(C, locals(), sKey, ex, today(), pickedChoice || (e && e.choice));
    var side = L.isSide(ex, card.choice), n = L.setCount(ex, stage());
    var w = card.start == null ? 0 : card.start;
    var sets = [];
    for (var i = 0; i < n; i++) sets.push(side ? { w: w, l: card.reps, rr: card.reps, done: false } : { w: w, r: card.reps, done: false });
    return { choice: card.choice, sets: sets, note: e ? e.note : '', pain: e ? e.pain : false, fresh: true };
  }
  function touch(rec, ex, e) { delete e.fresh; rec.ex[ex.id] = e; return e; }

  function openSet(rec, sKey) {
    var list = exList(sKey);
    if (manual) {
      var active = list.find(function (ex) { return ex.id === manual.ex; });
      var selected = active && entry(rec, sKey, active).sets[manual.i];
      if (selected && !selected.done) return manual;
      manual = null;
    }
    for (var x = 0; x < list.length; x++) {
      var e = entry(rec, sKey, list[x]);
      for (var i = 0; i < e.sets.length; i++) if (!e.sets[i].done) return { ex: list[x].id, i: i };
    }
    return null;
  }

  /* The next open set after one he logged: the rest of the same exercise, then the exercises below it, then the
     ones above he skipped. Never back to the top of the list while later work is open. */
  function nextAfter(rec, sKey, exId) {
    var list = exList(sKey), at = 0;
    for (var x = 0; x < list.length; x++) if (list[x].id === exId) at = x;
    for (var k = 0; k < list.length; k++) {
      var ex = list[(at + k) % list.length], e = entry(rec, sKey, ex);
      for (var i = 0; i < e.sets.length; i++) if (!e.sets[i].done) return { ex: ex.id, i: i };
    }
    return null;
  }

  /* ---------- header text ---------- */
  function updatedText() {
    if (!C || !C.written) return { t: 'No update yet', old: true };
    var w = new Date(C.written), wk = L.keyOf(w), t = L.keyOf(new Date());
    if (wk === t) return { t: 'Updated today, ' + hm(w), old: false };
    if (wk === L.addDays(t, -1)) return { t: 'Updated yesterday, ' + hm(w), old: false };
    return { t: 'Updated ' + L.dayLabel(wk), old: true };
  }
  function lastText(h) {
    var side = h.sets[0].l != null;
    var t = esc(L.setsText(h.sets, side).replace(/ x /g, ' × ').replace(/; then /g, ', then '));
    return side ? t.replace(/(left|right) ([\d.]+(?:, [\d.]+)*)/g, '<i>$1 $2</i>') : t;
  }


  function find(exId) {
    var sKey = L.sessionKey(C, view.day), rec = sessFor(sKey);
    var ex = exList(sKey).filter(function (x) { return x.id === exId; })[0];
    return { sKey: sKey, rec: rec, ex: ex, e: entry(rec, sKey, ex) };
  }
  function fmt(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + pad(s % 60); }
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    (dialog.open ? dialog : document.body).appendChild(t);
    setTimeout(function () { t.remove(); }, 3200);
  }

  const main = $('main'), dialog = $('layer');
  const currentKey = () => L.sessionKey(C, view.day);
  const completed = e => e.sets.filter(s => s.done).length;
  const image = (name, cls = '') => `<img class="${cls}" alt="" src="images/${name}.webp">`;
  const button = (action, text, cls = '', label = '', attrs = '') =>
    `<button type="button" class="${cls}" data-act="${action}" ${label ? `aria-label="${esc(label)}"` : ''} ${attrs}>${text}</button>`;
  const attrs = (id, index) => `data-ex="${esc(id)}" data-i="${index}"`;
  const names = { today:'Today', plan:'Plan', history:'History', settings:'Settings' };
  const nav = () => `<nav class="tabs">${Object.entries(names).map(([id,name]) =>
    button('tab',ic(id)+name,'tab','',`data-tab="${id}" aria-current="${view.tab===id?'page':'false'}"`)).join('')}</nav>`;

  // Short labels for the list only. The sheet, plan, history and report retain full names.
  const stations = {
    'shoulder-press':['Shoulder press','press'], 'incline-db-press':['Incline press','incline'],
    'incline-press':['Incline press','incline'], 'cable-lateral':['Lateral raise','cable','One arm'],
    'db-lateral':['Lateral raise','cable'], 'chest-fly':['Chest fly','fly'],
    'overhead-triceps':['Triceps extension','rope','Cable rope'], 'dips':['Dips','press'],
    'pull-up':['Pull-ups','lat'], 'lat-pulldown':['Lat pulldown','lat'],
    'cable-row':['Seated cable row','row','Elbows close'], 'straight-arm-pulldown':['Straight-arm pulldown','lat','Cable'],
    'reverse-fly':['Reverse pec deck','fly'], 'face-pull':['Face pull','rope','Rope'],
    'one-arm-row':['Dumbbell row','db','One arm'], 'chest-supported-row':['Chest-supported row','row'],
    'curl':['Incline curl','db'], 'hammer-curl':['Hammer curl','db'],
    'leg-press':['Leg press','legpress'], 'glute-press':['Glute leg press','legpress','High and wide'],
    'rdl':['Romanian deadlift','bar','Barbell'], 'leg-curl':['Leg curl','legcurl'],
    'leg-extension':['Leg extension','legcurl','Light and slow'], 'standing-calf':['Calf raise','legpress','Standing'],
    'seated-calf':['Calf raise','legcurl','Seated'], 'preacher-curl':['Preacher curl','incline'],
    'cable-curl':['Cable curl','cable','Both hands'], 'triceps-pushdown':['Triceps pushdown','cable','Cable']
  };
  function display(ex, choice) {
    let [name,art,detail] = stations[ex.id] || [ex.name,'db'];
    if (choice) detail = choice;
    if (/dumbbell/i.test(choice)) art='db';
    if (/barbell|ez bar|t-bar/i.test(choice)) art='bar';
    if (/cable/i.test(choice)) art='cable';
    if (choice==='Face pull') return ['Face pull','rope','Rope'];
    if (choice==='Lat pulldown'||choice==='Hack squat') return [choice,art,''];
    if (/^Chest press/.test(choice)) return ['Chest press',art,choice.slice(13)];
    if (choice==='Preacher curl machine') return ['Preacher curl','incline','Machine'];
    if (choice==='Lateral raise machine') return [name,'press','Machine'];
    if (choice===name) detail='';
    return [name,art,detail];
  }
  function station(ex,e,open){
    const [name,art,detail]=display(ex,e.choice);
    const d=completed(e), count=e.sets.length, active=open?.ex===ex.id, complete=count>0&&d===count;
    const marks=e.sets.map((s,i)=>`<i class="${s.done?'did':active&&open.i===i?'now':''}"></i>`).join('');
    const flag=e.pain?`<span class="pain">${ic('flag')}</span>`:e.note?ic('pen'):'';
    const sub=(detail?esc(detail)+'<i>·</i>':'')+ex.reps.join('–')+' reps';
    const title=`${image(art)}<span class="s-text"><b>${esc(name)}${flag}</b><span>${sub}</span></span>`;
    const meter=`<span class="fraction">${complete?ic('check'):`${d}/${count}`}</span><span class="pips">${marks}</span>`;
    return `<div class="station ${active?'sel':''} ${complete?'complete':''}" id="ex-${esc(ex.id)}">
      ${button(active?'tools':complete?'review':'open',title,'pick',`${name}, ${detail||''} ${d} of ${count} sets${active?', options':''}`,attrs(ex.id,-1)+` aria-pressed="${active}"`)}
      ${button('review',meter,'s-sets','Review '+name+' sets',attrs(ex.id,-1))}</div>`;
  }
  function controls(o,i) {
    const s=o.e.sets[i], body=L.isBody(o.ex,o.e.choice);
    const counter=(f,label)=>{
      const value=body&&f==='w'&&!s.w?'Body':String(s[f]);
      const data=attrs(o.ex.id,i)+` data-f="${f}"`;
      return `<div class="counter"><label class="value"><span>${label}</span>
        <input class="digits d${value.length}" ${data} aria-label="${label}" inputmode="${f==='w'?'decimal':'numeric'}"
        enterkeyhint="done" value="${esc(value)}" autocomplete="off"></label>
        <div class="step">${button('dec',ic('minus'),'','Decrease '+label,data)}${button('inc',ic('plus'),'','Increase '+label,data)}</div></div>`;
    };
    return `<div class="controls ${s.l!=null?'split':''}">${counter('w',body?s.w?'Kg added':'Weight':'Weight (kg)')}${
      s.l!=null?counter('l','Left')+counter('rr','Right'):counter('r','Reps')}</div>`;
  }
  function tray(open,rec,key){
    const footer=`<div class="between a-status"><div id="rest"></div>${button('finish','Finish'+ic('right'),'finish')}</div>`;
    if(!open) return `<section class="tray final">${image('medal','medal')}<h2>${rec.sent?'Workout sent':'All sets logged'}</h2>
      ${button('finish',rec.sent?'Review workout':'Finish workout','primary log')}</section>`;
    const o=find(open.ex), {e,ex}=o, i=open.i;
    const {last}=L.cardFor(C,locals(),key,ex,today(),e.choice);
    let previous='First time';
    if(last){
      const s=last.sets[Math.min(i,last.sets.length-1)];
      previous=s.l!=null ? `${s.w} kg · L${s.l} R${s.rr}`:L.setsText(last.sets,false).replaceAll(' x ',' × ');
      if(previous.length>21) previous=(s.w?s.w+' kg':'Body')+' × '+s.r;
    }
    const data=attrs(ex.id,i);
    return `<section class="tray" aria-label="${esc(ex.name)}">
      <div class="between details">
        ${button('review',`Set ${i+1} of ${e.sets.length}`+ic('chevron'),'openSets','Review or edit sets',data)}
        ${button('tools',ic('history')+esc(previous),'last','Previous sets and coaching',data)}
        ${button('tools',ic('more'),'more','Exercise options',data)}
      </div>
      ${ex.knee||ex.id==='leg-extension'?'<p class="warning">Light and slow. Stop if the spot below your kneecap hurts.</p>':''}
      ${controls(o,i)}
      ${button('done',ic('check')+`Log set ${i+1}`,'primary log','',data)}${footer}</section>`;
  }
  function todayHTML(){
    const key=currentKey(), session=C.plan.sessions[key],rec=key&&sessFor(key);
    const updated=updatedText(), date=L.dayLabel(view.day).replace(' ',', ');
    const title=button('week',ic('menu')+date+ic('chevron'),'date','Change day, plan, history and settings');
    const header=(name,sub)=>`<header class="a-head">${image('db')}${title}<h1>${esc(name)}</h1><p>${sub}</p></header>`;
    const note=C.days?.[view.day]?.note;
    if(!session)return header('Rest day','No gym today')+`<div class="work"><section class="block">
      <h2>Training another day?</h2><p>${esc(note||'Choose a session to log it today.')}</p>
      ${button('week','Choose workout','primary')}</section><div id="rest"></div></div>${nav()}`;
    const open=openSet(rec,key);
    let total=0,done=0;
    const rows=session.ex.map(ex=>{
      const e=entry(rec,key,ex);
      total+=e.sets.length;done+=completed(e);
      return station(ex,e,open);
    }).join('');
    const notices=[];
    if(view.day!==today())notices.push('Logging for '+L.dayLabel(today()));
    if(!C.days?.[view.day])notices.push('Using previous weights');
    else if(updated.old)notices.push(updated.t);
    if(rec.sent)notices.push(C.logged?.includes(rec.date)?'In the vault':'Sent at '+hm(rec.sentAt)+' · awaiting update');
    const sub=`<span>${esc(session.sub)}</span><i>·</i><b>${done}/${total} sets</b>`;
    return header(session.name,sub)+`<div class="work">
      ${notices.length?button('week',esc(notices.join(' · ')),'notice'):''}
      <section class="stations" data-scroll aria-label="Exercises">${rows}</section>
      ${tray(open,rec,key)}</div>`;
  }

  function weekSheet(){
    // The update is a rolling week. A Monday-based strip can repeat a workout and hide another.
    const start=C.from&&C.from<=view.day&&view.day<=L.addDays(C.from,6)
      ?C.from:L.addDays(view.day,-((L.fromKey(view.day).getDay()+6)%7));
    const days=Array.from({length:7},(_,i)=>{
      const k=L.addDays(start,i),key=L.sessionKey(C,k);
      return button('day',`<span>${L.dayLabel(k).slice(0,3)}</span><b>${esc(C.plan.sessions[key]?.name||'Rest')}</b>`,
        'day'+(k===view.day?' selected':''),L.dayLabel(k)+' '+(C.plan.sessions[key]?.name||'Rest'),`data-day="${k}"`);
    }).join('');
    const st=stage(),note=C.days?.[view.day]?.note;
    return `<div class="week">${days}</div>${view.day!==today()?button('day','Back to today','link','',`data-day="${today()}"`):''}
      ${note?`<p class="brief">${esc(note)}</p>`:''}
      ${st?`<p class="brief"><b>${esc(st.name)}</b> ${esc(st.rule)}</p>`:''}
      <p class="explain">${esc(updatedText().t)}</p>${nav()}`;
  }
  function exerciseInfo(o) {
    const {ex,e,sKey}=o, data=attrs(ex.id,-1);
    const card=L.cardFor(C,locals(),sKey,ex,today(),e.choice);
    const last=card.last;
    const equipment=ex.choices?button('gear',esc(e.choice)+ic('chevron'),'machine','Change equipment',data):'';
    const previous=last?`<div>${ic('history')}<span>${L.dayLabel(last.date)}</span><b>${lastText(last)}</b></div>`:'';
    return `<div class="meta">${equipment}${e.sets.length} × ${ex.reps.join('–')} reps ${ex.star?' · Side delts':''}</div>
      <div class="cue">${previous}<p>${esc(card.coach)}</p>${card.own?'<small>Based on your latest sets on this device.</small>':''}</div>
      <div class="between setTotal"><b>Sets</b><div class="adjust">
      ${button('less',ic('minus'),'','Remove a set',data+(e.sets.length<=1||completed(e)===e.sets.length?' disabled':''))}
      <b>${e.sets.length}</b>${button('more',ic('plus'),'','Add a set',data)}</div></div>
      ${button('pain',ic('flag')+'Flag pain<span class="toggle"></span>','option flag'+(e.pain?' pain':''),'',data+` aria-pressed="${!!e.pain}"`)}
      <label class="note"><b>Note</b><textarea ${data} rows="2" placeholder="How did it feel?">${esc(e.note)}</textarea></label>
      ${button('review','Review sets'+ic('right'),'option','',data)}`;
  }


  function libraryHTML(){
    const p=C.plan, tracked=C.logged||[], tab=view.tab;
    let art='db', h='',sub='';
    if(tab==='plan'){
      sub='Your training split';
      const stageRows=p.stages.map(st=>`<li class="${st.from<=today()&&today()<=st.to?'current':''}">
        <div><b>${esc(st.name)}</b><small>${esc(st.rule)}</small></div>
        <span>${L.dayLabel(st.from).slice(4)} – ${L.dayLabel(st.to).slice(4)}</span></li>`).join('');
      h=`<section class="block"><h2>Stages</h2><ul>${stageRows}</ul></section>`;
      for(const [key,session] of Object.entries(p.sessions)){
        const active=key===L.sessionKey(C,today());
        const group=session.ex.map(ex=>{
          const options=ex.choices?`<small>${esc(ex.choices.join(' or '))}</small>`:'';
          return `<li><div>${esc(ex.name)}${ex.star?' · Side delts':''}${options}</div>
            <b>${ex.sets} × ${ex.reps.join('–')}</b></li>`;
        }).join('');
        h+=`<details class="block" ${active?'open':''}><summary>${image(display(session.ex[0],null)[1])}
          <div>${esc(session.name)}${active?' · Today':''}<small>${esc(session.sub)}</small></div>${ic('chevron')}</summary>
          <ul>${group}</ul></details>`;
      }
      h+=`<section class="block"><h2>Training rules</h2><p>When every set reaches the top of its range, add the smallest step next time.</p>
        <p>Rest ${fmt(p.rest.first)} on the first two exercises and ${fmt(p.rest.other)} on the rest.</p>
        <p>Keep leg extensions light and slow. Sunday off.</p></section>`;
    }else if(tab==='history'){
      art='medal';sub='Last five sessions per exercise';
      const mine=locals().filter(r=>Object.values(r.ex).some(e=>completed(e))).sort((a,b)=>b.date.localeCompare(a.date));
      if(mine.length){
        h=`<section class="block"><h2>On this device</h2><ul>${mine.slice(0,8).map(r=>{
          const confirmed=tracked.includes(r.date);
          const status=confirmed?'In the vault':r.sent?'Sent · waiting for update':'Not sent';
          const send=confirmed?'':button('resend',r.sent?'Send again':'Send','link','',`data-k="${esc(r.date+'|'+r.s)}"`);
          return `<li><div>${esc(p.sessions[r.s]?.name||r.s)} · ${L.dayLabel(r.date)}<small>${status}</small></div>${send}</li>`;
        }).join('')}</ul></section>`;
      }
      const seen=new Set();
      for(const session of Object.values(p.sessions))for(const ex of session.ex){
        if(seen.has(ex.id))continue;
        seen.add(ex.id);
        const list=L.historyOf(C,locals(),ex,null).slice(0,5);
        const content=list.map(x=>`<li><div>${lastText(x)}
          <small>${[L.dayLabel(x.date),x.choice,x.local?'On this device':''].filter(Boolean).map(esc).join(' · ')}</small>
          ${x.note?`<small>${esc(x.note)}</small>`:''}</div></li>`).join('');
        h+=`<details class="block"><summary>${image(display(ex,list[0]?.choice)[1])}<div>${esc(ex.name)}
          <small>${list.length?lastText(list[0]):'Not done yet'}</small></div>${ic('chevron')}</summary>
          <ul>${content||'<li>No sets logged yet.</li>'}</ul></details>`;
      }
    }else{
      sub='Lift on this device';
      h=`<section class="block"><h2>Morning update</h2><p>${esc(updatedText().t)}</p>
        <p>${C.from?`Covers ${L.dayLabel(C.from)} to ${L.dayLabel(L.addDays(C.from,6))}`:''}</p>
        ${button('refresh','Check for an update','primary')}</section>
        <section class="block"><h2>Today's session</h2><p>Remove today’s sets from this device. Sessions in the vault stay there.</p>
        ${button('wipe','Clear today’s sets','secondary danger')}</section>`;
      if(!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches){
        h+='<section class="block"><h2>Install Lift</h2><p>In Safari, tap Share, then Add to Home Screen. Open Lift once with a connection before training offline.</p></section>';
      }
      h+='<p class="explain">Made for Arda. Only the report you send goes to Telegram.</p>';
    }
    return `<header class="a-head page-title">${tab==='settings'?'<img class="brand-icon" src="icon-192.png" alt="Lift">':image(art)}${button('tab',ic('today')+' Workout','date','Return to workout','data-tab="today"')}
      <h1>${names[tab]}</h1><p>${sub}</p></header><div class="library" data-scroll>${h}</div>
      <div class="running" id="rest"></div>${nav()}`;
  }

  function show(type, id, index, rec){
    sheet={type,id,index,rec};
    renderSheet();
  }
  function closeSheet(){
    sheet=null;
    dialog.close();
    dialog.innerHTML='';
  }
  function renderSheet(){
    const {type,id,index,rec}=sheet;
    const o=id?find(id):null, e=o?.e, ex=o?.ex;
    let title='',sub='',h='',footer='';
    if(type==='week'){
      title='This week';sub=L.dayLabel(view.day);h=weekSheet();
    }else if(type==='tools'){
      title=ex.name;sub=`Exercise ${exList(o.sKey).indexOf(ex)+1} of ${exList(o.sKey).length}`;
      h=exerciseInfo(o);
      footer=button('close','Done','primary');
    }else if(type==='gear'){
      title='Equipment';sub=ex.name;
      const locked=completed(e)>0;
      if(locked)h='<p class="explain">Undo logged sets for this exercise before changing equipment.</p>';
      h+=ex.choices.map(c=>{
        const last=L.cardFor(C,locals(),o.sKey,ex,today(),c).last;
        const label=`<span>${esc(c)}<small>${last?lastText(last):'First time'}</small></span>`;
        return button('choice',label+(e.choice===c?ic('check'):''),'option '+(e.choice===c?'active':''),'',
          attrs(id,index)+` data-c="${esc(c)}"`+(locked&&e.choice!==c?' disabled':''));
      }).join('');
    }else if(type==='review'){
      title='Sets';sub=ex.name;
      h=e.sets.map((s,i)=>button('set',`<span class="index">${s.done?ic('check'):i+1}</span>
        <span class="rowLabel">Set ${i+1}<small>${lastText({sets:[s]})}</small></span>${ic('right')}`,
        'option '+(s.done?'active':''),'',attrs(id,i))).join('');
      footer=button('tools','Exercise options','secondary','',attrs(id,index));
    }else if(type==='edit'){
      title='Set '+(index+1)+' of '+e.sets.length;sub=ex.name;
      h=controls(o,index);
      footer=button('close','Done','primary')+button('undo','Undo set','secondary danger','',attrs(id,index));
    }else if(type==='finish'){
      const entries=Object.values(rec.ex), done=entries.reduce((n,x)=>n+completed(x),0);
      sub=C.plan.sessions[rec.s].name+' · '+L.dayLabel(rec.date);
      title=done?'Review workout':'Nothing logged yet';
      if(done){
        const full=exList(rec.s).every(x=>rec.ex[x.id]?.sets.every(s=>s.done));
        const report=L.report(C,rec);
        if(full){title='Workout complete';h=image('medal','medal')}
        h+=`<p class="explain">${done} ${done===1?"set":"sets"} logged. Check the report before sending it to your Gym Log.</p><pre>${esc(report)}</pre>`;
        if(C.bot)footer=`<a class="primary" data-act="send" href="tg://resolve?domain=${encodeURIComponent(C.bot)}&amp;text=${encodeURIComponent(report)}">${ic('paper-plane')}Send to Telegram</a>`;
        footer+=`<div class="two">${button('copy','Copy','secondary')}${navigator.share?button('share','Share','secondary'):button('close','Back','secondary')}</div>`;
      }else h='<p class="explain">Log a set to see your workout summary.</p>';
    }
    const top=dialog.open&&dialog.dataset.sheet===type?dialog.scrollTop:0;
    dialog.dataset.sheet=type;
    dialog.innerHTML=`<header class="between"><div><p class="overline">${esc(sub)}</p><h2 id="sheet-title">${esc(title)}</h2></div>
      ${button('close',ic('close'),'close','Close')}</header>${h}<footer>${footer}</footer>`;
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=top;
  }

  function dock(){
    const el=$('rest');
    const left=T?(T.end-Date.now())/1000:0;
    const running=!!T&&left>-60;
    keepAwake(running);
    if(!el)return;
    const key=currentKey(), active=document.querySelector('.station.sel');
    if(running){
      const seconds=Math.max(0,Math.ceil(left));
      const remaining=seconds?`Rest &nbsp;${fmt(seconds)}`:'Rest over';
      const ring=`<svg width="23" height="23" viewBox="0 0 44 44" fill="none" stroke-width="4">
        <circle cx="22" cy="22" r="19" stroke="var(--line)"/>
        <circle cx="22" cy="22" r="19" stroke="currentColor" transform="rotate(-90 22 22)" stroke-dasharray="${119.38*(seconds?seconds/T.total:1)} 120"/></svg>`;
      if(el.dataset.time!==String(seconds)){
        el.dataset.time=seconds;
        el.innerHTML=`<span class="time active">${ring}${remaining}</span>`;
      }
    }else if(!el.dataset.idle){
      el.dataset.idle='true';
      const first=active&&Array.from(active.parentNode.children).indexOf(active)<2;
      el.innerHTML=key&&active?`<span class="time">${ic('timer')}${fmt(first?C.plan.rest.first:C.plan.rest.other)} rest</span>`:'';
    }
  }
  setInterval(()=>{if(T&&C)dock()},250);

  function render(follow=false){
    if(!C){
      main.innerHTML=`<section class="empty">${image('db')}<h1>Lift</h1><p>The first workout needs a connection.</p>${button('refresh','Try again','primary')}</section>`;
      return;
    }
    const scroll=main.querySelector('[data-scroll]')?.scrollTop||0;
    main.innerHTML=view.tab==='today'?todayHTML():libraryHTML();
    const list=main.querySelector('[data-scroll]');
    if(list)list.scrollTop=scroll;
    if(follow)main.querySelector('.station.sel')?.scrollIntoView({block:'nearest'});
    dock();
  }


  // Remember which pending set is on screen, including when a machine was taken.
  function select(set){
    manual=set;
    wr('lift.focus',set?{date:today(),key:currentKey(),set}:null);
  }
  function restore(){
    const saved=rd('lift.focus');
    manual=saved?.date===today()&&saved.key===currentKey()?saved.set:null;
  }
  function persist(o){
    touch(o.rec,o.ex,o.e);
    save(o.rec);
  }
  function log(o,i){
    const s=o.e.sets[i];
    if(s.done)return;
    const now=Date.now();
    s.done=true;
    for(const later of o.e.sets.slice(i+1))if(!later.done&&!later.touched)later.w=s.w;
    o.rec.start=o.rec.start||now;o.rec.end=now;
    persist(o);
    const next=nextAfter(o.rec,o.sKey,o.ex.id);
    select(next);
    const rest=C.plan.rest;
    const total=exList(o.sKey).indexOf(o.ex)<2?rest.first:rest.other;
    T=next?{end:now+total*1000,total}:null;
    wr(K.timer,T);
    render(true);
    $('announce').textContent=o.ex.name+' set '+(i+1)+' logged';
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const row=$('ex-'+o.ex.id);
      row.querySelectorAll('.pips i')[i]?.animate?.([{transform:'scale(.7)'},{transform:'scale(1.45)'},{transform:'scale(1)'}],350);
      row.querySelector('img').animate?.([{transform:'none'},{transform:'translateY(-5px) rotate(5deg)'},{transform:'none'}],350);
    }
    if(!next)show('finish',null,null,o.rec);
  }
  function refreshFields(o,i,f){
    const s=o.e.sets[i],body=f==='w'&&L.isBody(o.ex,o.e.choice);
    for(const input of document.querySelectorAll('.digits')){
      if(input.dataset.ex!==o.ex.id||+input.dataset.i!==i||input.dataset.f!==f)continue;
      input.value=body&&!s.w?'Body':String(s[f]);
      input.className='digits d'+input.value.length;
      if(body)input.previousElementSibling.textContent=s.w?'Kg added':'Weight';
    }
  }
  function changeValue(el,delta=0){
    const {ex,f}=el.dataset,i=+el.dataset.i,o=find(ex),s=o.e.sets[i];
    const w=f==='w';
    const raw=delta?s[f]+delta*(w?o.ex.step||2.5:1):Number(el.value.trim().replace(',','.'));
    if(delta||(el.value.trim()&&Number.isFinite(raw)&&raw>=0&&raw<1000)){
      s[f]=Math.max(0,Math.min(w?999.99:999,w?Math.round(raw*100)/100:Math.round(raw)));
      s.touched=true;persist(o);
    }
    refreshFields(o,i,f);
  }
  document.addEventListener('focusin',ev=>{if(ev.target.matches('.digits'))ev.target.select()});
  document.addEventListener('change',ev=>{if(ev.target.matches('.digits'))changeValue(ev.target)});
  document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.matches('.digits'))ev.target.blur()});
  dialog.addEventListener('input',ev=>{
    if(ev.target.tagName==='TEXTAREA'){
      const o=find(ev.target.dataset.ex);
      o.e.note=ev.target.value;persist(o);
    }
  });
  function dismiss(){
    const redraw=['edit','tools'].includes(sheet?.type);
    closeSheet();
    if(redraw)render();
  }
  dialog.addEventListener('cancel',ev=>{ev.preventDefault();dismiss()});
  function changeView(tab,day){
    closeSheet();
    if(day){pickDay(day);restore()}
    view.tab=tab;
    main.innerHTML='';
    render(true);
  }
  async function share(action){
    const rec=sheet.rec, report=L.report(C,rec);
    try{
      if(action==='share')await navigator.share({text:report});
      if(action==='copy'){
        await navigator.clipboard.writeText(report);
        toast('Copied. Paste into Telegram.');
      }
      rec.sent=true;rec.sentAt=Date.now();save(rec);
      setTimeout(()=>{if(sheet?.rec===rec)closeSheet();render()},action==='send'?400:0);
    }catch(error){
      if(error.name!=='AbortError')toast('Select and copy the report above.');
    }
  }
  document.addEventListener('click',ev=>{
    if(ev.target===dialog){
      const box=dialog.getBoundingClientRect();
      if(ev.clientY<box.top||ev.clientX<box.left||ev.clientX>box.right)dismiss();
      return;
    }
    const a=ev.target.closest('[data-act]');
    if(!a)return;
    const {act,ex,day,tab,c,k}=a.dataset,i=+a.dataset.i;
    if(act==='refresh')return load(true);
    if(!C)return;
    if(act==='close')return dismiss();
    if(act==='tab')return changeView(tab,tab==='today'&&view.tab==='today'?today():null);
    if(act==='day')return changeView('today',day);
    if(act==='finish'||act==='resend')return show('finish',null,null,k?S[k]:sessFor(currentKey()));
    if(['copy','share','send'].includes(act))return share(act);
    if(['tools','review','gear','week'].includes(act))return show(act,ex,i);
    if(act==='wipe'){
      if(!confirm('Clear the sets logged on this device today?'))return;
      Object.keys(S).forEach(key=>{if(S[key].date===today())delete S[key]});
      wr(K.sess,S);T=null;wr(K.timer,null);select(null);render();toast('Today’s sets cleared.');return;
    }
    const o=find(ex),e=o.e;
    if(act==='inc'||act==='dec')return changeValue(a,act==='inc'?1:-1);
    if(act==='done')return log(o,i);
    if(act==='set'&&e.sets[i].done)return show('edit',ex,i);
    if(act==='open'||act==='set'||act==='undo'){
      if(!e.sets.length)return show('tools',ex);
      if(act==='undo'){
        e.sets[i].done=false;
        persist(o);
        T=null;wr(K.timer,null);
      }
      select({ex,i:i<0?e.sets.findIndex(s=>!s.done):i});
      closeSheet();render(true);return;
    }
    if(act==='choice'){
      if(c!==e.choice&&!completed(e)){
        const ne=entry(o.rec,o.sKey,o.ex,c);
        ne.sets=e.sets.map(()=>({...ne.sets[0]}));
        o.e=ne;persist(o);
      }
      closeSheet();render(true);return;
    }
    if(act==='pain')e.pain=!e.pain;
    if(act==='more'){
      const last=e.sets.at(-1);
      const add=last?{...last,done:false,touched:false}:entry({...o.rec,ex:{}},o.sKey,o.ex,e.choice).sets[0];
      if(!add)return;
      e.sets.push(add);
      if(completed(e)===e.sets.length-1)select({ex,i:e.sets.length-1});
    }
    if(act==='less'){
      if(e.sets.length<=1)return;
      for(let j=e.sets.length-1;j>=0;j--)if(!e.sets[j].done){e.sets.splice(j,1);break}
      if(manual?.ex===ex)select(nextAfter(o.rec,o.sKey,ex));
    }
    persist(o);render();renderSheet();
  });

  // Refresh between interactions. Never replace a live sheet or numeric edit underneath a tap.
  async function load(loud){
    try{
      const response=await fetch('data.json?t='+Date.now(),{cache:'no-store'});
      if(!response.ok)throw Error('offline');
      const json=await response.json();
      if(!json?.plan?.sessions)throw Error('Missing plan');
      const changed=!C||C.written!==json.written;
      if(changed&&!sheet&&!document.activeElement?.matches('.digits')){
        C=json;wr(K.data,C);restore();render(true);
      }
      if(loud)toast(changed?'Updated.':'Already up to date.');
    }catch{
      if(loud)toast(C?'Offline. Using the last update.':'Could not load the plan.');
      if(!C)render();
    }
  }
  let gymDay=today();
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible')return;
    if(gymDay!==today()){
      gymDay=today();closeSheet();pickDay(gymDay);manual=null;
      if(C)render(true);
    }
    T=rd(K.timer);
    if(C)dock();
    load(false);
  });
  if(C)restore();
  render(true);
  load(false);
  if('serviceWorker' in navigator&&['https:','http:'].includes(location.protocol)&&window.isSecureContext)
    navigator.serviceWorker.register('sw.js').catch(()=>toast('Offline setup unavailable.'));

})();
