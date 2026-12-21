import re, json, time, subprocess, html
B='https://www.lesarcs.com/fr/sejourner/tous-les-commerces-et-restaurants/'
def get(u):
    return subprocess.run(['curl','-sL','--max-time','40',u],capture_output=True,text=True).stdout
cards={}
for cat,pages in [('restaurants',6),('bars',4)]:
    for p in range(pages):
        h=get(f'{B}{cat}?page={p}')
        for m in re.finditer(r'<h3><a href="(/fr/sejourner/tous-les-commerces-et-restaurants/[^"]+)" class="title--xxs node_teaser_small-title">(.*?)</a></h3>(.*?)</article>',h,re.S):
            url,name,rest=m.groups()
            loc=re.search(r'node_teaser_small-locality">.*?<span>(.*?)</span>',rest,re.S)
            tags=re.findall(r'<li class="tag">\s*<span[^>]*>(.*?)</span>',rest,re.S)
            c=cards.setdefault(url,{'url':url,'name':html.unescape(name.strip()),'locality':html.unescape(loc.group(1).strip()) if loc else None,'tags':[],'lists':[]})
            c['tags']=sorted(set(c['tags'])|set(html.unescape(t.strip()) for t in tags)); c['lists']=sorted(set(c['lists'])|{cat})
        time.sleep(0.3)
print('cartes',len(cards))
for c in cards.values():
    h=get('https://www.lesarcs.com'+c['url'])
    g=re.search(r'"geo":\{"@type":"GeoCoordinates","latitude":([\d.]+),"longitude":([\d.]+)\}',h)
    if g: c['lat']=float(g.group(1)); c['lng']=float(g.group(2))
    d=re.search(r'<meta name="description" content="(.*?)"',h,re.S); c['desc']=html.unescape(d.group(1))[:400] if d else None
    c['skis']=bool(re.search(r'skis? aux pieds|au pied des pistes|sur les pistes|bord des pistes|en altitude|d.altitude',h,re.I))
    alt=re.search(r'(\d[\d\s ]{2,5})\s*m(?:ètres)?\s*d.altitude',h)
    c['alt_text']=alt.group(1) if alt else None
    t=re.search(r'<title>(.*?)</title>',h); c['title']=html.unescape(t.group(1)) if t else None
    time.sleep(0.25)
json.dump(list(cards.values()),open('lesarcs-poi.json','w'),ensure_ascii=False,indent=1)
print('avec coordonnées',sum('lat' in c for c in cards.values()))
