#!/usr/bin/env python3
"""Rend un SVG lisible par AniCraft (et par les logiciels qui ignorent les feuilles de style).

Vectorcraft, Illustrator et d'autres exportent les couleurs dans un bloc <style> (.cls-1{fill:...})
appliqué par des classes : AniCraft ne lit pas ce bloc et dessine tout en noir. Ce script recopie
chaque règle directement sur les formes (fill="...", stroke="..."), retire les classes et le bloc
<style>, et convertit aussi les attributs style="fill:...;" en attributs simples.

Usage :  python svg_pour_anicraft.py fichier.svg [autres.svg ...]
         -> écrit fichier_anicraft.svg à côté de chaque fichier (l'original n'est pas modifié)
"""
import re
import sys
import xml.etree.ElementTree as ET

SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)
ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
# propriétés recopiées en attributs (les autres règles CSS sont ignorées)
PROPRIETES = {"fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
              "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "opacity", "display", "visibility"}


def declarations(texte):
    out = {}
    for d in texte.split(";"):
        if ":" in d:
            k, v = d.split(":", 1)
            k, v = k.strip(), v.strip()
            if k in PROPRIETES and v:
                out[k] = v
    return out


def convertir(chemin):
    arbre = ET.parse(chemin)
    racine = arbre.getroot()
    # règles « .classe { ... } » de tous les blocs <style>
    regles = {}
    for parent in racine.iter():
        for st in [e for e in parent if e.tag == f"{{{SVG}}}style"]:
            css = re.sub(r"/\*.*?\*/", "", st.text or "", flags=re.S)
            for selecteurs, corps in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
                decl = declarations(corps)
                for sel in selecteurs.split(","):
                    sel = sel.strip()
                    if re.fullmatch(r"\.[\w-]+", sel):
                        regles.setdefault(sel[1:], {}).update(decl)
            parent.remove(st)
    for el in racine.iter():
        attrs = {}
        for c in (el.get("class") or "").split():
            attrs.update(regles.get(c, {}))
        attrs.update(declarations(el.get("style") or ""))  # style="" passe avant les classes
        for k, v in attrs.items():
            el.set(k, v)
        if "class" in el.attrib:
            del el.attrib["class"]
        if "style" in el.attrib:
            reste = {k: v for k, v in (d.split(":", 1) for d in el.get("style").split(";") if ":" in d) if k.strip() not in PROPRIETES}
            if reste:
                el.set("style", ";".join(f"{k}:{v}" for k, v in reste.items()))
            else:
                del el.attrib["style"]
    # <defs> vides laissés derrière
    for parent in racine.iter():
        for d in [e for e in parent if e.tag == f"{{{SVG}}}defs" and len(e) == 0]:
            parent.remove(d)
    sortie = re.sub(r"\.svg$", "", chemin, flags=re.I) + "_anicraft.svg"
    arbre.write(sortie, encoding="UTF-8", xml_declaration=True)
    return sortie, len(regles)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    for f in sys.argv[1:]:
        s, n = convertir(f)
        print(f"{f} -> {s} ({n} styles recopiés)")
