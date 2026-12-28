import {build} from 'esbuild'
import fs from 'node:fs'
const result=await build({entryPoints:['src/app.js'],bundle:true,minify:true,write:false})
const read=file=>fs.readFileSync(file,'utf8')
fs.writeFileSync('docs/index.html',read('src/page.html').replace('/*STYLE*/',()=>read('src/style.css')).replace('/*GAME*/',()=>read('node_modules/three/LICENSE').replace(/^/gm,'// ')+'\n'+result.outputFiles[0].text))
