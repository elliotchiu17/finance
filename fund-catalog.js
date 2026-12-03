/* Komorebi v12: public mutual fund share-class catalog; admin-only editing through Firestore. */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keys=['name','isin','company','origin','type','region','currency','class','dist','frequency','nav','navDate','risk','manager','custody','subscribe','source','note'];
const types=['股票型','債券型','平衡／多重資產型','貨幣市場型','其他'];
let items=[],loaded=false,cloudError='',saving=false;
const admin=()=>!!window.KomorebiCalendarContext?.canEdit();
const message=t=>{$('fund-message').textContent=t};
const formMessage=t=>{$('fund-form-message').textContent=t};
const id=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'f-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const v=k=>$('fund-'+({'class':'class','navDate':'nav-date'}[k]||k));
const numberOrBlank=k=>{const s=v(k).value.trim();return s===''?'':Number(s)};
const currency=x=>x||'—';
const money=n=>n===''||n===null||n===undefined?'—':new Intl.NumberFormat('zh-TW',{maximumFractionDigits:6}).format(Number(n));
const rate=x=>x===''||x===null||x===undefined?'未填寫':money(x)+'%';
const sorted=arr=>arr.slice().sort((a,b)=>String(a.company||'').localeCompare(String(b.company||''),'zh-Hant')||String(a.name||'').localeCompare(String(b.name||''),'zh-Hant')||String(a.currency||'').localeCompare(String(b.currency||'')));
function render(){
 $('fund-new').classList.toggle('hidden',!admin());
 const query=$('fund-search').value.trim().toLowerCase();const origin=$('fund-origin-filter').value,type=$('fund-type-filter').value,dist=$('fund-dist-filter').value;
 const shown=sorted(items).filter(x=>(origin==='all'||x.origin===origin)&&(type==='all'||x.type===type)&&(dist==='all'||x.dist===dist)&&[x.name,x.isin,x.company,x.class,x.region,x.currency].join(' ').toLowerCase().includes(query));
 $('fund-count').textContent=shown.length+' / '+items.length+' 檔';
 $('fund-cards').innerHTML=shown.map(x=>{const source=/^https:\/\//i.test(x.source||'')?`<a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer" class="fund-source">官方資料 ↗</a>`:'';
 return `<article class="fund-card"><div class="fund-card-top"><div class="fund-label">${esc(x.origin)} · ${esc(x.type)}</div>${admin()?`<button type="button" class="soft-btn fund-edit" data-fund-edit="${esc(x.id)}">編輯</button>`:''}</div><h3>${esc(x.name)}</h3><div class="fund-company">${esc(x.company)}</div><div class="fund-tags"><span>${esc(currency(x.currency))}</span><span>${esc(x.dist||'未確認')}</span>${x.risk?`<span>${esc(x.risk)}</span>`:''}${x.class?`<span>${esc(x.class)} 級別</span>`:''}</div><div class="fund-metrics"><div><small>最新單位淨值</small><strong>${money(x.nav)}</strong><small>${esc(x.currency||'')} · ${esc(x.navDate||'日期未提供')}</small></div><div><small>配息頻率</small><strong class="fund-metric-small">${esc(x.dist==='累積型'?'不適用':x.frequency||'未確認')}</strong><small>${esc(x.region||'投資地區未填')}</small></div></div><details class="fund-details"><summary>費用及其他資料</summary><div class="fund-details-body"><div><span>ISIN</span><b>${esc(x.isin||'未填寫')}</b></div><div><span>經理費</span><b>${rate(x.manager)}</b></div><div><span>保管費</span><b>${rate(x.custody)}</b></div><div><span>申購手續費</span><b>${rate(x.subscribe)}</b></div>${x.note?`<p>${esc(x.note)}</p>`:''}${source}</div></details></article>`}).join('');
 if(!shown.length)$('fund-cards').innerHTML='<div class="panel fund-empty">'+(loaded?'沒有符合條件的基金；管理員可以新增第一筆基金。':'基金目錄載入中…')+'</div>';
 if(cloudError)message('基金雲端資料讀取失敗：'+cloudError);else if(loaded)message('共 '+items.length+' 檔基金（依基金級別計算）。基金資料由管理員維護，不是即時報價。');
}
function openEditor(item){if(!admin())return;const f=$('fund-form');f.reset();formMessage('');$('fund-id').value=item?.id||'';$('fund-editor-title').textContent=item?'編輯基金級別':'新增基金級別';for(const key of keys){if(!v(key))continue;v(key).value=item?.[key]??({origin:'境內',type:'股票型',currency:'TWD',dist:'未確認',frequency:'未確認'}[key]||'');}
 $('fund-remove').classList.toggle('hidden',!item);const extra=$('fund-form').querySelector('.fund-extra');if(extra)extra.open=!!(item&&['isin','class','region','risk','nav','navDate','manager','custody','subscribe','source','note'].some(k=>item[k]!==undefined&&item[k]!==null&&item[k]!==''));setDist();$('fund-editor-overlay').classList.remove('hidden');}
