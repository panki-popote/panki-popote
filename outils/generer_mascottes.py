"""Génère mascottes.js et les icônes de Panki Popote à partir des dessins vectoriels.

Usage (dans le dossier de l'appli) :  python outils/generer_mascottes.py
Les icônes PNG demandent Playwright (pip install playwright && playwright install chromium).
"""
import json, pathlib
RACINE = pathlib.Path(__file__).resolve().parent.parent

VERT="#3f7d3a"; VERT2="#5fa052"; VERT3="#8cc56b"; CREME="#fbf6ec"; ENCRE="#23331f"; TOMATE="#e4572e"; ROSE="#f6a3a8"; BOIS="#b07a45"

def visage(cx, cy, s=1.0):
    # yeux brillants, joues roses, sourire
    e=8*s; d=22*s
    return f'''<circle cx="{cx-d}" cy="{cy}" r="{e}" fill="{ENCRE}"/><circle cx="{cx+d}" cy="{cy}" r="{e}" fill="{ENCRE}"/>
<circle cx="{cx-d+2.5*s}" cy="{cy-3*s}" r="{2.8*s}" fill="#fff"/><circle cx="{cx+d+2.5*s}" cy="{cy-3*s}" r="{2.8*s}" fill="#fff"/>
<ellipse cx="{cx-d-6*s}" cy="{cy+12*s}" rx="{7*s}" ry="{4*s}" fill="{ROSE}"/><ellipse cx="{cx+d+6*s}" cy="{cy+12*s}" rx="{7*s}" ry="{4*s}" fill="{ROSE}"/>
<path d="M{cx-7*s} {cy+9*s} Q{cx} {cy+16*s} {cx+7*s} {cy+9*s}" stroke="{ENCRE}" stroke-width="{3*s}" fill="none" stroke-linecap="round"/>'''

def brocoli(x=0, y=0, s=1.0, face=True):
    # bouquets = cercles qui se chevauchent, tige claire avec visage
    g=f'<g transform="translate({x} {y}) scale({s})">'
    g+=f'<path d="M72 112 L64 176 Q64 188 76 188 L124 188 Q136 188 136 176 L128 112 Z" fill="{VERT3}"/>'
    for (cx,cy,r,c) in [(62,92,30,VERT),(100,70,38,VERT),(140,92,30,VERT),(80,112,26,VERT2),(122,112,26,VERT2),(100,104,24,VERT2),(48,112,18,VERT2),(152,112,18,VERT2)]:
        g+=f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>'
    for (cx,cy,r) in [(88,58,5),(116,52,4),(60,84,4),(140,82,5),(104,86,3)]:
        g+=f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{VERT3}" opacity=".8"/>'
    if face: g+=visage(100,150,0.8)
    return g+'</g>'

