// Break-test server: the page, the engine exactly as on branch b1-engine, two recorded lines, slow and broken audio routes.
const http=require('http'),fs=require('fs');const ENG=process.env.ENG||'/tmp/ro-pv/lab/b1-speak/engine/b1-audio.js';
// Test sounds are plain tones made here with ffmpeg (no course audio is needed): long = 9 s, short = 1 s.
for(const [f,sec] of [['long.mp3',9],['short.mp3',1]])if(!fs.existsSync(__dirname+'/'+f))require('child_process').execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',`sine=frequency=440:duration=${sec}`,'-ac','1','-ar','24000','-b:a','48k',__dirname+'/'+f]);
http.createServer((q,r)=>{const u=q.url.split('?')[0];
 const send=(f,t)=>{r.writeHead(200,{'content-type':t,'cache-control':'no-store'});fs.createReadStream(f).pipe(r)};
 if(u==='/'||u==='/index.html')return send(__dirname+'/index.html','text/html');
 if(u==='/brk.js')return send(__dirname+'/brk.js','text/javascript');
 if(u==='/b1-audio.js')return send(ENG,'text/javascript');
 if(u==='/long.mp3'||u==='/short.mp3')return send(__dirname+u,'audio/mpeg');
 if(u==='/slow.mp3'){setTimeout(()=>send(__dirname+'/short.mp3','audio/mpeg'),+(new URL(q.url,'http://x').searchParams.get('ms')||12000));return}
 if(u==='/hang.mp3'){r.writeHead(200,{'content-type':'audio/mpeg'});const b=fs.readFileSync(__dirname+'/long.mp3');r.write(b.subarray(0,4000));return} // starts, then the network stops
 r.writeHead(404);r.end('nf')}).listen(+process.env.PORT||8881,()=>console.log('brk on',process.env.PORT||8881));
