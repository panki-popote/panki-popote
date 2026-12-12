"""Génère mascottes.js et les icônes de Panki Popote à partir des dessins vectoriels.

Usage (dans le dossier de l'appli) :  python outils/generer_mascottes.py
Les icônes PNG demandent Playwright (pip install playwright && playwright install chromium).
"""
import json, pathlib, math
RACINE = pathlib.Path(__file__).resolve().parent.parent

DOSSIER_DINO = pathlib.Path(__file__).with_name("dino")
DINO_TETE = (DOSSIER_DINO / "tete.svgfrag").read_text(encoding="utf-8")
DINO_CORPS = (DOSSIER_DINO / "corps.svgfrag").read_text(encoding="utf-8")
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
    # Le dino redessiné par Guillaume (Vectorcraft) : corps et tête, placés aux mêmes repères qu'avant
    # (centre du ventre ~ (102, 140), tête de x 58 à 170 et y 44 à 120) pour que cuillère, toque,
    # panier et câlin restent en place.
    g+=f'<g transform="translate(12 94) scale(0.651)">{DINO_CORPS}</g>'
    g+=f'<g transform="translate(51.15 40.4) scale(0.858)">{DINO_TETE}</g>'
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
    # groupes nommés : l'appli fait lever le panier bien haut, « je l'ai ! » (animation CSS)
    g='<g class="co-dino">'+trex(-10,8,0.95)+'</g>'
    g+='<g class="co-panier">'+panier(120,136,0.85)
    # petits bras qui tiennent l'anse
    g+=f'<path d="M108 132 q10 -2 16 -6" stroke="{VERT}" stroke-width="7" fill="none" stroke-linecap="round"/></g>'
    return g


def svg(inner, taille=None):
    t = f' width="{taille}" height="{taille}"' if taille else ""
    return f'<svg viewBox="0 0 200 200"{t} xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">{inner}</svg>'

def pomme():
    # pomme rouge kawaii : queue, feuille et reflet
    g=f'<path d="M100 60 C70 38 28 52 30 104 C32 150 62 190 100 178 C138 190 168 150 170 104 C172 52 130 38 100 60 Z" fill="{TOMATE}"/>'
    g+=f'<path d="M56 84 q8 -16 24 -18" stroke="#fff" stroke-opacity=".45" stroke-width="7" fill="none" stroke-linecap="round"/>'
    g+=f'<path d="M100 62 q-2 -22 8 -34" stroke="{BOIS}" stroke-width="7" fill="none" stroke-linecap="round"/>'
    g+=f'<path d="M108 40 q22 -22 44 -8 q-20 22 -44 8 Z" fill="{VERT2}"/>'
    g+=visage(100,120,0.8)
    return g

def brioche():
    # tranche de brioche : croûte dorée, mie moelleuse, quelques trous
    CROUTE="#c9772e"; MIE="#fde5ae"
    forme="M44 186 L44 104 C22 98 22 52 58 44 C70 22 130 22 142 44 C178 52 178 98 156 104 L156 186 Z"
    g=f'<path d="{forme}" fill="{CROUTE}"/>'
    g+=f'<path transform="translate(100 112) scale(.86) translate(-100 -112)" d="{forme}" fill="{MIE}"/>'
    for (cx,cy,r) in [(70,70,4),(126,62,3),(136,166,4),(64,164,3),(104,52,3)]:
        g+=f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#efc77c"/>'
    g+=visage(100,122,0.8)
    return g

def yaourt():
    # pot de yaourt : pot blanc, couvercle et étiquette
    g=f'<path d="M50 78 L150 78 L138 182 Q137 190 128 190 L72 190 Q63 190 62 182 Z" fill="#fffdf8" stroke="#e6dfd0" stroke-width="3"/>'
    g+=f'<rect x="42" y="62" width="116" height="20" rx="8" fill="#7cb7e8"/>'
    g+=f'<path d="M150 66 q18 -10 26 4 q-8 8 -26 4 Z" fill="#7cb7e8"/>'
    g+=f'<path d="M58 106 L142 106 L136 156 L64 156 Z" fill="#dcecfa"/>'
    g+=visage(100,128,0.8)
    return g

def rouage(cx, cy, r=22, dents=8, couleur="#8796ab"):
    # engrenage : dents trapézoïdales, trou au centre
    pts=[]
    n=dents*4
    for k in range(n):
        ang=2*math.pi*k/n - math.pi/n
        rr = r if (k%4) in (1,2) else r*0.74
        pts.append(f"{cx+rr*math.cos(ang):.1f},{cy+rr*math.sin(ang):.1f}")
    g=f'<polygon points="{" ".join(pts)}" fill="{couleur}" stroke="#66768c" stroke-width="2" stroke-linejoin="round"/>'
    g+=f'<circle cx="{cx}" cy="{cy}" r="{r*0.32:.1f}" fill="#fff" stroke="#66768c" stroke-width="2"/>'
    return g

def reglages():
    # le brocoli bricole un rouage gris, le jette, attrape un rouage doré, le jette, et récupère le gris (animation CSS en boucle)
    g='<g class="re-broco">'+brocoli(-14,16,0.86)
    g+=f'<path d="M102 165 q7 -1 12 -6" stroke="{VERT3}" stroke-width="6" fill="none" stroke-linecap="round"/>'
    g+=f'<path d="M50 168 q-10 -4 -12 -14" stroke="{VERT3}" stroke-width="6" fill="none" stroke-linecap="round"/></g>'
    g+='<g class="re-rouage1">'+rouage(138,150,24)+'</g>'
    g+='<g class="re-rouage2">'+rouage(138,150,24,couleur="#e4a63c")+'</g>'
    return g

def carrousel():
    # brocoli, pomme, brioche, yaourt puis retour du brocoli (animation CSS) ; sans animation, seul le brocoli se voit
    g='<g class="ca ca-1">'+pomme()+'</g>'
    g+='<g class="ca ca-2">'+brioche()+'</g>'
    g+='<g class="ca ca-3">'+yaourt()+'</g>'
    g+='<g class="ca ca-4">'+brocoli(0,6,1.0)+'</g>'
    return g

MASCOTTES = {
    "chef": trex(0, 8, 1.0, toque=True, cuillere=True),
    "brocoli": brocoli(0, 6, 1.0),
    "duo": trex(0, 8, 1.0, tient_brocoli=True),
    "cocotte": cocotte_brocoli(),
    "calin": calin(),
    "courses": courses(),
    "carrousel": carrousel(),
    "reglages": reglages(),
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
