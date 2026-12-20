/* Komorebi v13.5 — social posts and reference sites. Independent modules retain their own IIFEs. */

/* ===== BEGIN social-posts.js ===== */
/* v11: preserve original Instagram hosted embed with a link fallback. */
(()=>{'use strict';const $=id=>document.getElementById(id),list=$('social-post-list');if(!list)return;
let posts=[],loaded=false;const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function validUrl(str){try{const u=new URL(str);if(u.protocol!=='https:'||!['instagram.com','www.instagram.com'].includes(u.hostname))return null;const match=/^\/(p|reel)\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname);return match?{external:`https://www.instagram.com/${match[1]}/${match[2]}/`,embed:`https://www.instagram.com/${match[1]}/${match[2]}/embed/`}:null}catch{return null}}
function admin(){return !!window.KomorebiCloud?.configured&&document.body.classList.contains('guest-mode')===false}
function render(){list.innerHTML=posts.length?posts.map((post,i)=>{const url=validUrl(post.url);if(!url)return '';return `<article class="v11-social-card"><div class="v11-social-frame"><iframe src="${esc(url.embed)}" title="Instagram 文章：${esc(post.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><div class="v11-social-copy"><div class="v11-social-kicker">INSTAGRAM · ${esc(post.author||'原創作者')} <span>NO. ${String(i+1).padStart(2,'0')}</span></div><h3>${esc(post.title)}</h3>${post.description?`<p>${esc(post.description)}</p>`:''}<div class="v11-social-foot"><a href="${esc(url.external)}" target="_blank" rel="noopener noreferrer">開啟 Instagram 原文 ↗</a><button class="soft-btn edit-ui" type="button" data-social-remove="${esc(post.id)}">刪除</button></div></div></article>`}).join(''):`<div class="mini-help v11-social-empty">${loaded?'尚未新增文章。管理員登入後可新增最多四篇 Instagram 貼文。':'正在讀取社群文章…'}</div>`}
window.addEventListener('komorebi-calendar-cloud',e=>{if(e.detail.type==='socialPosts'){loaded=true;posts=Array.isArray(e.detail.data)?e.detail.data.filter(x=>validUrl(x.url)).slice(0,4):[];render()}if(e.detail.type==='socialError'){$('social-status').textContent='社群文章尚無讀取權限，請依 ZIP 內說明更新 Firestore 規則：'+e.detail.message}});
$('social-add').addEventListener('click',()=>{if(!admin())return;$('social-form').reset();$('social-id').value='';$('social-modal').classList.remove('hidden')});$('social-close').addEventListener('click',()=>$('social-modal').classList.add('hidden'));$('social-modal').addEventListener('click',e=>{if(e.target===$('social-modal'))$('social-modal').classList.add('hidden')});
$('social-form').addEventListener('submit',async e=>{e.preventDefault();if(!admin())return;const url=validUrl($('social-url').value.trim());if(!url)return alert('請貼上 Instagram 公開貼文網址（/p/ 或 /reel/）。');if(posts.length>=4)return alert('目前最多四篇，請先刪除一篇');const item={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),title:$('social-title').value.trim(),url:url.external,author:$('social-author').value.trim(),description:$('social-description').value.trim()};if(!item.title)return;try{await window.KomorebiCloud.saveSocialPosts([...posts,item]);$('social-modal').classList.add('hidden');$('social-status').textContent='已儲存，資料同步後所有訪客都能看到。'}catch(err){alert('儲存失敗：'+err.message)}});
list.addEventListener('click',async e=>{const btn=e.target.closest('[data-social-remove]');if(!btn||!admin())return;if(!confirm('確定移除這篇文章？'))return;try{await window.KomorebiCloud.saveSocialPosts(posts.filter(x=>x.id!==btn.dataset.socialRemove))}catch(err){alert('刪除失敗：'+err.message)}});render();
})();

/* ===== END social-posts.js ===== */

