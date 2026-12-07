import os
src='src'
js=''.join(open(os.path.join(src,f+'.js'),encoding='utf-8').read()+'\n' for f in ['core','draw','arduino','arduino_libs','parts','sim','examples','router','pcbart','app','ui','ardui','io'])
css=open(os.path.join(src,'style.css'),encoding='utf-8').read()
html=open(os.path.join(src,'shell.html'),encoding='utf-8').read()
assert '</script' not in js
html=html.replace('/*__CSS__*/',css).replace('/*__JS__*/',js)
os.makedirs('dist',exist_ok=True)
open('dist/protolab.html','w',encoding='utf-8').write(html)
print('ok', len(html)//1024, 'Ko')
