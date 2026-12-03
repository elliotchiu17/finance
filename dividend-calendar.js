/* Komorebi V1.10: public ex-dividend calendar. No browser-local private data is published. */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const palette=['#DDF0C9','#FFE9AE','#D5EFF5','#FFC5DB','#E4D9FC','#F6E7C6','#CCE9D8','#FFE1B9'];
const etfDefault=[{id:'004',name:'004xx',prefix:'004',color:'#FFE2B1'},{id:'005',name:'005xx',prefix:'005',color:'#D3E9BC'},{id:'006',name:'006xx',prefix:'006',color:'#CDEAF5'},{id:'007',name:'007xx',prefix:'007',color:'#ECD4F0'},{id:'008',name:'008xx',prefix:'008',color:'#FFEDB8'},{id:'009',name:'009xx',prefix:'009',color:'#F8C5D6'},{id:'0098',name:'0098xx',prefix:'0098',color:'#DCD3FC'}];
let events=[],industries=[{id:'semiconductor',name:'半導體',color:'#CFE9D5'},{id:'finance',name:'金融',color:'#F9CED9'},{id:'retail',name:'零售消費',color:'#FFE6BC'},{id:'biotech',name:'生技醫藥',color:'#CFEAF1'},{id:'other',name:'其他',color:'#E7E5D7'}];
let month=new Date(new Date().getFullYear(),new Date().getMonth(),1), enabledGroups=new Set(),selected=null,authorized=false,cloudReady=false;
const days=['日','一','二','三','四','五','六'];
const dateParts=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const weekdayBack=str=>{if(!str)return '';const [y,m,d]=str.split('-').map(Number);const dt=new Date(y,m-1,d,12);for(let n=0;n<7;n++){dt.setDate(dt.getDate()-1);if(dt.getDay()!==0&&dt.getDay()!==6)return dateParts(dt)}return ''};
const context=()=>window.KomorebiCalendarContext;
const isAdmin=()=>!!context()?.canEdit()&&authorized;
const meta=()=>[...etfDefault,...industries];
function groupOf(e){if(e.kind==='etf'&&String(e.code||'').startsWith('0098')&&(!e.group||e.group==='009'))return '0098';if(e.group)return e.group;if(e.kind==='stock')return 'other';const codes=etfDefault.filter(g=>e.code?.startsWith(g.prefix)).sort((a,b)=>b.prefix.length-a.prefix.length);return codes[0]?.id||'009'}
const groupObj=e=>meta().find(g=>g.id===groupOf(e))||{name:'其他',color:'#d9d5c8'};
const compareEvent=(a,b)=>{const x=Number(a.sortOrder),y=Number(b.sortOrder),hx=Number.isInteger(x)&&x>0,hy=Number.isInteger(y)&&y>0;if(hx!==hy)return hx?-1:1;if(hx&&x!==y)return x-y;return String(a.code||'').localeCompare(String(b.code||''),'en',{numeric:true,sensitivity:'base'})||String(a.name||'').localeCompare(String(b.name||''),'zh-Hant')};
const dayNumber=d=>new Date(d+'T12:00:00').getDate();
function notify(t){$('cal-message').textContent=t}
function editorError(t){let box=$('cal-save-feedback');if(!box){box=document.createElement('p');box.id='cal-save-feedback';box.className='mini-help';box.setAttribute('role','alert');$('cal-event-form').appendChild(box)}box.textContent=t;box.scrollIntoView({block:'nearest',behavior:'smooth'})}
function renderGroups(){const groups=meta();$('cal-categories').innerHTML=groups.map(g=>`<label class="cal-group-chip"><input type="checkbox" data-cal-group="${safe(g.id)}" ${!enabledGroups.has(g.id)?'checked':''}><span class="cal-color-dot" style="background:color-mix(in srgb, ${g.color} 78%, white)"></span>${safe(g.name)}</label>`).join('');$('cal-group').innerHTML=(($('cal-kind').value==='etf')?etfDefault:industries).map(g=>`<option value="${safe(g.id)}">${safe(g.name)}</option>`).join('')}
function render(){const y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),offset=first.getDay(),last=new Date(y,m+1,0).getDate();$('cal-month-title').textContent=`${y} 年 ${m+1} 月`;
 const showEtf=$('cal-show-etf').checked,showStock=$('cal-show-stock').checked,query=$('cal-search').value.trim().toLowerCase();let visible=events.filter(e=>(e.kind==='etf'?showEtf:showStock)&&!enabledGroups.has(groupOf(e))&&(e.code+' '+e.name).toLowerCase().includes(query));const grouped=new Map();for(const e of visible){const arr=grouped.get(e.exDate)||[];arr.push(e);grouped.set(e.exDate,arr)};
 let html=days.map(d=>`<div class="cal-weekday">${d}</div>`).join('');const cells=Math.ceil((offset+last)/7)*7;
 for(let c=0;c<cells;c++){const dt=new Date(y,m,1-offset+c),inside=dt.getMonth()===m,date=dateParts(dt),today=date===dateParts(new Date());const items=(grouped.get(date)||[]).slice().sort((a,b)=>compareEvent(a,b));html+=`<div class="cal-day ${inside?'':'outside'} ${today?'today':''}" data-date="${date}"><div class="cal-date">${dt.getDate()}</div><div class="cal-events">${items.slice(0,4).map(e=>{const g=groupObj(e);const title=e.kind==='etf'?`${e.code}｜${e.frequency||'未確認'}`:`${e.code}`;return `<button type="button" class="cal-event" data-event="${safe(e.id)}" style="--event-bg:${g.color}" title="${safe(title)}">${safe(title)}</button>`}).join('')}${items.length>4?`<button type="button" class="cal-more" data-date-more="${date}">另有 ${items.length-4} 筆</button>`:''}</div></div>`}
 $('calendar-grid').innerHTML=html;renderGroups();}
