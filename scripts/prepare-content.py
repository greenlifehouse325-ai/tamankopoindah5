"""Build the shared public catalog from curated source data and public articles."""
import concurrent.futures as cf
import json
import re
import urllib.request
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT/'assets/manifest.json').read_text(encoding='utf-8'))
images = manifest['images']

def image(idx): return images[idx-1]['file']
def unit(name, area, land, beds, baths, cars, floors, photo, plan):
    return {'slug':re.sub(r'[^a-z0-9]+','-',name.lower()).strip('-'), 'name':name,
            'building':area,'land':land,'bedrooms':beds,'bathrooms':baths,'carports':cars,
            'floors':floors,'image':image(photo),'floorplan':image(plan) if plan else None}

base_facilities = ['One gate system','Keamanan 24 jam','Ruang terbuka hijau','Taman bermain']
clusters = [
 {'slug':'gardenville','name':'Gardenville','category':'residential','tagline':'Ruang tumbuh untuk cerita keluarga.','description':'Cahaya yang masuk dengan leluasa, taman untuk bermain, dan ruang untuk setiap tahap kehidupan. Gardenville menghadirkan pilihan rumah satu dan dua lantai di lingkungan Taman Kopo Indah V.','hero':image(25),'gallery':[image(i) for i in [122,45,44,169,170,171,62,63,66]],'siteplan':image(140),'features':base_facilities+['Area olahraga'],'units':[unit('Edelweiss',68,60,2,2,1,2,160,32),unit('Aster',42,72,2,1,1,1,153,33),unit('Camellia',80,72,2,2,1,2,27,24),unit('Peony A',98,96,3,2,1,2,104,103),unit('Peony B',110,112,4,3,2,2,106,105),unit('Peony C',95,84,3,2,2,2,108,107)]},
 {'slug':'blossomville-townhouse','name':'Blossomville Townhouse','category':'residential','tagline':'Hidup lapang. Berpikir ke depan.','description':'Arsitektur townhouse yang hangat dengan ruang keluarga yang lebih lapang. Blossomville mempertemukan kenyamanan sehari-hari dengan lingkungan yang dirancang untuk bertumbuh bersama Anda.','hero':image(3),'gallery':[image(i) for i in [115,1,8,9]],'siteplan':None,'features':base_facilities,'units':[unit('Rosella A',133,112,4,3,2,2,3,118),unit('Rosella B',145,128,4,3,2,2,115,119)]},
 {'slug':'grand-sommerville','name':'Grand Sommerville','category':'residential','tagline':'Lebih banyak ruang untuk menikmati hidup.','description':'Hunian berkarakter dengan interior yang luas, pencahayaan alami, dan sirkulasi udara yang baik. Grand Sommerville dirancang untuk keluarga yang menghargai ruang dan privasi.','hero':image(83),'gallery':[image(i) for i in [68,87,88,92,93]],'siteplan':image(67),'features':['Interior yang luas','Pencahayaan alami','Sirkulasi udara','Lokasi strategis'],'units':[unit('Alpine',265,264,'4+1','3+1',2,2,83,13)]},
 {'slug':'sherwood','name':'Sherwood','category':'residential','tagline':'Keseharian yang terasa lebih hangat.','description':'Rumah keluarga dengan fasad modern, taman bermain, dan area olahraga. Di Sherwood, waktu berkualitas dimulai dari lingkungan terdekat rumah Anda.','hero':image(99),'gallery':[image(i) for i in [123,128,129,127,116,117,28]],'siteplan':image(40),'features':['Taman bermain anak','Area olahraga','Lingkungan hijau','Akses kawasan'],'units':[unit('Rosemary Garden',87,90,3,2,1,2,96,95)]},
 {'slug':'pinewood-soho','name':'Pinewood S.O.H.O','category':'commercial','tagline':'Tempat ide bertemu peluang.','description':'Office, showroom, dan house dalam satu ruang yang fleksibel. Pinewood S.O.H.O memberi tempat bagi bisnis dan keseharian di kawasan yang telah berkembang.','hero':image(81),'gallery':[image(i) for i in [78,79,80]],'siteplan':image(141),'features':base_facilities+['Jogging track','Area olahraga'],'units':[unit('Office Showroom House',142,82.5,2,2,1,2,78,34)]},
 {'slug':'tradepoint','name':'Tradepoint','category':'commercial','tagline':'Ruang usaha. Peluang yang lebih luas.','description':'Ruang komersial untuk toko, kafe, dan layanan profesional di tengah lingkungan hunian yang telah terbentuk. Tradepoint menawarkan pilihan unit dengan lebar 6 dan 8 meter.','hero':image(156),'gallery':[image(i) for i in [120,16,157,158]],'siteplan':image(114),'features':base_facilities+['Area komersial','Akses kawasan'],'units':[unit('Lebar 6 meter','99/149',150,None,None,None,None,156,35),unit('Lebar 8 meter','132/199',200,None,None,None,None,158,37)]},
 {'slug':'pinewood-redwood','name':'Pinewood / Redwood','category':'residential','tagline':'Lingkungan yang tumbuh bersama Anda.','description':'Kawasan hunian yang telah terbentuk dengan akses ke fasilitas olahraga, taman bermain, dan kebutuhan harian di sekitar Taman Kopo Indah.','hero':image(110),'gallery':[image(i) for i in [113,112]],'siteplan':image(38),'features':['Area olahraga','Taman bermain','Fasilitas umum'],'units':[unit('Magnolia',131,None,None,None,None,None,113,None)]},
 {'slug':'sommerville','name':'Sommerville','category':'residential','tagline':'Rumah yang dekat dengan keseharian.','description':'Suasana lingkungan yang teduh dan pilihan rumah dengan penataan ruang yang fungsional. Sommerville menghubungkan tempat tinggal Anda dengan fasilitas kawasan.','hero':image(71),'gallery':[image(i) for i in [100,102]],'siteplan':image(41),'features':['Area olahraga','Taman bermain','Fasilitas umum'],'units':[unit('Orchid',51,102,2,1,1,1,100,101)]},
 {'slug':'springville','name':'Springville','category':'residential','tagline':'Awal yang baik untuk cerita baru.','description':'Pilihan hunian di lingkungan yang asri, dengan ruang terbuka dan fasilitas pendukung keseharian. Temukan karakter rumah Anda di Springville.','hero':image(146),'gallery':[image(i) for i in [10,51,53,147]],'siteplan':image(42),'features':['Area olahraga','Taman bermain','Fasilitas umum'],'units':[unit('Ebony',51,108,2,1,1,1,51,52),unit('Acacia',113,120,2,1,1,1,10,11)]},
]
source_slugs={'sherwood':'sherwood-2','pinewood-soho':'pinewood-s-o-h-o','pinewood-redwood':'pinewood-redwood-2','sommerville':'sommerville-2','springville':'springville-2'}
for c in clusters:
 c['source']='https://tamankopoindah.co.id/cluster/'+source_slugs.get(c['slug'],c['slug'])+'/'
 c['label']='Hunian' if c['category']=='residential' else 'Komersial'
 # Penanda soldout.png di beranda dan pada masing-masing tipe Gardenville, 21 Des 2026.
 c['availability']='Sudah terjual' if c['slug'] in {'tradepoint','pinewood-redwood','sommerville','springville'} else 'Konsultasikan ketersediaan'
 if c['slug']=='gardenville': c['soldUnits']=['peony-a','peony-b']
 c['video']={'gardenville':'HwRmQ0jpsr0','blossomville-townhouse':'t_GsEZBDCZE'}.get(c['slug'])

