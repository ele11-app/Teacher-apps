import subprocess,re,sys
import xml.etree.ElementTree as E
R={'bio':('osbooks-biology-bundle','d2779c2edfb435e75047325434fe2fe93d5aa120','concepts-biology'),'bio2':('osbooks-biology-bundle','d2779c2edfb435e75047325434fe2fe93d5aa120','biology-2e'),'chem':('osbooks-chemistry-bundle','32c719622fbb7a0ca729cd645c1df4cf4e7d5b3a','chemistry-2e'),'astro':('osbooks-astronomy','63157f370b09c06a4cc12832384aaaf4de1ced3b','astronomy-2e'),'phys':('osbooks-physics','56e71824e73e371c0d20eb68a77611aa438b5f89','physics')}
def show(r,c,p): return subprocess.run(['git','-C','/tmp/os/'+r,'show',c+':'+p],capture_output=True,text=True,check=True).stdout
C='{http://cnx.rice.edu/collxml}';M='{http://cnx.rice.edu/mdml}';X='{http://cnx.rice.edu/cnxml}'
def toc(k):
  r,c,b=R[k]; root=E.fromstring(show(r,c,'collections/'+b+'.collection.xml')); out=[]
  ch=0
  def walk(n,d):
    nonlocal ch
    for s in n:
      if s.tag==C+'subcollection':
        kids=s.find(C+'content')
        if kids.find(C+'subcollection') is None:
          ch+=1; i=-1
          for m in kids.findall(C+'module'): i+=1; out.append((ch,i,m.get('document')))
        else: walk(kids,d+1)
  walk(root.find(C+'content'),0); return out
if __name__=='__main__':
  want={'bio':[3,4,5,8,12,15,16,20],'bio2':[20,29,30],'chem':[1,2,6],'astro':[4,8],'phys':[2,3,4,5,6,9,16,22]}
  for k in R:
    r,c,b=R[k]; print('==',k)
    for ch,i,m in toc(k):
      if ch in want[k]:
        t=re.search(r'<title>(.*?)</title>',show(r,c,f'modules/{m}/index.cnxml')); print(f'{ch}.{i}',m,t.group(1))
