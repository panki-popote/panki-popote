"use strict";
// Page d'administration de Panki Popote (servie séparément pour respecter la politique de sécurité)
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let jeton=sessionStorage.getItem("panki.admin")||""; $("#jeton").value=jeton;
function sauver(){jeton=$("#jeton").value.trim();sessionStorage.setItem("panki.admin",jeton);charger();}
async function api(url,methode="GET",corps){const h={"x-panki-admin":jeton};if(corps)h["Content-Type"]="application/json";const r=await fetch(url,{method:methode,headers:h,body:corps?JSON.stringify(corps):undefined});if(!r.ok)throw new Error((await r.json()).erreur||r.status);return r.json();}
let role="admin";
async function charger(){
  try{
    const moi=await api("/api/admin/moi");
    role=moi.role;
    document.body.classList.toggle("role-mod",role!=="admin");
    $("#qui").innerHTML=role==="admin"?"Connecté en <strong>administrateur</strong>.":`Connecté en modérateur : <strong>${esc(moi.nom)}</strong>. Tu peux vérifier, corriger, valider ou refuser les recettes et les ingrédients proposés.`;
    const d=await api("/api/admin/recettes");
    $("#etat").textContent="";
    $("#prix-date").textContent="Dernière mise à jour des prix : "+(d.prix_date||"jamais");
    afficherVersion(d);
    $("#outils").hidden=false;$("#onglets").hidden=false;$("#connexion").classList.add("cache");document.body.classList.add("connecte");
    if(role!=="admin"&&!["recettes","ingredients"].includes(onglet))onglet="recettes";
    montrerOnglet(onglet);
    recettesAdmin=new Map(d.recettes.map(r=>[r.id,r]));
    const att=d.recettes.filter(r=>r.statut==="attente"),val=d.recettes.filter(r=>r.statut==="validee");
    compteur("recettes",att.length);
    $("#liste").innerHTML=`<p class="aide"><button class="gris" data-tout="1">Tout déplier</button><button class="gris" data-tout="0">Tout replier</button></p><h2>À valider (${att.length})</h2>`+(att.map(carte).join("")||'<p class="aide">Rien en attente.</p>')
      +`<h2>Validées (${val.length})</h2>`+val.map(carte).join("");
    chargerIngredients();
    if(role==="admin"){chargerStats();chargerMessages();chargerModerateurs();}
    else{$("#stats").innerHTML="";$("#messages").innerHTML="";$("#moderateurs").innerHTML="";}
  }catch(e){$("#etat").textContent="Erreur : "+e.message;$("#liste").innerHTML="";$("#stats").innerHTML="";$("#ingredients-proposes").innerHTML="";$("#messages").innerHTML="";$("#moderateurs").innerHTML="";$("#outils").hidden=true;$("#onglets").hidden=true;$("#connexion").classList.remove("cache");document.body.classList.remove("connecte");}
}
// ---- statistiques anonymes (compteurs, sans IP ni cookie)
const NOMS={region:"Régions choisies",departement:"Départements",provenance:"Arrivés depuis",appareil:"Appareils"};
async function chargerStats(){
  try{
    const d=await api("/api/admin/stats");
    const auj=new Date().toISOString().slice(0,10);
    const jours=[];for(let i=29;i>=0;i--){const t=new Date(Date.now()-i*864e5).toISOString().slice(0,10);jours.push(d.jours.find(j=>j.jour===t)||{jour:t,visiteurs:0,pages:0,ouvertures:0});}
    const j0=jours[29],sem=jours.slice(-7).reduce((s,j)=>s+j.visiteurs,0),mois=jours.reduce((s,j)=>s+j.visiteurs,0);
    const max=Math.max(1,...jours.map(j=>j.visiteurs));
    const fr=t=>t.slice(8,10)+"/"+t.slice(5,7);
    const bloc=cle=>{const l=d.repartition[cle]||[],m=Math.max(1,...l.map(x=>x[1]));
      return `<div><h3>${NOMS[cle]}</h3>${l.length?l.map(([v,n])=>`<div class="ligne"><span title="${esc(v)}">${esc(v||"—")}</span><i style="width:${Math.max(3,Math.round(100*n/m))}px"></i><b>${n}</b></div>`).join(""):'<p class="aide">Pas encore de données.</p>'}</div>`;};
    $("#stats").innerHTML=`<div class="carte"><h2>📊 Fréquentation</h2>
      <div class="stats-chiffres"><div><strong>${j0.visiteurs}</strong>visiteurs aujourd'hui</div><div><strong>${sem}</strong>sur 7 jours</div><div><strong>${mois}</strong>sur 30 jours</div><div><strong>${j0.ouvertures}</strong>ouvertures aujourd'hui</div></div>
      <div class="histo">${jours.map(j=>`<div style="height:${Math.round(100*j.visiteurs/max)}%" title="${fr(j.jour)} : ${j.visiteurs} visiteur(s), ${j.pages} page(s)"></div>`).join("")}</div>
      <div class="histo-dates"><span>${fr(jours[0].jour)}</span><span>aujourd'hui</span></div>
      <p class="aide">Visiteurs différents par jour (survole une barre pour le détail). Un visiteur revenu plusieurs jours compte une fois par jour.</p>
      <div class="repart">${["region","departement","provenance","appareil"].map(bloc).join("")}</div>
      <p class="aide">Sur 30 jours. Région et département : ceux choisis dans l'appli (jamais déduits de l'adresse IP). Aucune IP, aucun cookie, aucun identifiant n'est enregistré : seulement des compteurs.</p></div>`;
  }catch(e){$("#stats").innerHTML='<p class="aide">Statistiques indisponibles : '+esc(e.message)+'</p>';}
}
function carte(x){
  const r=x.donnees.recette||{},ings=x.donnees.ingredients||[];
  return `<details class="carte recette" data-rid="${x.id}" ${ouvertes.has(x.id)?"open":""}><summary><strong>${esc(r.nom)}</strong> <span class="badge ${x.statut==="validee"?"ok":""}">${x.statut==="validee"?"publiée":"en attente"}</span>
  <span class="aide">· ${x.cree} · ${r.portions} pers. · ${r.temps} min${r.vege?" · végé":""}</span></summary>
  <p class="aide">Ingrédients : ${(r.ingr||[]).map(([i,q])=>esc(i)+" "+q).join(", ")}</p>
  ${ings.length?`<p class="aide">Nouveaux ingrédients : ${ings.map(i=>`${esc(i.nom)} (${esc(i.unite)}, ${i.conv} € / bio ${i.bio} €)`).join(", ")}</p>`:""}
  <ol>${(r.etapes||[]).map(e=>"<li>"+esc(e)+"</li>").join("")}</ol>
  <button class="gris" data-editer="${x.id}">✏️ Modifier</button>
  ${x.statut==="attente"?`<button data-id="${x.id}" data-act="valider">Valider</button><button class="non" data-id="${x.id}" data-act="refuser">Refuser</button>`
   :`<button class="non admin-seul" data-id="${x.id}" data-act="supprimer">Supprimer</button>`}</details>`;
}
// recettes dépliées : gardées d'un rechargement de la liste à l'autre
const ouvertes=new Set();
document.addEventListener("toggle",e=>{const d=e.target;if(d.matches&&d.matches("details.recette")){const id=+d.dataset.rid;d.open?ouvertes.add(id):ouvertes.delete(id);}},true);
function toutesRecettes(ouvrir){document.querySelectorAll("details.recette").forEach(d=>d.open=ouvrir);}
async function act(id,a){try{await api(`/api/admin/recettes/${id}/${a}`,"POST");charger();}catch(e){alert(e.message);}}
// ---- modifier une recette reçue (en attente ou déjà publiée)
let recettesAdmin=new Map(),refsServeur=[];
const CATS=[["plat","Plat du quotidien"],["occasion","Plat d'occasion"],["entree","Entrée"],["pain","Pain, pâte"],["dessert","Dessert"],["sauce","Sauce"],["base","Base"]];
const MOIS=["janv","févr","mars","avr","mai","juin","juil","août","sept","oct","nov","déc"];
function catalogue(nouveaux){
  const m=new Map();
  for(const i of [...(typeof INGREDIENTS!=="undefined"?INGREDIENTS:[]),...refsServeur,...(nouveaux||[])])m.set(i.id,i);
  return [...m.values()].sort((a,b)=>a.nom.localeCompare(b.nom));
}
function ligneEdition(cat,id,q){
  return `<div class="ligne-ing"><select>${cat.map(i=>`<option value="${esc(i.id)}" ${i.id===id?"selected":""}>${esc(i.nom)} (${esc(i.unite)})</option>`).join("")}${cat.some(i=>i.id===id)?"":`<option value="${esc(id)}" selected>${esc(id)} (inconnu)</option>`}</select>
    <input type="text" inputmode="decimal" value="${esc(q)}" placeholder="quantité"><button class="non" data-ret-ligne>✕</button></div>`;
}
function editerRecette(id){
  const x=recettesAdmin.get(id);if(!x)return;
  const r=x.donnees.recette||{},nouv=x.donnees.ingredients||[],cat=catalogue(nouv),mois=r.mois||[];
  const ancien=document.querySelector(`[data-editer="${id}"]`).closest(".carte");
  const carte=document.createElement("div");carte.className="carte edition";carte.dataset.edition=id;ancien.replaceWith(carte);
  carte.innerHTML=`<strong>Modifier « ${esc(r.nom)} »</strong> <span class="aide">(${x.statut==="validee"?"déjà publiée : les changements s'appliqueront pour tous":"en attente"})</span>
    <label>Nom<input data-e="nom" value="${esc(r.nom)}"></label>
    <div class="fiche"><label>Personnes<input data-e="portions" type="number" min="1" value="${esc(r.portions)}"></label>
    <label>Temps (min)<input data-e="temps" type="number" min="0" value="${esc(r.temps)}"></label>
    <label>Type<select data-e="categorie">${opt(CATS,r.categorie||"plat")}</select></label></div>
    <label>Saison</label><div class="mois">${MOIS.map((m,k)=>`<label><input type="checkbox" data-mois="${k+1}" ${mois.includes(k+1)?"checked":""}>${m}</label>`).join("")}</div>
    <label>Ingrédients (quantité dans l'unité indiquée : kg, L ou pièce — 0,3 = 300 g)</label>
    <div class="lignes">${(r.ingr||[]).map(([i,q])=>ligneEdition(cat,i,q)).join("")}</div>
    <button class="gris" data-plus-ligne>+ ligne</button>
    ${nouv.length?`<label>Nouveaux ingrédients apportés par cette recette</label>${nouv.map(i=>`<div class="fiche nouv" data-nid="${esc(i.id)}">
      <label>Nom<input data-n="nom" value="${esc(i.nom)}"></label><label>Unité<select data-n="unite">${opt([["kg","kg"],["L","L"],["pièce","pièce"]],i.unite)}</select></label>
      <label>Conv. (€)<input data-n="conv" value="${esc(i.conv)}"></label><label>Bio (€)<input data-n="bio" value="${esc(i.bio)}"></label>
      <label>Type<select data-n="type">${opt(TYPES,i.type)}</select></label></div>`).join("")}`:""}
    <label>Étapes (une par ligne, sans numéro : l'appli numérote toute seule)</label>
    <textarea data-e="etapes">${esc((r.etapes||[]).join("\n"))}</textarea>
    <p><button data-enreg="${id}">Enregistrer</button><button class="gris" data-annuler-edition>Annuler</button></p>`;
}
async function enregistrerEdition(id){
  const carte=document.querySelector(`[data-edition="${id}"]`),x=recettesAdmin.get(id),r0=x.donnees.recette||{};
  const v=k=>carte.querySelector(`[data-e="${k}"]`).value;
  const nombre=t=>parseFloat(String(t).replace(",","."));
  const recette={...r0,nom:v("nom").trim(),portions:nombre(v("portions")),temps:nombre(v("temps"))||0,categorie:v("categorie"),
    mois:[...carte.querySelectorAll("[data-mois]:checked")].map(c=>+c.dataset.mois),
    ingr:[...carte.querySelectorAll(".ligne-ing")].map(l=>[l.querySelector("select").value,nombre(l.querySelector("input").value)]).filter(([i,q])=>i&&q>0),
    etapes:v("etapes").split("\n").map(t=>t.trim()).filter(Boolean)};
  const ingredients=(x.donnees.ingredients||[]).map(i=>{const f=carte.querySelector(`.nouv[data-nid="${CSS.escape(i.id)}"]`);if(!f)return i;
    const n=k=>f.querySelector(`[data-n="${k}"]`).value;return {...i,nom:n("nom").trim(),unite:n("unite"),conv:nombre(n("conv")),bio:nombre(n("bio")),type:n("type")};});
  try{await api(`/api/admin/recettes/${id}/modifier`,"POST",{recette,ingredients});charger();}catch(e){alert("Impossible d'enregistrer : "+e.message);}
}
document.getElementById("liste").addEventListener("click",e=>{
  const tt=e.target.closest("[data-tout]");if(tt){toutesRecettes(tt.dataset.tout==="1");return;}
  const ed=e.target.closest("[data-editer]");if(ed){editerRecette(+ed.dataset.editer);return;}
  const en=e.target.closest("[data-enreg]");if(en){enregistrerEdition(+en.dataset.enreg);return;}
  if(e.target.closest("[data-annuler-edition]")){charger();return;}
  if(e.target.closest("[data-ret-ligne]")){e.target.closest(".ligne-ing").remove();return;}
  const pl=e.target.closest("[data-plus-ligne]");
  if(pl){const carte=pl.closest(".carte"),x=recettesAdmin.get(+carte.dataset.edition);carte.querySelector(".lignes").insertAdjacentHTML("beforeend",ligneEdition(catalogue(x.donnees.ingredients),"",""));}
},true);

