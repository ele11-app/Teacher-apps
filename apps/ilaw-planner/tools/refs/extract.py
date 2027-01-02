import sys,re; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from toc import *
SKIP={'exercise','problem','solution','media','image','metadata','footnote','iframe','commentary'}
BAD=re.compile(r'visual-connection|interactive|link-to-learning|ap-|everyday|career|evolution|review|critical|summary|worked-example|practice|teacher|boundless|grasp|check-understanding|virtual|snap-lab|work-physics|chem-icw|how-sciences|lab|tips',re.I)
LBL={}
def m2t(e):
  t=e.tag.split('}')[1]; k=list(e); g=lambda i:m2t(k[i])
  if t=='msup': return g(0)+('^'+g(1) if len(k)>1 else '')
  if t=='msub': return g(0)+'_'+g(1)
  if t=='mfrac': return '('+g(0)+')/('+g(1)+')'
  if t=='msubsup': return g(0)+'_'+g(1)+'^'+g(2)
  if t=='mmultiscripts': return ''.join(m2t(x) for x in k)
  if t in('annotation','annotation-xml'): return ''
  if not k: return (e.text or '').strip()
  return ''.join(m2t(x) for x in k)
def inl(e):
  o=e.text or ''
  for c in e:
    t=c.tag.split('}')[1]
    if 'MathML' in c.tag: o+=' '+m2t(c)+' '
    elif t in('sup',): o+='^'+inl(c)
    elif t in('sub',): o+=inl(c)
    elif t=='link' and not (c.text or len(c)): o+='[[x]]'
    elif t in SKIP: pass
    elif t=='newline': o+='\n'
    else: o+=inl(c)
    o+=c.tail or ''
  return o
def clean(s):
  s=re.sub(r'\s+',' ',s)
  s=re.sub(r'\s*\((?:see |refer to )?\[\[x\]\][^)]*\)','',s)
  s=re.sub(r'[^.]*\[\[x\]\][^.]*\.\s*',lambda m: '' if re.match(r'\s*(In )?\[\[x\]\]|.*(shown|illustrated|see|seen|summari|depict|following)',m.group(0)) else m.group(0).replace('[[x]]','the figure'),s)
  return s.replace('\u2062','').strip()
def sec(k,mod):
  r,c,b=R[k]; root=E.fromstring(show(r,c,f'modules/{mod}/index.cnxml')); out=[]
  def w(n):
    for e in n:
      t=e.tag.split('}')[-1]
      if t in SKIP: continue
      cl=(e.get('class') or '')
      if t in('note','section','example') and BAD.search(cl): continue
      if t=='note' or t=='example': continue
      if t=='figure':
        c=e.find(X+'caption')
        if c is not None:
          q=re.sub(r'\s*\((?:credit|attribution|source|modification)[^)]*\).*$','',clean(inl(c)),flags=re.I)
          if 30<len(q)<700: out.append('[Figure: '+q+']')
        continue
      if t=='title': out.append('## '+clean(inl(e)))
      elif t=='para':
        p=clean(inl(e)); 
        if len(p)>25: out.append(p)
      elif t=='list':
        for it in e.findall(X+'item'): out.append('- '+clean(inl(it)))
      elif t=='table':
        for row in e.iter(X+'row'): out.append(' | '.join(clean(inl(x)) for x in row))
      elif t=='equation': out.append(clean(inl(e)))
      else: w(e)
  w(root.find(X+'content')); return out
if __name__=='__main__':
  for a in sys.argv[1:]:
    k,m=a.split(':'); o=sec(k,m); print('#####',a,sum(map(len,o))); print('\n'.join(o))
