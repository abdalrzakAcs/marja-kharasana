/* ============================================================
   محرّك الواجهة.
   يعتمد على window.SYCODE و window.SYTOOLS إن وُجدا.
   ============================================================ */
(function(){
'use strict';
const SY = window.SYCODE || {parts:[]};
const T = window.SYTOOLS || {defs:{}};
const $ = id => document.getElementById(id);
const ce = (t,c)=>{const e=document.createElement(t);if(c)e.className=c;return e;};

/* ---------- مساعدات نصية ---------- */
const AR_D=['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const toAr = s => String(s).replace(/[0-9]/g,d=>AR_D[+d]);
const toLatin = s => String(s).replace(/[٠-٩]/g,d=>AR_D.indexOf(d));
function normAr(s){return toLatin(String(s)).toLowerCase()
  .replace(/[ً-ْـ]/g,'')      // تشكيل وتطويل
  .replace(/[إأآا]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه')
  .replace(/[^0-9a-z؀-ۿ\s]/g,' ').replace(/\s+/g,' ').trim();}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function stripTags(h){return String(h||'').replace(/<[^>]+>/g,' ');}
function debounce(fn,ms){let t;return function(){clearTimeout(t);const a=arguments;t=setTimeout(()=>fn.apply(null,a),ms);};}

/* ---------- التخزين المحلي ---------- */
let store={};
try{store=JSON.parse(localStorage.getItem('sycode_v1')||'{}');}catch(e){store={};}
store.favs=store.favs||[]; store.history=store.history||[]; store.visited=store.visited||{};
store.bookmarks=store.bookmarks||[]; store.searchLog=store.searchLog||[];
store.notes=store.notes||{}; store.quiz=store.quiz||{};
function save(){try{localStorage.setItem('sycode_v1',JSON.stringify(store));}catch(e){}}
const isFav=n=>store.favs.includes(n);
function toggleFav(n){const i=store.favs.indexOf(n);if(i>=0)store.favs.splice(i,1);else store.favs.unshift(n);save();}
function pushHistory(n){store.history=[n].concat(store.history.filter(x=>x!==n)).slice(0,20);store.visited[n]=1;save();}

/* ---------- بناء الفهارس ---------- */
const ARTICLES={}, ART_LIST=[], TABLES=[], FIGURES=[], EQS=[], TOOLS_IN=[];
SY.parts.forEach(p=>p.chapters.forEach(c=>c.articles.forEach(a=>{
  ARTICLES[a.num]={article:a,chapter:c,part:p};
  let text=a.title+' '+a.num+' ';
  (a.blocks||[]).forEach(b=>{
    if(b.ar)text+=' '+stripTags(b.ar);
    if(b.term)text+=' '+b.term+' '+(b.en||'');
    if(b.body)text+=' '+stripTags(b.body); if(b.note)text+=' '+stripTags(b.note);
    if(b.items)text+=' '+b.items.map(stripTags).join(' ');
    if(b.caption)text+=' '+b.caption;
    if(b.rows)b.rows.forEach(r=>r.forEach(c2=>text+=' '+stripTags(c2.ar)));
    if(b.headers)b.headers.forEach(h=>text+=' '+stripTags(h.ar));
    if(b.t==='symtable'&&SY.symbols&&SY.symbols[b.group])SY.symbols[b.group].forEach(s=>text+=' '+stripTags(s.ar)+' '+s.en+' '+stripTags(s.sym));
    if(b.t==='glossary'&&SY.glossary)SY.glossary.forEach(g=>text+=' '+g.ar+' '+g.en);
    if(b.t==='table'&&b.caption)TABLES.push({caption:b.caption,num:a.num,partId:p.id,chapId:c.id});
    if(b.t==='figure')FIGURES.push({fig:b.fig,caption:b.caption,kind:b.kind,num:a.num,partId:p.id,chapId:c.id});
    if(b.t==='equation'&&b.label)EQS.push({label:b.label,body:b.body,num:a.num,partId:p.id,chapId:c.id});
    if(b.t==='tool')TOOLS_IN.push({kind:b.kind,num:a.num,partId:p.id,chapId:c.id});
  });
  ART_LIST.push({num:a.num,title:a.title,part:p,chap:c,ntext:normAr(text),raw:text});
})));
const TOTAL_ART=ART_LIST.length;
SY.meta={parts:SY.parts.length,articles:TOTAL_ART,tables:TABLES.length,figures:FIGURES.length,
  eqs:EQS.length,tools:Object.keys(T.defs).length,terms:(SY.glossary||[]).length,questions:(SY.questions||[]).length};

/* ---------- معرّف موحّد للأشكال + خريطة الشكل → البند ---------- */
function figKey(s){return toLatin(String(s||'')).replace(/[‐-―]/g,'-').replace(/\s+/g,'').trim();}
const FIG_BY_ID={};
FIGURES.forEach(f=>{ if(f.fig){ FIG_BY_ID[figKey(f.fig)]={num:f.num}; } });

/* ---------- إحالات [[num|label]] + إحالات تلقائية للبنود والأشكال ---------- */
function linkifyXrefs(html){
  let s=String(html).replace(/\[\[([0-9\-]+)\|([^\]]+)\]\]/g,
    (m,num,label)=>'<span class="xref" data-x="'+num+'">'+label+'</span>');
  /* «البند ٩-٢-٥» أو «الفقرة (٧-٢-١)» → رابط يقفز للبند إن وُجد */
  s=s.replace(/(البند|البنود|الفقرة|الفصل)(\s*\(?\s*)([٠-٩]+(?:[‐-―\-][٠-٩]+)+)(\s*\)?)/g,
    (m,kw,pre,num,post)=>{
      const latin=toLatin(num).replace(/[‐-―]/g,'-');
      return ARTICLES[latin] ? kw+pre+'<span class="xref" data-x="'+latin+'">'+num+'</span>'+post : m;
    });
  /* «الشكل (٨-١)» أو «انظر الشكل ز-١١» → رابط يقفز للشكل إن وُجد */
  s=s.replace(/(الشكل(?:ين)?|الأشكال)(\s*\(?\s*)((?:[٠-٩]+|[أ-ي]+)(?:[‐-―\-](?:[٠-٩]+|[أ-ي]+))+)(\s*\)?)/g,
    (m,kw,pre,id,post)=>{
      const key=figKey(id);
      return FIG_BY_ID[key] ? kw+pre+'<span class="figref" data-fig="'+esc(key)+'" data-art="'+esc(FIG_BY_ID[key].num)+'">'+id+'</span>'+post : m;
    });
  return s;
}

/* ============================================================
   عرض الكتل (BLOCK RENDERER)
   ============================================================ */
function renderBlock(b){
  switch(b.t){
    case 'clause':{const n=b.n?'<span class="cn">'+toAr(b.n)+'</span>':'';return '<p class="clause">'+n+linkifyXrefs(b.ar)+'</p>';}
    case 'heading':return '<h3 class="sub-head" id="h-'+(b.num||'')+'">'+(b.num?'<span class="sh-num">'+toAr(b.num)+'</span>':'')+esc(b.ar)+'</h3>';
    case 'def':return '<div class="def"><div class="term">'+esc(b.term)+' <span class="en">'+esc(b.en||'')+'</span></div><div class="def-body">'+linkifyXrefs(b.body)+'</div></div>';
    case 'box':return '<div class="box '+(b.variant||'note')+'">'+(b.title?'<div class="box-title">'+esc(b.title)+'</div>':'')+linkifyXrefs(b.ar)+'</div>';
    case 'list':{const tag=b.ordered?'ol':'ul';return '<'+tag+' class="clause-list">'+(b.items||[]).map(i=>'<li>'+linkifyXrefs(i)+'</li>').join('')+'</'+tag+'>';}
    case 'table':return renderTable(b);
    case 'equation':return '<div class="equation">'+(b.label?'<span class="eq-label">'+esc(b.label)+'</span>':'')+'<div class="eq-body">'+b.body+'</div>'+(b.note?'<div class="eq-note">'+linkifyXrefs(b.note)+'</div>':'')+'</div>';
    case 'figure':return renderFigure(b);
    case 'symtable':return renderSymtable(b.group);
    case 'glossary':return renderGlossary();
    case 'tool':return renderToolCard(b.kind);
    default:return '';
  }
}
function renderTable(b){
  const isFig=/الجدول/.test(b.caption||'');
  const cap=b.caption?'<div class="tbl-caption"><span class="tbl-tag">جدول</span>'+esc(b.caption.replace(/^الجدول\s*/,''))+'</div>':'';
  const th=(b.headers||[]).map(h=>'<th>'+h.ar+(h.en?' <span style="opacity:.75;font-size:11px;font-weight:500">'+esc(h.en)+'</span>':'')+'</th>').join('');
  const rows=(b.rows||[]).map(r=>'<tr>'+r.map(c=>'<td>'+c.ar+'</td>').join('')+'</tr>').join('');
  return cap+'<div class="table-wrap"><table>'+(th?'<thead><tr>'+th+'</tr></thead>':'')+'<tbody>'+rows+'</tbody></table></div>';
}
function renderSymtable(group){
  const arr=(SY.symbols||{})[group]||[];
  const rows=arr.map(s=>'<tr><td>'+s.sym+'</td><td>'+s.ar+'</td><td style="opacity:.8;direction:ltr;text-align:left">'+esc(s.en)+'</td></tr>').join('');
  return '<div class="table-wrap"><table class="symtable"><thead><tr><th>الرمز</th><th>الدلالة</th><th>English</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function renderGlossary(){
  return '<div class="gloss-wrap"><input class="gloss-search" id="glossSearch" placeholder="ابحث في المعجم بالعربية أو الإنكليزية…"><div id="glossBody"></div></div>';
}
function fillGlossary(q){
  const body=$('glossBody'); if(!body)return; const nq=normAr(q||'');
  const list=(SY.glossary||[]).filter(g=>!nq||normAr(g.ar).includes(nq)||normAr(g.en).includes(nq)||normAr(g.fr||'').includes(nq))
    .sort((a,b)=>a.ar.localeCompare(b.ar,'ar'));
  body.innerHTML='<div class="table-wrap"><table><thead><tr><th>العربية</th><th>English</th><th class="gloss-fr">Français</th></tr></thead><tbody>'+
    list.map(g=>'<tr><td style="font-weight:700">'+esc(g.ar)+'</td><td style="direction:ltr;text-align:left">'+esc(g.en)+'</td><td class="gloss-fr" style="direction:ltr;text-align:left;opacity:.8">'+esc(g.fr||'')+'</td></tr>').join('')+
    '</tbody></table></div>'+(list.length?'':'<div class="sr-empty">لا نتائج</div>');
}

/* ============================================================
   الأشكال (FIGURES) — رسم SVG متجه بدل الصور الممسوحة
   ============================================================ */
function renderFigure(b){
  let svg='';
  try{ svg=FIG[b.kind]?FIG[b.kind](b):''; }catch(e){ svg='<div style="padding:20px;text-align:center;color:var(--ink-soft)">[شكل]</div>'; }
  return '<div class="figure" data-fig="'+esc(figKey(b.fig))+'"><div class="fig-canvas" data-zoom="1">'+svg+'</div>'+
    '<div class="fig-cap"><span class="fig-tag">شكل</span> '+esc(b.caption||'')+'</div></div>';
}
const FIG={
  chart:b=>chartSVG(b.data||{}),
  steel_hot:()=>steelSVG(false),
  steel_cold:()=>steelSVG(true),
  gauss:()=>gaussSVG(),
  split_cyl:()=>splitSVG('cyl'),
  split_cube:()=>splitSVG('cube'),
  flex_test:()=>flexSVG(),
  raw:b=>b.svg||'',   /* شكل توضيحي مخصص: يُمرَّر SVG جاهز في خاصية svg للكتلة */
  img:b=>'<img class="fig-img" src="'+esc(b.src)+'" alt="'+esc(stripTags(b.caption||'شكل'))+'" loading="lazy">'
};
function chartSVG(d){
  const W=520,H=300,L=58,R=18,Tp=18,B=46; const pw=W-L-R, ph=H-Tp-B;
  const xt=d.xticks||[0,1], yt=d.yticks||[0,1];
  const xmin=Math.min.apply(0,xt),xmax=Math.max.apply(0,xt),ymin=Math.min.apply(0,yt),ymax=Math.max.apply(0,yt);
  const lg=v=>Math.log10(v);
  function sx(v){let t;if(d.xlog)t=(lg(v)-lg(xmin))/(lg(xmax)-lg(xmin));else t=(v-xmin)/(xmax-xmin);if(d.xrev)t=1-t;return L+t*pw;}
  function sy(v){const t=(v-ymin)/(ymax-ymin);return Tp+ph-t*ph;}
  let g='';
  yt.forEach(v=>{const y=sy(v);g+=`<line class="grid" x1="${L}" y1="${y}" x2="${L+pw}" y2="${y}"/><text class="lbl" x="${L-6}" y="${y+4}" text-anchor="end">${v}</text>`;});
  xt.forEach(v=>{const x=sx(v);g+=`<line class="grid" x1="${x}" y1="${Tp}" x2="${x}" y2="${Tp+ph}"/><text class="lbl" x="${x}" y="${Tp+ph+16}" text-anchor="middle">${v}</text>`;});
  g+=`<line class="ax" x1="${L}" y1="${Tp}" x2="${L}" y2="${Tp+ph}"/><line class="ax" x1="${L}" y1="${Tp+ph}" x2="${L+pw}" y2="${Tp+ph}"/>`;
  let leg='';
  (d.series||[]).forEach((s,i)=>{
    const cls=i===0?'curve':'curve2';
    const pts=s.pts.map(p=>sx(p[0]).toFixed(1)+','+sy(p[1]).toFixed(1)).join(' ');
    g+=`<polyline class="${cls}" points="${pts}"/>`;
    if(s.label){const last=s.pts[s.pts.length-1];g+=`<text class="lbl" x="${sx(last[0])-4}" y="${sy(last[1])-5}" text-anchor="end">${esc(s.label)}</text>`;}
  });
  g+=`<text class="lblk" x="${L+4}" y="${Tp-4}">${esc(d.ylabel||'')}</text>`;
  g+=`<text class="lbl" x="${L+pw}" y="${H-4}" text-anchor="end">${esc(d.xlabel||'')}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
function steelSVG(cold){
  // منحنى إجهاد-انفعال
  const W=520,H=300,L=50,B=50,Tp=20,R=20; const pw=W-L-R,ph=H-Tp-B;
  let path = cold
    ? `M${L},${Tp+ph} L${L+pw*0.28},${Tp+ph*0.30} Q${L+pw*0.55},${Tp+ph*0.10} ${L+pw*0.9},${Tp+ph*0.06}`
    : `M${L},${Tp+ph} L${L+pw*0.18},${Tp+ph*0.42} L${L+pw*0.42},${Tp+ph*0.42} Q${L+pw*0.72},${Tp+ph*0.05} ${L+pw*0.88},${Tp+ph*0.18}`;
  const fy = cold? Tp+ph*0.30 : Tp+ph*0.42;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <line class="ax" x1="${L}" y1="${Tp}" x2="${L}" y2="${Tp+ph}"/><line class="ax" x1="${L}" y1="${Tp+ph}" x2="${L+pw}" y2="${Tp+ph}"/>
    <text class="lblk" x="${L+4}" y="${Tp-4}">σ (الإجهاد)</text><text class="lbl" x="${L+pw}" y="${H-6}" text-anchor="end">ε (الانفعال)</text>
    <line class="grid" x1="${L}" y1="${fy}" x2="${L+pw}" y2="${fy}"/>
    <text class="lbl" x="${L-6}" y="${fy+4}" text-anchor="end">${cold?'f0.2':'fy'}</text>
    <text class="lbl" x="${L-6}" y="${Tp+ph*0.12}" text-anchor="end">fu</text>
    <path class="curve" d="${path}"/>
    <text class="lbl" x="${L+pw*0.9}" y="${Tp+ph*0.04}">rupture ✕</text>
    <text class="lblk" x="${L+pw*0.5}" y="${Tp+ph+34}" text-anchor="middle">Es = 210000 MPa</text>
  </svg>`;
}
function gaussSVG(){
  const W=520,H=280,L=30,B=44,Tp=20,R=30;const pw=W-L-R,ph=H-Tp-B;
  let d=`M${L},${Tp+ph} `;for(let i=0;i<=60;i++){const t=i/60;const x=L+t*pw;const z=(t-0.5)*6;const y=Tp+ph-ph*0.92*Math.exp(-z*z/2);d+=`L${x.toFixed(1)},${y.toFixed(1)} `;}
  const xk=L+pw*0.34,xm=L+pw*0.5,xmax=L+pw*0.66;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <line class="ax" x1="${L}" y1="${Tp+ph}" x2="${L+pw}" y2="${Tp+ph}"/>
    <path class="curve" d="${d}"/>
    <line class="grid" x1="${xk}" y1="${Tp+ph}" x2="${xk}" y2="${Tp+ph*0.45}"/><text class="lbl" x="${xk}" y="${Tp+ph*0.40}" text-anchor="middle">f المميزة</text>
    <line class="grid" x1="${xm}" y1="${Tp+ph}" x2="${xm}" y2="${Tp+ph*0.08}"/><text class="lblk" x="${xm}" y="${Tp+ph*0.04}" text-anchor="middle">المتوسطة</text>
    <line class="grid" x1="${xmax}" y1="${Tp+ph}" x2="${xmax}" y2="${Tp+ph*0.45}"/><text class="lbl" x="${xmax}" y="${Tp+ph*0.40}" text-anchor="middle">العظمى</text>
    <text class="lbl" x="${L+10}" y="${Tp+ph-6}">5–10%</text><text class="lbl" x="${L+pw-10}" y="${Tp+ph-6}" text-anchor="end">5–10%</text>
    <text class="lbl" x="${W/2}" y="${H-6}" text-anchor="middle">المقاومة f</text>
  </svg>`;
}
function splitSVG(kind){
  const W=520,H=240;
  if(kind==='cyl')return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <ellipse class="shape" cx="120" cy="120" rx="22" ry="60"/><rect class="shape" x="120" y="60" width="300" height="120"/>
    <ellipse cx="420" cy="120" rx="22" ry="60" fill="var(--orange-light)" stroke="var(--orange)" stroke-width="2"/>
    ${[...Array(9)].map((_,i)=>`<line class="dim" x1="${130+i*32}" y1="40" x2="${130+i*32}" y2="58"/>`).join('')}
    <line class="ax" x1="130" y1="40" x2="418" y2="40"/><text class="lblk" x="274" y="30" text-anchor="middle">P</text>
    <text class="lbl" x="274" y="210" text-anchor="middle">القوة الكلية = P — اسطوانة قطرها d وطولها L</text></svg>`;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <polygon class="shape" points="200,70 330,70 380,40 250,40"/><rect class="shape" x="200" y="70" width="130" height="110"/>
    <polygon points="330,70 330,180 380,150 380,40" fill="var(--orange-light)" stroke="var(--orange)" stroke-width="2"/>
    ${[...Array(5)].map((_,i)=>`<line class="dim" x1="${210+i*28}" y1="20" x2="${210+i*28}" y2="38"/>`).join('')}
    <text class="lblk" x="265" y="14" text-anchor="middle">P</text>
    <text class="lbl" x="265" y="210" text-anchor="middle">القوة الكلية = P — مكعب طول ضلعه a</text></svg>`;
}
function flexSVG(){
  const W=520,H=230,x0=60,x1=460,by=120;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <rect class="shape" x="${x0}" y="${by}" width="${x1-x0}" height="34"/>
    <path d="M${x0},${by+34} l-9,16 l18,0 z" fill="var(--orange)"/><path d="M${x1},${by+34} l-9,16 l18,0 z" fill="var(--orange)"/>
    <line class="ax" x1="200" y1="${by-34}" x2="200" y2="${by}"/><path d="M195,${by-10} l5,10 l5,-10" fill="none" stroke="var(--ink)" stroke-width="2"/>
    <line class="ax" x1="320" y1="${by-34}" x2="320" y2="${by}"/><path d="M315,${by-10} l5,10 l5,-10" fill="none" stroke="var(--ink)" stroke-width="2"/>
    <text class="lblk" x="200" y="${by-40}" text-anchor="middle">P</text><text class="lblk" x="320" y="${by-40}" text-anchor="middle">P</text>
    <text class="lbl" x="${(x0+200)/2}" y="${by+70}" text-anchor="middle">a</text>
    <text class="lbl" x="260" y="${by+70}" text-anchor="middle">المسافة بين الحملين</text>
    <text class="lbl" x="${(320+x1)/2}" y="${by+70}" text-anchor="middle">a</text>
    <text class="lbl" x="${W/2}" y="${H-8}" text-anchor="middle">عينة موشورية — اختبار الشد بالانحناء</text></svg>`;
}

/* ============================================================
   الأدوات (TOOLS)
   ============================================================ */
function renderToolCard(kind){
  const t=T.defs[kind]; if(!t)return '';
  return '<div class="calc" data-tool="'+kind+'"><div class="calc-title">'+t.icon+' '+esc(t.title)+'</div>'+
    '<div class="calc-sub">'+esc(t.sub||'')+'</div><div class="calc-body"></div></div>';
}
function wireTools(scope){
  (scope||document).querySelectorAll('.calc[data-tool]').forEach(el=>{
    const kind=el.dataset.tool, t=T.defs[kind]; if(!t||el.dataset.wired)return; el.dataset.wired='1';
    const body=el.querySelector('.calc-body');
    if(t.custom==='boq'){return wireBOQ(body);}
    if(t.custom==='units'){return wireUnits(body);}
    // أداة تعريفية
    const fields=t.fields||[];
    const inputs=fields.map(fld=>{
      if(fld.type==='select'){
        return '<div class="calc-field"><label>'+esc(fld.label)+(fld.unit?' <span class="unit">('+esc(fld.unit)+')</span>':'')+'</label><select data-f="'+fld.id+'">'+
          fld.options.map(o=>'<option value="'+esc(o.v)+'"'+(String(o.v)===String(fld.value)?' selected':'')+'>'+esc(o.t)+'</option>').join('')+'</select></div>';
      }
      return '<div class="calc-field"><label>'+esc(fld.label)+(fld.unit?' <span class="unit">('+esc(fld.unit)+')</span>':'')+'</label>'+
        '<input type="number" data-f="'+fld.id+'" value="'+esc(fld.value)+'" step="'+(fld.step||1)+'"'+(fld.min!=null?' min="'+fld.min+'"':'')+'></div>';
    }).join('');
    body.innerHTML='<div class="calc-inputs">'+inputs+'</div><div class="calc-result"></div><div class="calc-steps" style="display:none"></div>'+
      '<div class="calc-actions"><button data-act="copy">⧉ نسخ النتيجة</button><button data-act="print">🖨️ تصدير PDF</button></div>'+
      '<div class="calc-legal">⚖️ للمساعدة الحسابية الأولية فقط، والمسؤولية الهندسية على المصمّم.</div>';
    const getV=()=>{const v={};el.querySelectorAll('[data-f]').forEach(i=>v[i.dataset.f]=i.value);return v;};
    function run(){
      let r; try{r=t.compute(getV());}catch(e){r={err:'خطأ في الإدخال'};}
      const res=el.querySelector('.calc-result'), stp=el.querySelector('.calc-steps');
      if(r.err){res.innerHTML='<div class="cr-row"><span>'+esc(r.err)+'</span></div>';stp.style.display='none';return;}
      res.innerHTML=(r.rows||[]).map(row=>'<div class="cr-row'+(row.hl?' govern':'')+'"><div><div class="font-cairo" style="font-weight:700">'+esc(row.label)+'</div>'+(row.formula?'<div class="formula">'+esc(row.formula)+'</div>':'')+'</div><span class="val">'+row.val+(row.unit?' <span style="font-size:12px;color:var(--ink-soft)">'+esc(row.unit)+'</span>':'')+'</span></div>').join('');
      const steps=(r.steps||[]).filter(Boolean);
      if(steps.length){stp.style.display='block';stp.innerHTML='<div class="st-h">📝 خطوات الحل</div>'+steps.map(s=>'<div>• '+s+'</div>').join('')+(r.note?'<div style="margin-top:8px;color:var(--red)">'+r.note+'</div>':'');}
      else stp.style.display='none';
      el._last=r;
    }
    el.querySelectorAll('[data-f]').forEach(i=>i.addEventListener('input',run));
    el.querySelector('[data-act="copy"]').addEventListener('click',()=>{
      const r=el._last; if(!r)return; const txt=t.title+'\n'+(r.rows||[]).map(x=>x.label+': '+x.val+' '+(x.unit||'')).join('\n');
      navigator.clipboard&&navigator.clipboard.writeText(txt); toast('✓ نُسخت النتيجة');
    });
    el.querySelector('[data-act="print"]').addEventListener('click',()=>window.print());
    run();
  });
}
/* أداة مولّد BOQ */
function wireBOQ(body){
  body.innerHTML='<div id="boqRows"></div><div class="calc-actions"><button data-act="add">➕ إضافة بند</button><button data-act="print">🖨️ طباعة الجدول</button></div>'+
    '<div class="calc-result" id="boqOut" style="margin-top:10px"></div><div class="calc-legal">⚖️ تقدير كميات أولي وفق D²/162.</div>';
  const rows=[{d:16,n:10,l:12},{d:12,n:20,l:6}];
  function draw(){
    $('boqRows').innerHTML='<div class="table-wrap"><table><thead><tr><th>القطر (mm)</th><th>العدد</th><th>الطول (m)</th><th>الوزن (kg)</th><th></th></tr></thead><tbody>'+
      rows.map((r,i)=>{const w=r.d*r.d/162*r.n*r.l;return '<tr><td><input type="number" data-i="'+i+'" data-k="d" value="'+r.d+'" style="width:70px;direction:ltr"></td><td><input type="number" data-i="'+i+'" data-k="n" value="'+r.n+'" style="width:70px;direction:ltr"></td><td><input type="number" data-i="'+i+'" data-k="l" value="'+r.l+'" style="width:70px;direction:ltr"></td><td style="font-weight:700">'+T._f(w,1)+'</td><td><button data-del="'+i+'" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:16px">✕</button></td></tr>';}).join('')+'</tbody></table></div>';
    let total=0,byD={};rows.forEach(r=>{const w=r.d*r.d/162*r.n*r.l;total+=w;byD[r.d]=(byD[r.d]||0)+w;});
    $('boqOut').innerHTML='<div class="cr-row govern"><div class="font-cairo" style="font-weight:800">الوزن الكلي</div><span class="val">'+T._f(total,1)+' kg ('+T._f(total/1000,3)+' طن)</span></div>'+
      Object.keys(byD).sort((a,b)=>a-b).map(d=>'<div class="cr-row"><span>قطر Ø'+d+'</span><span class="val">'+T._f(byD[d],1)+' kg</span></div>').join('');
    body.querySelectorAll('input[data-i]').forEach(inp=>inp.addEventListener('input',()=>{rows[+inp.dataset.i][inp.dataset.k]=parseFloat(inp.value)||0;draw();}));
    body.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',()=>{rows.splice(+b.dataset.del,1);draw();}));
  }
  body.querySelector('[data-act="add"]').addEventListener('click',()=>{rows.push({d:14,n:1,l:12});draw();});
  body.querySelector('[data-act="print"]').addEventListener('click',()=>window.print());
  draw();
}
/* أداة محوّل الوحدات */
function wireUnits(body){
  const cats={
    'القوة':{base:'N',u:{'N':1,'kN':1000,'kgf':9.80665,'tf':9806.65}},
    'الإجهاد':{base:'Pa',u:{'MPa':1e6,'kPa':1e3,'N/mm²':1e6,'kgf/cm²':98066.5,'kgf/m²':9.80665,'bar':1e5}},
    'الطول':{base:'m',u:{'mm':0.001,'cm':0.01,'m':1,'km':1000}},
    'العزم':{base:'N·m',u:{'N·m':1,'kN·m':1000,'kgf·m':9.80665,'tf·m':9806.65}},
    'المساحة':{base:'m²',u:{'mm²':1e-6,'cm²':1e-4,'m²':1}}
  };
  body.innerHTML='<div class="calc-inputs"><div class="calc-field"><label>الفئة</label><select id="uCat">'+Object.keys(cats).map(c=>'<option>'+c+'</option>').join('')+'</select></div>'+
    '<div class="calc-field"><label>القيمة</label><input type="number" id="uVal" value="1" style="direction:ltr"></div>'+
    '<div class="calc-field"><label>من</label><select id="uFrom"></select></div>'+
    '<div class="calc-field"><label>إلى</label><select id="uTo"></select></div></div>'+
    '<div class="calc-result"><div class="cr-row govern"><div class="font-cairo" style="font-weight:800">النتيجة</div><span class="val" id="uOut">—</span></div></div>'+
    '<div class="calc-legal">تحويل تقريبي: 1 MPa = 10 kgf/cm²، 1 kgf = 10 N، 1 tf = 10 kN.</div>';
  function fillUnits(){const c=cats[$('uCat').value];const opts=Object.keys(c.u).map(u=>'<option>'+u+'</option>').join('');$('uFrom').innerHTML=opts;$('uTo').innerHTML=opts;$('uTo').selectedIndex=Math.min(1,Object.keys(c.u).length-1);conv();}
  function conv(){const c=cats[$('uCat').value];const v=parseFloat($('uVal').value)||0;const r=v*c.u[$('uFrom').value]/c.u[$('uTo').value];$('uOut').textContent=T._f(r,5)+' '+$('uTo').value;}
  $('uCat').addEventListener('change',fillUnits);['uVal','uFrom','uTo'].forEach(id=>$(id).addEventListener('input',conv));
  fillUnits();
}

/* ============================================================
   عرض المادة والفصل
   ============================================================ */
function renderArticle(a){
  const fav=isFav(a.num);
  return '<article class="article" id="art-'+a.num+'" data-num="'+a.num+'">'+
    '<div class="article-head"><span class="art-badge">بند '+toAr(a.num)+'</span>'+
    '<h2 class="art-title">'+esc(a.title)+'</h2>'+
    '<div class="art-tools"><button class="note-btn'+(store.notes[a.num]?' has-note':'')+'" data-note="'+a.num+'" title="ملاحظة شخصية">📝</button>'+
    '<button class="bk-btn'+(fav?' bk-on':'')+'" data-bk="'+a.num+'" title="مفضلة">'+(fav?'★':'☆')+'</button>'+
    '<button class="copy-btn" data-copy="'+a.num+'" title="نسخ رقم البند">⧉</button>'+
    '<button data-share="'+a.num+'" title="رابط">🔗</button></div></div>'+
    (a.blocks||[]).map(renderBlock).join('')+
    '<div class="note-box" id="note-'+a.num+'">'+renderNote(a.num)+'</div></article>';
}
function renderNote(num){
  const n=store.notes[num]; if(!n)return '';
  return '<div class="note-content"><div class="note-h">📝 ملاحظتك<span class="note-actions"><button data-noteedit="'+num+'">✎ تعديل</button><button data-notedel="'+num+'">🗑 حذف</button></span></div><div class="note-text">'+esc(n)+'</div></div>';
}
function editNote(num){
  const cur=store.notes[num]||'';
  const txt=prompt('اكتب ملاحظتك على البند '+toAr(num)+':',cur);
  if(txt===null)return;
  if(txt.trim())store.notes[num]=txt.trim(); else delete store.notes[num];
  save();
  const box=$('note-'+num); if(box)box.innerHTML=renderNote(num);
  const btn=document.querySelector('.note-btn[data-note="'+num+'"]'); if(btn)btn.classList.toggle('has-note',!!store.notes[num]);
  wireNotes($('content'));
}
function wireNotes(scope){
  (scope||document).querySelectorAll('[data-note]').forEach(b=>{if(b.dataset.wiredN)return;b.dataset.wiredN='1';b.addEventListener('click',()=>editNote(b.dataset.note));});
  (scope||document).querySelectorAll('[data-noteedit]').forEach(b=>b.addEventListener('click',()=>editNote(b.dataset.noteedit)));
  (scope||document).querySelectorAll('[data-notedel]').forEach(b=>b.addEventListener('click',()=>{delete store.notes[b.dataset.notedel];save();const box=$('note-'+b.dataset.notedel);if(box)box.innerHTML='';const nb=document.querySelector('.note-btn[data-note="'+b.dataset.notedel+'"]');if(nb)nb.classList.remove('has-note');toast('🗑 حُذفت الملاحظة');}));
}
function showChapter(partId,chapId,focusNum,noScroll){
  const part=SY.parts.find(p=>p.id===partId); if(!part)return false;
  const chap=part.chapters.find(c=>c.id===chapId); if(!chap)return false;
  setActivePane('tree');
  const c=$('content');
  let html='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span>'+
    '<span>'+part.icon+' القسم '+toAr(part.num)+'</span><span class="sep">›</span><b>'+esc(chap.title)+'</b></div>'+
    '<div class="chapter-head"><div class="chapter-eyebrow">'+part.icon+' القسم '+toAr(part.num)+' · '+esc(part.title)+
    (part.titleEn?' <span style="opacity:.7;direction:ltr">'+esc(part.titleEn)+'</span>':'')+'</div>'+
    '<h1>'+esc(chap.num&&chap.num!==chap.title?(toAr(chap.num)+' — '):'')+esc(chap.title)+'</h1>'+
    '<div class="jump-box"><input id="jumpInput" placeholder="رقم البند…" inputmode="decimal"><button id="jumpBtn">اقفز ↩</button>'+
    '<span style="font-size:12px;color:var(--ink-soft)">مثال: '+toAr(chap.articles[0].num)+'</span></div></div>';
  html+=chap.articles.map(renderArticle).join('');
  c.innerHTML=html;
  document.querySelectorAll('.article-link').forEach(l=>l.classList.remove('active'));
  const al=document.querySelector('.article-link[data-num="'+(focusNum||chap.articles[0].num)+'"]'); if(al)al.classList.add('active');
  wireContent(); buildOutline(part,chap); wireTools(c);
  closeDrawer();
  // glossary block init
  if($('glossSearch')){fillGlossary('');$('glossSearch').addEventListener('input',e=>fillGlossary(e.target.value));}
  const jb=$('jumpBtn'); if(jb){const go=()=>{const v=toLatin($('jumpInput').value.trim());if(ARTICLES[v])goToArticle(v);else toast('لا يوجد بند بهذا الرقم');};jb.addEventListener('click',go);$('jumpInput').addEventListener('keydown',e=>{if(e.key==='Enter')go();});}
  chap.articles.forEach(a=>pushHistory(a.num));
  location.hash='#/c/'+partId+'/'+chapId+(focusNum?('/'+focusNum):'');
  if(focusNum){focusArticle(focusNum);}
  else if(!noScroll)window.scrollTo({top:0});
  return true;
}
function flash(el){el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');}
/* تمرير مضمون للبند المطلوب: قفزة فورية (تتجاوز scroll-behavior:smooth الذي يفشل في الفصول الطويلة)
   ثم تصحيحات بعد تحميل صور الأشكال التي تزيح التخطيط */
function focusArticle(num){
  const jump=()=>{const el=$('art-'+num);if(!el)return null;
    const de=document.documentElement,prev=de.style.scrollBehavior;
    de.style.scrollBehavior='auto';
    el.scrollIntoView({block:'start'});
    de.style.scrollBehavior=prev;return el;};
  const el=jump();if(el)flash(el);
  setTimeout(jump,350);setTimeout(jump,1000);
}
function goToArticle(num){const r=ARTICLES[num];if(!r){toast('البند غير موجود');return;}openNode(r.part.id);openNode(r.chapter.id);showChapter(r.part.id,r.chapter.id,num);}

function wireContent(){
  const c=$('content');
  c.querySelectorAll('.xref[data-x]').forEach(x=>x.addEventListener('click',()=>goToArticle(x.dataset.x)));
  c.querySelectorAll('.bk-btn[data-bk]').forEach(b=>b.addEventListener('click',()=>{toggleFav(b.dataset.bk);const on=isFav(b.dataset.bk);b.classList.toggle('bk-on',on);b.textContent=on?'★':'☆';buildTree($('searchInput').value);buildFav();toast(on?'★ أُضيف للمفضلة':'أُزيل من المفضلة');}));
  c.querySelectorAll('.copy-btn[data-copy]').forEach(b=>b.addEventListener('click',()=>{navigator.clipboard&&navigator.clipboard.writeText('البند '+b.dataset.copy);b.textContent='✓';setTimeout(()=>b.textContent='⧉',1100);}));
  c.querySelectorAll('[data-share]').forEach(b=>b.addEventListener('click',()=>{const url=location.href.split('#')[0]+'#/a/'+b.dataset.share;navigator.clipboard&&navigator.clipboard.writeText(url);toast('🔗 نُسخ الرابط');}));
  c.querySelectorAll('.bc-link[data-home]').forEach(b=>b.addEventListener('click',showHome));
  c.querySelectorAll('.fig-canvas').forEach(f=>f.addEventListener('click',()=>openLightbox(f.innerHTML)));
  c.querySelectorAll('.figref[data-fig]').forEach(x=>x.addEventListener('click',()=>goToFigure(x.dataset.fig,x.dataset.art)));
  wireNotes(c);
}
/* القفز إلى شكل: انتقل لبنده ثم مرّر إليه وأومِضه */
function goToFigure(figId,artNum){
  const cur=document.querySelector('.figure[data-fig="'+(window.CSS&&CSS.escape?CSS.escape(figId):figId)+'"]');
  const scrollTo=()=>{const el=document.querySelector('.figure[data-fig="'+(window.CSS&&CSS.escape?CSS.escape(figId):figId)+'"]');if(el){el.scrollIntoView({behavior:'smooth',block:'center'});flash(el);}};
  if(cur){scrollTo();return;}
  if(artNum&&ARTICLES[artNum]){goToArticle(artNum);setTimeout(scrollTo,400);}
}

/* ============================================================
   شجرة الفهرس (Master TOC)
   ============================================================ */
function buildTree(filter){
  const tree=$('tree'); const q=normAr(filter||'');
  if(!SY.parts.length){ tree.innerHTML='<div class="tree-empty">لا محتوى في الفهرس</div>'; return; }
  let html='',any=false;
  SY.parts.forEach(part=>{
    let chHtml='',pMatch=false;
    part.chapters.forEach(chap=>{
      let aHtml='',cMatch=false;
      chap.articles.forEach(a=>{
        const doc=ART_LIST.find(x=>x.num===a.num);
        const match=!q||doc.ntext.includes(q)||normAr(a.num).includes(q);
        if(match){cMatch=pMatch=any=true;const fav=isFav(a.num);
          aHtml+='<div class="article-link" data-num="'+a.num+'" data-part="'+part.id+'" data-chap="'+chap.id+'"><span class="a-num">'+toAr(a.num)+'</span><span class="a-label">'+hl(a.title,q)+'</span><span class="a-star'+(fav?' on':'')+'">'+(fav?'★':'')+'</span></div>';}
      });
      if(cMatch)chHtml+='<div class="node tree-chapter'+(q?' open':'')+'" data-id="'+chap.id+'"><div class="node-head" data-toggle><span class="chev">▸</span><span class="n-label">'+hl(chap.title,q)+'</span><span class="n-num">'+toAr(chap.num)+'</span></div><div class="node-kids">'+aHtml+'</div></div>';
    });
    if(pMatch)html+='<div class="node tree-part'+(q?' open':'')+'" data-id="'+part.id+'"><div class="node-head" data-toggle><span class="chev">▸</span><span class="n-ico">'+part.icon+'</span><span class="n-label">القسم '+toAr(part.num)+' — '+hl(part.title,q)+'</span></div><div class="node-kids">'+chHtml+'</div></div>';
  });
  tree.innerHTML=any?html:'<div class="tree-empty">لا نتائج مطابقة 🔍</div>';
  tree.querySelectorAll('.node-head[data-toggle]').forEach(h=>h.addEventListener('click',()=>h.closest('.node').classList.toggle('open')));
  tree.querySelectorAll('.article-link').forEach(l=>l.addEventListener('click',()=>showChapter(l.dataset.part,l.dataset.chap,l.dataset.num)));
}
function openNode(id){const n=document.querySelector('.node[data-id="'+id+'"]');if(n)n.classList.add('open');}
function hl(t,q){if(!q)return esc(t);try{const re=new RegExp('('+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi');return esc(t).replace(re,'<mark>$1</mark>');}catch(e){return esc(t);}}

/* ============================================================
   الفهارس الجانبية: هجائي/جداول/أشكال/معادلات/أدوات/شخصي
   ============================================================ */
function buildAlpha(filter){
  // فهرس هجائي: المصطلحات + عناوين البنود، مع أرقام البنود التي ترد فيها
  const terms={};
  function add(term,num){const k=term.trim();if(!k)return;(terms[k]=terms[k]||new Set()).add(num);}
  (SY.glossary||[]).forEach(g=>{g.ar.split('،').forEach(t=>{const nt=normAr(t);ART_LIST.forEach(a=>{if(a.ntext.includes(nt))add(t.trim(),a.num);});});});
  ['الزحف','الانكماش','مقاومة الضغط','مقاومة الشد','معامل المرونة','التغطية','الحريق','الإسمنت','الركام','ماء الخلط','الإضافات','نسبة بواسون','تصميم الخلطة','الكانات','الأقطار','الوزن الحجمي','القوام','الزلازل','الإجهاد','الانفعال','حالة الحد'].forEach(t=>{const nt=normAr(t);ART_LIST.forEach(a=>{if(a.ntext.includes(nt))add(t,a.num);});});
  ART_LIST.forEach(a=>add(a.title,a.num));
  const q=normAr(filter||'');
  let keys=Object.keys(terms).filter(k=>!q||normAr(k).includes(q)).sort((a,b)=>a.localeCompare(b,'ar'));
  let html='',letter='';
  keys.forEach(k=>{const L=k[0];if(L!==letter){letter=L;html+='<div class="alpha-letter">'+esc(L)+'</div>';}
    const refs=[...terms[k]].sort();
    html+='<div class="alpha-row" data-go="'+refs[0]+'"><span class="alpha-term">'+esc(k)+'</span><span class="alpha-refs">'+refs.slice(0,6).map(r=>'<span class="ref-chip" data-go="'+r+'">'+toAr(r)+'</span>').join('')+'</span></div>';
  });
  $('alphaList').innerHTML=html||'<div class="tree-empty">لا نتائج</div>';
  $('alphaList').querySelectorAll('[data-go]').forEach(e=>e.addEventListener('click',ev=>{ev.stopPropagation();goToArticle(e.dataset.go);}));
}
function buildSimpleIdx(elId,arr,fmt,onclick){
  const el=$(elId);
  el.innerHTML=arr.length?arr.map((x,i)=>fmt(x,i)).join(''):'<div class="tree-empty">—</div>';
  el.querySelectorAll('[data-go]').forEach(e=>e.addEventListener('click',()=>onclick(e.dataset.go,e.dataset.fig)));
}
function buildIndexes(){
  buildAlpha('');
  buildSimpleIdx('tablesList',TABLES,t=>'<div class="alpha-row" data-go="'+t.num+'"><span class="alpha-term">'+esc(t.caption)+'</span><span class="ref-chip">'+toAr(t.num)+'</span></div>',goToArticle);
  buildSimpleIdx('figuresList',FIGURES,fg=>'<div class="alpha-row" data-go="'+fg.num+'"><span class="ref-chip" style="background:var(--blue);color:#fff">'+esc(fg.fig)+'</span><span class="alpha-term">'+esc((fg.caption||'').replace(/^الشكل\s*\([^)]*\):\s*/,''))+'</span></div>',goToArticle);
  buildSimpleIdx('eqsList',EQS,eq=>'<div class="alpha-row" data-go="'+eq.num+'"><span class="alpha-term"><span class="eq-body" style="font-size:14px">'+eq.body+'</span></span><span class="ref-chip">'+toAr(eq.num)+'</span></div>',goToArticle);
  const tl=Object.keys(T.defs).map(k=>{const t=T.defs[k];return '<div class="alpha-row" data-tool="'+k+'"><span class="alpha-term">'+t.icon+' '+esc(t.title)+'</span><span class="ref-chip">'+esc(t.cat||'')+'</span></div>';}).join('');
  $('toolsList').innerHTML=tl;$('toolsList').querySelectorAll('[data-tool]').forEach(e=>e.addEventListener('click',()=>showTool(e.dataset.tool)));
}
function buildFav(){
  const el=$('favList');let html='';
  html+='<div class="alpha-letter">⭐ المفضلة ('+toAr(store.favs.length)+')</div>';
  html+=store.favs.length?store.favs.map(n=>ARTICLES[n]?'<div class="alpha-row" data-go="'+n+'"><span class="alpha-term">'+esc(ARTICLES[n].article.title)+'</span><span class="ref-chip">'+toAr(n)+'</span></div>':'').join(''):'<div class="tree-empty" style="padding:14px">اضغط ☆ بجانب أي بند لحفظه.</div>';
  html+='<div class="alpha-letter">🕘 آخر زيارة</div>';
  html+=store.history.length?store.history.slice(0,12).map(n=>ARTICLES[n]?'<div class="alpha-row" data-go="'+n+'"><span class="alpha-term">'+esc(ARTICLES[n].article.title)+'</span><span class="ref-chip">'+toAr(n)+'</span></div>':'').join(''):'<div class="tree-empty" style="padding:14px">—</div>';
  el.innerHTML=html;
  el.querySelectorAll('[data-go]').forEach(e=>e.addEventListener('click',()=>goToArticle(e.dataset.go)));
}

/* ============================================================
   البحث الفوري
   ============================================================ */
const searchInput=$('searchInput'), searchResults=$('searchResults'), searchClear=$('searchClear');
/* ============ بحث ذكي: مرادفات هندسية + تسامح مع الأخطاء الإملائية ============ */
/* مجموعات المرادفات: أي كلمة في المجموعة تُطابق بقيتها (المصطلحات السورية/العربية الشائعة). */
const SYN_GROUPS=[
  ['خرسانة','بيتون','كونكريت','باطون'],
  ['حديد','فولاذ','تسليح','صلب','قضبان','أسياخ','حديدة'],
  ['جائز','كمرة','عتب','جسر','عارضة','جوائز','كمرات'],
  ['عمود','سارية','قائم','أعمدة','دعامة','عواميد'],
  ['بلاطة','سقف','بلاطات','أسقف','بلاطه'],
  ['أساس','قاعدة','أساسات','لبشة','حصيرة','قواعد'],
  ['زلزال','هزة','زلزالي','زلازل','سيزمي','هزات','زلزالية'],
  ['رياح','ريح','هواء','عواصف'],
  ['حمل','ثقل','فعل','تأثير','أحمال','أثقال','حمولة','أفعال'],
  ['قص','جز','قصّ'],
  ['انحناء','انعطاف','عزم','عزوم','انعطافي'],
  ['فتل','لي','التواء','برم'],
  ['إرساء','تماسك','تطويل','رسو','تلاصق','تشريك'],
  ['شد','سحب','شدّ'],
  ['ضغط','كبس','انضغاط','ضغطي'],
  ['انكماش','تقلص','تقلّص','انكماشي'],
  ['زحف','زحفان'],
  ['مرونة','مطاطية','لدونة','مطاوعة'],
  ['جدار','حائط','جدران','حيطان'],
  ['ركام','بحص','حصى','زلط','حصمة','حصويات'],
  ['شرخ','شق','تشقق','صدع','شقوق','تشققات','تصدع'],
  ['سهم','ترخيم','هطول','انحراف'],
  ['قالب','طوبار','فرم','قوالب','طوابير'],
  ['وصلة','تراكب','لحام','وصل','وصلات'],
  ['خلطة','خلط','خلطات','مزيج','عجن'],
  ['ثلج','جليد','ثلوج'],
  ['تربة','أرض','رمل','ردم'],
  ['مقاومة','إجهاد','قوة','مقاومات','إجهادات'],
  ['تمدد','تمدّد','توسع','تمددي'],
  ['معالجة','إنضاج','رش','ترطيب'],
  ['عينة','مكعب','أسطوانة','عينات','نموذج'],
  ['درجة حرارة','حرارة','حراري','تسخين'],
  ['أمان','سلامة','أمن'],
  ['تصميم','حساب','تحقيق'],
];
let SYN_MAP=null, VOCAB=null;
function buildSmart(){
  SYN_MAP={};
  SYN_GROUPS.forEach(g=>{const ng=[...new Set(g.map(normAr))];ng.forEach(w=>{SYN_MAP[w]=[...new Set((SYN_MAP[w]||[]).concat(ng.filter(x=>x!==w)))];});});
  const vs=new Set();
  const add=s=>normAr(s).split(' ').forEach(w=>{if(w.length>=3)vs.add(w);});
  ART_LIST.forEach(a=>{add(a.title);a.ntext.split(' ').forEach(w=>{if(w.length>=3)vs.add(w);});});
  (SY.glossary||[]).forEach(g=>{add(g.ar);});
  Object.keys(SY.symbols||{}).forEach(grp=>SY.symbols[grp].forEach(s=>add(s.ar||'')));
  VOCAB=[...vs];
}
/* مسافة ليفنشتاين مع خروج مبكر عند تجاوز الحدّ */
function editDist(a,b,max){
  const m=a.length,n=b.length; if(Math.abs(m-n)>max)return max+1;
  let prev=Array.from({length:n+1},(_,i)=>i);
  for(let i=1;i<=m;i++){const cur=[i];let best=i;
    for(let j=1;j<=n;j++){const c=a[i-1]===b[j-1]?0:1;cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+c);if(cur[j]<best)best=cur[j];}
    if(best>max)return max+1; prev=cur;}
  return prev[n];
}
/* توسيع الكلمة: نفسها + مرادفاتها + كلمات المعجم القريبة إملائياً (تصحيح الأخطاء) */
const _expCache={};
function expandWord(w){
  if(_expCache[w])return _expCache[w];
  const set=new Set([w]);
  (SYN_MAP[w]||[]).forEach(s=>set.add(s));
  if(w.length>=4 && VOCAB){
    const max=w.length<=5?1:2;
    for(let i=0;i<VOCAB.length;i++){const v=VOCAB[i];
      if(v===w)continue;
      if(Math.abs(v.length-w.length)>max)continue;
      if(editDist(w,v,max)<=max)set.add(v);
    }
  }
  const arr=[...set]; _expCache[w]=arr; return arr;
}
function doSearch(q){
  const nq=normAr(q); if(!nq){searchResults.classList.remove('show');return;}
  /* بحث ذكي: تقسيم لكلمات + توسيع كل كلمة بمرادفاتها وبتصحيح إملائي، ومطابقة «كل» الكلمات بأي ترتيب.
     العبارة المتجاورة الحرفية تُرجَّح أعلى. */
  if(!SYN_MAP)buildSmart();
  const words=nq.split(' ').filter(w=>w.length>0);
  const wexp=words.map(expandWord);
  const hlist=[...new Set(wexp.reduce((a,b)=>a.concat(b),[]))];
  const hasAll=t=>wexp.every(alts=>alts.some(w=>t.indexOf(w)>=0));
  const hasPhrase=t=>words.length>1&&t.indexOf(nq)>=0;
  const out=[];
  // بنود
  ART_LIST.forEach(a=>{
    const ntitle=normAr(a.title), nt=a.ntext, nnum=normAr(a.num);
    const inNum=nnum.indexOf(nq)>=0;
    const inTitle=hasAll(ntitle), inText=hasAll(nt);
    if(inNum||inTitle||inText){
      const score=inNum?0:(inTitle?(hasPhrase(ntitle)?0:1):(hasPhrase(nt)?2:3));
      out.push({cat:'البنود',num:a.num,t:'بند '+toAr(a.num)+' — '+a.title,s:snippet(a.raw,words[0]),score,go:()=>goToArticle(a.num)});
    }
  });
  // مصطلحات
  (SY.glossary||[]).forEach(g=>{if(hasAll(normAr(g.ar)+' '+normAr(g.en||'')+' '+normAr(g.fr||'')))out.push({cat:'المعجم',num:'',t:g.ar,s:g.en,score:0,go:()=>showGlossaryPage(g.ar)});});
  // رموز
  Object.keys(SY.symbols||{}).forEach(grp=>SY.symbols[grp].forEach(s=>{if(hasAll(normAr(s.ar)+' '+normAr(s.en||'')+' '+normAr(stripTags(s.sym))))out.push({cat:'الرموز',num:'',t:stripTags(s.sym)+' — '+s.ar,s:s.en,score:1,go:()=>{const m={cross:'3-2-1',materials:'3-2-2',loads:'3-2-3',internal:'3-2-4',stress:'3-2-5',other:'3-2-6'};goToArticle(m[grp]);}});}));
  // أدوات
  Object.keys(T.defs).forEach(k=>{const t=T.defs[k];if(hasAll(normAr(t.title)+' '+normAr(t.sub||'')+' '+normAr(t.cat||'')))out.push({cat:'الأدوات',num:'',t:t.icon+' '+t.title,s:t.sub,score:0,go:()=>showTool(k)});});
  // جداول/أشكال
  TABLES.forEach(t=>{if(hasAll(normAr(t.caption)))out.push({cat:'الجداول',num:t.num,t:t.caption,s:'',score:1,go:()=>goToArticle(t.num)});});
  FIGURES.forEach(fg=>{if(hasAll(normAr(fg.caption||'')))out.push({cat:'الأشكال',num:fg.num,t:fg.caption,s:'',score:1,go:()=>goToArticle(fg.num)});});
  out.sort((a,b)=>a.score-b.score);
  const top=out.slice(0,40);
  if(!top.length){searchResults.innerHTML='<div class="sr-empty">لا نتائج لـ «'+esc(q)+'» 🔍<div style="font-size:12px;margin-top:6px;opacity:.8">جرّب كلمات أقل أو رقم البند</div></div>';searchResults.classList.add('show');return;}
  let html='',cat='';
  top.forEach((r,i)=>{if(r.cat!==cat){cat=r.cat;html+='<div class="sr-cat">'+cat+' ('+top.filter(x=>x.cat===cat).length+')</div>';}
    html+='<div class="sr-item" data-i="'+i+'">'+(r.num?'<span class="sr-num">'+toAr(r.num)+'</span>':'')+'<div><div class="sr-t">'+hlWords(r.t,hlist)+'</div>'+(r.s?'<div class="sr-s">'+hlWords(r.s.slice(0,90),hlist)+'</div>':'')+'</div></div>';});
  searchResults.innerHTML=html;searchResults.classList.add('show');
  searchResults.querySelectorAll('.sr-item').forEach(it=>it.addEventListener('click',()=>{top[+it.dataset.i].go();closeSearch();}));
  window._srTop=top;
  if(nq.length>2){store.searchLog=[q].concat(store.searchLog.filter(x=>x!==q)).slice(0,15);save();}
}
/* تظليل كل كلمة من كلمات البحث في النتيجة (مع تطبيع الأحرف) */
function hlWords(text,words){
  let r=esc(text);
  (words||[]).forEach(w=>{ if(!w||w.length<2)return;
    try{ const norm=w.replace(/[اأإآ]/g,'[اأإآ]').replace(/[يى]/g,'[يى]').replace(/[هة]/g,'[هة]');
      r=r.replace(new RegExp('('+norm+')','gi'),'<mark>$1</mark>'); }catch(e){}
  });
  return r;
}
function snippet(text,nq){const t=normAr(text);const i=t.indexOf(nq);if(i<0)return text.slice(0,80);const raw=text;const start=Math.max(0,i-30);return (start>0?'…':'')+raw.slice(start,start+90)+'…';}
function closeSearch(){searchResults.classList.remove('show');}
searchInput.addEventListener('input',debounce(e=>{searchClear.style.display=e.target.value?'block':'none';doSearch(e.target.value);buildTree(e.target.value);},120));
searchInput.addEventListener('focus',()=>{if(searchInput.value)doSearch(searchInput.value);});
searchClear.addEventListener('click',()=>{searchInput.value='';searchClear.style.display='none';closeSearch();buildTree('');});
document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))closeSearch();});

/* ============================================================
   الشريط الجانبي (Outline) + scroll-spy
   ============================================================ */
let spyObserver=null;
function buildOutline(part,chap){
  const ol=$('outline'); if(!ol)return;
  const prog=Math.round(babProgress(part)*100);
  let html='<div class="outline-title">🧭 بنية القسم '+toAr(part.num)+'</div><div class="progress-mini"><i style="width:'+prog+'%"></i></div>';
  html+='<div style="font-size:11px;color:var(--ink-soft);padding:0 8px 10px">تقدّمك في القسم: '+toAr(prog)+'%</div>';
  chap.articles.forEach(a=>{
    html+='<a class="ol-link" data-t="art-'+a.num+'">'+toAr(a.num)+' · '+esc(a.title)+'</a>';
    (a.blocks||[]).forEach(b=>{if(b.t==='heading')html+='<a class="ol-link sub" data-t="h-'+b.num+'">'+esc(b.ar)+'</a>';});
  });
  ol.innerHTML=html;
  ol.querySelectorAll('.ol-link').forEach(l=>l.addEventListener('click',()=>{const el=$(l.dataset.t);if(el){el.scrollIntoView({behavior:'smooth',block:'start'});}}));
  // scroll-spy
  if(spyObserver)spyObserver.disconnect();
  const targets=[...document.querySelectorAll('.article,.sub-head')];
  spyObserver=new IntersectionObserver(entries=>{
    entries.forEach(en=>{if(en.isIntersecting){const id=en.target.id;ol.querySelectorAll('.ol-link').forEach(l=>l.classList.toggle('active',l.dataset.t===id));}});
  },{rootMargin:'-70px 0px -70% 0px',threshold:0});
  targets.forEach(t=>spyObserver.observe(t));
}
function babProgress(part){let tot=0,vis=0;part.chapters.forEach(c=>c.articles.forEach(a=>{tot++;if(store.visited[a.num])vis++;}));return tot?vis/tot:0;}

/* ============================================================
   الصفحات الرئيسية
   ============================================================ */
function setActivePane(name){document.querySelectorAll('.idx-tab').forEach(t=>t.classList.toggle('active',t.dataset.pane===name));document.querySelectorAll('.idx-pane').forEach(p=>p.classList.toggle('active',p.id==='pane-'+name));}
function clearOutline(){if($('outline'))$('outline').innerHTML='';if(spyObserver)spyObserver.disconnect();}
function pageWrap(inner){return inner;}

function showHome(){
  clearOutline();
  if((location.hash||'')!=='#/') history.replaceState(null,'',location.pathname+location.search+'#/');
  document.querySelectorAll('.article-link').forEach(l=>l.classList.remove('active'));
  const hasParts=SY.parts.length>0;
  let cards=SY.parts.map(p=>{const prog=Math.round(babProgress(p)*100);const nA=p.chapters.reduce((s,c)=>s+c.articles.length,0);
    return '<div class="home-card" data-part="'+p.id+'" data-chap="'+p.chapters[0].id+'"><div class="hc-ico">'+p.icon+'</div><div class="hc-t">'+esc(p.title)+'</div><div class="hc-s">'+esc(p.intro||'')+'</div><div class="hc-meta"><span class="mini-tag">'+toAr(nA)+' بند</span><span class="mini-tag">'+toAr(prog)+'% مقروء</span></div><div class="hc-prog"><i style="width:'+prog+'%"></i></div></div>';}).join('');
  const feats=[
    {ico:'🧮',t:'أدوات الحساب',s:'لا أدوات معروضة',go:'tools'},
    {ico:'❓',t:'أسئلة',s:'لا أسئلة معروضة',go:'quiz'},
    {ico:'🧠',t:'خرائط',s:'لا خرائط معروضة',go:'mind'},
    {ico:'📖',t:'معجم',s:'لا مصطلحات معروضة',go:'gloss'},
    {ico:'⚖️',t:'مقارنة',s:'لا بنود معروضة',go:'compare'},
    {ico:'🎴',t:'بطاقات',s:'لا بطاقات معروضة',go:'flash'},
    {ico:'ℹ️',t:'حول',s:'عن هذه الواجهة',go:'about'}
  ].map(f=>'<div class="feat" data-go="'+f.go+'"><div class="f-ico">'+f.ico+'</div><div><div class="f-t">'+f.t+'</div><div class="f-s">'+f.s+'</div></div></div>').join('');
  const body=hasParts
    ? '<div class="sec-title"><span class="st-bar"></span>الفهرس</div><div class="home-grid">'+cards+'</div>'
    : '<div class="welcome" style="margin-top:18px"><div class="w-ico">📭</div><h2>لا محتوى معروض</h2><p>هذه النسخة بلا نصوص ولا فهرس ولا جداول ولا أشكال.</p></div>';
  $('content').innerHTML=
    '<div class="cover"><div class="cover-badge">واجهة هندسية</div>'+
    '<h1>مرجع الخرسانة المسلحة</h1>'+
    '<p>واجهة تعمل دون إنترنت وعلى الموبايل. لا يتضمّن هذا الموقع نصاً مطبوعاً ولا جداول ولا أشكالاً من أي مرجع.</p></div>'+
    body+
    '<div class="sec-title"><span class="st-bar"></span>أقسام الواجهة</div><div class="feature-grid">'+feats+'</div>';
  $('content').querySelectorAll('.home-card').forEach(c=>c.addEventListener('click',()=>showChapter(c.dataset.part,c.dataset.chap)));
  const goMap={tools:showToolsPage,quiz:showQuiz,mind:showMindmaps,gloss:()=>showGlossaryPage(),compare:showCompare,flash:showFlashcards,about:showAbout};
  $('content').querySelectorAll('.feat[data-go]').forEach(f=>f.addEventListener('click',()=>goMap[f.dataset.go]()));
  window.scrollTo({top:0});closeDrawer();
}

function showToolsPage(){clearOutline();setActivePane('tools');location.hash='#/tools';
  const cats={};Object.keys(T.defs).forEach(k=>{const t=T.defs[k];(cats[t.cat]=cats[t.cat]||[]).push(k);});
  let html='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>أدوات الحساب</b></div><div class="chapter-head"><div class="chapter-eyebrow">🧮 صندوق الأدوات الهندسية</div><h1>أدوات الحساب التفاعلية</h1></div>';
  Object.keys(cats).forEach(cat=>{html+='<div class="sec-title"><span class="st-bar"></span>'+esc(cat)+'</div><div class="home-grid">'+
    cats[cat].map(k=>{const t=T.defs[k];return '<div class="home-card" data-tool="'+k+'"><div class="hc-ico">'+t.icon+'</div><div class="hc-t">'+esc(t.title)+'</div><div class="hc-s">'+esc(t.sub||'')+'</div></div>';}).join('')+'</div>';});
  $('content').innerHTML=html;
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  $('content').querySelectorAll('[data-tool]').forEach(c=>c.addEventListener('click',()=>showTool(c.dataset.tool)));
  window.scrollTo({top:0});closeDrawer();
}
function showTool(kind){clearOutline();const t=T.defs[kind];if(!t)return;location.hash='#/tool/'+kind;
  const used=TOOLS_IN.find(x=>x.kind===kind); const refNum=used?used.num:(t.ref&&ARTICLES[t.ref]?t.ref:'');
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠</span><span class="sep">›</span><span class="bc-link" data-tools="1">🧮 الأدوات</span><span class="sep">›</span><b>'+esc(t.title)+'</b></div>'+
    renderToolCard(kind)+(refNum?'<div style="text-align:center;margin-top:12px"><span class="xref" data-x="'+refNum+'">📖 انتقل إلى البند المرجعي ('+toAr(refNum)+')</span></div>':'');
  $('content').querySelector('[data-home]').addEventListener('click',showHome);
  $('content').querySelector('[data-tools]').addEventListener('click',showToolsPage);
  const xr=$('content').querySelector('.xref');if(xr)xr.addEventListener('click',()=>goToArticle(xr.dataset.x));
  wireTools($('content'));window.scrollTo({top:0});closeDrawer();
}

/* ===== بنك الأسئلة ===== */
let quizState=null;
function showQuiz(){clearOutline();location.hash='#/quiz';
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>بنك الأسئلة</b></div>'+
    '<div class="chapter-head"><div class="chapter-eyebrow">❓ اختبار</div><h1>أسئلة</h1></div>'+
    '<div class="quiz-wrap"><div class="quiz-setup"><div class="seg" id="lvlSeg"><button data-l="all" class="active">الكل</button><button data-l="student">طالب</button><button data-l="engineer">مهندس</button></div></div>'+
    '<div id="quizArea"></div></div>';
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  $('lvlSeg').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{$('lvlSeg').querySelectorAll('button').forEach(x=>x.classList.remove('active'));b.classList.add('active');startQuiz(b.dataset.l);}));
  startQuiz('all');window.scrollTo({top:0});closeDrawer();
}
function startQuiz(level){
  const qs=(SY.questions||[]).filter(q=>level==='all'||q.level===level).slice(0,15);
  quizState={qs,i:0,score:0,answered:[],level:level};renderQuiz();
}
function renderQuiz(){
  const s=quizState;const area=$('quizArea');if(!s.qs.length){area.innerHTML='<div class="welcome"><div class="w-ico">📭</div><h2>لا أسئلة لهذا المستوى</h2></div>';return;}
  if(s.i>=s.qs.length){const pct=Math.round(s.score/s.qs.length*100);
    const key='lvl_'+(s.level||'all');const prevBest=store.quiz[key]||0;const best=Math.max(prevBest,pct);store.quiz[key]=best;save();
    const isNewBest=pct>=best&&pct>prevBest;
    area.innerHTML='<div class="q-card q-score"><div class="big">'+toAr(pct)+'%</div><h2 class="font-cairo">أصبت '+toAr(s.score)+' من '+toAr(s.qs.length)+'</h2><p style="color:var(--ink-soft);margin:8px 0 6px">'+(pct>=80?'ممتاز':pct>=50?'جيد':'يحتاج مراجعة')+'</p><p style="margin:0 0 18px;font-family:\'Cairo\';font-weight:700;color:var(--green)">'+(isNewBest?'🎉 رقم قياسي جديد!':'🏅 أفضل نتيجة لك: '+toAr(best)+'%')+'</p><div class="q-nav" style="justify-content:center"><button id="qRetry">🔄 إعادة</button><button class="sec" id="qHome">الرئيسية</button></div></div>';
    $('qRetry').addEventListener('click',()=>{s.i=0;s.score=0;s.answered=[];renderQuiz();});$('qHome').addEventListener('click',showHome);return;}
  const q=s.qs[s.i];const lvlName={student:'طالب',engineer:'مهندس'}[q.level]||'';
  let opts='';
  if(q.type==='mcq')opts=q.options.map((o,i)=>'<button class="q-opt" data-i="'+i+'">'+esc(o)+'</button>').join('');
  else opts='<button class="q-opt" data-i="1">✔ صحيح</button><button class="q-opt" data-i="0">✘ خطأ</button>';
  area.innerHTML='<div class="q-progress"><i style="width:'+(s.i/s.qs.length*100)+'%"></i></div>'+
    '<div class="q-card"><div class="q-meta"><span>سؤال '+toAr(s.i+1)+' / '+toAr(s.qs.length)+'</span><span class="mini-tag">'+lvlName+'</span></div>'+
    '<div class="q-text">'+esc(q.q)+'</div><div id="qOpts">'+opts+'</div>'+
    '<div class="q-exp" id="qExp"></div>'+
    '<div class="q-nav" style="margin-top:14px"><button class="sec" id="qSkip">تخطٍّ</button><button id="qNext" disabled>التالي ←</button></div></div>';
  const correct=q.type==='tf'?(q.answer?1:0):q.answer;
  let done=false;
  area.querySelectorAll('.q-opt').forEach(btn=>btn.addEventListener('click',()=>{
    if(done)return;done=true;const pick=+btn.dataset.i;
    area.querySelectorAll('.q-opt').forEach(b=>{const bi=+b.dataset.i;if(bi===correct)b.classList.add('correct');else if(bi===pick)b.classList.add('wrong');b.style.pointerEvents='none';});
    if(pick===correct)s.score++;
    const exp=$('qExp');exp.innerHTML='<b>'+(pick===correct?'✅ إجابة صحيحة':'❌ إجابة خاطئة')+'</b><br>'+esc(q.exp||'')+(q.ref?' <span class="xref" data-x="'+q.ref+'">انظر البند '+toAr(q.ref)+'</span>':'');exp.classList.add('show');
    const xr=exp.querySelector('.xref');if(xr)xr.addEventListener('click',()=>goToArticle(xr.dataset.x));
    $('qNext').disabled=false;
  }));
  $('qNext').addEventListener('click',()=>{s.i++;renderQuiz();});
  $('qSkip').addEventListener('click',()=>{s.i++;renderQuiz();});
}

