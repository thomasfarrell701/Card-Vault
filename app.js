// Card Vault: private shared collection using Supabase.
const SUPABASE_URL = "https://jdrertettatrqdltwpqd.supabase.com";
const SUPABASE_ANON_KEY = "sb_publishable_WGbmHKG8pY3jfC1kWmG1jg_Qr7Y8bgZ";
const BUCKET = "card-images";
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.startsWith("PASTE_");
let db = null, currentUser = null, cards = [], pendingFront = null, pendingBack = null, activeDetail = null;
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(n)||0);
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function showLogin(){ $("loginView").classList.remove("hidden"); $("appView").classList.add("hidden"); }
function showApp(){ $("loginView").classList.add("hidden"); $("appView").classList.remove("hidden"); }
function setError(id,msg){$(id).textContent=msg||""}
function safe(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function init(){
 if(!configured){$("loginError").textContent="Setup needed: add your Supabase URL and anon key in app.js (see README.txt).";return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const {data:{session}}=await db.auth.getSession();
 if(session){currentUser=session.user;showApp();await loadCards()}else showLogin();
 db.auth.onAuthStateChange(async(_event,session)=>{if(session){currentUser=session.user;showApp();await loadCards()}else{currentUser=null;cards=[];showLogin()}});
}
async function signIn(e){e.preventDefault();setError("loginError","");const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)setError("loginError",error.message)}
async function loadCards(){
 const {data,error}=await db.from("cards").select("*").order("created_at",{ascending:false});
 if(error){toast("Couldn't load cards: "+error.message);return}
 cards=data||[];
 for(const c of cards){c.front_url=await signedUrl(c.front_path);c.back_url=await signedUrl(c.back_path)}
 render();
}
async function signedUrl(path){if(!path)return null;const {data,error}=await db.storage.from(BUCKET).createSignedUrl(path,3600);return error?null:data.signedUrl}
function render(){
 const total=cards.reduce((s,c)=>s+(Number(c.value)||0),0);
 $("totalValue").textContent=money(total);$("cardCount").textContent=`${cards.length} card${cards.length===1?"":"s"} in your vault`;
 const top=[...cards].sort((a,b)=>(Number(b.value)||0)-(Number(a.value)||0))[0];
 $("topValue").textContent=top?money(top.value):"—";
 const q=$("search").value.toLowerCase(),sport=$("sportFilter").value;
 let list=cards.filter(c=>(!sport||c.sport===sport)&&[c.player,c.team,c.year,c.manufacturer,c.set_name,c.card_number,c.notes].join(" ").toLowerCase().includes(q));
 const sort=$("sortBy").value;
 list.sort((a,b)=>sort==="value"?(Number(b.value)||0)-(Number(a.value)||0):sort==="newest"?new Date(b.created_at)-new Date(a.created_at):sort==="player"?a.player.localeCompare(b.player):sort==="year"?(Number(b.year)||0)-(Number(a.year)||0):String(a.team||"").localeCompare(String(b.team||"")));
 $("shownCount").textContent=`${list.length} cards`;
 $("cardsGrid").innerHTML=list.map(c=>`<article class="card-tile" data-id="${c.id}"><div class="tile-image">${c.front_url?`<img src="${c.front_url}" alt="Front of ${safe(c.player)} card">`:"▧"}</div><div class="tile-body"><div class="tile-player">${safe(c.player)}</div><div class="tile-sub">${safe([c.year,c.team,c.set_name].filter(Boolean).join(" · ")||c.sport||"Card")}</div><div class="tile-value">${money(c.value)}</div></div></article>`).join("");
 $("emptyState").classList.toggle("hidden",cards.length>0);
 $("cardsGrid").classList.toggle("hidden",list.length===0);
 if(cards.length&&list.length===0){$("cardsGrid").innerHTML='<div class="panel muted">No cards match your search.</div>'; $("cardsGrid").classList.remove("hidden")}
 document.querySelectorAll(".card-tile").forEach(el=>el.addEventListener("click",()=>showDetail(el.dataset.id)));
}
function resetForm(){ $("cardForm").reset();$("cardId").value="";pendingFront=null;pendingBack=null;$("frontPreview").innerHTML="＋";$("backPreview").innerHTML="＋";$("dialogTitle").textContent="Add a card";$("deleteCard").classList.add("hidden");setError("formError","")}
function openAdd(){resetForm();$("cardDialog").showModal()}
function preview(file,which){if(!file)return;const url=URL.createObjectURL(file);$(which==="front"?"frontPreview":"backPreview").innerHTML=`<img src="${url}" alt="Selected card photo">`;if(which==="front")pendingFront=file;else pendingBack=file}
function compress(file){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const max=1500,scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{URL.revokeObjectURL(url);resolve(blob||file)},"image/jpeg",.84)};img.onerror=reject;img.src=url})}
async function uploadPhoto(file,oldPath){
 if(!file)return oldPath||null;
 const blob=await compress(file),path=`${currentUser.id}/${crypto.randomUUID()}.jpg`;
 const {error}=await db.storage.from(BUCKET).upload(path,blob,{contentType:"image/jpeg",upsert:false});
 if(error)throw error;
 if(oldPath)await db.storage.from(BUCKET).remove([oldPath]);
 return path;
}
async function saveCard(e){
 e.preventDefault();setError("formError","");$("saveCard").disabled=true;$("saveCard").textContent="Saving…";
 try{
  const id=$("cardId").value,existing=cards.find(c=>c.id===id);
  const front_path=await uploadPhoto(pendingFront,existing?.front_path),back_path=await uploadPhoto(pendingBack,existing?.back_path);
  const row={user_id:currentUser.id,player:$("player").value.trim(),sport:$("sport").value,team:$("team").value.trim(),year:$("year").value.trim(),manufacturer:$("manufacturer").value.trim(),set_name:$("setName").value.trim(),card_number:$("cardNumber").value.trim(),value:Number($("value").value)||0,condition:$("condition").value,notes:$("notes").value.trim(),front_path,back_path};
  let result=id?await db.from("cards").update(row).eq("id",id):await db.from("cards").insert(row);
  if(result.error)throw result.error;
  $("cardDialog").close();toast(id?"Card updated":"Card added to your vault");await loadCards();
 }catch(err){setError("formError",err.message||"Couldn't save card")}
 finally{$("saveCard").disabled=false;$("saveCard").textContent="Save card"}
}
function showDetail(id){
 activeDetail=cards.find(c=>c.id===id);if(!activeDetail)return;const c=activeDetail;
 $("detailName").textContent=c.player;
 $("detailPhotos").innerHTML=[c.front_url,c.back_url].filter(Boolean).map((u,i)=>`<img src="${u}" alt="${i?"Back":"Front"} of card">`).join("")||'<p class="muted">No photos saved.</p>';
 const fields=[["Sport",c.sport],["Team",c.team],["Year",c.year],["Manufacturer",c.manufacturer],["Set / series",c.set_name],["Card number",c.card_number],["Estimated value",money(c.value)],["Condition",c.condition],["Notes",c.notes]];
 $("detailInfo").innerHTML=fields.map(([k,v])=>`<div><small>${k}</small><b>${safe(v||"—")}</b></div>`).join("");
 $("detailDialog").showModal();
}
function editCard(c){resetForm();$("cardId").value=c.id;$("dialogTitle").textContent="Edit card";$("player").value=c.player||"";$("sport").value=c.sport||"Baseball";$("team").value=c.team||"";$("year").value=c.year||"";$("manufacturer").value=c.manufacturer||"";$("setName").value=c.set_name||"";$("cardNumber").value=c.card_number||"";$("value").value=c.value??"";$("condition").value=c.condition||"";$("notes").value=c.notes||"";if(c.front_url)$("frontPreview").innerHTML=`<img src="${c.front_url}" alt="Front photo">`;if(c.back_url)$("backPreview").innerHTML=`<img src="${c.back_url}" alt="Back photo">`;$("deleteCard").classList.remove("hidden");$("cardDialog").showModal()}
async function deleteCard(){if(!confirm("Delete this card and its photos?"))return;const c=cards.find(x=>x.id===$("cardId").value);if(!c)return;const paths=[c.front_path,c.back_path].filter(Boolean);const {error}=await db.from("cards").delete().eq("id",c.id);if(error){setError("formError",error.message);return}if(paths.length)await db.storage.from(BUCKET).remove(paths);$("cardDialog").close();toast("Card deleted");await loadCards()}
async function exportBackup(){
 const backup={format:"card-vault-backup-v1",exported_at:new Date().toISOString(),cards:[]};
 try{for(const c of cards){const item={...c};delete item.front_url;delete item.back_url;for(const side of ["front","back"]){const path=c[side+"_path"];if(path){const {data,error}=await db.storage.from(BUCKET).download(path);if(error)throw error;item[side+"_image"]=await blobToData(data)}}backup.cards.push(item)}
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`card-vault-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href);toast("Backup downloaded")
 }catch(e){toast("Backup failed: "+e.message)}
}
function blobToData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)})}
async function importBackup(file){
 try{const data=JSON.parse(await file.text());if(data.format!=="card-vault-backup-v1"||!Array.isArray(data.cards))throw Error("This isn't a Card Vault backup.");if(!confirm(`Import ${data.cards.length} cards? Existing cards will stay.`))return;
 for(const c of data.cards){const front_path=c.front_image?await uploadData(c.front_image):null,back_path=c.back_image?await uploadData(c.back_image):null;const row={user_id:currentUser.id,player:c.player||"Unknown",sport:c.sport||"Other",team:c.team||"",year:c.year||"",manufacturer:c.manufacturer||"",set_name:c.set_name||"",card_number:c.card_number||"",value:Number(c.value)||0,condition:c.condition||"",notes:c.notes||"",front_path,back_path};const {error}=await db.from("cards").insert(row);if(error)throw error}
 await loadCards();toast("Backup imported")
 }catch(e){toast("Import failed: "+e.message)}
}
async function uploadData(data){const res=await fetch(data),blob=await res.blob(),path=`${currentUser.id}/${crypto.randomUUID()}.jpg`;const {error}=await db.storage.from(BUCKET).upload(path,blob,{contentType:"image/jpeg"});if(error)throw error;return path}
$("loginForm").addEventListener("submit",signIn);
$("signOut").addEventListener("click",()=>db.auth.signOut());
$("addCard").addEventListener("click",openAdd);$("emptyAdd").addEventListener("click",openAdd);$("navAdd").addEventListener("click",openAdd);
$("closeDialog").addEventListener("click",()=>$("cardDialog").close());$("cancelCard").addEventListener("click",()=>$("cardDialog").close());$("cardForm").addEventListener("submit",saveCard);$("deleteCard").addEventListener("click",deleteCard);
$("frontFile").addEventListener("change",e=>preview(e.target.files[0],"front"));$("backFile").addEventListener("change",e=>preview(e.target.files[0],"back"));
$("search").addEventListener("input",render);$("sportFilter").addEventListener("change",render);$("sortBy").addEventListener("change",render);
$("exportBtn").addEventListener("click",exportBackup);$("navBackup").addEventListener("click",()=> $("importFile").click());$("importFile").addEventListener("change",e=>{if(e.target.files[0])importBackup(e.target.files[0]);e.target.value=""});
$("navCollection").addEventListener("click",()=>window.scrollTo({top:0,behavior:"smooth"}));
$("closeDetail").addEventListener("click",()=>$("detailDialog").close());$("closeDetail2").addEventListener("click",()=>$("detailDialog").close());$("editDetail").addEventListener("click",()=>{const c=activeDetail;$("detailDialog").close();editCard(c)});
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
init();
