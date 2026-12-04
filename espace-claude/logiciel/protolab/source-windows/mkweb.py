import re
import os
src=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','source')+os.sep
os.makedirs('web',exist_ok=True)
html=open(src+'shell.html',encoding='utf-8').read()
css=open(src+'style.css',encoding='utf-8').read()
js='\n'.join(open(src+m+'.js',encoding='utf-8').read() for m in ['core','draw','parts','sim','examples','router','pcbart','app','ui','io','native'])
html=html.replace('/*__CSS__*/',css).replace('/*__JS__*/',js)
html=re.sub(r'<title>.*?</title>','<title>ProtoLab v3</title>',html,count=1)
for a,b in [('<span>ProtoLab</span>','<span>ProtoLab v3</span>'),("<title>ProtoLab</title>","<title>ProtoLab v3</title>"),(" + ' — ProtoLab'"," + ' — ProtoLab v3'"),('ProtoLab,ProtoLab,1.2*%','ProtoLab,ProtoLab v3,3.0*%')]:
    print(a, html.count(a)); html=html.replace(a,b)
open('web/protolab.html','w',encoding='utf-8').write(html); print('web',len(html))