def trex(x=0,y=0,s=1.0, toque=False, cuillere=False, tient_brocoli=False):
    g=f'<g transform="translate({x} {y}) scale({s})">'
    # queue
    g+=f'<path d="M62 150 Q22 156 12 186 Q40 182 70 172 Z" fill="{VERT2}"/>'
    # pattes
    g+=f'<rect x="70" y="170" width="24" height="24" rx="10" fill="{VERT}"/><rect x="110" y="170" width="24" height="24" rx="10" fill="{VERT}"/>'
    # corps et ventre
    g+=f'<ellipse cx="102" cy="140" rx="46" ry="46" fill="{VERT2}"/><ellipse cx="108" cy="146" rx="28" ry="32" fill="#cfe8b4"/>'
    # piques du dos
    for (px,py) in [(58,74),(66,58),(80,46)]:
        g+=f'<path d="M{px-7} {py+8} L{px} {py-8} L{px+7} {py+8} Z" fill="{VERT}"/>'
    # tête (gros museau arrondi)
    g+=f'<rect x="58" y="44" width="112" height="76" rx="38" fill="{VERT2}"/>'
    g+=visage(112,80,0.9)
    # petites dents
    g+=f'<path d="M150 104 l5 8 l5 -8 Z M136 108 l5 7 l5 -7 Z" fill="#fff"/>'
    # narine
    g+=f'<circle cx="160" cy="64" r="3" fill="{VERT}"/>'
    # bras minuscules
    g+=f'<path d="M126 132 q12 2 14 10" stroke="{VERT}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M118 140 q10 4 10 12" stroke="{VERT}" stroke-width="7" fill="none" stroke-linecap="round"/>'
    if cuillere:
        # groupes nommés : l'appli fait tourner la cuillère et tomber la toque (animation CSS)
        g+=f'<g class="ch-cuillere"><path d="M142 140 L176 98" stroke="{BOIS}" stroke-width="7" stroke-linecap="round"/><ellipse cx="180" cy="92" rx="9" ry="13" transform="rotate(40 180 92)" fill="{BOIS}"/></g>'
    if tient_brocoli:
        g+=brocoli(128,104,0.32,face=False)
    if toque:
        g+='<g class="ch-toque">'
        g+=f'<rect x="82" y="30" width="52" height="20" rx="4" fill="#fff" stroke="#e6e0d4" stroke-width="2"/>'
        for (cx,cy,r) in [(88,20,14),(108,12,17),(128,20,14)]:
            g+=f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff" stroke="#e6e0d4" stroke-width="2"/>'
        g+=f'<rect x="80" y="24" width="56" height="12" fill="#fff"/>'
        g+='</g>'
    return g+'</g>'

def cocotte_brocoli():
    # le brocoli est dans son propre groupe : l'appli le fait sauter hors de la cocotte (animation CSS)
    # coupé au fond de la cocotte : quand il est caché dedans, sa tige ne dépasse pas dessous
    g='<defs><clipPath id="clip-cocotte"><rect x="0" y="-60" width="200" height="232"/></clipPath></defs>'
    g+='<g clip-path="url(#clip-cocotte)"><g class="m-saute">'+brocoli(10,-30,0.9)+'</g></g>'
    g+=f'<path d="M36 120 H164 V158 Q164 186 136 186 H64 Q36 186 36 158 Z" fill="{TOMATE}"/>'
    g+=f'<rect x="18" y="128" width="22" height="14" rx="7" fill="#c2421f"/><rect x="160" y="128" width="22" height="14" rx="7" fill="#c2421f"/>'
    g+=f'<rect x="30" y="114" width="140" height="12" rx="6" fill="#c2421f"/>'
    g+=f'<path d="M58 150 H142" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>'
    return g

def coeur(cx, cy, s=1.0, couleur=TOMATE):
    return f'<path transform="translate({cx} {cy}) scale({s})" d="M0 10 C-14 0 -18 -8 -12 -14 C-7 -19 -2 -16 0 -11 C2 -16 7 -19 12 -14 C18 -8 14 0 0 10 Z" fill="{couleur}"/>'

def calin():
    # chaque acteur dans son groupe : l'appli les anime (le brocoli arrive en sautillant, saute dans les bras,
    # les bras se referment, les cœurs s'allument)
    g='<g class="c-dino">'+trex(0,26,0.85)+'</g>'
    g+='<g class="c-broco">'+brocoli(94,84,0.54)
    # bras du brocoli vers le T-rex
    g+=f'<path d="M136 160 q-8 6 -16 4" stroke="{VERT3}" stroke-width="5" fill="none" stroke-linecap="round"/></g>'
    # petits bras du T-rex autour du brocoli (par-dessus)
    g+='<g class="c-bras">'
    g+=f'<path d="M100 146 q14 -6 26 0" stroke="{VERT}" stroke-width="6" fill="none" stroke-linecap="round"/>'
    g+=f'<path d="M98 158 q14 -2 24 6" stroke="{VERT}" stroke-width="6" fill="none" stroke-linecap="round"/></g>'
    g+='<g class="c-coeur1">'+coeur(160,40,1.2)+'</g><g class="c-coeur2">'+coeur(182,64,0.7,ROSE)+'</g>'
    return g

