/* ---------- utilidades ---------- */
const fmt=(n,d=2)=>n.toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d});
const MKEY="metas-eficiencia-v2",META_DEF={min:82,alvo:84,sup:87};
let metasMes={};
const validMeta=mx=>mx&&typeof mx==="object"&&+mx.min>0&&+mx.alvo>+mx.min&&+mx.sup>+mx.alvo&&+mx.sup<100;
try{
  const raw=JSON.parse(localStorage.getItem(MKEY)||"{}");
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)){
    Object.keys(raw).forEach(k=>{
      if(/^\d{4}-\d{2}$/.test(k)&&validMeta(raw[k]))metasMes[k]={min:+raw[k].min,alvo:+raw[k].alvo,sup:+raw[k].sup};
    });
  }
}catch(e){}
const saveMetas=()=>{try{localStorage.setItem(MKEY,JSON.stringify(metasMes))}catch(e){}schedulePush()};
function getMeta(m){
  const k=m||(typeof mesIn!=="undefined"&&mesIn&&mesIn.value)||keyAtual();
  return metasMes[k]?{...metasMes[k]}:{...META_DEF};
}
const fmtMeta=n=>Number.isInteger(n)?String(n):fmt(n,1);
function renderMetaCards(){
  const mt=getMeta();
  const a=document.getElementById("mValMin"),b=document.getElementById("mValAlvo"),c=document.getElementById("mValSup");
  if(a)a.textContent=fmtMeta(mt.min)+"%";
  if(b)b.textContent=fmtMeta(mt.alvo)+"%";
  if(c)c.textContent=fmtMeta(mt.sup)+"%";
}
function status(e,m){
  if(isFerias(m))return["Férias","purple"];
  if(e===null)return["Sem dados",""];
  const mt=getMeta(m);
  if(e>=mt.sup)return["Superação","blue"];
  if(e>=mt.alvo)return["Alvo","green"];
  if(e>=mt.min)return["Mínima","amber"];
  return["Abaixo","red"];
}
const eff=(l,f)=>l>0?(f/l)*100:null;

/* ---------- abas ---------- */
const ABAS=["Eficiência","Prêmio","Simulação","Retornos"];
let aba=0;
const tabs=document.getElementById("tabs");
ABAS.forEach((t,i)=>{
  const b=document.createElement("button");
  b.className="tab";
  b.setAttribute("role","tab");
  b.textContent=t;
  if(t==="Retornos"){
    const c=document.createElement("span");
    c.id="cnt";c.className="cnt";c.hidden=true;
    b.append(" ",c);
  }
  b.onclick=()=>{aba=i;showTab()};
  tabs.appendChild(b);
});
function showTab(){
  const g=id=>document.getElementById(id);
  [...tabs.children].forEach((x,j)=>x.setAttribute("aria-selected",j===aba));
  const led=aba===0,pre=aba===1,sim=aba===2,age=aba===3;
  g("v-pre").hidden=!pre;g("v-led").hidden=!led;g("v-sim").hidden=!sim;g("v-age").hidden=!age;
  g("bh1").textContent=age?"Retornos":pre?"Prêmio":sim?"Simulação":"Eficiência";
  g("selMes").hidden=!led;
  g("btnFerias").hidden=!led;
  g("bsub").textContent=age
    ?"Retornos – programe retornos e receba alertas no horário marcado."
    :pre?"Prêmio – acompanhe a meta do mês, lance o prêmio diário e apure sua RV conforme o Aditivo."
    :sim?"Simulação – teste cenários de prêmio, eficiência e RV sem alterar seus dados reais."
    :"Eficiência – informe os dados do mês e acompanhe as metas.";
  updateFeriasUI();
  if(led)renderLeads();
  if(pre)buildPremio();
  if(sim)renderSim();
  if(age)renderAg();
}
function tick(){if(window.__agReady)checkAlarms(new Date())}
tick();setInterval(tick,1000);

/* ---------- Leads & Eficiência ---------- */
const ETAPAS=["Fase 1","Fase 2","Fase 3","Fase 4","Fase 5","Fase 6","Perdidos"];
const SMIN=70,SMAX=95;
const KEY="leads-eficiencia-v3";
let store={};
try{store=JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){store={}}
if(Object.keys(store).length===0)store["2026-09"]=[10,8,9,13,5,380,25];
const mesIn=document.getElementById("mes");
mesIn.value=keyAtual();
function blank(){return ETAPAS.map(()=>0)}
function cur(){const m=mesIn.value||"2026-09";if(!Array.isArray(store[m])||store[m].length!==7)store[m]=blank();return store[m]}
function save(){try{localStorage.setItem(KEY,JSON.stringify(store))}catch(e){}schedulePush()}
const soma=a=>a.reduce((x,y)=>x+y,0);
function calc(arr){return{tot:soma(arr),f6:arr[5],perd:arr[6]+arr[4],and:soma(arr.slice(0,4))}}

function buildTables(){
  const t=document.getElementById("tb0"),m=cur();
  t.innerHTML=`<thead><tr><th>Etapa</th><th>Quantidade</th><th>Participação</th></tr></thead><tbody>`+
  ETAPAS.map((n,i)=>`<tr><td>${n}</td><td><div class="step"><button type="button" class="sb" data-d="-1" aria-label="Diminuir ${n}">−</button><input type="number" min="0" inputmode="numeric" aria-label="${n}" data-i="${i}" value="${m[i]}"><button type="button" class="sb" data-d="1" aria-label="Aumentar ${n}">+</button></div></td><td id="p0_${i}">–</td></tr>`).join("")+
  `</tbody><tfoot><tr><td>Total de Leads</td><td id="tl0">0</td><td>100%</td></tr><tr><td>Eficiência</td><td colspan="2" id="te0">–</td></tr></tfoot>`;
  t.querySelectorAll(".sb").forEach(b=>b.onclick=()=>{const inp=b.parentNode.querySelector("input");inp.value=Math.max(0,(parseInt(inp.value,10)||0)+(+b.dataset.d));inp.dispatchEvent(new Event("input"))});
  t.querySelectorAll("input").forEach(inp=>inp.oninput=()=>{
    cur()[+inp.dataset.i]=Math.max(0,parseInt(inp.value,10)||0);save();update();
  });
}