function openEditor(e){if(!isAdmin())return alert('請先使用管理員帳號登入並完成雲端載入');$('cal-event-form').reset();if($('cal-save-feedback'))$('cal-save-feedback').textContent='';$('cal-event-id').value=e?.id||'';$('cal-editor-title').textContent=e?'編輯除息事件':'新增除息事件';$('cal-kind').value=e?.kind||'etf';updateKind();$('cal-code').value=e?.code||'';$('cal-sort-order').value=e?.sortOrder??'';$('cal-name').value=e?.name||'';if(e?.group)$('cal-group').value=e.group;$('cal-ex').value=e?.exDate||'';$('cal-buy').value=e?.lastBuyDate||'';$('cal-pay').value=e?.payDate||'';$('cal-frequency').value=e?.frequency||'未確認';$('cal-dividend').value=e?.dividend??'';$('cal-cash').value=e?.cash??'';$('cal-stock').value=e?.stock??'';$('cal-delete').classList.toggle('hidden',!e);$('cal-editor-overlay').classList.remove('hidden')}
function updateKind(){const stock=$('cal-kind').value==='stock';$('cal-frequency-row').classList.toggle('hidden',stock);$('cal-etf-dividend-row').classList.toggle('hidden',stock);$('cal-cash-dividend-row').classList.toggle('hidden',!stock);$('cal-stock-dividend-row').classList.toggle('hidden',!stock);renderGroups()}
function detail(e) {
  selected = e;
  $('cal-detail-title').textContent = `${e.code}｜${e.name}`;
  const g = groupObj(e);
  // 配息頻率的顏色與 ETF 代號分類無關。
  const frequencyColors = {
    '月配': '#D7E6D0',
    '雙月配': '#D2E2E9',
    '季配': '#F0DEBF',
    '半年配': '#E5D7E9',
    '年配': '#E9D5D0',
    '不定期配': '#DDDAD0',
    'N/A': '#E5E3DC',
    '未確認': '#E5E3DC'
  };
  const frequency = e.frequency || '未確認';
  const frequencyColor = frequencyColors[frequency] || '#E5E3DC';
  const shortDate = value => {
    if (!value) return '未定';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return m ? `${m[2]}.${m[3]}` : value;
  };
  const amount = e.kind === 'etf'
    ? `<div class="cal-amount-caption">每單位配息金額</div>
       <div class="cal-amount-line">
         <span class="cal-amount-number">${safe(e.dividend === '' || e.dividend == null ? '未填寫' : e.dividend)}</span>
         <span class="cal-amount-unit">元／單位</span>
       </div>`
    : `<div class="cal-stock-dividends">
         <div>現金股利：${safe(e.cash === '' || e.cash == null ? '未填寫' : e.cash)} 元／股</div>
         <div>股票股利：${safe(e.stock === '' || e.stock == null ? '未填寫' : e.stock)} 元／股</div>
       </div>`;
  $('cal-detail-content').innerHTML = `
    <div class="cal-detail-banner">
      <div class="cal-detail-badges">
        <span class="cal-detail-category" style="background:color-mix(in srgb, ${g.color} 78%, white)">${safe(g.name)}</span>
        ${e.kind === 'etf' ? `<span class="cal-detail-frequency" style="background:${frequencyColor}">${safe(frequency)}</span>` : ''}
      </div>
      <strong>${e.kind === 'etf' ? 'ETF 配息資訊' : '股票除權息資訊'}</strong>
    </div>
    <div class="cal-detail-amount">${amount}</div>
    <div class="cal-detail-dates">
      ${[['最後買進日', e.lastBuyDate], ['除息日', e.exDate], ['股利發放日', e.payDate]]
        .map(([label, date]) => `<div><small>${label}</small><strong>${safe(shortDate(date))}</strong></div>`).join('')}
    </div>
    <p class="cal-note">資訊由管理員手動維護，實際請以交易所及發行機構公告為準。</p>`;
  $('cal-detail-edit').classList.toggle('hidden', !isAdmin());
  $('cal-detail-go').classList.toggle('hidden', e.kind !== 'etf');
  $('cal-detail-overlay').classList.remove('hidden');
}
$('cal-prev').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);render()});$('cal-next').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);render()});$('cal-today').addEventListener('click',()=>{month=new Date(new Date().getFullYear(),new Date().getMonth(),1);render()});
['cal-show-etf','cal-show-stock','cal-search'].forEach(id=>$(id).addEventListener('input',render));
$('cal-categories').addEventListener('change',e=>{const id=e.target.dataset.calGroup;if(!id)return;if(e.target.checked)enabledGroups.delete(id);else enabledGroups.add(id);render()});
$('calendar-grid').addEventListener('click',e=>{const target=e.target.closest('[data-event]');if(target){const found=events.find(x=>x.id===target.dataset.event);if(found)detail(found)}const more=e.target.closest('[data-date-more]');if(more){const same=events.filter(x=>x.exDate===more.dataset.dateMore).sort(compareEvent);const list=document.createElement('div');list.className='cal-day-popup';list.innerHTML='<div class="cal-day-popup-head"><strong>'+safe(more.dataset.dateMore)+' 除息項目</strong><button class="soft-btn" type="button" aria-label="關閉清單">×</button></div>'+same.map(x=>'<button type="button" class="cal-day-popup-item" data-open-id="'+safe(x.id)+'">'+safe(x.code+' '+x.name)+'</button>').join('');const overlay=document.createElement('div');overlay.className='cal-day-popup-wrap';overlay.appendChild(list);document.body.appendChild(overlay);overlay.addEventListener('click',evt=>{if(evt.target===overlay||evt.target.closest('.cal-day-popup-head button'))overlay.remove();const btn=evt.target.closest('[data-open-id]');if(btn){const hit=same.find(x=>x.id===btn.dataset.openId);overlay.remove();if(hit)detail(hit)}})}});
$('cal-add').addEventListener('click',()=>openEditor());$('cal-editor-close').addEventListener('click',()=>$('cal-editor-overlay').classList.add('hidden'));$('cal-detail-close').addEventListener('click',()=>$('cal-detail-overlay').classList.add('hidden'));$('cal-category-close').addEventListener('click',()=>$('cal-category-overlay').classList.add('hidden'));
['cal-editor-overlay','cal-detail-overlay','cal-category-overlay'].forEach(id=>$(id).addEventListener('click',e=>{if(e.target===$(id))$(id).classList.add('hidden')}));
$('cal-kind').addEventListener('change',updateKind);
$('cal-code').addEventListener('change',()=>{const e=context()?.allEtfs().find(x=>x.code===$('cal-code').value.trim().toUpperCase());if(e&&$('cal-kind').value==='etf'){$('cal-name').value=e.name;$('cal-frequency').value=['月配','雙月配','季配','半年配','年配','不定期配'].includes(e.freq)?e.freq:'未確認';const g=e.code.startsWith('0098')?'0098':context()?.assignedGroup(e);if([...$('cal-group').options].some(o=>o.value===g))$('cal-group').value=g}});
$('cal-ex').addEventListener('change',()=>{if(!$('cal-buy').value||$('cal-buy').dataset.auto==='true'){$('cal-buy').value=weekdayBack($('cal-ex').value);$('cal-buy').dataset.auto='true'}});$('cal-buy').addEventListener('input',()=>{$('cal-buy').dataset.auto='false'});
$('cal-event-form').addEventListener('submit',async ev=>{ev.preventDefault();if(!isAdmin())return editorError('目前尚未取得管理員編輯權限。請重新登入並確認私人資料已載入。');const saveButton=$('cal-event-form').querySelector('[type=submit]');saveButton.disabled=true;saveButton.textContent='儲存中…';const id=$('cal-event-id').value;const kind=$('cal-kind').value;const code=$('cal-code').value.trim().toUpperCase(),name=$('cal-name').value.trim();const value=id?events.find(x=>x.id===id):null;const item={id:id||crypto.randomUUID(),kind,code,name,group:$('cal-group').value,frequency:kind==='etf'?$('cal-frequency').value:'',exDate:$('cal-ex').value,lastBuyDate:$('cal-buy').value,payDate:$('cal-pay').value,dividend:kind==='etf'?$('cal-dividend').value:'',cash:kind==='stock'?$('cal-cash').value:'',stock:kind==='stock'?$('cal-stock').value:'',sortOrder:$('cal-sort-order').value?Number($('cal-sort-order').value):null};if(!code||!name||!item.exDate||!item.lastBuyDate||!item.payDate){saveButton.disabled=false;saveButton.textContent='儲存事件';return editorError('請填寫標的名稱和三個日期')}if(item.lastBuyDate>=item.exDate){saveButton.disabled=false;saveButton.textContent='儲存事件';return editorError('最後買進日應早於除息日')}if(item.payDate<item.exDate){saveButton.disabled=false;saveButton.textContent='儲存事件';return editorError('發放日不可早於除息日')}try{if(!window.KomorebiCloud?.saveDividendEvent)throw Error('雲端儲存功能尚未準備好');await window.KomorebiCloud.saveDividendEvent(item);$('cal-editor-overlay').classList.add('hidden');notify('事件已儲存到公開除息月曆。');month=new Date(Number(item.exDate.slice(0,4)),Number(item.exDate.slice(5,7))-1,1);render()}catch(err){const msg=String(err.message||err);const detail=/permission-denied|insufficient permissions/i.test(msg)?'Firestore 拒絕寫入。請確認 rules 的 /dividendEvents/{eventId} 允許管理員 UID，且允許 sortOrder 欄位（若有填寫）。':msg;notify('儲存失敗：'+detail);editorError('儲存失敗：'+detail)}finally{saveButton.disabled=false;saveButton.textContent='儲存事件'}});
$('cal-delete').addEventListener('click',async()=>{if(!isAdmin())return;const id=$('cal-event-id').value;if(!id||!confirm('確定刪除此筆除息事件？'))return;try{await window.KomorebiCloud.deleteDividendEvent(id);$('cal-editor-overlay').classList.add('hidden');notify('事件已刪除')}catch(err){notify('刪除失敗：'+err.message)}});
$('cal-detail-edit').addEventListener('click',()=>{if(!selected)return;$('cal-detail-overlay').classList.add('hidden');openEditor(selected)});
$('cal-detail-go').addEventListener('click',()=>{if(!selected||selected.kind!=='etf')return;document.getElementById('etf-search').value=selected.code;context()?.go('etf');$('cal-detail-overlay').classList.add('hidden');document.getElementById('etf-search').dispatchEvent(new Event('input',{bubbles:true}))});
$('cal-add-category').addEventListener('click',()=>{if(!isAdmin())return;$('cal-category-overlay').classList.remove('hidden')});$('cal-category-form').addEventListener('submit',async e=>{e.preventDefault();if(!isAdmin())return;const name=$('cal-category-name').value.trim(),color=$('cal-category-color').value;if(!name||industries.some(g=>g.name===name))return alert('名稱不得空白或重複');try{await window.KomorebiCloud.saveCalendarCategories([...industries,{id:'industry-'+crypto.randomUUID().slice(0,8),name,color}]);$('cal-category-overlay').classList.add('hidden');e.target.reset()}catch(err){notify('新增分類失敗：'+err.message)}});
window.addEventListener('komorebi-calendar-cloud',e=>{const d=e.detail;if(d.type==='events'){events=d.data;cloudReady=true;notify('公開除息資料已載入 · '+events.length+' 筆事件');render()}else if(d.type==='categories'){industries=d.data;render()}else if(d.type==='error'){notify('除息資料連線失敗：'+d.message)}});
function syncAuth(){authorized=!!context()?.canEdit();$('cal-add').classList.toggle('hidden',!authorized);$('cal-add-category').classList.toggle('hidden',!authorized);if(!authorized){$('cal-editor-overlay').classList.add('hidden');$('cal-category-overlay').classList.add('hidden')}}
window.addEventListener('komorebi-calendar-auth',syncAuth);syncAuth();updateKind();render();
})();