/* ===== BEGIN reference-sites.js ===== */
/* Komorebi v12.5: landscape reference collection; optional image; Firestore schema backwards compatible. */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let sites=[],ready=false,pendingImage='',saving=false;
const isAdmin=()=>!document.body.classList.contains('guest-mode')&&!!window.KomorebiCloud?.saveReferenceSites;
function urlCheck(s){try{const u=new URL(s);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password}catch{return false}}
const imageCheck=s=>!s||urlCheck(s)||(s.startsWith('data:image/jpeg;base64,')&&s.length<125000);
const abstractArt=i=>`<span class="v125-abstract v125-art-${i%5}" aria-hidden="true"><i></i><i></i><i></i></span>`;
function render(){
 $('ref-count').textContent=sites.length?`${sites.length} ENTRIES`:'';
 $('ref-add').classList.toggle('hidden',!isAdmin());
 $('ref-status').textContent=ready?'':'參考網站資料讀取中…';
 $('ref-grid').innerHTML=sites.length?sites.map((s,i)=>{
 const src=imageCheck(s.image||'')?s.image:'';
 const media=src?`<img src="${esc(src)}" alt="${esc(s.name)} 網站預覽" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;this.parentElement.classList.add('v125-fallback')">${abstractArt(i)}`:abstractArt(i);
 return `<article class="v112-ref-card v125-ref-card"><a class="v112-ref-link v125-ref-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="前往 ${esc(s.name)}（另開新分頁）"><span class="v125-ref-media ${src?'v125-has-image':''}">${media}</span><span class="v125-ref-text"><span class="v125-ref-count">${String(i+1).padStart(2,'0')} / REFERENCE</span><strong>${esc(s.name)}</strong><span class="v112-ref-desc">${esc(s.description)}</span><span class="v112-ref-arrow">前往網站 ↗</span></span></a>${isAdmin()?`<button class="v112-ref-edit" type="button" data-ref-edit="${esc(s.id)}">編輯</button>`:''}</article>`}).join(''):'<p class="v112-ref-empty">目前尚無參考網站。'+(isAdmin()?'點擊右上方「新增網站」開始收藏。':'')+'</p>';
}
function open(s){if(!isAdmin())return;$('ref-form').reset();$('ref-id').value=s?.id||'';$('ref-name').value=s?.name||'';$('ref-url').value=s?.url||'';$('ref-desc').value=s?.description||'';$('ref-image-url').value=s?.image&&s.image.startsWith('https://')?s.image:'';pendingImage=s?.image||'';$('ref-remove').classList.toggle('hidden',!s);$('ref-modal-title').textContent=s?'編輯參考網站':'新增參考網站';$('ref-modal').classList.remove('hidden')}
function compress(file){return new Promise((resolve,reject)=>{if(file.size>12*1024*1024)return reject(Error('圖片太大，請選擇小於 12MB 的圖片'));const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{try{const ratio=Math.min(1,460/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);let result='';for(const q of [.74,.6,.45]){result=canvas.toDataURL('image/jpeg',q);if(result.length<92000)break}URL.revokeObjectURL(u);if(result.length>=125000)return reject(Error('圖片壓縮後仍過大，請改用圖片網址'));resolve(result)}catch(e){URL.revokeObjectURL(u);reject(e)}};img.onerror=()=>{URL.revokeObjectURL(u);reject(Error('無法讀取圖片'))};img.src=u})}
async function persist(next){if(!isAdmin())throw Error('需要管理員權限');await window.KomorebiCloud.saveReferenceSites(next)}
$('ref-add').addEventListener('click',()=>open());$('ref-close').addEventListener('click',()=>$('ref-modal').classList.add('hidden'));$('ref-modal').addEventListener('click',e=>{if(e.target===$('ref-modal'))$('ref-modal').classList.add('hidden')});
$('ref-grid').addEventListener('click',e=>{const btn=e.target.closest('[data-ref-edit]');if(btn){const site=sites.find(x=>x.id===btn.dataset.refEdit);if(site)open(site)}});
$('ref-form').addEventListener('submit',async e=>{e.preventDefault();if(saving)return;const id=$('ref-id').value||('r-'+Date.now()+'-'+Math.random().toString(36).slice(2)),name=$('ref-name').value.trim(),url=$('ref-url').value.trim(),description=$('ref-desc').value.trim();if(!name||!description||!urlCheck(url))return alert('請填入網站名稱、說明及有效的 HTTPS 網址。');const next=[...sites];const existing=next.findIndex(x=>x.id===id);let image=pendingImage;const imageUrl=$('ref-image-url').value.trim(),file=$('ref-image-file').files[0];if($('ref-image-clear').checked)image='';else if(file){try{image=await compress(file)}catch(err){return alert(err.message)}}else if(imageUrl)image=imageUrl;
if(!imageCheck(image))return alert('請填寫 HTTPS 圖片網址，或重新選擇圖片。');const site={id,name,url,description,...(image?{image}:{})};if(existing>=0)next[existing]=site;else next.push(site);const btn=$('ref-form').querySelector('[type="submit"]');saving=true;if(btn)btn.disabled=true;try{await persist(next);$('ref-modal').classList.add('hidden');$('ref-status').textContent='已儲存，等待雲端同步…'}catch(err){alert('儲存失敗：'+err.message)}finally{saving=false;if(btn)btn.disabled=false}});
$('ref-remove').addEventListener('click',async()=>{const id=$('ref-id').value;if(!id||!isAdmin()||!confirm('確定要刪除這個參考網站？'))return;try{await persist(sites.filter(x=>x.id!==id));$('ref-modal').classList.add('hidden')}catch(err){alert('刪除失敗：'+err.message)}});
window.addEventListener('komorebi-references',e=>{const d=e.detail;if(d.type==='loaded'){sites=Array.isArray(d.sites)?d.sites.filter(s=>s&&urlCheck(s.url)):[];ready=true;render()}else if(d.type==='error'){$('ref-status').textContent='參考網站讀取失敗：'+d.message}});
window.addEventListener('komorebi-cloud',render);render();
})();

/* ===== END reference-sites.js ===== */
