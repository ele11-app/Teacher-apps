# The open books behind the Grade 7 references: the last commit of each that OpenStax released under CC BY 4.0 (it changed them
# to CC BY-NC-SA in April 2026). NEVER move these pins forward. First: clone github.com/openstax/osbooks-<repo> into /tmp/os.
import re,subprocess,functools
import xml.etree.ElementTree as E
import extract
from extract import clean,inl,X,SKIP
OS='https://openstax.org/details/books/'
BY='OpenStax, Rice University. CC BY 4.0, adapted.'
B={ # key: repo, commit, collection, title, authors and year, page on openstax.org
 'bio':('biology-bundle','d2779c2edfb435e75047325434fe2fe93d5aa120','concepts-biology','Concepts of Biology','Fowler, S., Roush, R., & Wise, J. (2013)','concepts-biology'),
 'chem':('chemistry-bundle','32c719622fbb7a0ca729cd645c1df4cf4e7d5b3a','chemistry-2e','Chemistry 2e','Flowers, P., Theopold, K., Langley, R., & Robinson, W. R. (2019)','chemistry-2e'),
 'astro':('astronomy','63157f370b09c06a4cc12832384aaaf4de1ced3b','astronomy-2e','Astronomy 2e','Fraknoi, A., Morrison, D., & Wolff, S. C. (2022)','astronomy-2e'),
 'phys':('physics','56e71824e73e371c0d20eb68a77611aa438b5f89','physics','Physics','Urone, P. P., & Hinrichs, R. (2020)','physics'),
 'pre':('prealgebra-bundle','77a933c672e9c48c746eb802d588a9a7ddfd6e0d','prealgebra-2e','Prealgebra 2e','Marecek, L., Anthony-Smith, M., & Honeycutt Mathis, A. (2020)','prealgebra-2e'),
 'elem':('prealgebra-bundle','77a933c672e9c48c746eb802d588a9a7ddfd6e0d','elementary-algebra-2e','Elementary Algebra 2e','Marecek, L., Anthony-Smith, M., & Honeycutt Mathis, A. (2020)','elementary-algebra-2e'),
 'cm':('contemporary-mathematics','fa7c1a151783958fd2c114da66831e3d57ce2321','contemporary-mathematics','Contemporary Mathematics','Kirk, D. (2023)','contemporary-mathematics'),
 'stat':('introductory-statistics-bundle','f5a903965173271ba6830930d35e811ba98c20e2','introductory-statistics-2e','Introductory Statistics 2e','Illowsky, B., & Dean, S. (2023)','introductory-statistics-2e'),
 'wg':('writing-guide','a6c95528390e3a2936f5bf87c49ac1a4995a0a6e','writing-guide','Writing Guide with Handbook','Robinson, M. B., Jerskey, M., & Fulwiler, T. (2021)','writing-guide'),
 'wh1':('world-history','3e17beda9130380d24be881e6d1942dfcc1be845','world-history-volume-1','World History, Volume 1: to 1500','Kordas, A., Lynch, R. J., Nelson, B., & Tatlock, J. (2023)','world-history-volume-1'),
 'wh2':('world-history','3e17beda9130380d24be881e6d1942dfcc1be845','world-history-volume-2','World History, Volume 2: from 1400','Kordas, A., Lynch, R. J., Nelson, B., & Tatlock, J. (2022)','world-history-volume-2'),
 'nut':('nursing-external-bundle','f0124920c65609137effe2333dea327d1c77accc','nutrition','Nutrition for Nurses','Bilbrew, E. C., Vogelzang, J., & Whittington, K. (2024)','nutrition'),
 'psy':('psychology','e061043bf2f9e86ace51c4e8dc9555160f60a99d','psychology-2e','Psychology 2e','Spielman, R. M., Jenkins, W. J., & Lovett, M. D. (2020)','psychology-2e'),
 'work':('workplace-software-skills','994e5e50c3bbafb958bdb1160dbf175f76d292c5','workplace-software-skills','Workplace Software and Skills','Bolling, T., Mitchell, A., Scott, T., & Wheeler, N. (2023)','workplace-software-skills'),
 'ent':('entrepreneurship','c1fa2c872ba07dc864c3aeb5a510b08b4f657288','entrepreneurship','Entrepreneurship','Laverty, M., & Littel, C. (2020)','entrepreneurship'),
 'anth':('introduction-anthropology','f0f11fc382e1f8974f2b961d512369ac87d27e32','introduction-anthropology','Introduction to Anthropology','Hasty, J., Lewis, D. G., & Snipes, M. M. (2022)','introduction-anthropology'),
 'soc':('introduction-sociology','d35d5f3bdac40f93607d600134865d4f13ce1f9b','introduction-sociology-3e','Introduction to Sociology 3e','Conerly, T. R., Holmes, K., & Tamang, A. L. (2021)','introduction-sociology-3e'),
 'col':('college-success-bundle','4c04b87eb2753872c2d442fe9736859ddb27bb72','preparing-for-college-success','Preparing for College Success','Baldwin, A. (2023)','preparing-for-college-success'),
 'pol':('introduction-political-science','4391e659b98eec43b71e8b3f08241215fb4dd4c4','introduction-political-science','Introduction to Political Science','Rom, M. C., Hidaka, M., & Bzostek Walker, R. (2022)','introduction-political-science'),
 'life':('lifespan-development','2a3fbff4504dd90fa2728ff06a27c23a36e6b88d','lifespan-development','Lifespan Development','Riser, D. K., Spielman, R. M., & Biek, D. (2024)','lifespan-development'),
 'anat':('anatomy-physiology','c2cd8e211a59376a2b88a9a6a7e38e8c03acacd3','anatomy-and-physiology-2e','Anatomy and Physiology 2e','Betts, J. G., Young, K. A., Wise, J. A., et al. (2022)','anatomy-and-physiology-2e'),
 'info':('foundations-information-systems','2959814de655db6018ed461aaa65b53616b94af2','foundations-information-systems','Foundations of Information Systems','Raisinghani, M. S. (2025)','foundations-information-systems'),
 'phil':('introduction-philosophy','d7bd4f0f520529b3ad83272448a9c2be25c9040a','introduction-philosophy','Introduction to Philosophy','Smith, N. (2022)','introduction-philosophy'),
}
def source(k):
  b=B[k]; return dict(title=b[3]+' (OpenStax)',cite=b[4]+'. '+b[3],by=BY,url=OS+b[5])
