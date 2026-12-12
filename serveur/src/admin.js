"use strict";
// Page d'administration de Panki Popote (servie séparément pour respecter la politique de sécurité)
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let jeton=sessionStorage.getItem("panki.admin")||""; $("#jeton").value=jeton;
function sauver(){jeton=$("#jeton").value.trim();sessionStorage.setItem("panki.admin",jeton);charger();}
async function api(url,methode="GET",corps){const h={"x-panki-admin":jeton};if(corps)h["Content-Type"]="application/json";const r=await fetch(url,{method:methode,headers:h,body:corps?JSON.stringify(corps):undefined});if(!r.ok)throw new Error((await r.json()).erreur||r.status);return r.json();}
async function charger(){
  try{
    const d=await api("/api/admin/recettes");
    $("#etat").textContent="Prix Open Prices mis à jour le : "+(d.prix_date||"jamais");
    afficherVersion(d);
    $("#outils").hidden=false;
    const att=d.recettes.filter(r=>r.statut==="attente"),val=d.recettes.filter(r=>r.statut==="validee");
    $("#liste").innerHTML=`<h2>À valider (${att.length})</h2>`+(att.map(carte).join("")||'<p class="aide">Rien en attente.</p>')
      +`<h2>Validées (${val.length})</h2>`+val.map(carte).join("");
    chargerStats();
    chargerIngredients();
  }catch(e){$("#etat").textContent="Erreur : "+e.message;$("#liste").innerHTML="";$("#stats").innerHTML="";$("#ingredients-proposes").innerHTML="";$("#outils").hidden=true;}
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
  return `<div class="carte"><strong>${esc(r.nom)}</strong> <span class="badge ${x.statut==="validee"?"ok":""}">${x.statut}</span>
  <span class="aide">· envoyée le ${x.cree} · ${r.portions} pers. · ${r.temps} min${r.vege?" · végé":""}</span>
  <p class="aide">Ingrédients : ${(r.ingr||[]).map(([i,q])=>esc(i)+" "+q).join(", ")}</p>
  ${ings.length?`<p class="aide">Nouveaux ingrédients : ${ings.map(i=>`${esc(i.nom)} (${esc(i.unite)}, ${i.conv} € / bio ${i.bio} €)`).join(", ")}</p>`:""}
  <ol>${(r.etapes||[]).map(e=>"<li>"+esc(e)+"</li>").join("")}</ol>
  ${x.statut==="attente"?`<button data-id="${x.id}" data-act="valider">Valider</button><button class="non" data-id="${x.id}" data-act="refuser">Refuser</button>`
   :`<button class="non" data-id="${x.id}" data-act="supprimer">Supprimer</button>`}</div>`;
}
async function act(id,a){try{await api(`/api/admin/recettes/${id}/${a}`,"POST");charger();}catch(e){alert(e.message);}}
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
    $("#ingredients-proposes").innerHTML=`<h2>Ingrédients proposés (${d.attente.length})</h2>`
      +(d.attente.map(ficheProposee).join("")||'<p class="aide">Aucune proposition en attente.</p>')
      +`<details class="carte"><summary><strong>Références de la communauté (${d.references.length})</strong></summary>
        <p class="aide">Ingrédients validés, envoyés à tous les utilisateurs en plus de la base de l'appli.</p>
        ${d.references.map(i=>`<div class="ligne"><span>${esc(i.nom)} <small class="aide">${esc(i.unite)} · ${i.conv} € / bio ${i.bio} €${(i.op||[]).length?" · Open Prices : "+esc(i.op.join(", ")):""}</small></span><button class="non" data-retirer-ref="${esc(i.id)}">Retirer</button></div>`).join("")||'<p class="aide">Aucune pour l\'instant.</p>'}</details>`;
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
document.getElementById("deconnexion").addEventListener("click",()=>{sessionStorage.removeItem("panki.admin");jeton="";$("#jeton").value="";$("#outils").hidden=true;$("#liste").innerHTML="";$("#stats").innerHTML="";$("#etat").textContent="Déconnecté.";});
document.getElementById("liste").addEventListener("click",e=>{
  const b=e.target.closest("button[data-act]"); if(!b)return;
  if(b.dataset.act==="supprimer"&&!confirm("Supprimer définitivement ?"))return;
  act(+b.dataset.id,b.dataset.act);
});
if(jeton)charger();