/* gauges (Chart.js + fallback canvas offline) */
const gauges=[];
const ARCO=[23,27,27,23];
function getBounds(){const mt=getMeta();return[Math.min(SMIN,Math.floor(mt.min-5)),Math.max(SMAX,Math.ceil(mt.sup+5))]}
function getPontos(){const mt=getMeta(),[sMin,sMax]=getBounds();return[[sMin,0],[mt.min,.23],[mt.alvo,.5],[mt.sup,.77],[sMax,1]]}
function escala(v){const[sMin,sMax]=getBounds(),pts=getPontos();v=Math.min(sMax,Math.max(sMin,v));for(let i=1;i<pts.length;i++){const[a,fa]=pts[i-1],[b,fb]=pts[i];if(v<=b)return fa+(v-a)/(b-a)*(fb-fa)}return 1}
const needle={id:"needle",afterDatasetsDraw(ch){
  const{ctx}=ch,m=ch.getDatasetMeta(0).data[0];if(!m)return;
  const cs=getComputedStyle(document.documentElement),ink=cs.getPropertyValue("--ink").trim()||"#222",mut=cs.getPropertyValue("--muted").trim()||"#666";
  const mt=getMeta(),fr=escala,[sMin]=getBounds();
  ctx.save();
  ctx.font="13px Segoe UI, system-ui, sans-serif";ctx.fillStyle=mut;ctx.textAlign="center";ctx.textBaseline="middle";
  [mt.min,mt.alvo,mt.sup].forEach(v=>{
    const a=Math.PI+Math.PI*fr(v),r=m.outerRadius+17;
    ctx.fillText(fmtMeta(v)+"%",m.x+r*Math.cos(a),m.y+r*Math.sin(a));
    ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(m.x+m.innerRadius*Math.cos(a),m.y+m.innerRadius*Math.sin(a));
    ctx.lineTo(m.x+m.outerRadius*Math.cos(a),m.y+m.outerRadius*Math.sin(a));ctx.stroke();
  });
  const v=ch.$val==null?sMin:ch.$val,a=Math.PI+Math.PI*fr(v),len=m.outerRadius*0.92;
  ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=3;ctx.lineCap="round";
  ctx.beginPath();ctx.moveTo(m.x,m.y);ctx.lineTo(m.x+len*Math.cos(a),m.y+len*Math.sin(a));ctx.stroke();
  ctx.beginPath();ctx.arc(m.x,m.y,6,0,Math.PI*2);ctx.fill();
  ctx.restore();
}};
function drawOfflineGauge(val){
  const cv=document.getElementById("g0");if(!cv)return;
  const ctx=cv.getContext("2d"),w=cv.width=300,h=cv.height=175;
  ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h-18,r=106,lw=24,cols=["#d64545","#e8a317","#2e9e5b","#0a5ad6"],segs=[0,.23,.50,.77,1];
  for(let i=0;i<4;i++){
    ctx.beginPath();ctx.strokeStyle=cols[i];ctx.lineWidth=lw;
    ctx.arc(cx,cy,r,Math.PI+Math.PI*segs[i]+0.02,Math.PI+Math.PI*segs[i+1]-0.02);ctx.stroke();
  }
  const cs=getComputedStyle(document.documentElement),ink=cs.getPropertyValue("--ink").trim()||"#222";
  const[sMin]=getBounds(),v=val==null?sMin:val,a=Math.PI+Math.PI*escala(v);
  ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=3;ctx.lineCap="round";
  ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+r*0.9*Math.cos(a),cy+r*0.9*Math.sin(a));ctx.stroke();
  ctx.beginPath();ctx.arc(cx,cy,6,0,Math.PI*2);ctx.fill();
}
function initGauges(){
  if(gauges.length||typeof Chart==="undefined")return;
  for(let i=0;i<1;i++){
    gauges.push(new Chart(document.getElementById("g"+i),{
      type:"doughnut",
      data:{datasets:[{data:ARCO,backgroundColor:["#d64545","#e8a317","#2e9e5b","#0a5ad6"],borderWidth:0,spacing:4}]},
      options:{rotation:-90,circumference:180,cutout:"62%",aspectRatio:1.7,layout:{padding:{top:30,left:32,right:32,bottom:0}},
        plugins:{legend:{display:false},tooltip:{enabled:false}},animation:{duration:350}},
      plugins:[needle]
    }));
  }
}
window.addEventListener("load",()=>{if(!gauges.length&&typeof Chart!=="undefined"){initGauges();if(aba===0)update()}});
function update(){
  const k=mesIn.value,fer=isFerias(k);
  const c=calc(cur()),e=eff(c.tot,c.f6),[txt,cls]=status(e,k);
  cur().forEach((q,i)=>{document.getElementById("p0_"+i).textContent=c.tot>0?fmt(q/c.tot*100)+"%":"–"});
  document.getElementById("tl0").textContent=c.tot;
  document.getElementById("te0").textContent=e===null?"–":fmt(e)+"%";
  document.getElementById("v0").textContent=e===null?"–":fmt(e)+"%";
  const tg=document.getElementById("t0");tg.textContent=txt;tg.className="tag "+cls;
  const gVal=fer&&e===null?null:e;if(gauges[0]){gauges[0].$val=gVal;gauges[0].update()}else{drawOfflineGauge(gVal)}
  renderPrev();renderHist();
}
function renderPrev(){
  const k=mesIn.value,fer=isFerias(k);
  const a=cur(),c=calc(a),trab=a[0]+a[1]+a[2]+a[3],f6=a[4]+a[5],tot=c.tot,box=document.getElementById("prev");
  if(fer){
    box.innerHTML=`<div class="sub" style="color:var(--purple-ink);font-weight:600">🏖️ Metas congeladas neste mês (Modo Férias de 30 dias ativo).</div>`;
    return;
  }
  if(tot===0){box.innerHTML='<div class="sub">Informe os leads da carteira para ver as projeções.</div>';return}
  const mt=getMeta(),teto=((f6+trab)/tot)*100,E=1e-9;
  const cards=[["Mínima",mt.min,"amber"],["Alvo",mt.alvo,"green"],["Superação",mt.sup,"blue"]].map(([nm,pctM,cl])=>{
    const M=pctM/100;
    const nec=Math.max(0,Math.ceil(M*tot-f6-E)),fora=Math.max(0,Math.ceil((M*tot-f6)/(1-M)-E));
    let A,B,C="";
    if(nec===0){A=B='<b class="ok">Meta já atingida</b>'}
    else{
      A=nec<=trab?`Fechar <b>${nec}</b> de <b>${trab}</b> leads (Fases 1 a 4)<div class="sub">Conversão exigida: ${fmt(nec/trab*100)}% desse saldo</div>`
        :`<b class="late">Faltam ${nec} vendas, mas só há ${trab} nas Fases 1 a 4</b>`;
      B=`<b>+${fora}</b> vendas novas de fora<div class="sub">sem fechar nenhum lead das Fases 1 a 4</div>`;
      if(nec>trab){const r=Math.max(0,Math.ceil((M*tot-(f6+trab))/(1-M)-E));
        C=`<div class="pv"><span class="pl">C) Cenário combinado</span>Fechando todos os <b>${trab}</b> das Fases 1–4, ainda faltam <b>+${r}</b> vendas de fora</div>`}
    }
    return`<section class="card agc"><h2>Meta ${nm} <span class="tag ${cl}" style="margin:0 0 0 6px">${fmtMeta(pctM)}%</span></h2><div class="pv"><span class="pl">A) Fechando leads atuais</span>${A}</div><div class="pv"><span class="pl">B) Vendas novas de fora</span>${B}</div>${C}</section>`;
  }).join("");
  box.innerHTML=`<div class="metas"><div><b>${trab}</b><span>Leads trabalháveis (Fases 1 a 4), ainda abertos para conversão</span></div><div><b>${fmt(teto)}%</b><span>Teto de eficiência usando só as Fases 1 a 4</span></div></div><div class="grid">${cards}</div>`;
}
function renderHist(){
  const allKeys=new Set(Object.keys(store));
  Object.keys(P.m||{}).forEach(k=>{if(P.m[k]&&P.m[k].ferias)allKeys.add(k)});
  const ms=[...allKeys].filter(k=>/^\d{4}-\d{2}$/.test(k)).sort().reverse();
  document.getElementById("hist").innerHTML=`<thead><tr><th>Mês</th><th>Total de Leads</th><th>Vendas</th><th>Eficiência</th><th>Status</th></tr></thead><tbody>`+
  ms.map(m=>{
    const arr=Array.isArray(store[m])&&store[m].length===7?store[m]:blank();
    const c=calc(arr),fer=isFerias(m);
    if(c.tot===0&&!fer)return"";
    const e=eff(c.tot,c.f6),[tx,k]=status(e,m),[y,mo]=m.split("-");
    const effTxt=e===null?"–":fmt(e)+"%";
    return`<tr><td>${mo}/${y}</td><td>${c.tot}</td><td>${c.f6}</td><td>${effTxt}</td><td><span class="tag ${k}" style="margin:0">${tx}</span></td></tr>`;
  }).join("")+"</tbody>";
}
/* seletor de mês personalizado */
const MESES=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const mLbl=k=>{const[y,m]=k.split("-");return MESES[+m-1]+" de "+y};
function buildMes(){
  const n=new Date(),cur=n.getFullYear()*12+n.getMonth(),atual=keyAtual();
  let ini=cur-11;
  Object.keys(store).forEach(k=>{const[y,m]=k.split("-");const v=+y*12+(+m-1);if(!isNaN(v)&&v<ini)ini=v});
  Object.keys(P.m||{}).forEach(k=>{const[y,m]=k.split("-");const v=+y*12+(+m-1);if(!isNaN(v)&&v<ini)ini=v});
  const keys=[];for(let v=ini;v<=cur+1;v++)keys.push(Math.floor(v/12)+"-"+String(v%12+1).padStart(2,"0"));
  const ul=document.getElementById("mpl"),btn=document.getElementById("mpb"),txt=document.getElementById("mpt");
  ul.innerHTML=keys.map(k=>`<li role="option" tabindex="-1" data-k="${k}">${mLbl(k)}${k===atual?" <small>(atual)</small>":""}</li>`).join("");
  const mark=()=>{txt.textContent=mLbl(mesIn.value);ul.querySelectorAll("li").forEach(li=>li.setAttribute("aria-selected",li.dataset.k===mesIn.value))};
  const abrir=()=>{ul.hidden=false;btn.setAttribute("aria-expanded","true");const s=ul.querySelector('[aria-selected="true"]');if(s){ul.scrollTop=s.offsetTop-ul.clientHeight/2+s.offsetHeight/2;s.focus({preventScroll:true})}};
  const fechar=(foco)=>{ul.hidden=true;btn.setAttribute("aria-expanded","false");if(foco)btn.focus()};
  const escolher=k=>{mesIn.value=k;mark();fechar(true);mesIn.dispatchEvent(new Event("change"))};
  btn.onclick=()=>ul.hidden?abrir():fechar();
  btn.onkeydown=e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();abrir()}};
  ul.onclick=e=>{const li=e.target.closest("li");if(li)escolher(li.dataset.k)};
  ul.onkeydown=e=>{const li=document.activeElement;
    if(e.key==="ArrowDown"){e.preventDefault();(li.nextElementSibling||li).focus()}
    else if(e.key==="ArrowUp"){e.preventDefault();(li.previousElementSibling||li).focus()}
    else if(e.key==="Enter"||e.key===" "){e.preventDefault();if(li.dataset&&li.dataset.k)escolher(li.dataset.k)}
    else if(e.key==="Escape"){fechar(true)}};
  document.addEventListener("pointerdown",e=>{if(!ul.hidden&&!e.target.closest(".mp"))fechar()});
  mark();
}
function keyAtual(){const n=new Date();return n.getFullYear()+"-"+String(n.getMonth()+1).padStart(2,"0")}
function renderLeads(){renderMetaCards();initGauges();buildTables();update()}
mesIn.onchange=()=>{if(!mesIn.value)mesIn.value=keyAtual();updateFeriasUI();renderMes()};
document.getElementById("limpar").onclick=()=>{store[mesIn.value]=blank();save();renderLeads()};
window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>gauges.forEach(g=>g.update()));

/* ---------- Agendamentos ---------- */
const FASES_AG=["Fase 1","Fase 2","Fase 3","Fase 4","Fase 5","Fase 6"];
const COR_AG=["#6b7a8c","#e8a317","#12a0f0","#0a5ad6","#13a7b8","#2e9e5b"];
const AKEY="agendamentos-v1";
let ag=[];
try{const x=JSON.parse(localStorage.getItem(AKEY)||"[]");if(Array.isArray(x))ag=x}catch(e){}
const $=id=>document.getElementById(id);
const saveAg=()=>{try{localStorage.setItem(AKEY,JSON.stringify(ag))}catch(e){}schedulePush()};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fdt=ms=>new Date(ms).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
const toInp=ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16);
const findAg=id=>ag.find(a=>a.id===id);
const tagCss=f=>`background:${COR_AG[f]};${f===1?"color:#1b2430":""}`;
FASES_AG.forEach((n,i)=>$("fFase").add(new Option(n,i)));