@functools.lru_cache(None)
def show(k,p): return subprocess.run(['git','-C','/tmp/os/osbooks-'+B[k][0],'show',B[k][1]+':'+p],capture_output=True,text=True,check=True).stdout
C='{http://cnx.rice.edu/collxml}'
@functools.lru_cache(None)
def toc(k):
  root=E.fromstring(show(k,'collections/'+B[k][2]+'.collection.xml')); out={}; ch=0
  assert 'licenses/by/4.0' in show(k,'collections/'+B[k][2]+'.collection.xml') , k
  def walk(n):
    nonlocal ch
    for s in n:
      if s.tag==C+'subcollection':
        c=s.find(C+'content')
        if c.find(C+'subcollection') is None:
          ch+=1
          for i,x in enumerate(c.findall(C+'module')): out[(ch,i)]=x.get('document')
        else: walk(c)
  walk(root.find(C+'content')); return out
def title(k,m):
  t=re.search(r'<title>(.*?)</title>',show(k,f'modules/{m}/index.cnxml'),re.S); return re.sub(r'\s+',' ',re.sub(r'<[^>]+>','',t.group(1))).strip()
BADN=re.compile(r'be-prepared|try|media|manipulative|howto-hidden|check-understanding|visual-connection|link-to-learning|interactive|everyday|career|evolution|review|critical|summary|practice|boundless|grasp|virtual|snap-lab|work-physics|chem-icw|how-sciences|teacher|lab\b|tech-check|who-knew|people-in|work-it|tips|video|past-meets|dueling|in-their|beyond-the|trailblazer|student-sample|publish|further',re.I)
BADT=re.compile(r'^(Review Questions|Check Your Understanding|Application and Reflection|Section Summary|Key Terms|Summary|Practice|Exercises|Critical Thinking|Personal Application|Learning (?:Objectives|Outcomes)|References|Works Cited|Further Reading|Suggested Answers|Everyday Math|Writing Exercises|Self Check|Key Concepts|Art Connections|Test Prep|Concept Items|Problems|Performance Task|Projects|Formula|Chapter Review|Videos?|Review|Problem Set|Visual Connection)',re.I)
def sec(k,m,notes=False):
  root=E.fromstring(show(k,f'modules/{m}/index.cnxml')); out=[]
  def w(n,inn=False):
    for e in n:
      t=e.tag.split('}')[-1]; cl=e.get('class') or ''
      if t in SKIP or t in('quote','example'): continue
      if t in('note','section') and BADN.search(cl): continue
      if t=='note' and not notes: continue
      if t=='figure': continue
      if t=='title':
        h=clean(inl(e)); 
        if h: out.append('## '+h)
      elif t=='para':
        p=clean(inl(e))
        if len(p)>25: out.append(p)
        for q in e:
          if q.tag.split('}')[-1]=='list': lst(q)
      elif t=='list': lst(e)
      elif t=='table':
        for row in e.iter(X+'row'):
          r=' | '.join(clean(inl(x)) for x in row)
          if len(r.replace('|','').strip())>3: out.append(r)
      elif t=='equation': out.append(clean(inl(e)))
      else: w(e)
  def lst(e):
    for i,it in enumerate(e.findall(X+'item')):
      x=clean(inl(it))
      if x: out.append(('%d. '%(i+1) if e.get('list-type')=='enumerated' else '- ')+x)
  w(root.find(X+'content')); return out