// ---- modérateurs (administrateur seulement)
async function chargerModerateurs(){
  try{
    const d=await api("/api/admin/moderateurs");
    $("#moderateurs").innerHTML=`<div class="carte"><h2>👥 Modérateurs (${d.moderateurs.filter(m=>m.actif).length} actifs)</h2>
      <p class="aide">Un modérateur se connecte ici avec son propre jeton. Il peut vérifier, corriger, valider ou refuser les recettes et les ingrédients proposés. Il ne voit ni les statistiques, ni les messages, ni la mise à jour du site, et ne peut rien supprimer.</p>
      <p><input id="nom-mod" placeholder="Prénom ou pseudo" maxlength="60" style="width:220px"> <button id="creer-mod">Créer un accès</button></p>
      <div id="jeton-neuf"></div>
      ${d.moderateurs.map(m=>`<div class="ligne"><span>${esc(m.nom)} <small class="aide">depuis le ${esc(m.cree)}${m.actif?"":" · révoqué"}</small></span>
        ${m.actif?`<button class="non" data-mod="${m.id}" data-mod-act="revoquer">Révoquer</button>`:`<button class="gris" data-mod="${m.id}" data-mod-act="reactiver">Réactiver</button><button class="non" data-mod="${m.id}" data-mod-act="supprimer">Supprimer</button>`}</div>`).join("")}
      <h3>Journal</h3>
      ${d.journal.length?d.journal.map(j=>`<div class="aide">${esc(j.date)} · <strong>${esc(j.qui)}</strong> ${esc(j.action)} « ${esc(j.cible)} »</div>`).join(""):'<p class="aide">Rien pour l\'instant.</p>'}
    </div>`;
  }catch(e){$("#moderateurs").innerHTML='<p class="aide">Modérateurs indisponibles : '+esc(e.message)+'</p>';}
}
document.getElementById("moderateurs").addEventListener("click",async e=>{
  if(e.target.id==="creer-mod"){
    const nom=$("#nom-mod").value.trim();if(!nom){alert("Donne un prénom ou un pseudo.");return;}
    try{const r=await api("/api/admin/moderateurs","POST",{nom});
      await chargerModerateurs();
      $("#jeton-neuf").innerHTML=`<p>Jeton de <strong>${esc(r.nom)}</strong>, à lui transmettre par un moyen sûr. <strong>Il ne sera plus jamais affiché</strong> : s'il est perdu, révoque l'accès et crée-en un autre.</p><div class="jeton-neuf">${esc(r.jeton)}</div><p class="aide">Il se connecte sur cette même page (/admin) avec ce jeton.</p>`;
    }catch(err){alert(err.message);}
    return;
  }
  const b=e.target.closest("[data-mod]");if(!b)return;
  const a=b.dataset.modAct;
  if(a==="revoquer"&&!confirm("Révoquer cet accès ? Le modérateur ne pourra plus se connecter."))return;
  if(a==="supprimer"&&!confirm("Supprimer définitivement cet accès ?"))return;
  try{await api(`/api/admin/moderateurs/${b.dataset.mod}/${a}`,"POST");chargerModerateurs();}catch(err){alert(err.message);}
});