article_pages=[p for p in manifest['pages'] if re.search(r'/\d{4}/\d{2}/\d{2}/[^/]+/$',p['url'])]
def read_article(page):
 url=page['url']
 raw=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read()
 soup=BeautifulSoup(raw.decode('utf-8','replace'),'html.parser')
 h1=soup.find('h1'); title=h1.get_text(' ',strip=True) if h1 else page['title'].split(' - ')[0]
 content=soup.select_one('.elementor-widget-theme-post-content') or soup.select_one('.entry-content')
 if not content: content=soup
 blocks=[]
 for tag in content.find_all(['h2','h3','h4','p','li']):
  if tag.find_parent('article') or tag.find_parent('footer'): continue
  text=tag.get_text(' ',strip=True).replace('\ufffd','').strip()
  if text=='Wujudkan Hunian Impian Anda': break
  if len(text)<8 or text.startswith(('©','2026 PT','Untuk mendapatkan informasi lebih lanjut')): continue
  if text not in [b['text'] for b in blocks]: blocks.append({'type':'heading' if tag.name.startswith('h') else 'paragraph','text':text})
 slug=url.rstrip('/').split('/')[-1]
 date=re.search(r'/(\d{4})/(\d{2})/(\d{2})/',url)
 candidates=[r for r in images if url in r['sources'] and r['dimensions'] and r['dimensions'][0]>500 and len([x for x in r['sources'] if re.search(r'/\d{4}/\d{2}/\d{2}/[^/]+/$',x)])==1]
 chosen=candidates[0]['file'] if candidates else image(155)
 if 'cap-go-meh' in slug: chosen=image(7)
 if 'sampurasun' in slug: chosen=image(132)
 category='Kabar kawasan' if 'cap-go-meh' in slug or 'sampurasun' in slug else ('Inspirasi' if any(w in slug for w in ['interior','gaya-hidup','renovasi','merawat']) else 'Panduan hunian')
 excerpt=next((b['text'] for b in blocks if b['type']=='paragraph'),'Cerita dan informasi dari Taman Kopo Indah.')
 return {'slug':slug,'title':title,'date':'-'.join(date.groups()),'category':category,'image':chosen,'excerpt':excerpt[:200].rstrip()+('…' if len(excerpt)>200 else ''),'blocks':blocks,'source':url,'readingMinutes':max(2,round(sum(len(b['text'].split()) for b in blocks)/180))}