def fix(t):
  t=re.sub(r'([a-zA-Z]{3,}[.;])([A-Z][a-z])',r'\1 \2',t); t=re.sub(r' +([,.;)])',r'\1',t); t=t.replace('\u2009',' ').replace('\u00a0',' ')
  t=t.replace('^∘','°').replace('^°','°'); t=re.sub(r'\((-?[\w.,]{1,6})\)/\((-?[\w.,]{1,6})\)',r'\1/\2',t)
  t=re.sub(r'(\d)(degrees?|feet|foot|ft|miles?|inch(?:es)?|yards?|meters?|kilometers?|centimeters?|millimeters?|grams?|kilograms?|liters?|milliliters?|hours?|minutes?|seconds?|days?|weeks?|years?|dollars?|cents?|percent|units?|square|cubic|pounds?|ounces?|gallons?|quarts?|cups?|tablespoons?|teaspoons?|people|students)\b',r'\1 \2',t)
  return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+',' ',t)).strip()
def part(k,at,only=None,rx=None,cap=12000,notes=False):
  """Section 'chapter.number' of a book: only = headings to take ('' = before the first), rx = keep only paragraphs about this."""
  c,i=map(int,at.split('.')); m=toc(k)[(c,i)]; out=[]; h=''; seen=set(); keep=only is None or '' in only; goals=False
  for l in sec(k,m,notes):
    if l.startswith('## '):
      h=l[3:].strip(); seen.add(h)
      # (The list of objectives comes first; the opening text follows it without a heading of its own.)
      if re.match(r'Learning (Objectives|Outcomes)',h): keep=only is None or '' in only; goals=True; continue
      goals=False
      if BADT.match(h) or re.search(r'Suicid|Sexual|Sexting|Romantic|Dating|Eating Disorder|^Assessment|Written Questions|Case Exercise|Case Questions|Discussion Questions|Suggested Resources|Bibliography|Additional Resources|Student Sample|Student Revision',h): keep=False; continue
      keep=only is None or any(re.fullmatch(o,h,re.I) for o in only if o)
      if keep and not rx: out.append('\n'+h)
      continue
    if goals and re.match(r'- |\d+\. |By the end|After completing|In this section',l): continue
    if keep and not re.match(r'By the end of this section|After completing this',l) and (not rx or re.search(rx,l)): out.append(l)
  miss=[o for o in (only or []) if o and not any(re.fullmatch(o,s,re.I) for s in seen)]
  # For Grade 7: no paragraph on sex, suicide, or drugs (cell and animal reproduction in Biology stays), and no sentence that points to a missing link.
  if k!='bio': out=[p for p in out if not re.search(r'suicid|\bsex(?:es|ual(?!ly dimorph)\w*)?\b|\brap(?:e|ed|ist)\b|genital|heroin\b|cocaine|marijuana|porn|prostitut',p,re.I)]
  out=[p for p in out if not p.startswith('Calculates else sure')]
  out=[re.sub(r'[^.?!]*\[\[x\]\][^.?!]*[.?!]\s*','',p) for p in out]
  # A heading with nothing left under it goes too.
  out=[p for i,p in enumerate(out) if p.strip() and not (p.startswith('\n') and (i+1==len(out) or out[i+1].startswith('\n')))]
  t=''
  for p in out:
    if len(t)+len(p)>cap: break
    t+=('\n\n' if t else '')+p
  t=fix(t); label=f'Section {c}.{i}, {title(k,m)}'
  if miss: print('!! heading not found',k,at,miss,'| has:',sorted(seen)[:25])
  if len(t)<500: print('!! short',k,at,title(k,m),len(t))
  return label,t
