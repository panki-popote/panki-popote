"use strict";
// Page d'administration de Panki Popote (servie séparément pour respecter la politique de sécurité)
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let jeton=sessionStorage.getItem("panki.admin")||""; $("#jeton").value=jeton;
function sauver(){jeton=$("#jeton").value.trim();sessionStorage.setItem("panki.admin",jeton);charger();}
async function api(url,methode="GET"){const r=await fetch(url,{method:methode,headers:{"x-panki-admin":jeton}});if(!r.ok)throw new Error((await r.json()).erreur||r.status);return r.json();}
async function charger(){
  try{
    const d=await api("/api/admin/recettes");
    $("#etat").textContent="Prix Open Prices mis à jour le : "+(d.prix_date||"jamais");
    const att=d.recettes.filter(r=>r.statut==="attente"),val=d.recettes.filter(r=>r.statut==="validee");
    $("#liste").innerHTML=`<h2>À valider (${att.length})</h2>`+(att.map(carte).join("")||'<p class="aide">Rien en attente.</p>')
      +`<h2>Validées (${val.length})</h2>`+val.map(carte).join("");
  }catch(e){$("#etat").textContent="Erreur : "+e.message;$("#liste").innerHTML="";}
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
async function majPrix(){try{const d=await api("/api/admin/prix","POST");alert(d.message);}catch(e){alert(e.message);}}
document.getElementById("ok").addEventListener("click",sauver);
document.getElementById("jeton").addEventListener("keydown",e=>{if(e.key==="Enter")sauver();});
document.getElementById("maj-prix").addEventListener("click",majPrix);
document.getElementById("liste").addEventListener("click",e=>{
  const b=e.target.closest("button[data-act]"); if(!b)return;
  if(b.dataset.act==="supprimer"&&!confirm("Supprimer définitivement ?"))return;
  act(+b.dataset.id,b.dataset.act);
});
if(jeton)charger();
