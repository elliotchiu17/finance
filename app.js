'use strict';
// V1.7: Firebase is optional until configured. No live quote API is connected.
const KEY='komorebi-proto-v1';
let cloudReady=false, cloudConfigured=false, cloudUser=null, cloudSaving=false, publicPublished=false, publicSnapshot=null, publicReady=false, publicDirty=false;
const seed=[];
const indices=[['TAIWAN','台灣加權指數'],['TAIWAN FUTURES','台指期（日／夜盤）'],['UNITED STATES','S&P 500'],['UNITED STATES','NASDAQ'],['UNITED STATES','道瓊工業指數'],['UNITED STATES','費城半導體'],['JAPAN','日經 225'],['SOUTH KOREA','KOSPI'],['EUROPE','EURO STOXX 50']];
function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return {watch:Array.isArray(v.watch)?v.watch:['0050','00878','00919'],custom:Array.isArray(v.custom)?v.custom:[],note:typeof v.note==='string'?v.note:'',clips:Array.isArray(v.clips)?v.clips:[],groups:Array.isArray(v.groups)?v.groups:[],bankOverrides:v.bankOverrides&&typeof v.bankOverrides==='object'?v.bankOverrides:{},edits:v.edits&&typeof v.edits==='object'?v.edits:{},hiddenCodes:Array.isArray(v.hiddenCodes)?v.hiddenCodes:[],watchGroups:Array.isArray(v.watchGroups)?v.watchGroups:[],etfOrder:Array.isArray(v.etfOrder)?v.etfOrder:[],groupOrder:Array.isArray(v.groupOrder)?v.groupOrder:[],placements:v.placements&&typeof v.placements==='object'?v.placements:{},holdings:Array.isArray(v.holdings)?v.holdings:[]}}catch{return {watch:['0050','00878','00919'],custom:[],note:'',clips:[],groups:[],bankOverrides:{},edits:{},hiddenCodes:[],watchGroups:[],etfOrder:[],groupOrder:[],placements:{},holdings:[]}}}
let state=window.KOMOREBI_FIREBASE_CONFIG?.projectId?{watch:[],custom:[],note:'',clips:[],groups:[],bankOverrides:{},edits:{},hiddenCodes:[],watchGroups:[],etfOrder:[],groupOrder:[],placements:{},holdings:[],memos:{}}:load();
// 修復舊版 000639 → 00639 的資料、收藏及個人修正紀錄。
function cleanCode(value){const c=String(value??'').trim().toUpperCase();return /^000[0-9]{3}$/.test(c)?c.slice(1):c}
state.watch=[...new Set(state.watch.map(cleanCode))];
state.custom=(state.custom||[]).map(x=>({...x,code:cleanCode(x.code)}));
state.groups=(state.groups||[]).map(g=>({...g,codes:(g.codes||[]).map(cleanCode)}));
state.bankOverrides=Object.fromEntries(Object.entries(state.bankOverrides||{}).map(([c,v])=>[cleanCode(c),v]));
state.edits=Object.fromEntries(Object.entries(state.edits||{}).map(([c,v])=>[cleanCode(c),v]));
state.hiddenCodes=[...new Set((state.hiddenCodes||[]).map(cleanCode))];
state.watchGroups=(state.watchGroups||[]).filter(g=>g&&g.id&&g.id!=='default').map(g=>({...g,codes:[...new Set((g.codes||[]).map(cleanCode))]}));
state.etfOrder=[...new Set((state.etfOrder||[]).map(cleanCode))];
state.groupOrder=[...new Set((state.groupOrder||[]).filter(x=>typeof x==='string'))];
if(!window.KOMOREBI_FIREBASE_CONFIG?.projectId)localStorage.setItem(KEY,JSON.stringify(state));
let prefix='all',activeView='home',personalTab='watch',activeWatchGroup='default',watchPickerCode='';
const $=(id)=>document.getElementById(id);
function save(){localStorage.setItem(KEY,JSON.stringify(state));if(cloudReady&&window.KomorebiCloud)window.KomorebiCloud.scheduleSave(state)}
function canEdit(){return !!cloudUser&&cloudReady}
function requireEdit(){if(canEdit())return true;alert(cloudConfigured?'請先使用管理員 Google 帳號登入並完成資料初始化。':'目前不可編輯');return false}
function rerenderState(){refreshPrivateUI();renderETF();renderWatch();renderHomeWatch();renderClips();renderHeld();$('quick-note').value=state.note||''}
function refreshPrivateUI(){const allowed=canEdit();document.body.classList.toggle('guest-mode',!allowed);if(!allowed&&activeView==='personal')go('home')}
function emptyState(){return {watch:[],custom:[],note:'',clips:[],groups:[],bankOverrides:{},edits:{},hiddenCodes:[],watchGroups:[],etfOrder:[],groupOrder:[],placements:{},holdings:[],memos:{}}}
function normalizedState(v){return {...emptyState(),...(v||{})}}
const catalogFields=['custom','edits','groups','bankOverrides','hiddenCodes','etfOrder','groupOrder','placements'];
function withPublic(privateData){const merged=normalizedState(privateData);if(publicSnapshot){const keepMemos={...merged.memos};for(const [code,edit] of Object.entries(merged.edits||{})){if(typeof edit.memo==='string')keepMemos[code]=edit.memo}for(const item of merged.custom||[])if(typeof item.memo==='string')keepMemos[item.code]=item.memo;for(const k of catalogFields)merged[k]=publicSnapshot[k]??emptyState()[k];merged.memos=keepMemos;}for(const [code,memo] of Object.entries(merged.memos||{})){merged.edits[code]={...(merged.edits[code]||{}),memo}}return merged}
function receivePublic(data){publicSnapshot=data||null;publicPublished=!!data;const previouslyPrivate=cloudUser&&cloudReady?state:emptyState();state=withPublic(previouslyPrivate);rerenderState();updatePublishUI()}
function updatePublishUI(){const info=$('public-catalog-status');if(info)info.textContent=!publicReady?'公開商品資料連線中…':publicPublished?'公開商品目錄已啟用：未登入訪客也可瀏覽更新':'公開商品目錄尚未發布：訪客僅可看到 GitHub 內建名錄';const btn=$('public-publish');if(btn)btn.classList.toggle('hidden',!cloudUser||!cloudReady||publicPublished)}