with cf.ThreadPoolExecutor(max_workers=4) as pool: articles=list(pool.map(read_article,article_pages))
articles.sort(key=lambda a:a['date'],reverse=True)
facilities=[
 {'slug':'akses-tol','name':'Selangkah lebih dekat.','label':'Akses langsung tol','description':'Akses Gerbang Tol Margaasih Timur di kawasan Taman Kopo Indah memudahkan perjalanan Anda ke berbagai tujuan.','image':image(12),'items':['Gerbang Tol Margaasih Timur','Terhubung jaringan Tol Soroja']},
 {'slug':'ruang-hijau','name':'Ada ruang untuk bernapas.','label':'Taman & ruang terbuka','description':'Sore yang lebih santai, langkah kecil di taman, dan ruang bagi anak-anak untuk bereksplorasi. Hijau menjadi bagian dari keseharian.','image':image(148),'items':['Taman tematik','Area bermain anak','Ruang terbuka hijau']},
 {'slug':'olahraga','name':'Bergerak, lalu merasa lebih baik.','label':'Olahraga & rekreasi','description':'Fasilitas olahraga dan area bermain melengkapi aktivitas di lingkungan kawasan. Pilihan untuk tetap aktif, dekat dari rumah.','image':image(58),'items':['Kolam renang kawasan','Area olahraga','Jogging track']},
 {'slug':'kesehatan-pendidikan','name':'Kebutuhan penting, dekat.','label':'Kesehatan & pendidikan','description':'Rumah Sakit Unggul Karsa Medika dan fasilitas pendidikan seperti Talenta School hadir di lingkungan Taman Kopo Indah.','image':image(165),'items':['RS Unggul Karsa Medika','Talenta School','Fasilitas pendidikan kawasan']},
 {'slug':'kuliner','name':'Selalu ada tempat untuk bertemu.','label':'Kuliner & gaya hidup','description':'Dari kopi pagi hingga makan malam bersama keluarga. Jelajahi beragam tempat kuliner dan kafe di sekitar Taman Kopo Indah.','image':image(166),'items':['Kafe dan restoran','Area kuliner','Ruang berkumpul']},
 {'slug':'kebutuhan-harian','name':'Hari yang lebih praktis.','label':'Belanja & layanan publik','description':'Pusat belanja, perbankan, SAMSAT Outlet, dan kantor pos melengkapi kebutuhan sehari-hari dalam satu lingkungan yang berkembang.','image':image(29),'items':['Borma dan Griya','Perbankan','SAMSAT Outlet dan kantor pos']},
]
catalog={'site':{'name':'Taman Kopo Indah V','tagline':'Semakin Lengkap, Semakin Indah','phone':'022 85449079','phoneHref':'02285449079','email':'tamankopo.holisindah@yahoo.com','address':'Taman Kopo Indah III, Blok G1 No. 2A, Bandung, Jawa Barat','hours':['Senin – Jumat · 08.30–16.00','Sabtu · 08.30–14.00'],'instagram':'https://www.instagram.com/tamankopoindahv/','maps':'https://www.google.com/maps/search/?api=1&query=Taman+Kopo+Indah+III+Blok+G1+No+2A+Bandung','marketing':[{'name':'Novi','phone':'628112290809'},{'name':'Ella','phone':'6282218007191'},{'name':'Neli','phone':'628112290565'}]},'clusters':clusters,'articles':articles,'facilities':facilities}
(ROOT/'shared').mkdir(exist_ok=True)
(ROOT/'shared/catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'Prepared {len(clusters)} clusters, {sum(len(c["units"]) for c in clusters)} unit types, {len(articles)} articles and {len(facilities)} facilities.')