def panier(x,y,s=1.0):
    g=f'<g transform="translate({x} {y}) scale({s})">'
    g+=f'<path d="M-4 -6 Q30 -44 64 -6" stroke="{BOIS}" stroke-width="6" fill="none" stroke-linecap="round"/>'
    # légumes qui dépassent
    g+=f'<path d="M14 -2 L22 -30 L30 -2 Z" fill="#f29e4c"/><path d="M22 -30 l-6 -10 M22 -30 l0 -12 M22 -30 l6 -10" stroke="{VERT}" stroke-width="3" stroke-linecap="round"/>'
    g+=f'<circle cx="42" cy="-8" r="11" fill="{TOMATE}"/><path d="M38 -19 l4 4 l4 -4" stroke="{VERT}" stroke-width="3" fill="none" stroke-linecap="round"/>'
    g+=f'<circle cx="6" cy="-8" r="8" fill="{VERT2}"/><circle cx="12" cy="-14" r="7" fill="{VERT}"/>'
    # corps du panier en osier
    g+=f'<path d="M-6 -6 H66 L58 30 Q57 36 50 36 H10 Q3 36 2 30 Z" fill="#d9a35f"/>'
    g+=f'<path d="M-2 6 H62 M1 18 H59" stroke="{BOIS}" stroke-width="3"/>'
    g+=f'<path d="M14 -6 L16 36 M30 -6 V36 M46 -6 L44 36" stroke="{BOIS}" stroke-width="2.5" opacity=".7"/>'
    return g+'</g>'

def courses():
    g=trex(-10,8,0.95)
    g+=panier(120,136,0.85)
    # petits bras qui tiennent l'anse
    g+=f'<path d="M108 132 q10 -2 16 -6" stroke="{VERT}" stroke-width="7" fill="none" stroke-linecap="round"/>'
    return g


def svg(inner, taille=None):
    t = f' width="{taille}" height="{taille}"' if taille else ""
    return f'<svg viewBox="0 0 200 200"{t} xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">{inner}</svg>'

MASCOTTES = {
    "chef": trex(0, 8, 1.0, toque=True, cuillere=True),
    "brocoli": brocoli(0, 6, 1.0),
    "duo": trex(0, 8, 1.0, tient_brocoli=True),
    "cocotte": cocotte_brocoli(),
    "calin": calin(),
    "courses": courses(),
}

def icone(taille_fond=200):
    # le duo sur un fond crème arrondi, pour l'icône de l'appli
    return (f'<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">'
            f'<rect width="200" height="200" rx="44" fill="{CREME}"/>'
            f'<g transform="translate(14 14) scale(.86)">{MASCOTTES["duo"]}</g></svg>')

def main():
    js = "// Généré par outils/generer_mascottes.py : ne pas modifier à la main\nconst MASCOTTES = " + json.dumps({k: svg(v) for k, v in MASCOTTES.items()}, ensure_ascii=False, indent=1) + ";\n"
    (RACINE / "mascottes.js").write_text(js, encoding="utf-8")
    (RACINE / "icon.svg").write_text(icone() + "\n", encoding="utf-8")
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright absent : icônes PNG non régénérées")
        return
    with sync_playwright() as p:
        b = p.chromium.launch()
        for taille in (192, 512, 180):
            pg = b.new_page(viewport={"width": taille, "height": taille})
            pg.set_content(f'<html><body style="margin:0">{icone().replace("<svg ", f"<svg width=\"{taille}\" height=\"{taille}\" ", 1)}</body></html>')
            nom = "apple-touch-icon.png" if taille == 180 else f"icon-{taille}.png"
            pg.screenshot(path=str(RACINE / nom), omit_background=True)
        b.close()
    print("mascottes.js, icon.svg et icônes PNG générés")

if __name__ == "__main__":
    main()