// ---- boîte à suggestions
const GENRES={idee:"💡 Idée",avis:"⭐ Avis",probleme:"🐞 Problème",autre:"💬 Autre"};
async function chargerMessages(){
  try{
    const d=await api("/api/admin/messages"),nonlus=d.messages.filter(m=>!m.lu).length;
    compteur("messages",nonlus);
    $("#messages").innerHTML=`<h2>💬 Messages ${nonlus?`<span class="badge">${nonlus} nouveau${nonlus>1?"x":""}</span>`:""}</h2>`+
      (d.messages.map(m=>`<div class="carte msg ${m.lu?"lu":""}"><strong>${GENRES[m.genre]||esc(m.genre)}</strong> <span class="aide">· ${esc(m.date)}${m.contact?` · contact : <a href="mailto:${esc(m.contact)}">${esc(m.contact)}</a>`:" · anonyme"}</span>
        <pre>${esc(m.texte)}</pre>
        <button class="gris" data-msg="${m.id}" data-msg-act="${m.lu?"nonlu":"lu"}">${m.lu?"Marquer non lu":"Marquer comme lu"}</button><button class="non" data-msg="${m.id}" data-msg-act="supprimer">Supprimer</button></div>`).join("")
      ||'<p class="aide">Aucun message pour l\'instant.</p>');
  }catch(e){$("#messages").innerHTML='<p class="aide">Messages indisponibles : '+esc(e.message)+'</p>';}
}
document.getElementById("messages").addEventListener("click",async e=>{
  const b=e.target.closest("[data-msg]");if(!b)return;
  if(b.dataset.msgAct==="supprimer"&&!confirm("Supprimer ce message ?"))return;
  try{await api(`/api/admin/messages/${b.dataset.msg}/${b.dataset.msgAct}`,"POST");chargerMessages();}catch(err){alert(err.message);}
});