function renderAg(){
  const now=Date.now(),p=ag.filter(a=>!a.done).sort((a,b)=>a.when-b.when),d=ag.filter(a=>a.done).sort((a,b)=>b.doneAt-a.doneAt);
  const c=$("cnt");if(c){c.textContent=p.length;c.hidden=p.length===0}
  const late=p.filter(a=>a.when<now).length;
  $("agSub").textContent=p.length?p.length+(p.length>1?" pendentes":" pendente")+(late?" • "+late+" em atraso":""):"Nenhum retorno pendente.";
  $("agGrid").innerHTML=p.length?p.map(a=>{const l=a.when<now;
    return`<section class="card agc"><h2 class="agn">${esc(a.nome)}</h2><span class="tag" style="${tagCss(a.fase)}">${FASES_AG[a.fase]}</span><div class="agd${l?" late":""}">${l?"⏰ Atrasado • ":"🗓 "}${fdt(a.when)}</div><div class="acts"><button class="btn" data-a="ok" data-id="${a.id}">Concluir</button><button class="btn" data-a="re" data-id="${a.id}">Reagendar</button><button class="btn danger" data-a="del" data-id="${a.id}">Excluir</button></div></section>`}).join(""):
    `<div class="panel empty" style="grid-column:1/-1;margin:0">Nenhum agendamento pendente. Use “+ Novo Agendamento”.</div>`;
  $("doneN").textContent=d.length;
  $("doneList").innerHTML=d.length?d.map(a=>`<div class="dn"><span><b>${esc(a.nome)}</b> • ${FASES_AG[a.fase]}</span><span class="sub" style="margin:0">agendado ${fdt(a.when)} • concluído ${fdt(a.doneAt)}</span></div>`).join(""):`<div class="sub">Nenhum retorno concluído.</div>`;
  $("limparDone").hidden=!d.length;
  $("btnNotif").hidden=!("Notification" in window)||Notification.permission!=="default";
}
function concluir(a){a.done=true;a.doneAt=Date.now();saveAg();renderAg()}

$("agGrid").onclick=e=>{
  const b=e.target.closest("button[data-a]");if(!b)return;const a=findAg(b.dataset.id);if(!a)return;
  if(b.dataset.a==="ok")concluir(a);
  else if(b.dataset.a==="re")abrirAlerta(a.id,true);
  else if(b.dataset.arm){ag=ag.filter(x=>x!==a);saveAg();renderAg()}
  else{b.dataset.arm=1;b.textContent="Confirmar?";setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent="Excluir"}},3000)}
};
$("limparDone").onclick=()=>{ag=ag.filter(a=>!a.done);saveAg();renderAg()};
$("btnNotif").onclick=()=>{try{Notification.requestPermission().then(renderAg)}catch(e){}};

/* modal novo */
$("btnNovo").onclick=()=>{$("fNome").value="";$("fFase").selectedIndex=0;$("fDt").value=toInp(Date.now()+3600000);$("mdNovo").hidden=false;setTimeout(()=>$("fNome").focus(),30)};
$("fCancel").onclick=()=>{$("mdNovo").hidden=true};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){$("mdNovo").hidden=true;$("mdMetas").hidden=true;$("mdMetaMensal").hidden=true;$("mdSync").hidden=true}});
$("fNovo").onsubmit=e=>{
  e.preventDefault();
  const nome=$("fNome").value.trim(),ms=new Date($("fDt").value).getTime();
  if(!nome||isNaN(ms))return;
  ag.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),nome,fase:+$("fFase").value,when:ms,alerted:false,done:false});
  saveAg();$("mdNovo").hidden=true;renderAg();
};

/* modal de alerta */
let alCur=null,alManual=false;const alQ=[];
function abrirAlerta(id,manual){
  const a=findAg(id);if(!a||alCur)return;
  alCur=a;alManual=!!manual;
  $("alTitulo").textContent=manual?"Reagendar retorno":"Hora do retorno!";
  $("alBell").hidden=!!manual;
  $("alNome").textContent=a.nome;
  const f=$("alFase");f.textContent=FASES_AG[a.fase];f.style.cssText=tagCss(a.fase);
  $("alHora").textContent="Agendado para "+fdt(a.when);
  $("alActs").hidden=!!manual;$("alReBox").hidden=!manual;
  $("alDt").value=toInp(Date.now()+1800000);
  $("mdAlerta").hidden=false;
}
function proximo(){while(!alCur&&alQ.length){const a=findAg(alQ.shift());if(a&&!a.done){abrirAlerta(a.id,false)}}}
function fecharAlerta(){pararVib();$("mdAlerta").hidden=true;alCur=null;proximo()}
$("alAdiar").onclick=()=>{alCur.when=Math.max(alCur.when,Date.now())+600000;alCur.alerted=false;saveAg();renderAg();fecharAlerta()};
$("alOk").onclick=()=>{concluir(alCur);fecharAlerta()};
$("alResch").onclick=()=>{$("alActs").hidden=true;$("alReBox").hidden=false};
$("alVolta").onclick=()=>{if(alManual)fecharAlerta();else{$("alReBox").hidden=true;$("alActs").hidden=false}};
$("alConf").onclick=()=>{const ms=new Date($("alDt").value).getTime();if(isNaN(ms)){$("alDt").focus();return}alCur.when=ms;alCur.alerted=false;saveAg();renderAg();fecharAlerta()};

/* alarme: som + notificação nativa */
const VIB=[1000,1000,1000,1000,1000,1000,1000,1000,1000];
function vibrar(){try{if(navigator.vibrate)navigator.vibrate(VIB)}catch(e){}}
function pararVib(){try{if(navigator.vibrate)navigator.vibrate(0)}catch(e){}}
function notificar(a){try{if("Notification" in window&&Notification.permission==="granted")new Notification("Retorno agendado",{body:a.nome+" • "+FASES_AG[a.fase]+" • "+fdt(a.when),silent:true,vibrate:VIB})}catch(e){}}
function checkAlarms(n){
  const t=n.getTime();let hit=false;
  ag.forEach(a=>{if(!a.done&&!a.alerted&&a.when<=t){a.alerted=true;alQ.push(a.id);hit=true;notificar(a)}});
  if(hit){saveAg();vibrar();renderAg()}
  else if(n.getSeconds()===0&&!$("v-age").hidden)renderAg();
  proximo();
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkAlarms(new Date())});