function escapeHTML(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Excel 名錄提供缺失的基本欄位；Firestore 人工編輯優先，避免覆蓋已維護的配息、上市日、保管銀行等資訊。
const mergedEtfs=()=>{
 const byCode=new Map(seed.map(x=>[x.code,{...x}]));
 for(const item of state.custom||[]){
  const base=byCode.get(item.code)||{};
  const merged={...base,...item};
  // 舊版 Firestore 自訂標的可能沒有追蹤指數；只在缺漏時以新 Excel 補上。
  if(!String(item.index??'').trim() && base.index)merged.index=base.index;
  byCode.set(item.code,merged);
 }
 return [...byCode.values()].map(item=>{
  const edit=state.edits[item.code]||{};
  const merged={...item,...edit,code:item.code};
  // 經人工校對的 Excel 追蹤指數具有最高優先權，包括刻意保留的空白。
  // 只有靜態名錄已收錄的 ETF 才採用此規則；純 Firestore 新增商品保留原設定。
  const verified=seed.find(x=>x.code===item.code);
  if(verified)merged.index=verified.index??'';
  return merged;
 });
};
const allEtfs=()=>mergedEtfs().filter(x=>!state.hiddenCodes.includes(x.code));
const fullEtfs=()=>mergedEtfs();
let catalogInfo={};
function setCatalog(rows,source){seed.splice(0,seed.length,...rows.map(x=>({...x,code:cleanCode(x.code)})));catalogInfo={source};$('catalog-status').textContent='';$('catalog-status').classList.add('hidden');renderETF();renderWatch();renderHomeWatch()}
async function loadCatalog(){
 // 名錄統一讀取 etf-data.json；登入後的公開 Firestore 編輯資料仍另外疊加。
 try{
  const r=await fetch('etf-data.json?v=20261220verified',{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const data=await r.json();
  if(!Array.isArray(data.items)||data.items.length<200||data.items.some(x=>!x.code||!x.name))throw new Error('名錄格式不正確或筆數異常');
  setCatalog(data.items,'已載入 etf-data.json');catalogInfo=data.meta||{};
 }catch(err){$('catalog-status').textContent=`ETF 名錄載入失敗：${err.message}。請檢查 etf-data.json 或稍後重新整理。`;$('catalog-status').classList.remove('hidden');console.warn(err)}
}
function renderIndices(){/* market-dashboard.js builds the nine live-ready cards */}
function go(v){if(v==='personal'&&cloudConfigured&&!cloudUser){$('login-modal').classList.remove('hidden');return}activeView=v;document.querySelectorAll('.view').forEach(el=>el.classList.toggle('active',el.id==='view-'+v));document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.view===v));$('crumb').textContent={home:'總覽首頁',etf:'金融商品 · ETF',funds:'金融商品 · 基金',personal:'個人理財',calendar:'除息月曆',calculator:'投資試算',references:'參考網站'}[v];window.scrollTo({top:0,behavior:'smooth'});if(v==='personal')renderWatch();if(v==='home')renderHomeWatch()}
// Group order is keyed by stable IDs, not labels or numeric prefixes. In particular,
// a custom 0062xx subgroup must be movable independently of the built-in 006xx tab.
function sortableGroups(){
 const fixed=[{id:'004',label:'004xx'},{id:'005',label:'005xx'},{id:'006',label:'006xx'},{id:'007',label:'007xx'},{id:'008',label:'008xx'},{id:'009',label:'009xx'}];
 const seen=new Set(fixed.map(g=>g.id));
 for(const g of state.groups||[]){
  if(!g||typeof g.id!=='string'||seen.has(g.id))continue;
  seen.add(g.id);
  fixed.push({id:g.id,label:g.label||g.prefix||g.id});
 }
 const ranks=new Map();
 for(const [i,key] of (state.groupOrder||[]).entries()){
  // Resolve historical order arrays containing labels (e.g. "0062xx") as well as IDs.
  const group=fixed.find(g=>g.id===key)||fixed.find(g=>g.label===key);
  if(group&&!ranks.has(group.id))ranks.set(group.id,i);
 }
 return fixed.map((g,i)=>({...g,_defaultIndex:i})).sort((a,b)=>
  (ranks.get(a.id)??Number.MAX_SAFE_INTEGER)-(ranks.get(b.id)??Number.MAX_SAFE_INTEGER)||a._defaultIndex-b._defaultIndex);
}
function groups(){return [{id:'all',label:'全部'},...sortableGroups(),{id:'other',label:'其他代號'},{id:'new',label:'手動新增'}]}

function renderPrefix(){if(!groups().some(g=>g.id===prefix))prefix='all';$('prefix-tabs').innerHTML=groups().map(g=>`<button class="prefix-btn ${prefix===g.id?'active':''}" data-prefix="${escapeHTML(g.id)}">${escapeHTML(g.label)}</button>`).join('')}
function assignedGroup(e){const explicit=state.placements?.[e.code];if(explicit&&groups().some(g=>g.id===explicit))return explicit;
 const customs=state.groups.filter(g=>(g.codes||[]).includes(e.code)||(g.prefix&&e.code.startsWith(g.prefix))).sort((a,b)=>(b.prefix||'').length-(a.prefix||'').length);
 return customs[0]?.id||(/^00[4-9]/.test(e.code)?e.code.slice(0,3):'other')}
function filterEtfs(){const q=$('etf-search').value.trim().toLowerCase(),type=$('etf-type').value;return allEtfs().filter(e=>{const grp=assignedGroup(e),hit=prefix==='all'||(prefix==='new'&&state.custom.some(x=>x.code===e.code))||(prefix!=='new'&&grp===prefix);return hit&&(type==='all'||(type==='待確認'?typesOf(e).length===0:typesOf(e).includes(type)))&&(e.code.toLowerCase().includes(q)||e.name.toLowerCase().includes(q))})}
function inferredStatus(e){if(e.listingStatus)return e.listingStatus;const dt=(e.listed||'').replaceAll('.','-').slice(0,10);return dt&&dt>new Date().toISOString().slice(0,10)?'upcoming':'listed'}
function statusBadge(e){const s=inferredStatus(e);const labels={upcoming:'即將上市',soonDelist:'即將下市',unknown:'待確認'};if(!labels[s])return '';let chips='<span class="status-label status-'+s+'">'+labels[s]+'</span>';if(s==='upcoming'){const raw=String(e.listed||'').trim();const m=raw.match(/(?:\d{4}[.\/-])?(\d{1,2})[.\/-](\d{1,2})/);const date=m?Number(m[1])+'.'+String(Number(m[2])).padStart(2,'0')+'上市':'上市日期未定';chips+='<span class="status-label status-date">'+date+'</span>';}return '<div class="status-chips">'+chips+'</div>';}
function freqLabel(f){return !f||f==='unknown'||f==='N/A'?'資料未知':f==='no_dividend'?'N/A':f}
function cleanedName(s){return String(s||'').replace(/\s*[（(]\s*(?:原簡稱|舊稱|原名|原稱|曾用名|原代號)\s*[:：][^()（）]*[)）]/g,'').trim()}
function typesOf(e){if(Array.isArray(e.types))return [...new Set(e.types.filter(Boolean))];return e.type&&e.type!=='待確認'?[e.type]:[]}
function feeTotal(e){
 // 0 是有效費率；空白才代表未提供。
 const valid=x=>x!==''&&x!==null&&x!==undefined&&Number.isFinite(Number(x))&&Number(x)>=0;
 if(valid(e.totalFee))return (Math.round(Number(e.totalFee)*10000)/10000).toString()+'%';
 if(!valid(e.managerFee)||!valid(e.custodyFee))return 'N/A';
 return (Math.round((Number(e.managerFee)+Number(e.custodyFee))*10000)/10000).toString()+'%'
}
function getTypeCheckboxes(){return [...document.querySelectorAll('#editor-types input[type=checkbox]')]}
function displayBank(e){return state.bankOverrides?.[e.code]??e.bank??''}
function editBank(code){const etf=allEtfs().find(x=>x.code===code);if(!etf)return;const old=displayBank(etf);const value=prompt(`設定 ${code} 基金保管銀行（請先查閱投信公告；留空代表未查證）`,old);if(value===null)return;if(!state.bankOverrides)state.bankOverrides={};state.bankOverrides[code]=value.trim().slice(0,40);save();renderETF()}
function watchGroups(){return [{id:'default',name:'預設觀察清單',codes:state.watch},...state.watchGroups]}
function groupCodes(id){return id==='default'?state.watch:state.watchGroups.find(g=>g.id===id)?.codes||[]}
function setGroupCodes(id,codes){codes=[...new Set(codes)];if(id==='default')state.watch=codes;else{const g=state.watchGroups.find(g=>g.id===id);if(g)g.codes=codes}}
function inAnyWatch(code){return watchGroups().some(g=>g.codes.includes(code))}
function addWatchGroup(){if(!requireEdit())return null;const name=prompt('新觀察清單名稱（例如：科技股、金融股）');if(name===null)return null;const label=name.trim().slice(0,40);if(!label)return null;if(watchGroups().some(g=>g.name===label)){alert('已有相同名稱的觀察清單');return null}const id='watch-'+Date.now()+'-'+Math.floor(Math.random()*100000);state.watchGroups.push({id,name:label,codes:[]});save();renderWatch();return id}
function renderWatchGroups(){const select=$('watch-group-select');if(!watchGroups().some(g=>g.id===activeWatchGroup))activeWatchGroup='default';select.innerHTML=watchGroups().map(g=>`<option value="${escapeHTML(g.id)}" ${g.id===activeWatchGroup?'selected':''}>${escapeHTML(g.name)}（${g.codes.length}）</option>`).join('');$('watch-group-rename').disabled=activeWatchGroup==='default';$('watch-group-delete').disabled=activeWatchGroup==='default'}
function openWatchPicker(code){if(!requireEdit())return;watchPickerCode=code;const e=allEtfs().find(x=>x.code===code);$('watch-picker-subtitle').textContent=`${code} ${e?cleanedName(e.name):''} · 可同時加入多組觀察清單`;renderWatchPicker();$('watch-picker-overlay').classList.remove('hidden')}
function renderWatchPicker(){const code=watchPickerCode;$('watch-picker-options').innerHTML=watchGroups().map(g=>`<label class="picker-option"><input type="checkbox" data-picker-group="${escapeHTML(g.id)}" ${g.codes.includes(code)?'checked':''}><span>${escapeHTML(g.name)}</span></label>`).join('')}
function closeWatchPicker(){$('watch-picker-overlay').classList.add('hidden')}
function stockCodeSort(a,b){return a.localeCompare(b,'en',{numeric:true,sensitivity:'base'})}
function allOrderedCodes(){const codes=[...new Set(allEtfs().map(x=>x.code))].sort(stockCodeSort);const order=(state.etfOrder||[]).filter(x=>codes.includes(x));if(!order.length)return codes;
 // Any new code not in the stored order is inserted between the closest numeric neighbors.
 const merged=[...order];for(const c of codes){if(merged.includes(c))continue;const idx=merged.findIndex(x=>stockCodeSort(x,c)>0);if(idx<0)merged.push(c);else merged.splice(idx,0,c)}return merged}
function sortedEtfRows(rows){const ord=allOrderedCodes(),pos=new Map(ord.map((c,i)=>[c,i]));return rows.sort((a,b)=>(pos.get(a.code)??Infinity)-(pos.get(b.code)??Infinity))}
function moveEtfCode(moving,before){if(!canEdit())return;const order=allOrderedCodes().filter(c=>c!==moving);const idx=before?order.indexOf(before):-1;if(idx<0)order.push(moving);else order.splice(idx,0,moving);state.etfOrder=order;save();renderETF()}
let etfDragCode=null,etfDropBefore=null,etfAutoScroll=null,etfPointerY=0;
function stopEtfAutoScroll(){if(etfAutoScroll){clearInterval(etfAutoScroll);etfAutoScroll=null}}
function startEtfAutoScroll(){stopEtfAutoScroll();etfAutoScroll=setInterval(()=>{if(!etfDragCode)return;const y=etfPointerY,edge=85,speed=22;if(y<edge)window.scrollBy(0,-speed);else if(y>window.innerHeight-edge)window.scrollBy(0,speed)},30)}
function wireETFDrag(){if(!canEdit())return;const body=$('etf-tbody');body.querySelectorAll('.etf-drag').forEach(handle=>{handle.addEventListener('dragstart',e=>{etfDragCode=handle.closest('tr').dataset.etfCode;handle.closest('tr').classList.add('etf-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',etfDragCode);startEtfAutoScroll()});handle.addEventListener('dragend',()=>{etfDragCode=null;etfDropBefore=null;stopEtfAutoScroll();body.querySelectorAll('tr').forEach(x=>x.classList.remove('etf-drag-over','etf-dragging'))})});
 body.querySelectorAll('tr[data-etf-code]').forEach(row=>{row.addEventListener('dragover',e=>{if(!etfDragCode)return;e.preventDefault();etfPointerY=e.clientY;body.querySelectorAll('.etf-drag-over').forEach(x=>x.classList.remove('etf-drag-over'));row.classList.add('etf-drag-over');const r=row.getBoundingClientRect();etfDropBefore=e.clientY>r.top+r.height/2?row.nextElementSibling?.dataset.etfCode||null:row.dataset.etfCode});row.addEventListener('drop',e=>{e.preventDefault();const moving=etfDragCode,before=etfDropBefore;etfDragCode=null;stopEtfAutoScroll();if(moving&&moving!==before)moveEtfCode(moving,before)})})
 // Touch: dragging rows with a six-dot handle; the page scrolls automatically at the viewport edges.
 body.querySelectorAll('.etf-drag').forEach(handle=>{let active=false;handle.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')return;active=true;etfDragCode=handle.closest('tr').dataset.etfCode;handle.closest('tr').classList.add('etf-dragging');handle.setPointerCapture(e.pointerId);etfPointerY=e.clientY;startEtfAutoScroll()});handle.addEventListener('pointermove',e=>{if(!active)return;etfPointerY=e.clientY;const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('tr[data-etf-code]');if(row){const rect=row.getBoundingClientRect();etfDropBefore=e.clientY>rect.top+rect.height/2?row.nextElementSibling?.dataset.etfCode||null:row.dataset.etfCode;body.querySelectorAll('.etf-drag-over').forEach(x=>x.classList.remove('etf-drag-over'));row.classList.add('etf-drag-over')}});const finish=()=>{if(!active)return;active=false;const moving=etfDragCode,before=etfDropBefore;etfDragCode=null;etfDropBefore=null;stopEtfAutoScroll();body.querySelectorAll('tr').forEach(x=>x.classList.remove('etf-drag-over','etf-dragging'));if(moving&&moving!==before)moveEtfCode(moving,before)};handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish)})}
function renderETF(){renderPrefix();const rows=sortedEtfRows(filterEtfs());$('etf-count').textContent=`· ${rows.length} 檔`;$('etf-tbody').innerHTML=rows.length?rows.map(e=>`<tr data-etf-code="${escapeHTML(e.code)}"><td class="edit-ui"><button type="button" class="etf-drag edit-ui" draggable="true" aria-label="拖曳 ${escapeHTML(e.code)} 排序" title="拖曳標的至新位置">⠿</button></td><td class="row-edit"><button class="bank-edit edit-ui" data-edit-etf="${escapeHTML(e.code)}">編輯</button></td><td class="edit-ui"><button class="watch-star edit-ui ${inAnyWatch(e.code)?'saved':''}" data-toggle-watch="${escapeHTML(e.code)}" title="選擇觀察清單" aria-label="選擇 ${escapeHTML(e.code)} 的觀察清單">${inAnyWatch(e.code)?'★':'☆'}</button></td><td class="code">${escapeHTML(e.code)}</td><td class="etf-name-col"><div class="name-main">${escapeHTML(cleanedName(e.name))}</div>${statusBadge(e)}</td><td>${escapeHTML(freqLabel(e.freq))}</td><td class="na">${escapeHTML(e.latest||'N/A')}</td><td class="na">${escapeHTML(e.exdate||'N/A')}</td><td class="na">${escapeHTML(feeTotal(e))}</td><td>${escapeHTML(displayBank(e)||'待查證')}</td></tr>`).join(''):'<tr><td colspan="10" class="na" style="text-align:center;padding:35px">沒有符合條件的商品</td></tr>';wireETFDrag()}
function removeFromActiveWatch(code){if(!requireEdit())return;setGroupCodes(activeWatchGroup,groupCodes(activeWatchGroup).filter(c=>c!==code));save();renderWatch();renderHomeWatch();renderETF()}
function renderHomeWatch(){if(!canEdit()){$('home-watch-items').innerHTML='';return;}const selected=[...new Set(watchGroups().flatMap(g=>g.codes))].slice(0,4).map(c=>allEtfs().find(x=>x.code===c)||{code:c,name:'自訂商品'});$('home-watch-items').innerHTML=selected.length?selected.map(e=>`<div class="compact-row"><div><span class="ticker">${escapeHTML(e.code)}</span> <span class="muted">${escapeHTML(cleanedName(e.name))}</span></div><span class="tiny-tag">觀察中</span></div>`).join(''):'<div class="mini-help">尚未收藏標的，可前往 ETF 資料庫新增。</div>'}
function renderWatch(){renderWatchGroups();const selected=groupCodes(activeWatchGroup).map(c=>allEtfs().find(x=>x.code===c)||{code:c,name:'自訂商品'});$('watch-total').textContent='';$('watch-list').innerHTML=selected.length?selected.map((e,i)=>`<div class="watch-row" data-code="${escapeHTML(e.code)}"><button class="drag-handle" draggable="true" aria-label="拖曳 ${escapeHTML(e.code)} 排序" title="拖曳排序">⠿</button><div class="row-info"><strong>${escapeHTML(e.code)}</strong><span>${escapeHTML(cleanedName(e.name))}</span></div><span class="tiny-tag">#${i+1}</span><button class="watch-remove" data-remove="${escapeHTML(e.code)}" title="移出觀察清單" aria-label="移除 ${escapeHTML(e.code)}">×</button></div>`).join(''):'<div class="empty-box">目前沒有觀察標的<br/>前往 ETF 商品資料庫點選 ☆ 收藏。</div>';wireDrag()}
function wireDrag(){const list=$('watch-list');let dragged=null, pointerScroll=0;list.querySelectorAll('.drag-handle').forEach(handle=>{handle.addEventListener('dragstart',e=>{dragged=handle.closest('.watch-row');dragged.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragged.dataset.code)});handle.addEventListener('dragend',()=>{if(dragged)dragged.classList.remove('dragging');dragged=null;clearInterval(pointerScroll);pointerScroll=0;saveOrder()})});list.addEventListener('dragover',e=>{if(!dragged)return;e.preventDefault();const y=e.clientY;const nodes=[...list.querySelectorAll('.watch-row:not(.dragging)')];const next=nodes.find(x=>{const r=x.getBoundingClientRect();return y<r.top+r.height/2});if(next)list.insertBefore(dragged,next);else list.appendChild(dragged);const rect=list.getBoundingClientRect();const direction=y<rect.top+40?-1:y>rect.bottom-40?1:0;if(direction)list.scrollTop+=direction*17});list.addEventListener('drop',e=>{e.preventDefault();saveOrder()});
// Touch / mobile pointer dragging; pointer capture keeps the handle active while moving.
list.querySelectorAll('.drag-handle').forEach(handle=>{let active=false;handle.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')return;active=true;dragged=handle.closest('.watch-row');dragged.classList.add('dragging');handle.setPointerCapture(e.pointerId)});handle.addEventListener('pointermove',e=>{if(!active||!dragged)return;const y=e.clientY;const nodes=[...list.querySelectorAll('.watch-row:not(.dragging)')];const next=nodes.find(x=>{const r=x.getBoundingClientRect();return y<r.top+r.height/2});if(next)list.insertBefore(dragged,next);else list.appendChild(dragged);const rect=list.getBoundingClientRect();if(y<rect.top+55)list.scrollTop-=18;if(y>rect.bottom-55)list.scrollTop+=18});const finish=()=>{if(!active)return;active=false;if(dragged)dragged.classList.remove('dragging');dragged=null;saveOrder()};handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish)})}
function saveOrder(){const codes=[...$('watch-list').querySelectorAll('.watch-row')].map(x=>x.dataset.code);if(codes.length===groupCodes(activeWatchGroup).length){setGroupCodes(activeWatchGroup,codes);save();renderHomeWatch();renderWatch()}}
function clipImages(c){const imgs=Array.isArray(c.images)?c.images:[c.image];return imgs.filter(v=>typeof v==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v))}
function renderClips(){const clips=state.clips||[];$('clip-list').innerHTML=clips.length?clips.map((c,i)=>{const imgs=clipImages(c);return `<article class="clip-card v11-article-card"><div class="clip-photo v11-clip-photo" data-clip-gallery="${i}">${imgs.length?`<img src="${imgs[0]}" alt="${escapeHTML(c.title)} 的第 1 張圖片" loading="lazy" data-gallery-index="0">${imgs.length>1?`<button type="button" class="v11-gallery-arrow prev" data-clip-turn="-1" data-clip-index="${i}" aria-label="上一張圖片">‹</button><button type="button" class="v11-gallery-arrow next" data-clip-turn="1" data-clip-index="${i}" aria-label="下一張圖片">›</button><span class="v11-gallery-count">1 / ${imgs.length}</span>`:''}`:'<div class="clip-placeholder"><span>✿</span><small>RESEARCH NOTE</small></div>'}</div><div class="clip-copy"><span class="clip-kicker">PERSONAL RESEARCH <span>NO. ${String(i+1).padStart(2,'0')}</span></span><h3>${escapeHTML(c.title)}</h3><p>${escapeHTML(c.text||'')}</p><div class="v11-clip-foot"><small>${escapeHTML(c.date||'')} · ${escapeHTML(c.source||'私人筆記')}</small><button class="clip-delete" data-clip-remove="${i}" title="刪除" aria-label="刪除摘錄">刪除</button></div></div></article>`}).join(''):'<div class="mini-help">尚無摘錄，請在上方新增。</div>'}
function turnClip(i,delta){const c=state.clips?.[i];if(!c)return;const imgs=clipImages(c),wrap=document.querySelector(`[data-clip-gallery="${i}"]`);if(!wrap||imgs.length<2)return;const img=wrap.querySelector('img'),next=((Number(img.dataset.galleryIndex)||0)+delta+imgs.length)%imgs.length;img.src=imgs[next];img.dataset.galleryIndex=next;img.alt=`${c.title} 的第 ${next+1} 張圖片`;wrap.querySelector('.v11-gallery-count').textContent=`${next+1} / ${imgs.length}`}
document.addEventListener('click',e=>{const b=e.target.closest('[data-clip-turn]');if(b)turnClip(Number(b.dataset.clipIndex),Number(b.dataset.clipTurn))});
document.addEventListener('click',e=>{const im=e.target.closest('[data-clip-gallery] img');if(!im)return;const overlay=$('clip-lightbox');$('clip-lightbox-image').src=im.src;$('clip-lightbox-image').alt=im.alt;overlay.classList.remove('hidden')});
$('clip-lightbox-close').addEventListener('click',()=>$('clip-lightbox').classList.add('hidden'));
$('clip-lightbox').addEventListener('click',e=>{if(e.target===$('clip-lightbox'))e.currentTarget.classList.add('hidden')});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('clip-lightbox').classList.add('hidden')});
document.addEventListener('pointerdown',e=>{const el=e.target.closest('[data-clip-gallery]');if(el)el.dataset.swipeStart=String(e.clientX)});
document.addEventListener('pointerup',e=>{const el=e.target.closest('[data-clip-gallery]');if(!el||!el.dataset.swipeStart)return;const dx=e.clientX-Number(el.dataset.swipeStart);delete el.dataset.swipeStart;if(Math.abs(dx)>45)turnClip(Number(el.dataset.clipGallery),dx<0?1:-1)});
async function reduceClipImage(file){if(!file)return '';if(file.size>8*1024*1024)throw Error('圖片請小於 8 MB');const blob=await createImageBitmap(file);try{const scale=Math.min(1,650/Math.max(blob.width,blob.height));const canvas=document.createElement('canvas');canvas.width=Math.round(blob.width*scale);canvas.height=Math.round(blob.height*scale);canvas.getContext('2d').drawImage(blob,0,0,canvas.width,canvas.height);let result=canvas.toDataURL('image/jpeg',.62);if(result.length>110000){const factor=Math.sqrt(100000/result.length);canvas.width=Math.round(canvas.width*factor);canvas.height=Math.round(canvas.height*factor);canvas.getContext('2d').drawImage(blob,0,0,canvas.width,canvas.height);result=canvas.toDataURL('image/jpeg',.5)}if(result.length>120000)throw Error('圖片壓縮後仍太大，請選更小張的圖片');return result}finally{blob.close?.()}}

function numMoney(n){return Number.isFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:3}):'—'}
function renderHeld(){const body=$('held-tbody');if(!body)return;const holdings=state.holdings||[];body.innerHTML=holdings.length?holdings.map((h,i)=>{const e=fullEtfs().find(x=>x.code===h.code);const price=Number(e?.price);const hasPrice=Number.isFinite(price)&&price>0;const shares=Number(h.shares),total=Number(h.totalCost);const be=h.breakEven===''||h.breakEven==null?NaN:Number(h.breakEven);return `<tr class="held-row" data-held-code="${escapeHTML(h.code)}"><td><button class="held-drag" draggable="true" aria-label="拖曳持倉 ${escapeHTML(h.code)} 排序">⠿</button></td><td>${escapeHTML(h.code)}</td><td>${escapeHTML(cleanedName(e?.name||h.name||''))}</td><td>${numMoney(shares)}</td><td>${numMoney(total)}</td><td>${numMoney(be)}</td><td>${hasPrice?numMoney(price):'N/A'}</td><td>${hasPrice?numMoney(price*shares-total):'—'}</td><td><button type="button" class="soft-btn" data-held-edit="${i}">修改</button> <button type="button" class="soft-btn" data-held-remove="${i}">刪除</button></td></tr>`}).join(''):'<tr><td colspan="9" class="na">尚無持倉紀錄，請先新增。此處資料僅供個人記錄。</td></tr>';wireHeldDrag()}
let heldDragging=null;
function saveHeldOrder(){const codes=[...document.querySelectorAll('#held-tbody .held-row')].map(x=>x.dataset.heldCode);if(codes.length!==(state.holdings||[]).length)return;state.holdings.sort((a,b)=>codes.indexOf(a.code)-codes.indexOf(b.code));save();renderHeld()}
function wireHeldDrag(){if(!canEdit())return;const body=$('held-tbody');body.querySelectorAll('.held-drag').forEach(handle=>{handle.addEventListener('dragstart',e=>{heldDragging=handle.closest('.held-row');heldDragging.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',heldDragging.dataset.heldCode)});handle.addEventListener('dragend',()=>{heldDragging?.classList.remove('dragging');heldDragging=null;saveHeldOrder()});let touching=false;handle.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')return;touching=true;heldDragging=handle.closest('.held-row');heldDragging.classList.add('dragging');handle.setPointerCapture(e.pointerId)});handle.addEventListener('pointermove',e=>{if(!touching||!heldDragging)return;const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('.held-row');if(row&&row!==heldDragging){const r=row.getBoundingClientRect();body.insertBefore(heldDragging,e.clientY>r.top+r.height/2?row.nextSibling:row)}if(e.clientY<70)window.scrollBy(0,-18);if(e.clientY>innerHeight-70)window.scrollBy(0,18)});const finish=()=>{if(!touching)return;touching=false;heldDragging?.classList.remove('dragging');heldDragging=null;saveHeldOrder()};handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish)});body.addEventListener('dragover',e=>{if(!heldDragging)return;e.preventDefault();const row=e.target.closest('.held-row');if(row&&row!==heldDragging){const r=row.getBoundingClientRect();body.insertBefore(heldDragging,e.clientY>r.top+r.height/2?row.nextSibling:row)}if(e.clientY<70)window.scrollBy(0,-18);if(e.clientY>innerHeight-70)window.scrollBy(0,18)});body.addEventListener('drop',e=>{if(heldDragging){e.preventDefault();saveHeldOrder()}})}
$('held-add').addEventListener('submit',e=>{e.preventDefault();if(!requireEdit())return;const code=cleanCode($('held-code').value),shares=Number($('held-shares').value),totalCost=Number($('held-cost').value),raw=$('held-breakeven').value;const breakEven=raw===''?'':Number(raw);if(!code||!(shares>0)||!(totalCost>=0)||(raw!==''&&!(breakEven>=0)))return alert('請輸入有效標的、股數、投入成本與損益兩平價');if(!state.holdings)state.holdings=[];const old=state.holdings.find(h=>h.code===code);if(old){Object.assign(old,{shares,totalCost,breakEven})}else state.holdings.push({code,shares,totalCost,breakEven});save();renderHeld();e.target.reset()});
document.addEventListener('click',e=>{const edit=e.target.closest('[data-held-edit]');if(edit){if(!requireEdit())return;const h=state.holdings[Number(edit.dataset.heldEdit)];if(!h)return;$('held-code').value=h.code;$('held-shares').value=h.shares;$('held-cost').value=h.totalCost;$('held-breakeven').value=h.breakEven??'';$('held-code').focus();return}const btn=e.target.closest('[data-held-remove]');if(!btn)return;if(!requireEdit())return;const i=Number(btn.dataset.heldRemove);if(confirm('刪除這筆持倉摘要？')){state.holdings.splice(i,1);save();renderHeld()}});