// ---- ingrédients proposés par les utilisateurs -> références pour tous
const TYPES=[["vegetal","Végétal"],["oeuf","Œuf"],["laitier","Laitier"],["poisson","Poisson"],["viande","Viande (hors porc)"],["porc","Porc"]];
const opt=(liste,val)=>liste.map(([k,n])=>`<option value="${esc(k)}" ${k===val?"selected":""}>${esc(n)}</option>`).join("");
function formesDe(th){const t=(typeof THEMES!=="undefined"?THEMES:[]).find(x=>x[0]===th);return t?t[3]:["Tous"];}
function ficheProposee(x){
  const i=x.donnees||{},th=i.theme||"autres";
  const themes=(typeof THEMES!=="undefined"?THEMES:[]).map(t=>[t[0],t[2]+" "+t[1]]);
  const rayons=["Fruits et légumes","Boucherie","Poissonnerie","Frais","Épicerie","Boulangerie","Surgelés","Autre"].map(r=>[r,r]);
  return `<div class="carte" data-prop="${x.id}"><strong>${esc(i.nom)}</strong> <span class="aide">· proposé le ${esc(x.cree)}</span>
  <div class="fiche">
    <label>Nom<input data-champ="nom" value="${esc(i.nom)}"></label>
    <label>Unité<select data-champ="unite">${opt([["kg","kg"],["L","L"],["pièce","pièce"]],i.unite)}</select></label>
    <label>Prix conv. (€)<input data-champ="conv" type="number" step="0.01" value="${esc(i.conv)}"></label>
    <label>Prix bio (€)<input data-champ="bio" type="number" step="0.01" value="${esc(i.bio)}"></label>
    <label>Type<select data-champ="type">${opt(TYPES,i.type)}</select></label>
    <label>Thème<select data-champ="theme" class="choix-theme">${opt(themes,th)}</select></label>
    <label>Forme<select data-champ="forme">${opt(formesDe(th).map(f=>[f,f]),i.forme)}</select></label>
    <label>Rayon<select data-champ="rayon">${opt(rayons,i.rayon)}</select></label>
    <label>Catégorie Open Prices (facultatif)<input data-champ="op" placeholder="ex. en:tempeh" value="${esc((i.op||[]).join(", "))}"></label>
  </div>
  <button data-ing-act="valider">Valider comme référence</button><button class="non" data-ing-act="refuser">Refuser</button></div>`;
}
async function chargerIngredients(){
  try{
    const d=await api("/api/admin/ingredients");
    refsServeur=d.references||[];
    compteur("ingredients",d.attente.length);
    $("#ingredients-proposes").innerHTML=`<h2>Ingrédients proposés (${d.attente.length})</h2>`
      +(d.attente.map(ficheProposee).join("")||'<p class="aide">Aucune proposition en attente.</p>')
      +`<details class="carte"><summary><strong>Références de la communauté (${d.references.length})</strong></summary>
        <p class="aide">Ingrédients validés, envoyés à tous les utilisateurs en plus de la base de l'appli.</p>
        ${d.references.map(i=>`<div class="ligne"><span>${esc(i.nom)} <small class="aide">${esc(i.unite)} · ${i.conv} € / bio ${i.bio} €${(i.op||[]).length?" · Open Prices : "+esc(i.op.join(", ")):""}</small></span><button class="non admin-seul" data-retirer-ref="${esc(i.id)}">Retirer</button></div>`).join("")||'<p class="aide">Aucune pour l\'instant.</p>'}</details>`;
  }catch(e){$("#ingredients-proposes").innerHTML='<p class="aide">Ingrédients indisponibles : '+esc(e.message)+'</p>';}
}
async function actionIngredient(carte,act){
  let corps;
  if(act==="valider"){
    corps={};carte.querySelectorAll("[data-champ]").forEach(c=>{const k=c.dataset.champ;let v=c.value.trim();
      if(k==="conv"||k==="bio")v=parseFloat(v.replace(",","."));
      if(k==="op")v=v?v.split(/[ ,;]+/).filter(Boolean):[];
      corps[k]=v;});
  }
  try{await api(`/api/admin/ingredients/${carte.dataset.prop}/${act}`,"POST",corps);chargerIngredients();}catch(e){alert(e.message);}
}
document.getElementById("ingredients-proposes").addEventListener("click",async e=>{
  const b=e.target.closest("button[data-ing-act]");if(b){actionIngredient(b.closest("[data-prop]"),b.dataset.ingAct);return;}
  const r=e.target.closest("button[data-retirer-ref]");
  if(r&&confirm("Retirer cette référence ? Les recettes partagées qui l'utilisent ne seront plus chiffrées correctement.")){
    try{await api(`/api/admin/ingredients/${encodeURIComponent(r.dataset.retirerRef)}/retirer`,"POST");chargerIngredients();}catch(err){alert(err.message);}}
});
document.getElementById("ingredients-proposes").addEventListener("change",e=>{
  if(!e.target.classList.contains("choix-theme"))return;
  const f=e.target.closest(".fiche").querySelector('[data-champ="forme"]');f.innerHTML=opt(formesDe(e.target.value).map(x=>[x,x]),"");
});

