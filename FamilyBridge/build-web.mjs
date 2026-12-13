import {copyFile,mkdir,writeFile} from 'node:fs/promises'
import {browserConfig,contentSecurityPolicy} from './shared/web-config.mjs'

const output=new URL('./dist/',import.meta.url)
await mkdir(output,{recursive:true})

const assets=[
  ['./public/terms.html','terms.html'],
  ['./public/privacy.html','privacy.html'],
  ['./public/deletion.html','deletion.html'],
  ['./public/index.html','index.html'],
  ['./public/client.js','client.js'],
  ['./node_modules/@supabase/supabase-js/dist/umd/supabase.js','supabase.js']
]
await Promise.all([
  ...assets.map(([source,name])=>copyFile(new URL(source,import.meta.url),new URL(name,output))),
  writeFile(new URL('config.js',output),browserConfig(true)),
  writeFile(new URL('_headers',output),`/*
  Content-Security-Policy: ${contentSecurityPolicy}
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-store
`)
])