function setPersonalTab(name){personalTab=name;document.querySelectorAll('.personal-tab').forEach(x=>x.classList.toggle('active',x.dataset.ptab===name));document.querySelectorAll('.personal-page').forEach(x=>x.classList.toggle('active',x.id==='personal-'+name));if(name==='watch')renderWatch();if(name==='held')renderHeld()}
document.addEventListener('click',e=>{const nav=e.target.closest('[data-view]');if(nav)go(nav.dataset.view);const dest=e.target.closest('[data-go]');if(dest)go(dest.dataset.go);const tab=e.target.closest('[data-prefix]');if(tab){prefix=tab.dataset.prefix;renderETF()}const bank=e.target.closest('[data-bank-code]');if(bank)openEditor(bank.dataset.bankCode);const edit=e.target.closest('[data-edit-etf]');if(edit)openEditor(edit.dataset.editEtf);const star=e.target.closest('[data-toggle-watch]');if(star)openWatchPicker(star.dataset.toggleWatch);const rem=e.target.closest('[data-remove]');if(rem)removeFromActiveWatch(rem.dataset.remove);const ptab=e.target.closest('[data-ptab]');if(ptab)setPersonalTab(ptab.dataset.ptab);const clip=e.target.closest('[data-clip-remove]');if(clip){if(!requireEdit())return;state.clips.splice(Number(clip.dataset.clipRemove),1);save();renderClips()}});
$('watch-group-select').addEventListener('change',e=>{activeWatchGroup=e.target.value;renderWatch()});
$('watch-group-add').addEventListener('click',()=>{const id=addWatchGroup();if(id){activeWatchGroup=id;renderWatch()}});
$('watch-group-rename').addEventListener('click',()=>{if(!requireEdit())return;if(activeWatchGroup==='default')return;const g=state.watchGroups.find(x=>x.id===activeWatchGroup);if(!g)return;const v=prompt('觀察清單新名稱',g.name);if(v?.trim()){g.name=v.trim().slice(0,40);save();renderWatch()}});
$('watch-group-delete').addEventListener('click',()=>{if(!requireEdit())return;if(activeWatchGroup==='default')return;const g=state.watchGroups.find(x=>x.id===activeWatchGroup);if(!g||!confirm(`刪除「${g.name}」這組觀察清單？不會刪除其他清單中的收藏。`))return;state.watchGroups=state.watchGroups.filter(x=>x.id!==activeWatchGroup);activeWatchGroup='default';save();renderWatch();renderHomeWatch();renderETF()});
$('watch-picker-close').addEventListener('click',closeWatchPicker);
$('watch-picker-cancel').addEventListener('click',closeWatchPicker);
$('watch-picker-overlay').addEventListener('click',e=>{if(e.target===$('watch-picker-overlay'))closeWatchPicker()});
$('watch-picker-new').addEventListener('click',()=>{const id=addWatchGroup();if(id)renderWatchPicker()});
$('watch-picker-save').addEventListener('click',()=>{if(!requireEdit())return;const code=watchPickerCode;for(const el of document.querySelectorAll('[data-picker-group]')){const id=el.dataset.pickerGroup;const codes=groupCodes(id).filter(c=>c!==code);if(el.checked)codes.push(code);setGroupCodes(id,codes)}save();closeWatchPicker();renderETF();renderWatch();renderHomeWatch()});
$('reset-etf-order').addEventListener('click',()=>{if(!requireEdit())return;if(!confirm('恢復 ETF 商品依代號排序？不影響觀察清單的順序。'))return;state.etfOrder=[];save();renderETF()});
$('group-add-toggle').addEventListener('click',()=>{if(!requireEdit())return;$('group-add-form').classList.toggle('hidden')});
$('group-add-form').addEventListener('submit',e=>{e.preventDefault();if(!requireEdit())return;const label=$('group-label').value.trim(),pre=$('group-prefix').value.trim().toUpperCase();if(!label)return;const id='custom-'+Date.now();const codes=$('group-codes').value.toUpperCase().split(/[,，\s]+/).map(x=>x.trim()).filter(Boolean);if(state.groups.some(g=>g.label.trim().toLowerCase()===label.toLowerCase()||(pre&&g.prefix===pre))){alert('已有相同名稱或代號前綴的自訂分類，請先在「管理分類」修改。');return}state.groups.push({id,label,prefix:pre,codes});save();prefix=id;e.target.reset();e.target.classList.add('hidden');renderETF();renderGroupManager()});
function orderedManageableGroups(){return groups().filter(g=>!['all','other','new'].includes(g.id))}
function renderGroupManager(){
 const container=$('group-manager-list');if(!container)return;
 const list=orderedManageableGroups();
 container.innerHTML=list.map((g,i)=>{
  const custom=state.groups.find(x=>x.id===g.id);
  return `<div class="group-manage-row"><span><strong>${escapeHTML(g.label)}</strong><small>${custom?'自訂分類'+(custom.prefix?' · 前綴 '+escapeHTML(custom.prefix):''):'內建代號分類'}</small></span><button class="soft-btn group-move" data-group-move="up" data-group-id="${escapeHTML(g.id)}" ${i===0?'disabled':''} title="上移一格">↑ 上移</button><button class="soft-btn group-move" data-group-move="down" data-group-id="${escapeHTML(g.id)}" ${i===list.length-1?'disabled':''} title="下移一格">↓ 下移</button>${custom?`<button class="soft-btn" data-group-rename="${escapeHTML(g.id)}">編輯</button><button class="soft-btn" data-group-delete="${escapeHTML(g.id)}">刪除</button>`:''}</div>`;
 }).join('')||'<p class="mini-help">尚無可調整的分類。</p>';
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-group-move]');if(!button)return;
 if(!requireEdit())return;
 const list=sortableGroups().map(g=>g.id),i=list.indexOf(button.dataset.groupId),j=i+(button.dataset.groupMove==='up'?-1:1);
 if(i<0||j<0||j>=list.length)return;
 [list[i],list[j]]=[list[j],list[i]];
 state.groupOrder=list;
 save();renderPrefix();renderETF();renderGroupManager();
});
$('group-manage-toggle').addEventListener('click',()=>{if(!requireEdit())return;renderGroupManager();$('group-manager').classList.toggle('hidden')});
document.addEventListener('click',e=>{const ren=e.target.closest('[data-group-rename]');const del=e.target.closest('[data-group-delete]');if(!ren&&!del)return;if(!requireEdit())return;const id=(ren||del).dataset.groupRename||(ren||del).dataset.groupDelete;const group=state.groups.find(g=>g.id===id);if(!group)return;if(ren){const newName=prompt('分類名稱',group.label);if(newName===null||!newName.trim())return;const newPrefix=prompt('代號前綴（可留空）',group.prefix||'');if(newPrefix===null)return;const n=newName.trim(),pr=newPrefix.trim().toUpperCase();if(state.groups.some(g=>g.id!==id&&(g.label.toLowerCase()===n.toLowerCase()||(pr&&g.prefix===pr))))return alert('名稱或前綴與其他自訂分類重複');group.label=n;group.prefix=pr;}else{if(!confirm('刪除「'+group.label+'」分類？ETF 標的不會刪除，明確指定的商品會重新依代號分類。'))return;state.groups=state.groups.filter(g=>g.id!==id);for(const [code,val] of Object.entries(state.placements||{}))if(val===id)delete state.placements[code];if(prefix===id)prefix='all'}save();renderETF();renderGroupManager()});
$('login-open').addEventListener('click',()=>$('login-modal').classList.remove('hidden'));$('login-close').addEventListener('click',()=>$('login-modal').classList.add('hidden'));$('login-modal').addEventListener('click',e=>{if(e.target===$('login-modal'))e.currentTarget.classList.add('hidden')});document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('login-modal').classList.add('hidden');closeWatchPicker()}});
$('etf-search').addEventListener('input',()=>{prefix='all';renderETF()});$('etf-type').addEventListener('change',renderETF);$('new-etf-toggle').addEventListener('click',()=>{if(!requireEdit())return;$('new-etf-form').classList.toggle('hidden')});
$('new-etf-form').addEventListener('submit',e=>{e.preventDefault();if(!requireEdit())return;const code=cleanCode($('new-code').value),name=$('new-name').value.trim();if(!code||!name)return;if(allEtfs().some(x=>x.code===code)){alert('代號已存在，請使用其他代號。');return}state.custom.push({code,name,type:'其他',freq:'N/A',latest:'N/A',exdate:'N/A',price:'N/A',ret:'N/A',bank:''});save();prefix='new';$('new-etf-form').reset();$('new-etf-form').classList.add('hidden');$('etf-search').value='';$('etf-type').value='all';renderETF()});
$('quick-note').value=state.note;$('quick-note').addEventListener('input',e=>{if(!canEdit())return;state.note=e.target.value;save();$('save-status').textContent='已儲存';});
$('clip-form').addEventListener('submit',async e=>{e.preventDefault();if(!requireEdit())return;const button=e.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const files=[...($('clip-image').files||[])];if(files.length>5)throw Error('每篇筆記最多可上傳 5 張圖片');const images=[];for(const file of files)images.push(await reduceClipImage(file));const storedImageBytes=(state.clips||[]).reduce((sum,c)=>sum+clipImages(c).reduce((a,img)=>a+img.length,0),0);if(storedImageBytes+images.reduce((a,img)=>a+img.length,0)>650000)throw Error('圖片總容量已接近 Firestore 單筆文件安全上限，請減少圖片數量或尺寸。未儲存本篇筆記。');state.clips.unshift({title:$('clip-title').value.trim(),source:$('clip-source').value.trim(),text:$('clip-text').value.trim(),images,date:new Date().toLocaleDateString('zh-TW')});save();e.target.reset();renderClips()}catch(err){alert('無法新增圖片：'+err.message)}finally{button.disabled=false}});
// Web-based record editing, local persistence and portable backups.
function editorMessage(s){$('editor-message').textContent=s}
function fillGroupOptions(){const sel=$('editor-code-group');const old=sel.value;sel.innerHTML='<option value="">自動依代號分類</option>'+groups().filter(g=>!['all','other','new'].includes(g.id)).map(g=>'<option value="'+escapeHTML(g.id)+'">'+escapeHTML(g.label)+'</option>').join('');sel.value=old}
function openEditor(code){if(!requireEdit())return;const e=fullEtfs().find(x=>x.code===cleanCode(code));if(!e){editorMessage('找不到此代號');return}
 for(const [f,id] of Object.entries({code:'editor-code',name:'editor-name',issuer:'editor-issuer',index:'editor-index',listed:'editor-listed',bank:'editor-bank',freq:'editor-freq',latest:'editor-latest',exdate:'editor-exdate',managerFee:'editor-manager-fee',custodyFee:'editor-custody-fee',totalFee:'editor-total-fee',memo:'editor-memo'})){$(id).value=f==='bank'?(state.bankOverrides[e.code]??e.bank??''):f==='name'?cleanedName(e.name):(e[f]??'')}
 $('editor-listing-status').value=inferredStatus(e);if(e.freq==='N/A'&&!state.edits?.[e.code]?.freq)$('editor-freq').value='unknown';$('editor-code-group').value=state.placements?.[e.code]||'';fillGroupOptions();$('editor-code-group').value=state.placements?.[e.code]||'';const types=typesOf(e);getTypeCheckboxes().forEach(el=>el.checked=types.includes(el.value));
 if(![...$('editor-freq').options].some(o=>o.value===$('editor-freq').value))$('editor-freq').value='unknown';$('editor-code').readOnly=true;$('etf-editor-overlay').classList.remove('hidden');editorMessage('修改後按「儲存修改」。配息與費用為手動維護；此頁不自動更新 GitHub。')}