// ---- mise à jour du site depuis GitHub
let attenteMaj=null;
function afficherVersion(d){
  const m=d.maj;
  $("#version").innerHTML=m?`Version en ligne : <strong>${esc(m.version||"?")}</strong> · dernière mise à jour le ${esc(new Date(m.date).toLocaleString("fr-FR"))} ${m.resultat==="ok"?"✔":'<span style="color:#b33">❌ échec (l\'ancienne version tourne toujours)</span>'}`
    :"Version en ligne : pas encore de mise à jour faite depuis cette page.";
  if(d.maj_demandee&&!attenteMaj)$("#version").innerHTML+=" · ⏳ mise à jour en cours…";
}
async function majSite(){
  if(!confirm("Récupérer la dernière version publiée sur GitHub et redémarrer le site ?\n(1 à 3 minutes, le site peut être indisponible quelques secondes)"))return;
  let avant=null;try{avant=(await api("/api/admin/recettes")).maj?.date||null;}catch(e){}
  try{await api("/api/admin/maj","POST");}catch(e){alert(e.message);return;}
  const debut=Date.now();$("#maj-site").disabled=true;
  $("#version").textContent="⏳ Mise à jour en cours… (récupération, compilation puis redémarrage)";
  attenteMaj=setInterval(async()=>{
    let d=null;try{d=await api("/api/admin/recettes");}catch(e){/* le serveur redémarre */}
    if(d&&d.maj&&d.maj.date!==avant&&!d.maj_demandee){clearInterval(attenteMaj);attenteMaj=null;$("#maj-site").disabled=false;charger();
      alert(d.maj.resultat==="ok"?"Site mis à jour ✔\n"+d.maj.version:"La mise à jour a échoué : le site continue avec l'ancienne version.\nDétails sur le serveur : journalctl -u panki-maj");}
    else if(Date.now()-debut>10*60e3){clearInterval(attenteMaj);attenteMaj=null;$("#maj-site").disabled=false;
      $("#version").textContent="Pas de réponse après 10 minutes. Le service de mise à jour est-il installé ? (voir DEPLOIEMENT.md, section « Bouton de mise à jour »)";}
  },5000);
}
async function majPrix(){try{const d=await api("/api/admin/prix","POST");alert(d.message);}catch(e){alert(e.message);}}
document.getElementById("ok").addEventListener("click",sauver);
document.getElementById("jeton").addEventListener("keydown",e=>{if(e.key==="Enter")sauver();});
document.getElementById("maj-prix").addEventListener("click",majPrix);
document.getElementById("maj-site").addEventListener("click",majSite);
document.getElementById("deconnexion").addEventListener("click",()=>{sessionStorage.removeItem("panki.admin");jeton="";$("#jeton").value="";
  $("#outils").hidden=true;$("#onglets").hidden=true;$("#connexion").classList.remove("cache");document.body.classList.remove("connecte");
  for(const id of ["liste","stats","messages","moderateurs","ingredients-proposes"])$("#"+id).innerHTML="";
  $("#etat").textContent="Déconnecté.";});
// ---- onglets (le dernier ouvert est retenu pour l'onglet du navigateur)
let onglet=sessionStorage.getItem("panki.admin.onglet")||"recettes";
function montrerOnglet(o){
  onglet=o;sessionStorage.setItem("panki.admin.onglet",o);
  document.querySelectorAll("#onglets button").forEach(b=>b.classList.toggle("actif",b.dataset.onglet===o));
  document.querySelectorAll("section[data-section]").forEach(s=>s.hidden=s.dataset.section!==o);
}
function compteur(o,n){const c=document.getElementById("n-"+o);if(c)c.textContent=n>0?n:"";}
document.getElementById("onglets").addEventListener("click",e=>{const b=e.target.closest("[data-onglet]");if(b)montrerOnglet(b.dataset.onglet);});
document.getElementById("liste").addEventListener("click",e=>{
  const b=e.target.closest("button[data-act]"); if(!b)return;
  if(b.dataset.act==="supprimer"&&!confirm("Supprimer définitivement ?"))return;
  act(+b.dataset.id,b.dataset.act);
});
if(jeton)charger();