/* ===== الخرائط الذهنية ===== */
function showMindmaps(){clearOutline();location.hash='#/mind';
  let html='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>الخرائط</b></div><div class="chapter-head"><div class="chapter-eyebrow">🧠 خرائط</div><h1>الخرائط</h1></div>';
  if(!SY.parts.length) html+='<div class="welcome"><div class="w-ico">📭</div><h2>لا خرائط معروضة</h2></div>';
  SY.parts.forEach(p=>{html+='<div class="sec-title"><span class="st-bar"></span>'+p.icon+' '+esc(p.title)+'</div><div class="mindmap">'+mindmapSVG(p)+'</div>';});
  $('content').innerHTML=html;$('content').querySelector('.bc-link').addEventListener('click',showHome);
  $('content').querySelectorAll('[data-go]').forEach(e=>e.addEventListener('click',()=>{const r=ARTICLES[e.dataset.go];if(r)showChapter(r.part.id,r.chapter.id,e.dataset.go);}));
  window.scrollTo({top:0});closeDrawer();
}
function mindmapSVG(part){
  const chaps=part.chapters;const rowH=46;let leaves=0;chaps.forEach(c=>leaves+=Math.max(1,c.articles.length));
  const H=Math.max(160,leaves*rowH+20),W=620;const rootX=W-150,cx=W-330,lx=40;
  let y=20,g='';const rootY=H/2;
  chaps.forEach(c=>{const n=Math.max(1,c.articles.length);const cYs=[];
    c.articles.forEach((a,i)=>{const ly=y+i*rowH+rowH/2;cYs.push(ly);
      g+=`<path class="mm-edge" d="M${lx+150},${ly} C${(lx+150+cx)/2},${ly} ${(lx+150+cx)/2},${ly} ${cx},${ly}"/>`;
      g+=`<g class="mm-node mm-leaf" data-go="${a.num}" style="cursor:pointer"><rect x="${lx}" y="${ly-15}" width="150" height="30" rx="8"/><text x="${lx+75}" y="${ly+4}" text-anchor="middle">${esc(toAr(a.num))} ${esc(trunc(a.title,16))}</text></g>`;});
    const cMid=(cYs[0]+cYs[cYs.length-1])/2;
    g+=`<path class="mm-edge" d="M${cx-120},${cMid} C${(cx-120+rootX)/2},${cMid} ${(cx-120+rootX)/2},${rootY} ${rootX},${rootY}"/>`;
    cYs.forEach(ly=>{g+=`<path class="mm-edge" d="M${cx},${ly} L${cx},${cMid} L${cx-120},${cMid}"/>`;});
    g+=`<g class="mm-node"><rect x="${cx-120}" y="${cMid-16}" width="125" height="32" rx="9"/><text x="${cx-57}" y="${cMid+4}" text-anchor="middle">${esc(trunc(c.title,16))}</text></g>`;
    y+=n*rowH;});
  g+=`<g class="mm-node mm-root"><rect x="${rootX}" y="${rootY-22}" width="135" height="44" rx="12"/><text x="${rootX+67}" y="${rootY+5}" text-anchor="middle">القسم ${esc(toAr(part.num))}</text></g>`;
  return `<svg class="mm-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
function trunc(s,n){s=String(s);return s.length>n?s.slice(0,n)+'…':s;}

/* ===== المعجم (صفحة) ===== */
function showGlossaryPage(focus){clearOutline();location.hash='#/gloss';
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>المعجم</b></div><div class="chapter-head"><div class="chapter-eyebrow">📖 معجم</div><h1>المعجم</h1></div><div class="article">'+renderGlossary()+'</div>';
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  fillGlossary(focus||'');const gs=$('glossSearch');if(gs){if(focus)gs.value=focus;gs.addEventListener('input',e=>fillGlossary(e.target.value));}
  window.scrollTo({top:0});closeDrawer();
}

/* ===== مقارنة البنود ===== */
function showCompare(){clearOutline();location.hash='#/compare';
  if(!ART_LIST.length){
    $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>مقارنة</b></div><div class="welcome"><div class="w-ico">📭</div><h2>لا محتوى للمقارنة</h2></div>';
    $('content').querySelector('.bc-link').addEventListener('click',showHome);
    window.scrollTo({top:0});closeDrawer();return;
  }
  const opts=ART_LIST.map(a=>'<option value="'+a.num+'">'+toAr(a.num)+' — '+esc(a.title)+'</option>').join('');
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>مقارنة</b></div><div class="chapter-head"><div class="chapter-eyebrow">⚖️ جنباً إلى جنب</div><h1>مقارنة</h1></div>'+
    '<div class="cmp-grid"><div class="cmp-col"><select class="cmp-pick" id="cmpA">'+opts+'</select><div id="cmpAout"></div></div><div class="cmp-col"><select class="cmp-pick" id="cmpB">'+opts+'</select><div id="cmpBout"></div></div></div>';
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  const render=(sel,out)=>{const a=ARTICLES[$(sel).value];if(a)$(out).innerHTML='<h3 class="art-title" style="margin-bottom:10px">'+esc(a.article.title)+'</h3>'+(a.article.blocks||[]).map(renderBlock).join('');wireTools($(out));};
  $('cmpA').addEventListener('change',()=>render('cmpA','cmpAout'));$('cmpB').addEventListener('change',()=>render('cmpB','cmpBout'));
  $('cmpA').selectedIndex=ART_LIST.findIndex(a=>a.num==='4-2-8');$('cmpB').selectedIndex=ART_LIST.findIndex(a=>a.num==='4-2-9');
  render('cmpA','cmpAout');render('cmpB','cmpBout');window.scrollTo({top:0});closeDrawer();
}

/* ===== بطاقات المراجعة ===== */
const FLASH=[];
let flashI=0;
function showFlashcards(){clearOutline();location.hash='#/flash';flashI=0;
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>بطاقات المراجعة</b></div><div class="chapter-head"><div class="chapter-eyebrow">🎴 مراجعة سريعة</div><h1>بطاقات المراجعة السريعة</h1></div><div id="flashArea"></div>';
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  if(!FLASH.length){$('flashArea').innerHTML='<div class="welcome"><div class="w-ico">📭</div><h2>لا بطاقات معروضة</h2></div>';window.scrollTo({top:0});closeDrawer();return;}
  renderFlash();window.scrollTo({top:0});closeDrawer();
}
function renderFlash(){const c=FLASH[flashI];
  $('flashArea').innerHTML='<div class="flash-card" id="fcard"><div class="flash-inner"><div class="flash-face"><div class="fc-q">'+esc(c.q)+'</div><div class="flash-hint">اضغط لقلب البطاقة 🔄</div></div><div class="flash-face back"><div class="fc-a">'+esc(c.a)+'</div></div></div></div>'+
    '<div class="q-nav" style="max-width:560px;margin:0 auto"><button class="sec" id="fPrev">→ السابقة</button><span style="color:var(--ink-soft);font-weight:700">'+toAr(flashI+1)+' / '+toAr(FLASH.length)+'</span><button id="fNext">التالية ←</button></div>';
  $('fcard').addEventListener('click',()=>$('fcard').classList.toggle('flipped'));
  $('fPrev').addEventListener('click',()=>{flashI=(flashI-1+FLASH.length)%FLASH.length;renderFlash();});
  $('fNext').addEventListener('click',()=>{flashI=(flashI+1)%FLASH.length;renderFlash();});
}

/* ===== حول والترخيص ===== */
function showAbout(){clearOutline();location.hash='#/about';
  $('content').innerHTML='<div class="breadcrumb"><span class="bc-link" data-home="1">🏠 الرئيسية</span><span class="sep">›</span><b>حول</b></div><div class="chapter-head"><div class="chapter-eyebrow">ℹ️ عن المنتج</div><h1>حول التطبيق والترخيص</h1></div>'+
    '<div class="about-card"><h3>مرجع الخرسانة المسلحة</h3><p>واجهة مساعدة للتصفح دون إنترنت. هذه النسخة لا تتضمّن نصوصاً ولا جداول ولا أشكالاً من أي مرجع مطبوع.</p></div>'+
    '<div class="about-card"><h3>📲 ثبّت التطبيق على جهازك</h3><p>يعمل التطبيق بالكامل دون إنترنت بعد أول فتح. ثبّته على الشاشة الرئيسية ليفتح كتطبيق مستقل.</p><button class="install-btn" id="installBtn" style="margin-top:8px;background:var(--orange);color:#fff;border:none;border-radius:11px;padding:11px 20px;font-family:\'Cairo\';font-weight:800;font-size:14px;cursor:pointer">📲 تثبيت التطبيق الآن</button><p id="installHint" style="color:var(--ink-soft);font-size:12.5px;margin-top:8px">إن لم يظهر الزر: على آيفون استعمل «المشاركة ⬆️ ← إضافة إلى الشاشة الرئيسية»، وعلى أندرويد/الكمبيوتر من قائمة المتصفح «تثبيت التطبيق».</p></div>'+
    '<div class="about-card"><h3>⚖️ إخلاء مسؤولية</h3><p>هذه الواجهة أداة مساعدة. المسؤولية الهندسية الكاملة تقع على المهندس المصمّم والمنفّذ، ويجب الرجوع إلى المرجع الرسمي المعتمد قبل أي قرار تصميمي أو تنفيذي.</p></div>'+
    '<div class="about-card" style="text-align:center;color:var(--ink-soft);font-size:12.5px"><b style="color:var(--orange-dark)">الإصدار ٢٫٠</b> · بلا محتوى مطبوع</div>';
  $('content').querySelector('.bc-link').addEventListener('click',showHome);
  const ib=$('installBtn'); if(ib)ib.addEventListener('click',()=>{ const e=window._installEvt; if(e&&e.prompt){ e.prompt(); if(e.userChoice)e.userChoice.then(()=>{window._installEvt=null;document.body.classList.remove('can-install');}); } else toast('استعمل قائمة المتصفح لتثبيت التطبيق'); });
  window.scrollTo({top:0});closeDrawer();
}

/* ============================================================
   عناصر التحكم بالواجهة
   ============================================================ */
function closeDrawer(){document.body.classList.remove('drawer-open');}
$('menuBtn').addEventListener('click',()=>document.body.classList.toggle('drawer-open'));
$('overlay').addEventListener('click',closeDrawer);
$('crestBtn').addEventListener('click',showHome);$('brandBtn').addEventListener('click',showHome);
$('expandAll').addEventListener('click',()=>document.querySelectorAll('#tree .node').forEach(n=>n.classList.add('open')));
$('collapseAll').addEventListener('click',()=>document.querySelectorAll('#tree .node').forEach(n=>n.classList.remove('open')));
document.querySelectorAll('.idx-tab').forEach(t=>t.addEventListener('click',()=>{setActivePane(t.dataset.pane);if(t.dataset.pane==='fav')buildFav();}));
$('alphaSearch').addEventListener('input',debounce(e=>buildAlpha(e.target.value),120));

// EN toggle
const enBtn=$('enToggle');if(store.showEn)document.body.classList.add('show-en');
enBtn.classList.toggle('active',!!store.showEn);
enBtn.addEventListener('click',()=>{document.body.classList.toggle('show-en');store.showEn=document.body.classList.contains('show-en');save();});
// font size
let fs=store.fs||1;const applyFs=()=>document.documentElement.style.setProperty('--fs',fs);applyFs();
$('fontUp').addEventListener('click',()=>{fs=Math.min(1.4,fs+0.1);store.fs=fs;save();applyFs();});
$('fontDown').addEventListener('click',()=>{fs=Math.max(0.85,fs-0.1);store.fs=fs;save();applyFs();});
// theme
const themeBtn=$('themeBtn');
function applyTheme(){if(store.theme==='dark'){document.documentElement.setAttribute('data-theme','dark');themeBtn.textContent='☀️';}else{document.documentElement.removeAttribute('data-theme');themeBtn.textContent='🌙';}}
applyTheme();themeBtn.addEventListener('click',()=>{store.theme=store.theme==='dark'?'light':'dark';save();applyTheme();});

/* lightbox */
function openLightbox(html){$('lbContent').innerHTML=html;$('lightbox').classList.add('show');}
$('lbClose').addEventListener('click',()=>$('lightbox').classList.remove('show'));
$('lightbox').addEventListener('click',e=>{if(e.target.id==='lightbox')$('lightbox').classList.remove('show');});

/* toast */
let toastT;function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),1900);}
window._toast=toast;

/* FAB calculator */
$('fabBtn').addEventListener('click',()=>$('fabPanel').classList.toggle('show'));
$('fabClose').addEventListener('click',()=>$('fabPanel').classList.remove('show'));
(function(){const keys=['7','8','9','÷','4','5','6','×','1','2','3','−','0','.','C','+','='];let expr='';
  const disp=$('fabDisp');
  $('fabKeys').innerHTML=keys.map(k=>{const op=['÷','×','−','+'].includes(k);const eq=k==='=';return '<button class="'+(eq?'eq':op?'op':'')+'" data-k="'+k+'">'+k+'</button>';}).join('');
  $('fabKeys').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.k;
    if(k==='C'){expr='';disp.value='0';return;}
    if(k==='='){try{const e=expr.replace(/÷/g,'/').replace(/×/g,'*').replace(/−/g,'-');const r=Function('"use strict";return ('+e+')')();disp.value=(Math.round(r*1e6)/1e6);expr=String(r);}catch(_){disp.value='خطأ';expr='';}return;}
    expr+=k;disp.value=expr;}));
})();

/* keyboard: focus search with / */
document.addEventListener('keydown',e=>{if(e.key==='/'&&document.activeElement!==searchInput){e.preventDefault();searchInput.focus();}if(e.key==='Escape'){closeSearch();$('lightbox').classList.remove('show');$('fabPanel').classList.remove('show');}});

/* ============================================================
   التوجيه (Hash routing) + الإقلاع
   ============================================================ */
function route(){
  const h=location.hash.slice(2).split('/').filter(Boolean); // remove '#/'
  if(!h.length){showHome();return;}
  const k=h[0];
  if(k==='c'&&h[1]&&h[2]){ if(!showChapter(h[1],h[2],h[3])) showHome(); }
  else if(k==='a'&&h[1])goToArticle(h[1]);
  else if(k==='tool'&&h[1])showTool(h[1]);
  else if(k==='tools')showToolsPage();
  else if(k==='quiz')showQuiz();
  else if(k==='mind')showMindmaps();
  else if(k==='gloss')showGlossaryPage();
  else if(k==='compare')showCompare();
  else if(k==='flash')showFlashcards();
  else if(k==='about')showAbout();
  else showHome();
}
window.addEventListener('hashchange',()=>{ // فقط للتنقل عبر الأزرار الخلفية
  // نتجنب الحلقة: route يُستدعى فقط إذا تغيّر بفعل المستخدم — نكتفي بإعادة البناء عند الحاجة
});

buildTree('');buildIndexes();buildFav();
route();
console.log('%c✅ الواجهة جاهزة','color:#FF6B1A;font-weight:bold',SY.meta);
})();