function closeEditor(){$('fund-editor-overlay').classList.add('hidden')}
function setDist(){
 const dist=v('dist').value,frequency=v('frequency'),isAccum=dist==='累積型';
 const row=$('fund-frequency-row');frequency.disabled=isAccum;
 if(isAccum){frequency.value='不適用'}
 else if(frequency.value==='不適用')frequency.value='未確認';
 if(row)row.classList.toggle('fund-inactive-frequency',isAccum);
}

async function commit(next,success){if(saving)return;const cloud=window.KomorebiCloud;if(!cloud?.saveFundCatalog)throw Error('Firebase 尚未初始化，請重新整理頁面');if(!admin())throw Error('請先使用管理員帳號登入並完成私人資料載入');saving=true;$('fund-submit').disabled=true;formMessage('正在同步至 Firestore…');try{await cloud.saveFundCatalog(next);items=next;render();closeEditor();message(success)}finally{saving=false;$('fund-submit').disabled=false}}
$('fund-new').addEventListener('click',()=>openEditor());$('fund-editor-close').addEventListener('click',closeEditor);$('fund-editor-overlay').addEventListener('click',e=>{if(e.target===$('fund-editor-overlay'))closeEditor()});
v('dist').addEventListener('change',setDist);
['fund-search','fund-origin-filter','fund-type-filter','fund-dist-filter'].forEach(k=>$(k).addEventListener('input',render));
$('fund-cards').addEventListener('click',e=>{const btn=e.target.closest('[data-fund-edit]');if(btn){const match=items.find(x=>x.id===btn.dataset.fundEdit);if(match)openEditor(match)}});
$('fund-form').addEventListener('submit',async e=>{e.preventDefault();if(saving)return;const entry={id:$('fund-id').value||id()};for(const key of keys){if(!v(key))continue;entry[key]=['nav','manager','custody','subscribe'].includes(key)?numberOrBlank(key):v(key).value.trim()}
entry.isin=entry.isin.toUpperCase();if(entry.isin&&!/^[A-Z]{2}[A-Z0-9]{10}$/.test(entry.isin))return formMessage('ISIN 必須為 12 位英數字，或留白。');if(!entry.name||!entry.company)return formMessage('請填入基金完整名稱及基金公司');if(entry.dist==='累積型')entry.frequency='不適用';if(entry.nav!==''&&!entry.navDate)return formMessage('若填入淨值，請同時填寫淨值日期。');if(entry.nav===''&&entry.navDate)return formMessage('有淨值日期時，請填入相應淨值。');if(entry.source&&!/^https:\/\//i.test(entry.source))return formMessage('資料來源網址請使用 https://');
 // Identical ISIN can represent the same share class. Block duplicates but allow no ISIN.
 if(entry.isin&&items.some(x=>x.isin===entry.isin&&x.id!==entry.id))return formMessage('這個 ISIN 已存在，請編輯原有基金級別。');
 const next=items.filter(x=>x.id!==entry.id).concat(entry);
 try{await commit(next,'基金已儲存。')}catch(err){formMessage(/permission-denied|insufficient permissions/i.test(String(err))?'Firestore 拒絕寫入：請先在規則中允許 /publicCatalog/funds 的管理員寫入權限。':('儲存失敗：'+err.message))}
});
$('fund-remove').addEventListener('click',async()=>{if(saving||!admin())return;const fid=$('fund-id').value;const old=items.find(x=>x.id===fid);if(!old||!confirm('確定刪除「'+old.name+'」？這會從公開基金名錄移除。'))return;try{await commit(items.filter(x=>x.id!==fid),'基金已刪除。')}catch(err){formMessage('刪除失敗：'+err.message)}});
window.addEventListener('komorebi-funds-cloud',e=>{const d=e.detail;if(d.type==='loaded'){items=Array.isArray(d.items)?d.items:[];loaded=true;cloudError='';render()}else if(d.type==='error'){cloudError=d.message;render()}});
window.addEventListener('komorebi-cloud',()=>render());render();
})();