function openEditorBlank(){if(!requireEdit())return;$('etf-editor-form').reset();getTypeCheckboxes().forEach(el=>el.checked=false);$('editor-code').readOnly=false;fillGroupOptions();$('editor-listing-status').value='upcoming';$('editor-freq').value='unknown';$('etf-editor-overlay').classList.remove('hidden');editorMessage('新增標的：填入代號、名稱與資料後儲存。')}
function closeEditor(){$('etf-editor-overlay').classList.add('hidden')}
$('manage-etf-toggle').addEventListener('click',openEditorBlank);
$('etf-editor-close').addEventListener('click',closeEditor);
$('etf-editor-overlay').addEventListener('click',e=>{if(e.target===$('etf-editor-overlay'))closeEditor()});
$('etf-editor-form').addEventListener('submit',e=>{
 e.preventDefault();const code=cleanCode($('editor-code').value);const name=$('editor-name').value.trim();
 if(!/^[0-9A-Z]{4,12}$/.test(code)||!name){editorMessage('請輸入有效代號及商品名稱');return}
 const types=getTypeCheckboxes().filter(el=>el.checked).map(el=>el.value);
 const percent=(id)=>{const s=$(id).value.trim();return s===''?'':Number(s)};
 const values={listingStatus:$('editor-listing-status').value,name:cleanedName(name),types,type:types[0]||'待確認',issuer:$('editor-issuer').value.trim(),index:$('editor-index').value.trim(),listed:$('editor-listed').value.trim(),bank:$('editor-bank').value.trim(),freq:$('editor-freq').value||'unknown',latest:$('editor-latest').value.trim()||'N/A',exdate:$('editor-exdate').value.trim()||'N/A',managerFee:percent('editor-manager-fee'),custodyFee:percent('editor-custody-fee'),totalFee:percent('editor-total-fee'),memo:$('editor-memo').value};
 const base=fullEtfs().find(x=>x.code===code);
 if(!base){state.custom.push({code,name:values.name,types,type:values.type,issuer:values.issuer,index:values.index,listed:values.listed,bank:values.bank,freq:values.freq,latest:values.latest,exdate:values.exdate,price:'N/A',ret:'N/A',managerFee:values.managerFee,custodyFee:values.custodyFee,totalFee:values.totalFee,memo:values.memo})}
 state.edits[code]=values;state.placements=state.placements||{};const group=$('editor-code-group').value;if(group)state.placements[code]=group;else delete state.placements[code];
 state.bankOverrides[code]=values.bank;
 state.hiddenCodes=state.hiddenCodes.filter(x=>x!==code);
 save();renderETF();renderWatch();renderHomeWatch();editorMessage(`已儲存 ${code}，已儲存；登入並初始化雲端後會同步，請保留備份。`);
 $('editor-code').readOnly=true;
});
$('editor-hide').addEventListener('click',()=>{const code=cleanCode($('editor-code').value);if(!fullEtfs().some(x=>x.code===code))return editorMessage('商品尚未建立');if(!confirm(`隱藏 ${code}？可隨時重新開啟管理視窗，輸入代號並恢復。`))return;state.hiddenCodes=[...new Set([...state.hiddenCodes,code])];save();renderETF();editorMessage(`${code} 已從 ETF 商品清單隱藏（不會刪除原始資料）。`)});
$('editor-restore').addEventListener('click',()=>{const code=cleanCode($('editor-code').value);state.hiddenCodes=state.hiddenCodes.filter(x=>x!==code);save();renderETF();editorMessage(`${code} 已恢復顯示。`)});
$('editor-export').addEventListener('click',()=>{const output={format:'komorebi-local-backup-v1',exportedAt:new Date().toISOString(),data:state};const blob=new Blob([JSON.stringify(output,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='komorebi-backup-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);editorMessage('已產生下載備份。')});
$('editor-import').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const obj=JSON.parse(await file.text());if(obj.format!=='komorebi-local-backup-v1'||!obj.data||!Array.isArray(obj.data.watch)||!Array.isArray(obj.data.custom))throw new Error('不是本站匯出的備份格式');if(cloudConfigured&&!cloudReady)throw new Error('請先完成 Google 登入及雲端初始化');if(!confirm('注意：匯入可能同時覆蓋公開 ETF 資料與私人資料。請先備份。確定繼續？'))return;state={...load(),...obj.data};state.edits=state.edits||{};state.hiddenCodes=state.hiddenCodes||[];state.bankOverrides=state.bankOverrides||{};state.watchGroups=Array.isArray(state.watchGroups)?state.watchGroups:[];state.etfOrder=Array.isArray(state.etfOrder)?state.etfOrder:[];save();renderETF();renderWatch();renderHomeWatch();renderClips();$('quick-note').value=state.note||'';editorMessage('備份已匯入。')}catch(err){editorMessage('匯入失敗：'+err.message)}finally{e.target.value=''}});
function setAuthUI(label,message){$('login-open').textContent=label;$('auth-message').textContent=message;const status=$('cloud-status');if(status)status.textContent=message}
window.addEventListener('komorebi-cloud',event=>{
 const d=event.detail;
 if(d.type==='configured'){cloudConfigured=true;cloudReady=false;cloudUser=null;setAuthUI('Google 登入','尚未登入。公開商品資料仍可瀏覽。');state=withPublic(emptyState());rerenderState()}
 if(d.type==='publicLoaded'){publicReady=true;publicPublished=d.published;receivePublic(d.data);}
 if(d.type==='publicStatus'){publicReady=d.publicReady;publicPublished=d.published;updatePublishUI()}
 if(d.type==='signedOut'){cloudUser=null;cloudReady=false;state=withPublic(emptyState());setAuthUI('Google 登入','未登入：公開 ETF 可瀏覽；私人資料不可見');go('home');rerenderState();updatePublishUI()}
 if(d.type==='unauthorized'){cloudUser=null;cloudReady=false;refreshPrivateUI();setAuthUI('Google 登入','帳號未授權');}
 if(d.type==='cloudLoaded'){cloudUser=d.user;cloudReady=true;state=withPublic(d.data);setAuthUI('帳戶 · 已登入','私人資料已載入；公開 ETF 狀態請看下方');$('cloud-init').classList.add('hidden');rerenderState();updatePublishUI()}
 if(d.type==='cloudEmpty'){cloudUser=d.user;cloudReady=false;refreshPrivateUI();setAuthUI('帳戶 · 待移轉','登入成功，但私人雲端尚無資料。先備份，再選首次匯入。');$('cloud-init').classList.remove('hidden');updatePublishUI()}
 if(d.type==='saving'){cloudSaving=true;setAuthUI('帳戶 · 同步中','正在同步雲端…')}
 if(d.type==='privateSaved'){cloudSaving=false;setAuthUI('帳戶 · 已登入',publicPublished?'私人資料已寫入 Firestore':'私人資料已寫入 Firestore；公開 ETF 名錄尚未發布')}
 if(d.type==='publicSaved'){cloudSaving=false;setAuthUI('帳戶 · 已同步','公開 ETF 商品資料已寫入 Firestore')}
 if(d.type==='publicPublished'){setAuthUI('帳戶 · 已同步','公開 ETF 名錄發布成功！訪客重新整理即可看到。');updatePublishUI()}
 if(d.type==='error'){cloudSaving=false;setAuthUI(cloudUser?'帳戶 · 同步失敗':'Google 登入','錯誤：'+d.message)}
});
$('public-publish').addEventListener('click',async()=>{if(!cloudReady||!cloudUser)return alert('請先登入並載入私人資料');await window.KomorebiCloud.publishPublic(state)});
$('local-backup').addEventListener('click',()=>{const data=cloudReady?state:load(),output={format:'komorebi-local-backup-v1',exportedAt:new Date().toISOString(),data};const blob=new Blob([JSON.stringify(output,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='komorebi-local-before-firebase.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)});
$('google-signin').addEventListener('click',()=>{if(!window.KomorebiCloud?.configured)return alert('請先設定 firebase-config.js');window.KomorebiCloud.signIn()});
$('google-signout').addEventListener('click',()=>window.KomorebiCloud?.signOut());
$('cloud-init').addEventListener('click',async()=>{if(!cloudUser||cloudReady)return;const current=load();if(!confirm('即將把此瀏覽器的本機編輯、觀察清單和筆記匯入空白 Firestore。請先按「匯出備份 JSON」。確定開始？'))return;await window.KomorebiCloud.initializeCloud(current)});
refreshPrivateUI();renderIndices();renderETF();renderWatch();renderHomeWatch();renderClips();renderHeld();loadCatalog();

window.KomorebiCalendarContext={allEtfs,assignedGroup,canEdit,go};
window.addEventListener('komorebi-cloud',()=>window.dispatchEvent(new Event('komorebi-calendar-auth')));