/* ---------- Prêmio (Aditivo Porto) & Modo Férias ---------- */
const PKEY="premio-rv-v1",META_PAD=450000;
const FER=["01-01","04-21","05-01","09-07","10-12","11-02","11-15","11-20","12-25"];
const DSEM=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const FAIXAS=[
  {f:1,de:0,ate:101838,min:0.020,alvo:0.033,sup:0.046,mon:0.010,sac:0.010,tot:0.066},
  {f:2,de:101838,ate:122913,min:0.034,alvo:0.057,sup:0.080,mon:0.017,sac:0.017,tot:0.114},
  {f:3,de:122913,ate:143988,min:0.049,alvo:0.081,sup:0.114,mon:0.024,sac:0.024,tot:0.163},
  {f:4,de:143988,ate:165063,min:0.063,alvo:0.106,sup:0.148,mon:0.032,sac:0.032,tot:0.211},
  {f:5,de:165063,ate:186138,min:0.078,alvo:0.130,sup:0.182,mon:0.039,sac:0.039,tot:0.259},
  {f:6,de:186138,ate:207213,min:0.092,alvo:0.154,sup:0.215,mon:0.046,sac:0.046,tot:0.308},
  {f:7,de:207213,ate:228288,min:0.107,alvo:0.178,sup:0.249,mon:0.053,sac:0.053,tot:0.356},
  {f:8,de:228288,ate:249363,min:0.121,alvo:0.202,sup:0.283,mon:0.061,sac:0.061,tot:0.405},
  {f:9,de:249363,ate:270438,min:0.136,alvo:0.226,sup:0.317,mon:0.068,sac:0.068,tot:0.453},
  {f:10,de:270438,ate:291513,min:0.150,alvo:0.251,sup:0.351,mon:0.075,sac:0.075,tot:0.501},
  {f:11,de:291513,ate:312588,min:0.165,alvo:0.275,sup:0.385,mon:0.082,sac:0.082,tot:0.550},
  {f:12,de:312588,ate:333663,min:0.179,alvo:0.299,sup:0.419,mon:0.090,sac:0.090,tot:0.598},
  {f:13,de:333663,ate:354738,min:0.194,alvo:0.323,sup:0.453,mon:0.097,sac:0.097,tot:0.646},
  {f:14,de:354738,ate:375813,min:0.208,alvo:0.347,sup:0.486,mon:0.104,sac:0.104,tot:0.695},
  {f:15,de:375813,ate:396888,min:0.223,alvo:0.372,sup:0.520,mon:0.111,sac:0.111,tot:0.743},
  {f:16,de:396888,ate:417963,min:0.237,alvo:0.396,sup:0.554,mon:0.119,sac:0.119,tot:0.792},
  {f:17,de:417963,ate:439038,min:0.252,alvo:0.420,sup:0.588,mon:0.126,sac:0.126,tot:0.840}
];
function getFaixa(v){
  if(v<=FAIXAS[0].ate)return FAIXAS[0];
  for(let i=1;i<FAIXAS.length;i++){if(v<=FAIXAS[i].ate)return FAIXAS[i]}
  return FAIXAS[FAIXAS.length-1];
}
let P={cfg:{},m:{}};
try{const x=JSON.parse(localStorage.getItem(PKEY)||"null");if(x&&typeof x==="object"){P.cfg=x.cfg||{};P.m=x.m||{}}}catch(e){}
const saveP=()=>{try{localStorage.setItem(PKEY,JSON.stringify(P))}catch(e){}schedulePush()};
const brl=n=>(n||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const pct3=n=>fmt(n,3)+"%";
function num(s){
  const d=String(s).replace(/\D/g,"").slice(0,13);
  if(!d)return null;
  return parseInt(d,10)/100;
}
const numF=el=>{const v=parseFloat(String(el.value).replace(",","."));return isNaN(v)?0:Math.max(0,v)};
function pm(k){const m=k||mesIn.value;return P.m[m]||(P.m[m]={meta:META_PAD,hol:{},v:{},zero:false,nota:null,ferias:false})}
function isFerias(k){const m=k||mesIn.value;return !!(P.m[m]&&P.m[m].ferias)}
function updateFeriasUI(){
  const fer=isFerias(mesIn.value);
  const btn=$("btnFerias"),lbl=$("ferLbl");
  if(btn){
    btn.setAttribute("aria-checked",fer?"true":"false");
    if(lbl)lbl.textContent="🏖️ Férias";
  }
  ["ferNotePre","ferNoteLed"].forEach(id=>{
    const el=$(id);
    if(el)el.hidden=!fer;
  });
  if($("ferNoteSim"))$("ferNoteSim").hidden=true;
}
$("btnFerias").onclick=()=>{
  const m=pm();
  m.ferias=!m.ferias;
  saveP();
  buildMes();
  updateFeriasUI();
  renderMes();
};

buildMes();

function diasMes(){
  const[y,mo]=mesIn.value.split("-").map(Number),n=new Date(y,mo,0).getDate(),m=pm(),out=[];
  for(let d=1;d<=n;d++){const dt=new Date(y,mo-1,d),w=dt.getDay();if(w===0||w===6)continue;
    const k=String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0");
    out.push({d,dt,w,off:FER.includes(k),v:m.v[d]})}
  return out}
function calcP(){
  const m=pm(),ds=diasMes(),M=+m.meta||0,hj=new Date();hj.setHours(0,0,0,0);
  const ut=ds.filter(x=>!x.off),N=ut.length,real=ut.reduce((a,x)=>a+(x.v||0),0);
  const rem=ut.filter(x=>x.v==null&&x.dt>=hj),dyn=rem.length?Math.max(0,M-real)/rem.length:null,ini=N?M/N:0;
  let pref=0,left=N;
  ut.forEach(x=>{const seq=Math.max(0,M-pref)/left;x.isRem=x.v==null&&x.dt>=hj;x.meta=(x.isRem&&dyn!==null)?dyn:seq;pref+=x.v||0;left--});
  const wk=new Map();
  ut.forEach(x=>{const mon=new Date(x.dt.getFullYear(),x.dt.getMonth(),x.dt.getDate()-((x.w+6)%7)).getTime();if(!wk.has(mon))wk.set(mon,[]);wk.get(mon).push(x)});
  const sem=[...wk.values()].map((a,i)=>{const r=a.reduce((s,x)=>s+(x.v||0),0),mt=a.reduce((s,x)=>s+x.meta,0);
    return{i:i+1,dias:a.length,real:r,meta:mt,falta:Math.max(0,mt-r),cur:a.some(x=>x.dt.getTime()===hj.getTime()),rem:a.some(x=>x.isRem)}});
  const atual=sem.find(s=>s.cur)||sem.find(s=>s.rem)||sem[sem.length-1]||null;
  return{M,ds,N,real,rem:rem.length,dyn,ini,sem,atual,falta:Math.max(0,M-real),hj:hj.getTime()};
}
function buildPremio(){
  const m=pm(),c=calcP(),mm=mesIn.value.split("-")[1];
  $("pMeta").value=brl(m.meta);
  $("pTb").innerHTML=`<thead><tr><th>Data</th><th>Prêmio fechado (R$)</th></tr></thead><tbody>`+c.ds.filter(x=>!x.off).map(x=>`<tr id="r${x.d}"${x.dt.getTime()===c.hj?' class="hoje"':""}><td>${String(x.d).padStart(2,"0")}/${mm} (${DSEM[x.w]})</td><td><input class="mny" data-d="${x.d}" inputmode="numeric" placeholder="R$ 0,00" autocomplete="off" aria-label="Prêmio do dia ${x.d}" value="${x.v!=null?brl(x.v):""}"></td></tr>`).join("")+"</tbody>";
  $("rvZero").checked=!!m.zero;
  $("rvNota").value=m.nota===null||m.nota===undefined?"":m.nota;
  updatePremio();
}
function leadsEffMes(){
  const arr=store[mesIn.value];
  if(Array.isArray(arr)&&arr.length===7){const k=calc(arr);return eff(k.tot,k.f6)}
  return null;
}
function rvVals(c,m){
  const pre=c.real,fx=getFaixa(pre),mt=getMeta(),fer=!!m.ferias;
  const renov=leadsEffMes();
  let p1=0,rLbl="Sem dados na aba Leads",rCls="";
  if(fer){
    p1=0;rLbl="Férias (30 dias)";rCls="purple";
  }else if(renov!==null&&renov!==undefined){
    if(renov>=mt.sup){p1=fx.sup;rLbl=`Superação (≥ ${fmtMeta(mt.sup)}%)`;rCls="blue"}
    else if(renov>=mt.alvo){p1=fx.alvo;rLbl=`Alvo (≥ ${fmtMeta(mt.alvo)}%)`;rCls="green"}
    else if(renov>=mt.min){p1=fx.min;rLbl=`Mínima (≥ ${fmtMeta(mt.min)}%)`;rCls="amber"}
    else{p1=0;rLbl=`Abaixo da meta (< ${fmtMeta(mt.min)}%)`;rCls="red"}
  }
  const p2=!fer&&m.zero?fx.sac:0;
  const monOk=m.nota!=null&&m.nota>85;
  const p3=!fer&&monOk?fx.mon:0;
  const b1=pre*(p1/100),v2=pre*(p2/100),v3=pre*(p3/100);
  return{pre,fx,renov,fer,p1,rLbl,rCls,p2,p3,monOk,b1,v2,v3,pctTot:p1+p2+p3,tot:b1+v2+v3};
}
function renderFaixas(fx){
  const mt=getMeta();
  $("tbFaixas").innerHTML=`<thead><tr><th>Faixa</th><th>De (R$)</th><th>Até (R$)</th><th>Renov. Mín (≥${fmtMeta(mt.min)}%)</th><th>Renov. Alvo (≥${fmtMeta(mt.alvo)}%)</th><th>Renov. Sup (≥${fmtMeta(mt.sup)}%)</th><th>Monitoria</th><th>SAC</th><th>% Total Máx.</th></tr></thead><tbody>`+
  FAIXAS.map(r=>`<tr${r.f===fx.f?' class="ativo"':""}><td>${r.f}ª</td><td>${brl(r.de)}</td><td>${r.f===17?brl(r.ate)+" +":brl(r.ate)}</td><td>${pct3(r.min)}</td><td>${pct3(r.alvo)}</td><td>${pct3(r.sup)}</td><td>${pct3(r.mon)}</td><td>${pct3(r.sac)}</td><td><b>${pct3(r.tot)}</b></td></tr>`).join("")+"</tbody>";
}
function updatePremio(){
  const m=pm(),c=calcP(),r=rvVals(c,m),pct=c.M>0?c.real/c.M*100:0,bateu=c.M>0&&c.real>=c.M,fer=!!m.ferias;
  $("pHero").innerHTML=
    `<section class="card kpis pk"><div><div class="kpi main prem"><b>${brl(c.real)}</b><span>Prêmio realizado • ${fer?"Modo Férias ativo":fmt(pct,1)+"% da meta"}</span></div><div class="bar"><i style="width:${Math.min(100,pct)}%;${fer?"background:var(--purple)":""}"></i></div></div></section>`+
    `<section class="card kpis pk"><div class="kpi rv"><b>${brl(r.tot)}</b><span>${fer?"RV pausada (Férias)":"RV total estimada do mês"}</span><span>Renov. ${brl(r.b1)} • SAC ${brl(r.v2)} • Monit. ${brl(r.v3)}</span></div></section>`;

  if(fer){
    $("pMetas").innerHTML=
      `<div class="mitem m-fer"><span class="mlbl">Meta mensal</span><b>Congelada</b><span class="msub">Referência: ${brl(c.M)}</span><span class="tag purple">Férias</span></div>`+
      `<div class="mitem m-fer"><span class="mlbl">Meta semanal</span><b>Congelada</b><span class="msub">Período de descanso (30 dias)</span><span class="tag purple">Férias</span></div>`+
      `<div class="mitem m-fer"><span class="mlbl">Meta diária</span><b>Congelada</b><span class="msub">Sem cobrança diária no mês</span><span class="tag purple">Férias</span></div>`;
  }else{
    const a=c.atual;
    let d3;
    if(c.dyn===null)d3=`<span class="mlbl">Meta diária atualizada</span><b>–</b><span class="msub">Sem dias úteis restantes</span>`;
    else{
      const df=c.dyn-c.ini,t=Math.abs(df)<0.005?`<span class="tag blue">Igual à inicial</span>`:df>0?`<span class="tag red">Subiu ${brl(df)}</span>`:`<span class="tag green">Caiu ${brl(-df)}</span>`;
      d3=`<span class="mlbl">Meta diária atualizada (${c.rem} ${c.rem>1?"dias úteis":"dia útil"})</span><b>${brl(c.dyn)}</b><span class="msub">Inicial: ${brl(c.ini)}</span>${t}`;
    }
    $("pMetas").innerHTML=
      `<div class="mitem m1"><span class="mlbl">Meta mensal</span><b>${bateu?"Meta batida":brl(c.falta)}</b><span class="msub">${bateu?"Superou em "+brl(c.real-c.M):"Falta para atingir "+brl(c.M)}</span></div>`+
      `<div class="mitem"><span class="mlbl">Meta semanal atualizada${a?" • Semana "+a.i:""}</span><b>${a?brl(a.meta):"–"}</b><span class="msub">${a?(a.falta>0?"Falta: "+brl(a.falta):"Semana batida")+" • Realizado: "+brl(a.real):"Sem dias úteis no mês"}</span></div>`+
      `<div class="mitem">${d3}</div>`;
  }

  $("pInfo").textContent=`Dias úteis: ${c.N} • Feriados no mês: ${c.ds.length-c.N} • Meta diária inicial: ${brl(c.ini)}`;
  updateRV(r,m);
  renderFaixas(r.fx);
}
function updateRV(r,m){
  const fer=!!m.ferias;
  $("rvPre").textContent=brl(r.pre);
  $("rvFaixa").textContent=`${r.fx.f}ª Faixa (${brl(r.fx.de)} a ${r.fx.f===17?brl(r.fx.ate)+"+":brl(r.fx.ate)})`;
  if(r.renov!==null&&r.renov!==undefined){
    $("rvRenovVal").textContent=fmt(r.renov)+"%";
    $("rvRenovSrc").textContent="Sincronizado com a aba Eficiência";
  }else{
    $("rvRenovVal").textContent="–";
    $("rvRenovSrc").textContent=fer?"Congelado durante o Modo Férias":"Preencha os leads na aba Eficiência";
  }
  const t=$("rvEfT");t.textContent=r.rLbl;t.className="tag "+r.rCls;t.style.margin="10px 0";
  $("rvP1").textContent=pct3(r.p1);$("rvC1").textContent=brl(r.b1);
  const st=$("rvSacT");
  st.textContent=fer?"Pausado (Férias)":m.zero?`Atingido (${pct3(r.fx.sac)})`:`Não atingido (faixa paga ${pct3(r.fx.sac)})`;
  st.className="tag "+(fer?"purple":m.zero?"green":"");st.style.margin="0 0 10px";
  $("rvP2").textContent=pct3(r.p2);$("rvC2").textContent=brl(r.v2);
  const mb=$("rvMonBox");
  if(mb)mb.className="mon-box"+(m.nota==null?"":r.monOk?" ok-box":" bad-box");
  const nt=$("rvNotaT");
  nt.textContent=fer?"Pausado (Férias)":m.nota==null?`Informe a nota (faixa paga ${pct3(r.fx.mon)})`:r.monOk?`Atingiu o critério (> 85%)`:`Abaixo do critério (> 85%)`;
  nt.className="tag "+(fer?"purple":m.nota==null?"":r.monOk?"green":"red");nt.style.margin="0 0 10px";
  $("rvP3").textContent=pct3(r.p3);$("rvC3").textContent=brl(r.v3);
}
$("pTb").addEventListener("input",e=>{const t=e.target;if(!t.classList.contains("mny"))return;
  const v=num(t.value),m=pm(),d=t.dataset.d,del=e.inputType&&e.inputType.startsWith("delete");
  if(v===null||(v===0&&del)){delete m.v[d];t.value=""}
  else{m.v[d]=v;t.value=brl(v)}
  saveP();updatePremio()});
$("pTb").addEventListener("focusout",e=>{const t=e.target;if(t.classList.contains("mny")){const v=pm().v[t.dataset.d];t.value=v!=null?brl(v):""}});
$("pMeta").oninput=e=>{const t=e.target,v=num(t.value),del=e.inputType&&e.inputType.startsWith("delete");
  if(v===null||(v===0&&del)){t.value="";return}
  t.value=brl(v)};
$("pMeta").onblur=e=>{const v=num(e.target.value);if(v!==null)e.target.value=brl(v)};
$("btnEditMetaMensal").onclick=()=>{
  const k=mesIn.value||keyAtual();
  $("pmMesLbl").textContent="Mês filtrado: "+mLbl(k);
  $("pMeta").value=brl(pm().meta);
  $("pmWarn").textContent="";
  $("mdMetaMensal").hidden=false;
  setTimeout(()=>{$("pMeta").focus();$("pMeta").select()},30);
};
$("pmCancel").onclick=()=>{$("mdMetaMensal").hidden=true};
$("mdMetaMensal").onclick=e=>{if(e.target===$("mdMetaMensal"))$("mdMetaMensal").hidden=true};
$("fMetaMensal").onsubmit=e=>{
  e.preventDefault();
  const v=num($("pMeta").value);
  if(v===null||v<=0){
    $("pmWarn").textContent="Informe um valor válido maior que R$ 0,00.";
    $("pMeta").focus();
    return;
  }
  pm().meta=v;
  saveP();
  $("mdMetaMensal").hidden=true;
  updatePremio();
};
$("rvZero").onchange=e=>{pm().zero=e.target.checked;saveP();updatePremio()};
$("rvNota").oninput=e=>{pm().nota=e.target.value===""?null:numF(e.target);saveP();updatePremio()};
function renderMes(){if(aba===0)renderLeads();else if(aba===1)buildPremio();else if(aba===2)renderSim()}

/* ---------- Simulação Isolada ---------- */
let SIM={prem:0,zero:false,nota:null,meta:null};
function loadSimFromCurrent(){
  const c=calcP(),m=pm(),e=leadsEffMes(),mt=getMeta();
  let meta=null;
  if(e!==null&&e!==undefined){
    if(e>=mt.sup)meta="sup";
    else if(e>=mt.alvo)meta="alvo";
    else if(e>=mt.min)meta="min";
  }
  SIM={prem:c.real,zero:!!m.zero,nota:m.nota,meta};
  renderSim();
}
function renderSim(){
  $("simPrem").value=SIM.prem>0?brl(SIM.prem):"";
  $("simZero").checked=!!SIM.zero;
  $("simNota").value=SIM.nota===null||SIM.nota===undefined?"":SIM.nota;
  updateSim();
}
function updateSim(){
  const mt=getMeta(),pre=SIM.prem||0,fx=getFaixa(pre);
  $("simPctMin").textContent="≥ "+fmtMeta(mt.min)+"%";
  $("simPctAlvo").textContent="≥ "+fmtMeta(mt.alvo)+"%";
  $("simPctSup").textContent="≥ "+fmtMeta(mt.sup)+"%";

  const eb=$("simEffBox");
  if(eb)eb.className="sim-eff-box"+(SIM.meta?" st-"+SIM.meta:"");
  document.querySelectorAll("#simEffBtns .sim-eb").forEach(b=>{
    b.setAttribute("aria-pressed",b.dataset.m===SIM.meta?"true":"false");
  });

  let p1=0,rLbl="Nenhuma meta selecionada",rCls="";
  if(SIM.meta==="sup"){p1=fx.sup;rLbl=`Superação (≥ ${fmtMeta(mt.sup)}%)`;rCls="blue"}
  else if(SIM.meta==="alvo"){p1=fx.alvo;rLbl=`Alvo (≥ ${fmtMeta(mt.alvo)}%)`;rCls="green"}
  else if(SIM.meta==="min"){p1=fx.min;rLbl=`Mínima (≥ ${fmtMeta(mt.min)}%)`;rCls="amber"}

  const p2=SIM.zero?fx.sac:0;
  const monOk=SIM.nota!=null&&SIM.nota>85;
  const p3=monOk?fx.mon:0;
  const b1=pre*(p1/100),v2=pre*(p2/100),v3=pre*(p3/100),tot=b1+v2+v3;

  const mb=$("simMonBox");
  if(mb)mb.className="mon-box"+(SIM.nota==null?"":monOk?" ok-box":" bad-box");

  $("simFaixaInfo").innerHTML=
    `Faixa enquadrada: <b>${fx.f}ª Faixa</b> (${brl(fx.de)} a ${fx.f===17?brl(fx.ate)+"+":brl(fx.ate)})<br>`+
    `Enquadramento Renovação: <span class="tag ${rCls}" style="margin:4px 0 0">${rLbl}</span>`;

  $("simHero").innerHTML=
    `<section class="card kpis pk"><div class="kpi main prem"><b>${brl(tot)}</b><span>RV Simulada Total (${pct3(p1+p2+p3)})</span><span>Renov. ${brl(b1)} (${pct3(p1)}) • SAC ${brl(v2)} • Monit. ${brl(v3)}</span></div></section>`;
}
$("simEffBtns").onclick=e=>{
  const b=e.target.closest(".sim-eb");
  if(!b)return;
  SIM.meta=(SIM.meta===b.dataset.m)?null:b.dataset.m;
  updateSim();
};
$("simPrem").oninput=e=>{
  const t=e.target,v=num(t.value),del=e.inputType&&e.inputType.startsWith("delete");
  if(v===null||(v===0&&del)){SIM.prem=0;t.value="";updateSim();return}
  SIM.prem=v;t.value=brl(v);updateSim();
};
$("simZero").onchange=e=>{SIM.zero=e.target.checked;updateSim()};
$("simNota").oninput=e=>{SIM.nota=e.target.value===""?null:numF(e.target);updateSim()};
$("simLoadCur").onclick=()=>loadSimFromCurrent();
$("simReset").onclick=()=>{SIM={prem:0,zero:false,nota:null,meta:null};renderSim()};

/* modal editar metas */
$("btnEditMetas").onclick=()=>{
  const k=mesIn.value||keyAtual(),mt=getMeta(k);
  $("mMesLbl").textContent="Mês filtrado: "+mLbl(k);
  $("mInMin").value=mt.min;
  $("mInAlvo").value=mt.alvo;
  $("mInSup").value=mt.sup;
  $("mWarn").textContent="";
  $("mdMetas").hidden=false;
  setTimeout(()=>$("mInMin").focus(),30);
};
$("mCancel").onclick=()=>{$("mdMetas").hidden=true};
$("mdMetas").onclick=e=>{if(e.target===$("mdMetas"))$("mdMetas").hidden=true};
$("fMetas").onsubmit=e=>{
  e.preventDefault();
  const min=parseFloat(String($("mInMin").value).replace(",","."));
  const alvo=parseFloat(String($("mInAlvo").value).replace(",","."));
  const sup=parseFloat(String($("mInSup").value).replace(",","."));
  if(isNaN(min)||isNaN(alvo)||isNaN(sup)||min<=0||sup>=100){
    $("mWarn").textContent="Informe valores válidos entre 1% e 99,9%.";return;
  }
  if(!(min<alvo&&alvo<sup)){
    $("mWarn").textContent="A ordem deve ser: Mínima < Alvo < Superação.";return;
  }
  const novo={min:Math.round(min*10)/10,alvo:Math.round(alvo*10)/10,sup:Math.round(sup*10)/10};
  const k=mesIn.value||keyAtual();
  if(novo.min===META_DEF.min&&novo.alvo===META_DEF.alvo&&novo.sup===META_DEF.sup)delete metasMes[k];
  else metasMes[k]=novo;
  saveMetas();
  $("mdMetas").hidden=true;
  renderMetaCards();
  update();
  updatePremio();
  if(aba===2)updateSim();
};

loadSimFromCurrent();
renderMetaCards();renderAg();showTab();window.__agReady=true;

/* ---------- Sincronização Google Sheets ---------- */
const SKEY="sheets-sync-cfg-v1";
const APPS_SCRIPT_CODE="/**\n * Backend Google Apps Script \u2014 Banco de Dados no Google Sheets para Controle (v11.8 Hardened)\n * Como usar:\n * 1. Abra sua planilha no Google Sheets > Extens\u00f5es > Apps Script.\n * 2. Apague o conte\u00fado padr\u00e3o e cole todo este c\u00f3digo.\n * 3. OBRIGAT\u00d3RIO: Altere API_TOKEN abaixo para uma senha forte (use o bot\u00e3o \"Gerar\" no app).\n * 4. Clique em Implantar > Nova implanta\u00e7\u00e3o > Tipo: App da Web\n *    - Executar como: Eu\n *    - Quem pode acessar: Qualquer pessoa\n * 5. Copie a URL gerada (/exec) e cole no painel Controle (bot\u00e3o \"Conectar Sheets\" no topo).\n */\n\nconst API_TOKEN = \"TROQUE_ESTE_TOKEN_SECRETO\"; // OBRIGAT\u00d3RIO: defina um token forte com 8+ caracteres\n\nconst SCHEMA = {\n  Premio_Mensal: [\n    \"mes_ref\",\n    \"meta_mensal\",\n    \"zero_sac\",\n    \"nota_monitoria\",\n    \"ferias\",\n    \"atualizado_em\"\n  ],\n  Premio_Diario: [\n    \"mes_ref\",\n    \"dia\",\n    \"data_ref\",\n    \"valor_premio\",\n    \"atualizado_em\"\n  ],\n  Leads_Mensal: [\n    \"mes_ref\",\n    \"fase_1\",\n    \"fase_2\",\n    \"fase_3\",\n    \"fase_4\",\n    \"fase_5\",\n    \"fase_6\",\n    \"perdidos\",\n    \"total_leads\",\n    \"eficiencia_pct\",\n    \"atualizado_em\"\n  ],\n  Metas_Eficiencia: [\n    \"mes_ref\",\n    \"meta_minima\",\n    \"meta_alvo\",\n    \"meta_superacao\",\n    \"atualizado_em\"\n  ],\n  Agendamentos: [\n    \"id\",\n    \"cliente_nome\",\n    \"fase_idx\",\n    \"fase_label\",\n    \"retorno_em_ms\",\n    \"retorno_em_iso\",\n    \"alertado\",\n    \"concluido\",\n    \"concluido_em_ms\",\n    \"concluido_em_iso\",\n    \"atualizado_em\"\n  ]\n};\n\nconst FASES_NOMES = [\"Fase 1\", \"Fase 2\", \"Fase 3\", \"Fase 4\", \"Fase 5\", \"Fase 6\"];\n\nfunction setupDatabase() {\n  const ss = SpreadsheetApp.getActiveSpreadsheet();\n  Object.keys(SCHEMA).forEach(tableName => {\n    let sh = ss.getSheetByName(tableName);\n    const headers = SCHEMA[tableName];\n    if (!sh) {\n      sh = ss.insertSheet(tableName);\n    }\n    if (sh.getLastRow() === 0) {\n      sh.getRange(1, 1, 1, headers.length).setValues([headers]);\n      const hdrRange = sh.getRange(1, 1, 1, headers.length);\n      hdrRange\n        .setBackground(\"#0039a6\")\n        .setFontColor(\"#ffffff\")\n        .setFontWeight(\"bold\")\n        .setHorizontalAlignment(\"center\");\n      sh.setFrozenRows(1);\n    }\n  });\n\n  [\"P\u00e1gina1\", \"Sheet1\"].forEach(defName => {\n    const defSh = ss.getSheetByName(defName);\n    if (defSh && ss.getSheets().length > 1 && defSh.getLastRow() === 0) {\n      ss.deleteSheet(defSh);\n    }\n  });\n\n  return ss;\n}\n\nfunction isAuthorized(token) {\n  const expected = String(API_TOKEN || \"\").trim();\n  const provided = String(token || \"\").trim();\n  if (!expected || expected === \"TROQUE_ESTE_TOKEN_SECRETO\" || expected.length < 8) {\n    return false;\n  }\n  if (provided.length !== expected.length) return false;\n  let diff = 0;\n  for (let i = 0; i < expected.length; i++) {\n    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);\n  }\n  return diff === 0;\n}\n\nfunction sanitizeCellText(val) {\n  const s = String(val == null ? \"\" : val).replace(/[\\u0000-\\u001F\\u007F]/g, \"\").trim();\n  if (/^[=+\\-@]/.test(s)) return \"'\" + s;\n  return s;\n}\n\nfunction jsonResponse(obj) {\n  return ContentService\n    .createTextOutput(JSON.stringify(obj))\n    .setMimeType(ContentService.MimeType.JSON);\n}\n\nfunction fmtBrDateTime(ms) {\n  if (!ms) return \"\";\n  const d = new Date(Number(ms));\n  if (isNaN(d.getTime())) return \"\";\n  return Utilities.formatDate(d, Session.getScriptTimeZone() || \"America/Sao_Paulo\", \"dd/MM/yyyy HH:mm\");\n}\n\nfunction nowIso() {\n  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || \"America/Sao_Paulo\", \"yyyy-MM-dd'T'HH:mm:ssXXX\");\n}\n\nfunction doGet(e) {\n  return jsonResponse({\n    ok: false,\n    error: \"M\u00e9todo GET desativado por seguran\u00e7a (evita exposi\u00e7\u00e3o de token na URL). Atualize o app para usar POST.\"\n  });\n}\n\nfunction doPost(e) {\n  const lock = LockService.getScriptLock();\n  try {\n    lock.waitLock(15000);\n    const raw = (e && e.postData && e.postData.contents) || \"{}\";\n    if (raw.length > 500000) {\n      return jsonResponse({ ok: false, error: \"Payload excede o limite permitido.\" });\n    }\n    const body = JSON.parse(raw);\n\n    if (!isAuthorized(body.token)) {\n      return jsonResponse({\n        ok: false,\n        error: \"Token inv\u00e1lido ou n\u00e3o configurado no Code.gs (defina API_TOKEN com 8+ caracteres).\"\n      });\n    }\n\n    const ss = setupDatabase();\n    if (body.action === \"push\" && body.data) {\n      writeAllToSheets(ss, body.data);\n      return jsonResponse({ ok: true, serverTime: Date.now() });\n    }\n\n    const state = readAllFromSheets(ss);\n    return jsonResponse({ ok: true, serverTime: Date.now(), empty: state.empty, data: state.data });\n  } catch (err) {\n    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });\n  } finally {\n    try { lock.releaseLock(); } catch (_) {}\n  }\n}\n\nfunction getTableRows(ss, tableName) {\n  const sh = ss.getSheetByName(tableName);\n  if (!sh || sh.getLastRow() <= 1) return [];\n  const cols = Math.max(SCHEMA[tableName].length, sh.getLastColumn());\n  return sh.getRange(2, 1, sh.getLastRow() - 1, cols).getValues();\n}\n\nfunction readAllFromSheets(ss) {\n  const pmRows = getTableRows(ss, \"Premio_Mensal\");\n  const pdRows = getTableRows(ss, \"Premio_Diario\");\n  const ldRows = getTableRows(ss, \"Leads_Mensal\");\n  const mtRows = getTableRows(ss, \"Metas_Eficiencia\");\n  const agRows = getTableRows(ss, \"Agendamentos\");\n\n  const empty =\n    pmRows.length === 0 &&\n    pdRows.length === 0 &&\n    ldRows.length === 0 &&\n    mtRows.length === 0 &&\n    agRows.length === 0;\n\n  const P = { cfg: {}, m: {} };\n  pmRows.forEach(r => {\n    const mes = String(r[0] || \"\").trim();\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    const meta = Number(r[1]);\n    const zero = r[2] === true || String(r[2]).toUpperCase() === \"TRUE\";\n    const nota = r[3] === \"\" || r[3] === null || r[3] === undefined ? null : Number(r[3]);\n    const ferias = r[4] === true || String(r[4]).toUpperCase() === \"TRUE\";\n    P.m[mes] = {\n      meta: !isNaN(meta) && meta > 0 ? meta : 450000,\n      hol: {},\n      v: {},\n      zero: zero,\n      nota: nota !== null && !isNaN(nota) ? nota : null,\n      ferias: ferias\n    };\n  });\n\n  pdRows.forEach(r => {\n    const mes = String(r[0] || \"\").trim();\n    const dia = parseInt(r[1], 10);\n    const val = Number(r[3]);\n    if (!/^\\d{4}-\\d{2}$/.test(mes) || isNaN(dia) || isNaN(val)) return;\n    if (!P.m[mes]) {\n      P.m[mes] = { meta: 450000, hol: {}, v: {}, zero: false, nota: null, ferias: false };\n    }\n    P.m[mes].v[String(dia)] = val;\n  });\n\n  const store = {};\n  ldRows.forEach(r => {\n    const mes = String(r[0] || \"\").trim();\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    store[mes] = [\n      Math.max(0, parseInt(r[1], 10) || 0),\n      Math.max(0, parseInt(r[2], 10) || 0),\n      Math.max(0, parseInt(r[3], 10) || 0),\n      Math.max(0, parseInt(r[4], 10) || 0),\n      Math.max(0, parseInt(r[5], 10) || 0),\n      Math.max(0, parseInt(r[6], 10) || 0),\n      Math.max(0, parseInt(r[7], 10) || 0)\n    ];\n  });\n\n  const metasMes = {};\n  mtRows.forEach(r => {\n    const mes = String(r[0] || \"\").trim();\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    const min = Number(r[1]), alvo = Number(r[2]), sup = Number(r[3]);\n    if (min > 0 && alvo > min && sup > alvo && sup < 100) {\n      metasMes[mes] = { min: min, alvo: alvo, sup: sup };\n    }\n  });\n\n  const ag = [];\n  agRows.forEach(r => {\n    const id = String(r[0] || \"\").trim();\n    const nome = String(r[1] || \"\").replace(/^'/, \"\").trim();\n    if (!id || !nome) return;\n    const fase = Math.min(5, Math.max(0, parseInt(r[2], 10) || 0));\n    const when = Number(r[4]);\n    if (isNaN(when) || when <= 0) return;\n    const alerted = r[6] === true || String(r[6]).toUpperCase() === \"TRUE\";\n    const done = r[7] === true || String(r[7]).toUpperCase() === \"TRUE\";\n    const doneAt = r[8] !== \"\" && r[8] !== null && !isNaN(Number(r[8])) ? Number(r[8]) : null;\n    const item = { id: id, nome: nome, fase: fase, when: when, alerted: alerted, done: done };\n    if (done && doneAt) item.doneAt = doneAt;\n    ag.push(item);\n  });\n\n  return {\n    empty: empty,\n    data: { P: P, store: store, ag: ag, metasMes: metasMes }\n  };\n}\n\nfunction replaceTableData(ss, tableName, rows, formatsCallback) {\n  const sh = ss.getSheetByName(tableName);\n  const headers = SCHEMA[tableName];\n  const cols = headers.length;\n  sh.getRange(1, 1, 1, cols).setValues([headers]);\n  if (sh.getLastRow() > 1) {\n    sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(cols, sh.getLastColumn())).clearContent();\n  }\n  if (rows.length > 0) {\n    const range = sh.getRange(2, 1, rows.length, cols);\n    range.setValues(rows);\n    if (formatsCallback) formatsCallback(sh, rows.length);\n  }\n}\n\nfunction writeAllToSheets(ss, data) {\n  const ts = nowIso();\n  const P = (data && data.P && data.P.m) || {};\n  const store = (data && data.store) || {};\n  const metasMes = (data && data.metasMes) || {};\n  const ag = Array.isArray(data && data.ag) ? data.ag : [];\n\n  const pmRows = [];\n  const pdRows = [];\n  Object.keys(P).sort().forEach(mes => {\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    const m = P[mes] || {};\n    const meta = Number(m.meta) > 0 ? Number(m.meta) : 450000;\n    const zero = !!m.zero;\n    const nota = m.nota === null || m.nota === undefined || m.nota === \"\" ? \"\" : Number(m.nota);\n    const ferias = !!m.ferias;\n    pmRows.push([mes, meta, zero, nota, ferias, ts]);\n\n    const vals = m.v || {};\n    Object.keys(vals)\n      .map(d => parseInt(d, 10))\n      .filter(d => !isNaN(d) && vals[d] !== null && vals[d] !== undefined)\n      .sort((a, b) => a - b)\n      .forEach(d => {\n        const dataRef = mes + \"-\" + String(d).padStart(2, \"0\");\n        pdRows.push([mes, d, dataRef, Number(vals[d]) || 0, ts]);\n      });\n  });\n\n  replaceTableData(ss, \"Premio_Mensal\", pmRows, (sh, n) => {\n    sh.getRange(2, 1, n, 1).setNumberFormat(\"@\");\n    sh.getRange(2, 2, n, 1).setNumberFormat(\"R$ #,##0.00\");\n    sh.getRange(2, 4, n, 1).setNumberFormat(\"0.00\");\n  });\n\n  replaceTableData(ss, \"Premio_Diario\", pdRows, (sh, n) => {\n    sh.getRange(2, 1, n, 1).setNumberFormat(\"@\");\n    sh.getRange(2, 2, n, 1).setNumberFormat(\"0\");\n    sh.getRange(2, 3, n, 1).setNumberFormat(\"yyyy-mm-dd\");\n    sh.getRange(2, 4, n, 1).setNumberFormat(\"R$ #,##0.00\");\n  });\n\n  const ldRows = [];\n  Object.keys(store).sort().forEach((mes, idx) => {\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    const arr = Array.isArray(store[mes]) ? store[mes] : [0, 0, 0, 0, 0, 0, 0];\n    const rowNum = idx + 2;\n    ldRows.push([\n      mes,\n      Math.max(0, parseInt(arr[0], 10) || 0),\n      Math.max(0, parseInt(arr[1], 10) || 0),\n      Math.max(0, parseInt(arr[2], 10) || 0),\n      Math.max(0, parseInt(arr[3], 10) || 0),\n      Math.max(0, parseInt(arr[4], 10) || 0),\n      Math.max(0, parseInt(arr[5], 10) || 0),\n      Math.max(0, parseInt(arr[6], 10) || 0),\n      `=SUM(B${rowNum}:H${rowNum})`,\n      `=IF(I${rowNum}>0;G${rowNum}/I${rowNum};0)`,\n      ts\n    ]);\n  });\n\n  replaceTableData(ss, \"Leads_Mensal\", ldRows, (sh, n) => {\n    sh.getRange(2, 1, n, 1).setNumberFormat(\"@\");\n    sh.getRange(2, 2, n, 8).setNumberFormat(\"#,##0\");\n    sh.getRange(2, 10, n, 1).setNumberFormat(\"0.00%\");\n  });\n\n  const mtRows = [];\n  Object.keys(metasMes).sort().forEach(mes => {\n    if (!/^\\d{4}-\\d{2}$/.test(mes)) return;\n    const mt = metasMes[mes];\n    if (!mt) return;\n    mtRows.push([mes, Number(mt.min), Number(mt.alvo), Number(mt.sup), ts]);\n  });\n\n  replaceTableData(ss, \"Metas_Eficiencia\", mtRows, (sh, n) => {\n    sh.getRange(2, 1, n, 1).setNumberFormat(\"@\");\n    sh.getRange(2, 2, n, 3).setNumberFormat(\"0.0\");\n  });\n\n  const agRows = ag\n    .filter(a => a && a.id && a.nome)\n    .sort((a, b) => Number(a.when) - Number(b.when))\n    .map(a => {\n      const fIdx = Math.min(5, Math.max(0, parseInt(a.fase, 10) || 0));\n      const whenMs = Number(a.when) || 0;\n      const doneAtMs = a.done && a.doneAt ? Number(a.doneAt) : \"\";\n      return [\n        sanitizeCellText(a.id),\n        sanitizeCellText(a.nome),\n        fIdx,\n        FASES_NOMES[fIdx] || \"Fase 1\",\n        whenMs,\n        fmtBrDateTime(whenMs),\n        !!a.alerted,\n        !!a.done,\n        doneAtMs,\n        doneAtMs ? fmtBrDateTime(doneAtMs) : \"\",\n        ts\n      ];\n    });\n\n  replaceTableData(ss, \"Agendamentos\", agRows, (sh, n) => {\n    sh.getRange(2, 1, n, 1).setNumberFormat(\"@\");\n    sh.getRange(2, 5, n, 1).setNumberFormat(\"0\");\n    sh.getRange(2, 9, n, 1).setNumberFormat(\"0\");\n  });\n}\n";
let syncCfg={url:"",token:"",lastSync:0};
try{
  const sc=JSON.parse(localStorage.getItem(SKEY)||"null");
  if(sc&&typeof sc==="object")syncCfg={url:String(sc.url||""),token:String(sc.token??""),lastSync:Number(sc.lastSync)||0};
}catch(e){}
const saveSyncCfg=()=>{try{localStorage.setItem(SKEY,JSON.stringify(syncCfg))}catch(e){}};

let syncTimer=null,syncBusy=false,syncDirty=false,syncStatusKind="",syncStatusMsg="Nenhuma planilha conectada neste aparelho.";

function setSyncUI(kind,lbl,detail){
  syncStatusKind=kind||"";
  if(detail)syncStatusMsg=detail;
  const b=$("btnSync"),t=$("syncLbl"),st=$("syStat");
  if(b){
    b.className="sync-btn"+(kind?" "+kind:"");
    b.title="Sincronização: "+lbl;
    b.setAttribute("aria-label","Sincronização: "+lbl);
  }
  if(t)t.textContent=lbl;
  if(st){
    st.textContent=syncStatusMsg;
    st.className="sy-stat"+(kind==="ok"?" ok":kind==="err"?" err":"");
  }
}

function refreshSyncBadge(){
  if(!syncCfg.url){
    setSyncUI("","Conectar Sheets","Nenhuma planilha conectada neste aparelho.");
    return;
  }
  if(syncCfg.lastSync){
    const hm=new Date(syncCfg.lastSync).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    setSyncUI("ok","Sincronizado • "+hm,"Última sincronização às "+hm+".");
  }else{
    setSyncUI("","Sheets configurado","Pronto para sincronizar com Google Sheets.");
  }
}

function hasLocalData(){
  return Object.keys(P.m||{}).length>0 || Object.keys(store||{}).length>0 || (Array.isArray(ag)&&ag.length>0) || Object.keys(metasMes||{}).length>0;
}

function applyRemoteState(data){
  if(!data||typeof data!=="object")return;
  if(data.P&&typeof data.P==="object"){
    const localFer={};
    Object.keys(P.m||{}).forEach(k=>{if(P.m[k]&&P.m[k].ferias)localFer[k]=true});
    P.cfg=data.P.cfg||{};
    P.m=data.P.m||{};
    Object.keys(localFer).forEach(k=>{
      if(!P.m[k])P.m[k]={meta:META_PAD,hol:{},v:{},zero:false,nota:null,ferias:true};
      else if(P.m[k].ferias===undefined)P.m[k].ferias=true;
    });
    try{localStorage.setItem(PKEY,JSON.stringify(P))}catch(e){}
  }
  if(data.store&&typeof data.store==="object"){
    store=data.store;
    try{localStorage.setItem(KEY,JSON.stringify(store))}catch(e){}
  }
  if(Array.isArray(data.ag)){
    ag=data.ag;
    try{localStorage.setItem(AKEY,JSON.stringify(ag))}catch(e){}
  }
  if(data.metasMes&&typeof data.metasMes==="object"){
    const nextMetas={};
    Object.keys(data.metasMes).forEach(k=>{
      if(/^\d{4}-\d{2}$/.test(k)&&validMeta(data.metasMes[k])){
        nextMetas[k]={min:+data.metasMes[k].min,alvo:+data.metasMes[k].alvo,sup:+data.metasMes[k].sup};
      }
    });
    metasMes=nextMetas;
    try{localStorage.setItem(MKEY,JSON.stringify(metasMes))}catch(e){}
  }
  buildMes();
  updateFeriasUI();
  renderMetaCards();
  renderAg();
  renderMes();
}

function validateSyncConfig(u,tk){
  let parsed;
  try{parsed=new URL(u);}catch(e){return "URL inválida. Cole o link completo https://script.google.com/macros/s/.../exec";}
  if(parsed.protocol!=="https:")return "Por segurança, apenas URLs HTTPS são permitidas.";
  if(!tk||tk.length<8||tk==="TROQUE_ESTE_TOKEN_SECRETO")return "Defina um token forte com pelo menos 8 caracteres (igual ao API_TOKEN do Code.gs).";
  return null;
}

function genSecureToken(){
  const arr=new Uint8Array(18);
  (window.crypto||window.msCrypto).getRandomValues(arr);
  return Array.from(arr,b=>b.toString(16).padStart(2,"0")).join("");
}

async function syncPull(isInitial){
  if(!syncCfg.url)return false;
  const cfgErr=validateSyncConfig(syncCfg.url,syncCfg.token);
  if(cfgErr){setSyncUI("err","Configuração inválida",cfgErr);return false;}
  if(syncBusy)return false;
  syncBusy=true;
  setSyncUI("busy","Sincronizando...","Buscando dados mais recentes no Google Sheets...");
  try{
    const res=await fetch(syncCfg.url,{
      method:"POST",
      headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:JSON.stringify({token:syncCfg.token,action:"pull"})
    });
    if(!res.ok)throw new Error("HTTP "+res.status);
    const json=await res.json();
    if(!json||!json.ok)throw new Error((json&&json.error)||"Resposta inválida do Apps Script.");

    if(json.empty&&isInitial&&hasLocalData()){
      syncBusy=false;
      return await syncPush();
    }

    if(!json.empty&&json.data){
      applyRemoteState(json.data);
    }

    syncCfg.lastSync=Date.now();
    saveSyncCfg();
    const hm=new Date(syncCfg.lastSync).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    setSyncUI("ok","Sincronizado • "+hm,"Sincronizado com sucesso às "+hm+".");
    return true;
  }catch(err){
    setSyncUI("err","Erro na sync","Falha ao buscar do Sheets: "+(err&&err.message?err.message:err));
    return false;
  }finally{
    syncBusy=false;
  }
}

async function syncPush(){
  if(!syncCfg.url)return false;
  const cfgErr=validateSyncConfig(syncCfg.url,syncCfg.token);
  if(cfgErr){setSyncUI("err","Configuração inválida",cfgErr);return false;}
  if(syncTimer){clearTimeout(syncTimer);syncTimer=null}
  if(syncBusy){syncDirty=true;return false}
  syncBusy=true;
  syncDirty=false;
  setSyncUI("busy","Salvando na nuvem...","Enviando alterações para o Google Sheets...");
  try{
    const payload=JSON.stringify({
      token:syncCfg.token||"",
      action:"push",
      data:{P,store,ag,metasMes}
    });
    const res=await fetch(syncCfg.url,{
      method:"POST",
      headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:payload
    });
    if(!res.ok)throw new Error("HTTP "+res.status);
    const json=await res.json();
    if(!json||!json.ok)throw new Error((json&&json.error)||"Falha ao gravar no Sheets.");

    syncCfg.lastSync=Date.now();
    saveSyncCfg();
    const hm=new Date(syncCfg.lastSync).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    setSyncUI("ok","Sincronizado • "+hm,"Alterações salvas no Google Sheets às "+hm+".");
    return true;
  }catch(err){
    setSyncUI("err","Erro ao salvar","Falha ao enviar ao Sheets: "+(err&&err.message?err.message:err));
    return false;
  }finally{
    syncBusy=false;
    if(syncDirty)schedulePush();
  }
}

function schedulePush(){
  if(!syncCfg.url)return;
  syncDirty=true;
  setSyncUI("dirty","Salvando...","Alterações pendentes para envio ao Google Sheets...");
  if(syncTimer)clearTimeout(syncTimer);
  syncTimer=setTimeout(()=>{syncPush()},1200);
}

function isEditingSafeToPull(){
  if(!$("mdNovo").hidden||!$("mdMetas").hidden||!$("mdMetaMensal").hidden||!$("mdSync").hidden||!$("mdAlerta").hidden)return false;
  const ae=document.activeElement;
  if(ae&&(ae.tagName==="INPUT"||ae.tagName==="SELECT"||ae.tagName==="TEXTAREA"))return false;
  return true;
}

$("btnSync").onclick=()=>{
  $("syUrl").value=syncCfg.url||"";
  $("syToken").value=syncCfg.token||"";
  $("mdSync").hidden=false;
  setTimeout(()=>$("syUrl").focus(),30);
};
$("syCancel").onclick=()=>{$("mdSync").hidden=true};
$("mdSync").onclick=e=>{if(e.target===$("mdSync"))$("mdSync").hidden=true};
$("syToggleTk").onclick=()=>{
  const inp=$("syToken");
  inp.type=inp.type==="password"?"text":"password";
};
$("syGenTk").onclick=()=>{
  const inp=$("syToken");
  inp.value=genSecureToken();
  inp.type="text";
  setSyncUI(syncStatusKind||"ok",$("syncLbl").textContent,"Novo token gerado! Copie-o e cole também na constante API_TOKEN do Code.gs.");
};
$("fSync").onsubmit=async e=>{
  e.preventDefault();
  const u=$("syUrl").value.trim();
  const tk=$("syToken").value.trim();
  const cfgErr=validateSyncConfig(u,tk);
  if(cfgErr){
    setSyncUI("err","Conectar Sheets",cfgErr);
    if(!u||!u.startsWith("https:"))$("syUrl").focus();else $("syToken").focus();
    return;
  }
  syncCfg.url=u;
  syncCfg.token=tk;
  saveSyncCfg();
  await syncPull(true);
};
$("syCopyCode").onclick=async ()=>{
  try{
    await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
    setSyncUI(syncStatusKind||"ok",$("syncLbl").textContent,"Código do Google Apps Script copiado para a área de transferência!");
  }catch(e){
    setSyncUI("err",$("syncLbl").textContent,"Não foi possível copiar automaticamente. Use o arquivo apps-script-banco.js enviado.");
  }
};
$("syPush").onclick=async ()=>{
  syncCfg.url=$("syUrl").value.trim();
  syncCfg.token=$("syToken").value.trim();
  saveSyncCfg();
  await syncPush();
};
$("syPull").onclick=async ()=>{
  syncCfg.url=$("syUrl").value.trim();
  syncCfg.token=$("syToken").value.trim();
  saveSyncCfg();
  await syncPull(false);
};
$("syOff").onclick=()=>{
  if(syncTimer){clearTimeout(syncTimer);syncTimer=null}
  syncCfg={url:"",token:"",lastSync:0};
  saveSyncCfg();
  $("syUrl").value="";
  refreshSyncBadge();
};

document.addEventListener("visibilitychange",()=>{
  if(!document.hidden&&syncCfg.url&&!syncBusy&&!syncDirty&&isEditingSafeToPull()&&Date.now()-(syncCfg.lastSync||0)>15000){
    syncPull(false);
  }
});

refreshSyncBadge();
if(syncCfg.url)syncPull(true);
